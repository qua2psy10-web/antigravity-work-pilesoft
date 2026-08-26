import { describe, expect, it } from 'vitest';
import { calculateAllowableCapacity, calculateBearingCapacity } from './bearingCapacity';
import { runFullDesignCalculation } from './index';
import { checkPileHeadJoint } from './pileHeadCheck';
import { checkPileSectionStress } from './sectionCheck';
import { buildMomentCurvatureEnvelope } from './momentCurvature';
import { calculatePileMaterialVolume, calculateScPileWeight } from './pileSection';
import { footingThicknessAt } from './footingCheck';
import { calculateLiquefaction, liquefactionReductionFactor } from './liquefaction';
import { calculateBuoyancy } from './buoyancy';
import { calculateLayerwiseSoilSpring, calculatePassivePressureCoefficient } from './nonlinearSoilSpring';
import { defaultProject, mixedPileRetrofitSampleProject, phcPileSampleProject, scPhcSampleProject, scPileSampleProject, steelPileSampleProject, twoColumnFootingSampleProject } from '../samples/defaultProjects';

describe('杭基礎計算の安全側ガード', () => {
  it('摩擦杭は先端支持力を押込み抵抗に算入しない', () => {
    const project = structuredClone(defaultProject);
    const spec = project.pileSpecs['spec-rc-1200'];
    spec.bearingType = 'friction';

    const capacity = calculateBearingCapacity(spec, project.ground.layers, project.footing);

    expect(capacity.qp).toBe(0);
    expect(capacity.raNormal).toBeCloseTo(capacity.ru / 4, 1);
  });

  it('鋼管杭自重には鋼材断面積を使用する', () => {
    const project = structuredClone(steelPileSampleProject);
    const spec = project.pileSpecs['spec-steel-800'];

    const capacity = calculateBearingCapacity(spec, project.ground.layers, project.footing);
    const expectedWeight = calculatePileMaterialVolume(spec) * 78.5;

    expect(capacity.pileWeightWp).toBeCloseTo(expectedWeight, 1);
    expect(capacity.pileWeightWp).toBeLessThan(200);
  });

  it('PHC杭自重は中空断面と杭頭中詰めコンクリートを使用する', () => {
    const project = structuredClone(phcPileSampleProject);
    const spec = project.pileSpecs['spec-phc-600'];
    const capacity = calculateBearingCapacity(spec, project.ground.layers, project.footing);
    const innerDiameter = 0.42;
    const expectedVolume = spec.crossSectionAreaA * spec.length +
      Math.PI * innerDiameter ** 2 / 4 * (spec.infillConcreteLength ?? 0);

    expect(capacity.pileWeightWp).toBeCloseTo(expectedVolume * 24.5, 1);
    expect(capacity.pileWeightWp).toBeLessThan(Math.PI * spec.diameter ** 2 / 4 * spec.length * 24.5);
  });

  it('荷重ケースの支持力・引抜き安全率を許容抵抗力に反映する', () => {
    const project = structuredClone(defaultProject);
    const capacity = calculateBearingCapacity(
      project.pileSpecs['spec-rc-1200'],
      project.ground.layers,
      project.footing,
    );

    const allowable = calculateAllowableCapacity(capacity, 2.5, 4);

    expect(allowable.bearing).toBeCloseTo(capacity.ru / 2.5, 1);
    expect(allowable.pullout).toBeCloseTo(capacity.qs / 4 + capacity.pileWeightWp, 1);
  });

  it('ケース水位から底版の部分浸水浮力と補正後鉛直力を算定する', () => {
    const project = structuredClone(defaultProject);
    const loadCase = { ...project.loadCases[3], buoyancyMode: 'consider' as const, waterLevelGL: 0.5 };
    const result = calculateBuoyancy(project.footing, loadCase, project.ground.groundWaterLevel);

    expect(result.waterHeightAboveFootingBottom).toBe(1);
    expect(result.footingSubmergedHeight).toBe(1);
    expect(result.footingGrossWeight).toBeCloseTo(3258.5, 1);
    expect(result.footingBuoyantForce).toBeCloseTo(651.7, 1);
    expect(result.columnBuoyantForce).toBe(0);
    expect(result.designVerticalForce).toBeCloseTo(10406.8, 1);
  });

  it('水位が底版上面より高い場合は脚柱浮力を加算する', () => {
    const project = structuredClone(defaultProject);
    const loadCase = { ...project.loadCases[3], buoyancyMode: 'consider' as const, waterLevelGL: -1.5 };
    const result = calculateBuoyancy(project.footing, loadCase, project.ground.groundWaterLevel);

    expect(result.footingSubmergedHeight).toBe(2);
    expect(result.columnSubmergedHeight).toBe(1);
    expect(result.footingBuoyantForce).toBeCloseTo(1303.4, 1);
    expect(result.columnBuoyantForce).toBeCloseTo(49, 1);
    expect(result.appliedBuoyantForce).toBeCloseTo(1352.4, 1);
  });

  it('浮力考慮ケースは適用浮力分だけ杭群の鉛直反力合計を低減する', () => {
    const project = structuredClone(defaultProject);
    const base = { ...project.loadCases[0], id: 'buoy-ignore', horizontalForceH: 0, momentM: 0, buoyancyMode: 'ignore' as const, waterLevelGL: 0.5 };
    const considered = { ...base, id: 'buoy-consider', buoyancyMode: 'consider' as const };
    const results = runFullDesignCalculation(project.ground, project.pileSpecs, project.pileNodes, project.footing, [base, considered]);
    const sum = (index: number) => results[index].pileReactions.reduce((total, reaction) => total + reaction.axialForceP, 0);

    expect(results[1].buoyancy.appliedBuoyantForce).toBeCloseTo(651.7, 1);
    expect(sum(0) - sum(1)).toBeCloseTo(651.7, 0);
    expect(sum(1)).toBeCloseTo(results[1].buoyancy.designVerticalForce, 0);
  });

  it('L2 Type II は Type I と別の地震動を液状化低減へ使う', () => {
    const project = structuredClone(defaultProject);
    project.ground.seismicIntensityL2Type1 = 0.05;
    project.ground.seismicIntensityL2Type2 = 1.6;
    project.loadCases = [
      { ...project.loadCases[3], id: 'l2-t1', type: 'seismic_l2_t1' },
      { ...project.loadCases[3], id: 'l2-t2', type: 'seismic_l2_t2' },
    ];

    const [type1, type2] = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );

    expect(type1.bearingCapacity.qs).not.toBe(type2.bearingCapacity.qs);
  });

  it('液状化詳細照査は層中央の全上載圧と有効上載圧を水位境界で積分する', () => {
    const project = structuredClone(defaultProject);
    const result = calculateLiquefaction(
      project.ground.layers,
      project.ground.groundWaterLevel,
      project.ground.seismicIntensityL1,
      project.ground.seismicIntensityL2Type1,
    ).find((item) => item.layerId === 'layer-3')!;

    expect(result.applicability).toBe('candidate');
    expect(result.midDepth).toBe(11.5);
    expect(result.totalOverburden).toBeCloseTo(196.5, 2);
    expect(result.effectiveOverburden).toBeCloseTo(103.4, 2);
    expect(result.normalizedNValue).toBeCloseTo(11.76, 2);
    expect(result.resistanceRatioR).toBeGreaterThan(0);
    expect(result.stressRatioL2).toBeGreaterThan(result.stressRatioL1);
    expect(result.flLevel2).toBeLessThan(result.flLevel1);
  });

  it('L2 Type IIはType IよりFLが小さく、Rと上載圧は共通になる', () => {
    const project = structuredClone(defaultProject);
    const type1 = calculateLiquefaction(project.ground.layers, 2, 0.2, 0.8)[2];
    const type2 = calculateLiquefaction(project.ground.layers, 2, 0.2, 1.6)[2];

    expect(type2.flLevel2).toBeLessThan(type1.flLevel2);
    expect(type2.stressRatioL2).toBeCloseTo(type1.stressRatioL2 * 2, 3);
    expect(type2.resistanceRatioR).toBe(type1.resistanceRatioR);
    expect(type2.effectiveOverburden).toBe(type1.effectiveOverburden);
  });

  it('細粒分35%超はIp 15未満の場合だけ液状化判定対象に残す', () => {
    const project = structuredClone(defaultProject);
    const layer = project.ground.layers[2];
    layer.fc = 40;
    layer.plasticityIndex = 20;
    const excluded = calculateLiquefaction(project.ground.layers, 2, 0.2, 0.8)[2];
    layer.plasticityIndex = 10;
    const included = calculateLiquefaction(project.ground.layers, 2, 0.2, 0.8)[2];

    expect(excluded.applicability).toBe('fine_content');
    expect(excluded.applicabilityReason).toContain('Fc>35%');
    expect(included.applicability).toBe('candidate');
  });

  it('DE手動指定を自動区分より優先し、指定有無を結果へ記録する', () => {
    const project = structuredClone(defaultProject);
    project.ground.layers[2].deLevel1 = 0.5;
    project.ground.layers[2].deLevel2 = 0.25;
    const result = calculateLiquefaction(project.ground.layers, 2, 0.2, 0.8)[2];

    expect(result.deLevel1).toBe(0.5);
    expect(result.deLevel2).toBe(0.25);
    expect(result.isManualDeLevel1).toBe(true);
    expect(result.isManualDeLevel2).toBe(true);
    expect(liquefactionReductionFactor(0.5, 5)).toBe(0);
    expect(liquefactionReductionFactor(0.5, 15)).toBeCloseTo(1 / 3, 6);
    expect(liquefactionReductionFactor(1, 5)).toBe(1);
  });

  it('RC杭の引抜き軸力を圧縮として扱わない', () => {
    const project = structuredClone(defaultProject);
    const check = checkPileSectionStress(
      project.pileSpecs['spec-rc-1200'],
      project.loadCases[0],
      'p1',
      0,
      0,
      -1000,
      0,
    );

    expect(check.compressiveStressC).toBe(0);
    expect(check.tensileStressS).toBeGreaterThan(0);
  });

  it('杭頭結合部の曲げ照査を合否に反映する', () => {
    const project = structuredClone(defaultProject);
    const check = checkPileHeadJoint(
      project.pileSpecs['spec-rc-1200'],
      project.footing,
      project.loadCases[0],
      'p1',
      0,
      0,
      2000,
    );

    expect(check.virtualRcStressRatio).toBeGreaterThan(1);
    expect(check.isPass).toBe(false);
  });

  it('kiso-Kui_1の方法B支圧・押抜き・定着長を再現する', () => {
    const project = structuredClone(defaultProject);
    const check = checkPileHeadJoint(
      project.pileSpecs['spec-rc-1200'],
      project.footing,
      project.loadCases[0],
      'p1',
      1418.3,
      295.3,
      0,
    );

    expect(check.connectionMethod).toBe('B');
    expect(check.verticalBearingStress).toBeCloseTo(1.25, 2);
    expect(check.punchingShearStress).toBeCloseTo(0.111, 3);
    expect(check.horizontalBearingStress).toBeCloseTo(2.46, 2);
    expect(check.rebarLayerChecks[0].developmentLength).toBe(792);
    expect(check.rebarLayerChecks[0].requiredAnchorageLength).toBe(1042);
  });

  it('方法Aは杭頭モーメントを埋込み部の水平支圧へ加算する', () => {
    const project = structuredClone(mixedPileRetrofitSampleProject);
    const spec = project.pileSpecs['spec-existing-steel-600'];
    const check = checkPileHeadJoint(
      spec,
      project.footing,
      project.loadCases[0],
      'ex1',
      1040.9,
      100.3,
      90,
    );

    expect(check.connectionMethod).toBe('A');
    expect(check.horizontalBearingStress).toBeCloseTo(2.78, 2);
    expect(check.virtualSectionDiameter).toBeUndefined();
    expect(check.rebarLayerChecks).toHaveLength(0);
  });

  it('方法Bの鋼管杭は杭外周溶接鉄筋の必要溶接長を照査する', () => {
    const project = structuredClone(defaultProject);
    const spec = project.pileSpecs['spec-rc-1200'];
    spec.pileHeadJoint = {
      ...spec.pileHeadJoint!,
      rebarLayers: [{
        id: 'W1', type: 'welded', diameter: 29, count: 30, cover: 86,
        allowableTensileStress: 200, bondStress: 1.4, availableAnchorageLength: 1500,
        weldLegSize: 6, allowableWeldShearStress: 94.5, providedWeldLength: 170,
      }],
    };
    const check = checkPileHeadJoint(spec, project.footing, project.loadCases[0], 'p1', 0, 0, 0);

    expect(check.rebarLayerChecks[0].requiredWeldLength).toBe(162);
    expect(check.rebarLayerChecks[0].weldUtilization).toBeLessThan(1);
  });

  it('補強鉄筋の確保定着長不足をNG判定する', () => {
    const project = structuredClone(defaultProject);
    const spec = project.pileSpecs['spec-rc-1200'];
    spec.pileHeadJoint!.rebarLayers![0].availableAnchorageLength = 800;
    const check = checkPileHeadJoint(spec, project.footing, project.loadCases[0], 'p1', 0, 0, 0);

    expect(check.anchorageUtilization).toBeGreaterThan(1);
    expect(check.governingCheck).toBe('鉄筋定着');
    expect(check.isPass).toBe(false);
  });

  it('RC杭のM-φ骨格はO-C-Y-Uの単調なトリリニアになる', () => {
    const project = structuredClone(defaultProject);
    const envelope = buildMomentCurvatureEnvelope(project.pileSpecs['spec-rc-1200'], 1600);

    expect(envelope.modelType).toBe('trilinear');
    expect(envelope.points.map((point) => point.label)).toEqual(['O', 'C', 'Y', 'U']);
    for (let index = 1; index < envelope.points.length; index++) {
      expect(envelope.points[index].moment).toBeGreaterThan(envelope.points[index - 1].moment);
      expect(envelope.points[index].curvature).toBeGreaterThan(envelope.points[index - 1].curvature);
    }
  });

  it('kiso-Kui_1の場所打ち杭M-φ基準値を概ね再現する', () => {
    const project = structuredClone(defaultProject);
    const spec = project.pileSpecs['spec-rc-1200'];
    spec.modulusE = 2.75e7;
    spec.rebarDiameter = 25;
    spec.rebarCount = 24;
    spec.rebarCover = 150;
    const envelope = buildMomentCurvatureEnvelope(spec, 1626.7);
    const cracking = envelope.points.find((point) => point.label === 'C')!;
    const yielding = envelope.points.find((point) => point.label === 'Y')!;
    const ultimate = envelope.points.find((point) => point.label === 'U')!;

    // kiso-Kui_1 p.142: Mc=602.5, My=1837.9, Mu=2634.4 kN·m
    // φc=0.0002159, φy=0.0027591, φu=0.0266303 1/m
    expect(cracking.moment / 602.5).toBeGreaterThan(0.9);
    expect(cracking.moment / 602.5).toBeLessThan(1.1);
    expect(yielding.moment / 1837.9).toBeGreaterThan(0.9);
    expect(yielding.moment / 1837.9).toBeLessThan(1.1);
    expect(ultimate.moment / 2634.4).toBeGreaterThan(0.9);
    expect(ultimate.moment / 2634.4).toBeLessThan(1.1);
    expect(cracking.curvature / 0.0002159).toBeGreaterThan(0.85);
    expect(yielding.curvature / 0.0027591).toBeGreaterThan(0.85);
    expect(ultimate.curvature / 0.0266303).toBeGreaterThan(0.85);
  });

  it('kiso-Kui_6のPHC杭はプレストレス・PC鋼材・中詰め区間を反映する', () => {
    const project = structuredClone(phcPileSampleProject);
    const spec = project.pileSpecs['spec-phc-600'];
    const head = buildMomentCurvatureEnvelope(spec, 445.6, 0.75);
    const shaft = buildMomentCurvatureEnvelope(spec, 445.6, 4.0);
    const headPoints = Object.fromEntries(head.points.map((point) => [point.label, point]));
    const shaftPoints = Object.fromEntries(shaft.points.map((point) => [point.label, point]));

    // kiso-Kui_6 計算書p.103-104: D=600, t=90, B種, σce=8, Ap=16.54cm²
    expect(headPoints.C.moment / 259.0).toBeGreaterThan(0.97);
    expect(headPoints.C.moment / 259.0).toBeLessThan(1.03);
    expect(headPoints.Y.moment / 502.2).toBeGreaterThan(0.97);
    expect(headPoints.Y.moment / 502.2).toBeLessThan(1.03);
    expect(headPoints.U.moment / 656.2).toBeGreaterThan(0.97);
    expect(headPoints.U.moment / 656.2).toBeLessThan(1.03);
    expect(headPoints.C.curvature / 0.0012661).toBeGreaterThan(0.97);
    expect(headPoints.Y.curvature / 0.0074665).toBeGreaterThan(0.95);
    expect(headPoints.Y.curvature / 0.0074665).toBeLessThan(1.05);
    expect(headPoints.U.curvature / 0.0333112).toBeGreaterThan(0.95);
    expect(headPoints.U.curvature / 0.0333112).toBeLessThan(1.05);
    expect(head.sectionSegmentId).toBe('P1');
    expect(shaft.sectionSegmentId).toBe('P2');
    expect(shaftPoints.U.curvature).toBeLessThan(headPoints.U.curvature);
  });

  it('kiso-Kui_2のPHC杭φ800のM-φ基準値を概ね再現する', () => {
    const project = structuredClone(phcPileSampleProject);
    const spec = {
      ...project.pileSpecs['spec-phc-600'],
      id: 'spec-phc-800',
      diameter: 0.8,
      length: 26,
      phcWallThickness: 110,
      wallThickness: 110,
      modulusE: 4.212e7,
      momentOfInertiaI: Math.PI * (0.8 ** 4 - 0.58 ** 4) / 64,
      crossSectionAreaA: Math.PI * (0.8 ** 2 - 0.58 ** 2) / 4,
      pcSteelArea: 25.12,
      pcSteelRadius: 350,
      pcSteelYieldStrength: 1275,
      pcSteelUltimateStrength: 1420,
      infillConcreteLength: 0,
      sectionSegments: undefined,
    };
    const envelope = buildMomentCurvatureEnvelope(spec, 721.9);
    const points = Object.fromEntries(envelope.points.map((point) => [point.label, point]));

    // kiso-Kui_2 計算書p.80: Mc=580.1, My=1088.2, Mu=1283.7 kN·m
    expect(points.C.moment / 580.1).toBeGreaterThan(0.97);
    expect(points.C.moment / 580.1).toBeLessThan(1.03);
    expect(points.Y.moment / 1088.2).toBeGreaterThan(0.97);
    expect(points.Y.moment / 1088.2).toBeLessThan(1.03);
    expect(points.U.moment / 1283.7).toBeGreaterThan(0.97);
    expect(points.U.moment / 1283.7).toBeLessThan(1.03);
    expect(points.C.curvature / 0.0009466).toBeGreaterThan(0.97);
    expect(points.Y.curvature / 0.0048339).toBeGreaterThan(0.95);
    expect(points.Y.curvature / 0.0048339).toBeLessThan(1.05);
    expect(points.U.curvature / 0.0137465).toBeGreaterThan(0.95);
    expect(points.U.curvature / 0.0137465).toBeLessThan(1.05);
  });

  it('鋼管杭のM-φ骨格は腐食・軸力を反映したMy-Mpバイリニアになる', () => {
    const project = structuredClone(steelPileSampleProject);
    const spec = project.pileSpecs['spec-steel-800'];
    const withAxial = buildMomentCurvatureEnvelope(spec, 1000);
    const withoutAxial = buildMomentCurvatureEnvelope(spec, 0);

    expect(withAxial.modelType).toBe('bilinear');
    expect(withAxial.points.map((point) => point.label)).toEqual(['O', 'Y', 'P']);
    expect(withAxial.points[1].moment).toBeLessThan(withoutAxial.points[1].moment);
    expect(withAxial.points[2].moment).toBeGreaterThan(withAxial.points[1].moment);
  });

  it('kiso-Kui_9の鋼管杭My-Mpと曲率を再現する', () => {
    const project = structuredClone(steelPileSampleProject);
    const spec = project.pileSpecs['spec-steel-800'];
    const envelope = buildMomentCurvatureEnvelope(spec, 2336.1, 0);
    const yielding = envelope.points.find((point) => point.label === 'Y')!;
    const plastic = envelope.points.find((point) => point.label === 'P')!;

    // kiso-Kui_9 計算書p.122（PDF物理125頁）: D=1000, t=17, 外側腐食代1mm, σy=315
    expect(yielding.moment).toBeCloseTo(3192.5, 1);
    expect(plastic.moment).toBeCloseTo(4725.9, 1);
    expect(yielding.curvature).toBeCloseTo(0.0026821, 7);
    expect(plastic.curvature).toBeCloseTo(0.0039703, 7);
    expect(envelope.sectionSegmentId).toBe('S1');

    const lowerSection = buildMomentCurvatureEnvelope(spec, 2336.1, 10);
    expect(lowerSection.sectionSegmentId).toBe('S2');
    expect(lowerSection.points.find((point) => point.label === 'Y')!.moment).toBeLessThan(yielding.moment);
  });

  it('kiso-Kui_3の鋼管ソイルセメント杭は固化体径と鋼管径を分離してMy-Mpを再現する', () => {
    const project = structuredClone(steelPileSampleProject);
    const base = project.pileSpecs['spec-steel-800'];
    const spec = {
      ...base,
      id: 'spec-ssc-1000-800',
      pileType: 'steel_soil_cement' as const,
      method: 'soil_cement' as const,
      diameter: 1.0,
      steelPipeDiameter: 0.8,
      length: 40,
      wallThickness: 19,
      sectionSegments: [
        { id: 'S1', depthTop: 0, depthBottom: 8, wallThickness: 19, corrosionAllowance: 1, steelYieldStrength: 315 },
        { id: 'S2', depthTop: 8, depthBottom: 10, wallThickness: 14, corrosionAllowance: 1, steelYieldStrength: 315 },
        { id: 'S3', depthTop: 10, depthBottom: 40, wallThickness: 11, corrosionAllowance: 1, steelYieldStrength: 315 },
      ],
    };
    const envelope = buildMomentCurvatureEnvelope(spec, 959.9, 0);
    const yielding = envelope.points.find((point) => point.label === 'Y')!;
    const plastic = envelope.points.find((point) => point.label === 'P')!;

    // kiso-Kui_3 計算書p.181（PDF物理184頁）: Dsc=1000, D=800, t=19, 外側腐食代1mm
    expect(yielding.moment).toBeCloseTo(2466.6, 1);
    expect(plastic.moment).toBeCloseTo(3429.9, 1);
    expect(yielding.curvature).toBeCloseTo(0.0036746, 6);
    expect(plastic.curvature).toBeCloseTo(0.0051099, 6);
  });

  it('kiso-Kui_11のSC杭2区間のM-φ基準値を概ね再現する', () => {
    const spec = structuredClone(scPileSampleProject.pileSpecs['spec-sc-700']);
    const references = [
      { depth: 5, id: 'SC1', moments: [295.1, 1799.4, 2577.4], curvatures: [0.0005166, 0.0037382, 0.0293512] },
      { depth: 15, id: 'SC2', moments: [280.5, 1211.7, 1774.0], curvatures: [0.0005278, 0.0027421, 0.0373710] },
    ];
    for (const reference of references) {
      const envelope = buildMomentCurvatureEnvelope(spec, 649.1, reference.depth);
      expect(envelope.sectionSegmentId).toBe(reference.id);
      const points = envelope.points.slice(1);
      points.forEach((point, index) => {
        expect(point.moment / reference.moments[index]).toBeGreaterThan(0.95);
        expect(point.moment / reference.moments[index]).toBeLessThan(1.05);
        expect(point.curvature / reference.curvatures[index]).toBeGreaterThan(0.94);
        expect(point.curvature / reference.curvatures[index]).toBeLessThan(1.06);
      });
    }
  });

  it('kiso-Kui_10のSC＋PHC複合杭は深度ごとに断面種別とM-φを切り替える', () => {
    const spec = structuredClone(scPhcSampleProject.pileSpecs['spec-sc-phc-600']);
    const references = [
      { depth: 2.5, id: 'SC1', moments: [221.8, 1328.2, 1913.7], curvatures: [0.0005475, 0.0035268, 0.0309412] },
      { depth: 7.5, id: 'PHC-B', moments: [257.3, 456.4, 543.9], curvatures: [0.0012680, 0.0055255, 0.0184293] },
      { depth: 12.5, id: 'PHC-A', moments: [186.3, 290.3, 352.5], curvatures: [0.0009406, 0.0050380, 0.0265495] },
    ];
    for (const reference of references) {
      const envelope = buildMomentCurvatureEnvelope(spec, 445.6, reference.depth);
      expect(envelope.sectionSegmentId).toBe(reference.id);
      const points = envelope.points.slice(1);
      points.forEach((point, index) => {
        expect(point.moment / reference.moments[index]).toBeGreaterThan(0.94);
        expect(point.moment / reference.moments[index]).toBeLessThan(1.06);
        expect(point.curvature / reference.curvatures[index]).toBeGreaterThan(0.9);
        expect(point.curvature / reference.curvatures[index]).toBeLessThan(1.1);
      });
    }
  });

  it('SC杭自重はコンクリートと外殻鋼管の単位体積重量を分けて算定する', () => {
    const spec = scPileSampleProject.pileSpecs['spec-sc-700'];
    const capacity = calculateBearingCapacity(spec, scPileSampleProject.ground.layers, scPileSampleProject.footing);
    expect(capacity.pileWeightWp).toBeCloseTo(calculateScPileWeight(spec), 1);
    expect(capacity.pileWeightWp).toBeGreaterThan(100);
  });

  it('鉛直鋼管杭のL2結果に断面区分付き増分解析を格納する', () => {
    const project = structuredClone(steelPileSampleProject);
    project.pileNodes = project.pileNodes.slice(0, 3);
    project.loadCases = [project.loadCases[0], project.loadCases[3]];
    const results = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );
    const l2 = results.find((result) => result.loadCaseType === 'seismic_l2_t1')!;

    expect(l2.loadDisplacementCurve?.model).toBe('incremental_winkler');
    expect(l2.loadDisplacementCurve?.yieldCheck.limitState).toBe('fully_plastic');
    expect(l2.momentCurvatureChecks.every((check) => check.modelType === 'bilinear')).toBe(true);
    expect(l2.pileDepthProfiles.sp1.some((point) => point.sectionSegmentId === 'S1')).toBe(true);
    expect(l2.pileDepthProfiles.sp1.some((point) => point.sectionSegmentId === 'S2')).toBe(true);
  });

  it('斜杭を含む鋼管杭は等価割線解析へフォールバックする', () => {
    const project = structuredClone(steelPileSampleProject);
    project.pileNodes[0].inclinationAngle = 5;
    project.loadCases = [project.loadCases[0], project.loadCases[3]];
    const results = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );
    const l2 = results.find((result) => result.loadCaseType === 'seismic_l2_t1')!;

    expect(l2.loadDisplacementCurve?.model).toBe('equivalent_secant');
  });

  it('場所打ちRC杭のL2結果に深度方向増分解析を格納する', () => {
    const project = structuredClone(defaultProject);
    const results = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );
    const normal = results.find((result) => result.loadCaseType === 'normal')!;
    const l2 = results.find((result) => result.loadCaseType === 'seismic_l2_t1')!;

    expect(normal.momentCurvatureChecks).toEqual([]);
    expect(l2.momentCurvatureChecks).toHaveLength(project.pileNodes.length);
    expect(l2.momentCurvatureChecks.every((check) => check.converged)).toBe(true);
    expect(l2.loadDisplacementCurve?.model).toBe('incremental_winkler');
    expect(l2.momentCurvatureChecks[0].axialForceForCurve).toBe(l2.pileReactions[0].axialForceP);
    expect(l2.momentCurvatureChecks[0].axialForceForCurve).not.toBe(normal.pileReactions[0].axialForceP);
    expect(l2.momentCurvatureChecks[0].effectiveStiffnessRatio).toBeLessThanOrEqual(1);
    expect(l2.loadDisplacementCurve?.points).toHaveLength(16);
    expect(l2.pileDepthProfiles.p1).toHaveLength(21);
    expect(l2.pileDepthProfiles.p1.some((point) => point.curvaturePhi !== undefined)).toBe(true);
    expect(l2.pileDepthProfiles.p1.some((point) => point.soilReactionLimit !== undefined)).toBe(true);
    if (l2.loadDisplacementCurve!.yieldCheck.yieldLoadFactor > 1.5) {
      expect(l2.loadDisplacementCurve!.yieldCheck.yieldDisplacement).toBeGreaterThan(
        l2.loadDisplacementCurve!.points.at(-1)!.displacement,
      );
    }
    expect(l2.loadDisplacementCurve!.designDisplacement).toBeGreaterThanOrEqual(
      Math.abs(l2.footingDisplacement.deltaX),
    );
    for (let index = 1; index < l2.loadDisplacementCurve!.points.length; index++) {
      expect(l2.loadDisplacementCurve!.points[index].horizontalLoad).toBeGreaterThan(
        l2.loadDisplacementCurve!.points[index - 1].horizontalLoad,
      );
      expect(l2.loadDisplacementCurve!.points[index].displacement).toBeGreaterThan(
        l2.loadDisplacementCurve!.points[index - 1].displacement,
      );
    }
  });

  it('PHC杭のL2結果に断面区分付き増分解析を格納する', () => {
    const project = structuredClone(phcPileSampleProject);
    project.pileNodes = project.pileNodes.slice(0, 2);
    project.loadCases = [project.loadCases[0], project.loadCases[3]];
    const results = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );
    const l2 = results.find((result) => result.loadCaseType === 'seismic_l2_t1')!;

    expect(l2.loadDisplacementCurve?.model).toBe('incremental_winkler');
    expect(l2.momentCurvatureChecks.every((check) => check.modelType === 'trilinear')).toBe(true);
    expect(l2.pileDepthProfiles.phc1.some((point) => point.sectionSegmentId === 'P1')).toBe(true);
    expect(l2.pileDepthProfiles.phc1.some((point) => point.sectionSegmentId === 'P2')).toBe(true);
  });

  it('SC＋PHC複合杭のL2結果に両断面を含む増分解析を格納する', () => {
    const project = structuredClone(scPhcSampleProject);
    project.pileNodes = project.pileNodes.slice(0, 2);
    project.loadCases = [project.loadCases[0], project.loadCases[3]];
    const results = runFullDesignCalculation(project.ground, project.pileSpecs, project.pileNodes, project.footing, project.loadCases);
    const l2 = results.find((result) => result.loadCaseType === 'seismic_l2_t1')!;
    expect(l2.loadDisplacementCurve?.model).toBe('incremental_winkler');
    const ids = new Set(l2.pileDepthProfiles.mix1.map((point) => point.sectionSegmentId));
    expect(ids.has('SC1')).toBe(true);
    expect(ids.has('PHC-B')).toBe(true);
    expect(ids.has('PHC-A')).toBe(true);
  });

  it('L2応答がM-φ終局点を超えると全体判定をNGにする', () => {
    const project = structuredClone(defaultProject);
    const l2Load = project.loadCases.find((loadCase) => loadCase.type === 'seismic_l2_t1')!;
    l2Load.horizontalForceH = 200_000;
    l2Load.momentM = 2_000_000;

    const results = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );
    const l2 = results.find((result) => result.loadCaseType === 'seismic_l2_t1')!;

    expect(l2.momentCurvatureChecks.some((check) => !check.isWithinUltimate)).toBe(true);
    expect(l2.loadDisplacementCurve?.yieldCheck.hasYieldedAtDesignLoad).toBe(true);
    expect(l2.loadDisplacementCurve?.yieldCheck.isWithinUltimateAtDesignLoad).toBe(false);
    expect(l2.isStable).toBe(false);
  }, 10_000);

  it('底版詳細照査を全荷重ケースに作成する', () => {
    const project = structuredClone(defaultProject);
    const results = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );

    expect(results.every((result) => result.footingCheck.directions.length === 2)).toBe(true);
    expect(results.every((result) => result.footingCheck.punching.capacity > 0)).toBe(true);
  });

  it('kiso-Kui_1形状のテーパー底版は端部から柱前面まで局部厚が線形に増加する', () => {
    // 底版長8.4m、柱前面±1.1m、端部2.0m、柱部2.5m
    expect(footingThicknessAt(-4.2, 8.4, 2.5, 2.0, -1.1, 1.1)).toBeCloseTo(2.0, 6);
    expect(footingThicknessAt(-2.65, 8.4, 2.5, 2.0, -1.1, 1.1)).toBeCloseTo(2.25, 6);
    expect(footingThicknessAt(0, 8.4, 2.5, 2.0, -1.1, 1.1)).toBeCloseTo(2.5, 6);
  });

  it('2柱テーパー底版は柱間断面と柱別押抜きを照査する', () => {
    const project = structuredClone(twoColumnFootingSampleProject);
    project.loadCases = [project.loadCases[0]];
    const [result] = runFullDesignCalculation(project.ground, project.pileSpecs, project.pileNodes, project.footing, project.loadCases);
    expect(result.footingCheck.interColumnChecks).toHaveLength(1);
    expect(result.footingCheck.interColumnChecks[0].pairLabel).toBe('X1-2');
    expect(result.footingCheck.interColumnChecks[0].clearSpan).toBeCloseTo(3.5, 3);
    expect(result.footingCheck.punchingChecks).toHaveLength(2);
    expect(result.footingCheck.notes.join(' ')).toContain('テーパー');
  });

  it('柱間配筋が不足すると底版総合判定をNGにする', () => {
    const project = structuredClone(twoColumnFootingSampleProject);
    project.footing.topRebarDiameterX = 10;
    project.footing.topRebarSpacingX = 1000;
    project.footing.bottomRebarDiameterX = 10;
    project.footing.bottomRebarSpacingX = 1000;
    project.loadCases = [project.loadCases[3]];
    const [result] = runFullDesignCalculation(project.ground, project.pileSpecs, project.pileNodes, project.footing, project.loadCases);
    expect(result.footingCheck.interColumnChecks.some((check) => !check.isFlexurePass)).toBe(true);
    expect(result.footingCheck.isPass).toBe(false);
  });

  it('既設死荷重は既設杭9本だけで負担する', () => {
    const project = structuredClone(mixedPileRetrofitSampleProject);
    project.loadCases = [project.loadCases[0]];
    const [result] = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );

    expect(result.constructionStage?.mode).toBe('existing_only');
    expect(result.pileReactions).toHaveLength(9);
    expect(result.pileReactions.every((reaction) => reaction.pileNodeId.startsWith('ex'))).toBe(true);
    expect(result.pileReactions.reduce((sum, reaction) => sum + reaction.axialForceP, 0)).toBeCloseTo(5553, 0);
    expect(result.constructionStage?.roleSummaries).toEqual([
      expect.objectContaining({ role: 'existing', pileCount: 9, totalAxialForce: 5553 }),
    ]);
  });

  it('補強後は既設死荷重を保持しながら差分荷重を全17本へ配分する', () => {
    const project = structuredClone(mixedPileRetrofitSampleProject);
    project.loadCases = project.loadCases.slice(0, 2);
    const [baseline, normal] = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );
    const existing = normal.pileReactions.filter((reaction) => reaction.pileNodeId.startsWith('ex'));
    const added = normal.pileReactions.filter((reaction) => reaction.pileNodeId.startsWith('add'));
    const totalAxial = normal.pileReactions.reduce((sum, reaction) => sum + reaction.axialForceP, 0);
    const baselineAxial = baseline.pileReactions.reduce((sum, reaction) => sum + reaction.axialForceP, 0);
    const addedIncrement = added.reduce((sum, reaction) => sum + reaction.axialForceP, 0);
    const existingIncrement = existing.reduce((sum, reaction) => sum + reaction.axialForceP, 0) - baselineAxial;

    expect(normal.constructionStage?.mode).toBe('post_retrofit');
    expect(normal.constructionStage?.baselineLoadCaseId).toBe('retrofit-existing-dead');
    expect(normal.constructionStage?.incrementalVerticalForce).toBe(4606);
    expect(normal.pileReactions).toHaveLength(17);
    expect(existing).toHaveLength(9);
    expect(added).toHaveLength(8);
    expect(totalAxial).toBeCloseTo(10159, 0);
    expect(existingIncrement + addedIncrement).toBeCloseTo(4606, 0);
    expect(existing.every((reaction) => reaction.axialForceP > baseline.pileReactions[0].axialForceP)).toBe(true);
    expect(added.every((reaction) => reaction.axialForceP > 0)).toBe(true);
    expect(existing[0].axialForceP).toBeCloseTo(853.2, 1);
    expect(added[0].axialForceP).toBeCloseTo(310.0, 1);
    expect(normal.springMatricesBySpec['spec-existing-steel-600'].kv).toBe(314099);
    expect(normal.springMatricesBySpec['spec-added-rc-1000'].kv).toBe(412334);
  });

  it('補強後ケースより前に既設死荷重ケースがなければ入力エラーにする', () => {
    const project = structuredClone(mixedPileRetrofitSampleProject);
    project.loadCases = [project.loadCases[1], project.loadCases[0]];

    expect(() => runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    )).toThrow('既設死荷重ケースを先に配置してください');
  });

  it('薄い底版・疎な配筋は底版照査をNGにする', () => {
    const project = structuredClone(defaultProject);
    project.footing.thickness = 0.5;
    project.footing.topRebarSpacingX = 1000;
    project.footing.bottomRebarSpacingX = 1000;
    project.footing.topRebarSpacingY = 1000;
    project.footing.bottomRebarSpacingY = 1000;
    const results = runFullDesignCalculation(
      project.ground,
      project.pileSpecs,
      project.pileNodes,
      project.footing,
      project.loadCases,
    );

    expect(results.some((result) => !result.footingCheck.isPass)).toBe(true);
  });

  it('参照計算例と同じ壁面摩擦角から受働土圧係数を算定する', () => {
    expect(calculatePassivePressureCoefficient(0)).toBeCloseTo(1, 6);
    expect(calculatePassivePressureCoefficient(30)).toBeCloseTo(3.505, 3);
  });

  it('層別pHUをpEpと単杭・群杭係数から算定する', () => {
    const layers = [
      { id: 'c1', name: '粘性土1', depthTop: 0, depthBottom: 5, thickness: 5, soilType: 'clay' as const, nValue: 2, unitWeight: 16.79, unitWeightSat: 16.79, cohesion: 30, internalFrictionAngle: 0, deLevel2: 1 },
      { id: 'c2', name: '粘性土2', depthTop: 5, depthBottom: 17, thickness: 12, soilType: 'clay' as const, nValue: 3.8, unitWeight: 16.79, unitWeightSat: 16.79, cohesion: 30, internalFrictionAngle: 0, deLevel2: 1 },
      { id: 's1', name: '砂質土', depthTop: 17, depthBottom: 23, thickness: 6, soilType: 'sand' as const, nValue: 20, unitWeight: 18.79, unitWeightSat: 18.79, cohesion: 0, internalFrictionAngle: 30, deLevel2: 1 },
    ];
    const properties = calculateLayerwiseSoilSpring({
      layers,
      waterLevel: 0,
      depth: 17,
      diameter: 1.2,
      referenceBeta: 0.149629,
      reductionLevel: 'l2',
      transversePileSpacing: 3,
      isLeadingRow: true,
    });

    expect(properties.passiveEarthPressure).toBeCloseTo(416.52, 0);
    expect(properties.alphaP * properties.etaP).toBeCloseTo(2.5, 6);
    expect(properties.ultimateStress).toBeCloseTo(1041.3, 0);
    expect(properties.linearKh).toBeCloseTo(69323, -1);
  });

  it('液状化DEと砂質地盤の後列係数をp-y剛性・pHUへ連動する', () => {
    const layer = { id: 's', name: '液状化砂層', depthTop: 0, depthBottom: 20, thickness: 20, soilType: 'sand' as const, nValue: 10, unitWeight: 18, unitWeightSat: 19, internalFrictionAngle: 30, deLevel2: 1 / 3 };
    const leading = calculateLayerwiseSoilSpring({ layers: [layer], waterLevel: 0, depth: 10, diameter: 1, referenceBeta: 0.2, reductionLevel: 'l2', transversePileSpacing: 2.5, isLeadingRow: true });
    const rear = calculateLayerwiseSoilSpring({ layers: [layer], waterLevel: 0, depth: 10, diameter: 1, referenceBeta: 0.2, reductionLevel: 'l2', transversePileSpacing: 2.5, isLeadingRow: false });

    expect(leading.reductionFactor).toBeCloseTo(1 / 3, 6);
    expect(leading.alphaP * leading.etaP).toBeCloseTo(2.5, 6);
    expect(rear.linearKh).toBeCloseTo(leading.linearKh, 6);
    expect(rear.ultimateStress).toBeCloseTo(leading.ultimateStress * 0.5, 6);
  });
});
