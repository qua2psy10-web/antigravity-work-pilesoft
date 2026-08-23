import { GroundCondition } from '../types/soil';
import { PileSpecification, PileNode, FootingDimension } from '../types/pile';
import { LoadCase, DesignProject } from '../types/load';

export interface ProjectData {
  project: DesignProject;
  ground: GroundCondition;
  pileSpecs: { [id: string]: PileSpecification };
  pileNodes: PileNode[];
  footing: FootingDimension;
  loadCases: LoadCase[];
}

/**
 * 道路橋示方書 標準橋脚 場所打ち杭基礎 (2列×3行 計6本)
 */
export const defaultProject: ProjectData = {
  project: {
    id: 'sample_pier_01',
    title: '標準道路橋 橋脚杭基礎設計計算例',
    bridgeName: '国道〇〇号 跨線橋 P2橋脚',
    location: '東京都',
    author: '構造設計部',
    date: '2026-08-15',
    notes: '道路橋示方書・同解説 IV下部構造編 / V耐震設計編 準拠',
    standard: 'H24_DOUJI',
  },
  ground: {
    groundWaterLevel: 2.0,
    seismicIntensityL1: 0.20,
    seismicIntensityL2Type1: 0.80,
    seismicIntensityL2Type2: 1.60,
    groundType: 'II',
    characteristicPeriodTg: 0.45,
    layers: [
      {
        id: 'layer-1',
        name: '盛土・表土 (B)',
        depthTop: 0.0,
        depthBottom: 2.0,
        thickness: 2.0,
        soilType: 'sand',
        nValue: 4,
        unitWeight: 17.0,
        unitWeightSat: 18.0,
        internalFrictionAngle: 25,
        isLiquefiable: false,
      },
      {
        id: 'layer-2',
        name: '沖積粘土層 (Ac)',
        depthTop: 2.0,
        depthBottom: 8.0,
        thickness: 6.0,
        soilType: 'clay',
        nValue: 2,
        unitWeight: 15.5,
        unitWeightSat: 16.0,
        cohesion: 20,
        isLiquefiable: false,
      },
      {
        id: 'layer-3',
        name: '沖積砂層 (As: 液状化検討層)',
        depthTop: 8.0,
        depthBottom: 15.0,
        thickness: 7.0,
        soilType: 'sand',
        nValue: 12,
        unitWeight: 18.0,
        unitWeightSat: 19.0,
        internalFrictionAngle: 30,
        fc: 15.0,
        d50: 0.25,
        plasticityIndex: 8.0,
        isLiquefiable: true,
      },
      {
        id: 'layer-4',
        name: '洪積砂礫層 (Dg: 支持層)',
        depthTop: 15.0,
        depthBottom: 30.0,
        thickness: 15.0,
        soilType: 'gravel',
        nValue: 45,
        unitWeight: 20.0,
        unitWeightSat: 21.0,
        internalFrictionAngle: 40,
        isLiquefiable: false,
      },
    ],
  },
  pileSpecs: {
    'spec-rc-1200': {
      id: 'spec-rc-1200',
      pileType: 'cast_in_place_rc',
      method: 'cast_in_place',
      bearingType: 'end_bearing',
      diameter: 1.2,
      length: 18.0,
      modulusE: 2.5e7, // 25,000 N/mm² = 2.5e7 kN/m²
      momentOfInertiaI: (Math.PI * Math.pow(1.2, 4)) / 64, // 0.1018 m⁴
      crossSectionAreaA: (Math.PI * Math.pow(1.2, 2)) / 4, // 1.131 m²
      concreteStrengthFck: 24,
      rebarType: 'SD345',
      rebarDiameter: 29,
      rebarCount: 24,
      rebarCover: 120,
      stirrupDiameter: 16,
      stirrupPitch: 150,
      allowableCompressiveStress: 8.0,
      allowableTensileStress: 180.0,
      allowableShearStress: 0.36,
      pileHeadJoint: {
        method: 'B',
        embedmentLength: 100,
        verticalEffectiveDepth: 1500,
        pulloutEffectiveDepth: 100,
        horizontalEffectiveDepth: 600,
        virtualSectionDiameter: 1400,
        rebarLayers: [{
          id: 'J1', type: 'anchor', diameter: 25, count: 24, cover: 250,
          allowableTensileStress: 200, bondStress: 1.6, availableAnchorageLength: 1500,
        }],
      },
    },
  },
  footing: {
    lengthX: 7.0,
    lengthY: 9.5,
    thickness: 2.0,
    depthGL: 1.5, // 杭頭天端 GL-1.5m
    embedmentDepth: 1.5,
    concreteStrengthFck: 24,
    unitWeightConcrete: 24.5,
    unitWeightWater: 9.8,
    columnLengthX: 2.0,
    columnLengthY: 2.5,
    rebarYieldStrength: 295,
    topRebarDiameterX: 22,
    topRebarSpacingX: 125,
    bottomRebarDiameterX: 32,
    bottomRebarSpacingX: 125,
    topRebarDiameterY: 32,
    topRebarSpacingY: 125,
    bottomRebarDiameterY: 25,
    bottomRebarSpacingY: 125,
    topRebarCover: 110,
    bottomRebarCover: 150,
    shearRebarDiameter: 16,
    shearRebarSpacing: 250,
    shearRebarLegs: 2,
  },
  pileNodes: [
    // 行1 (Y = -2.5m)
    { id: 'p1', rowIndex: 0, colIndex: 0, x: -1.8, y: -2.5, inclinationAngle: 0, pileSpecId: 'spec-rc-1200' },
    { id: 'p2', rowIndex: 0, colIndex: 1, x: 1.8, y: -2.5, inclinationAngle: 0, pileSpecId: 'spec-rc-1200' },
    // 行2 (Y = 0.0m)
    { id: 'p3', rowIndex: 1, colIndex: 0, x: -1.8, y: 0.0, inclinationAngle: 0, pileSpecId: 'spec-rc-1200' },
    { id: 'p4', rowIndex: 1, colIndex: 1, x: 1.8, y: 0.0, inclinationAngle: 0, pileSpecId: 'spec-rc-1200' },
    // 行3 (Y = +2.5m)
    { id: 'p5', rowIndex: 2, colIndex: 0, x: -1.8, y: 2.5, inclinationAngle: 0, pileSpecId: 'spec-rc-1200' },
    { id: 'p6', rowIndex: 2, colIndex: 1, x: 1.8, y: 2.5, inclinationAngle: 0, pileSpecId: 'spec-rc-1200' },
  ],
  loadCases: [
    {
      id: 'lc-normal',
      name: '常時 (死荷重+活荷重)',
      type: 'normal',
      verticalForceV: 8500, // kN
      horizontalForceH: 450, // kN
      momentM: 1200,         // kN·m
      allowableStressFactor: 1.0,
      safetyFactorBearing: 3.0,
      safetyFactorPullout: 6.0,
      allowableDisplacement: 15.0, // mm
    },
    {
      id: 'lc-wind',
      name: '暴風時 (常時+風荷重)',
      type: 'wind',
      verticalForceV: 8200,
      horizontalForceH: 850,
      momentM: 3200,
      allowableStressFactor: 1.25,
      safetyFactorBearing: 2.5,
      safetyFactorPullout: 4.0,
      allowableDisplacement: 25.0,
    },
    {
      id: 'lc-seismic-l1',
      name: '地震時 レベル1 (L1地震動)',
      type: 'seismic_l1',
      verticalForceV: 8000,
      horizontalForceH: 1800,
      momentM: 8500,
      allowableStressFactor: 1.50,
      safetyFactorBearing: 2.0,
      safetyFactorPullout: 3.0,
      allowableDisplacement: 30.0, // mm (0.025D = 30mm)
    },
    {
      id: 'lc-seismic-l2',
      name: '地震時 レベル2 (Type I極限)',
      type: 'seismic_l2_t1',
      verticalForceV: 7800,
      horizontalForceH: 3400,
      momentM: 16500,
      allowableStressFactor: 2.0,
      safetyFactorBearing: 1.0,
      safetyFactorPullout: 1.5,
      allowableDisplacement: 50.0,
    },
    {
      id: 'lc-buoyancy',
      name: '浮力考慮比較 (ケース水位)',
      type: 'custom',
      verticalForceV: 7800,
      horizontalForceH: 0,
      momentM: 0,
      allowableStressFactor: 1.0,
      safetyFactorBearing: 3.0,
      safetyFactorPullout: 6.0,
      allowableDisplacement: 15.0,
      buoyancyMode: 'consider',
      waterLevelGL: 0.5,
    },
  ],
};

/**
 * kiso-Kui_9を参考にした板厚区分付き鋼管杭基礎サンプル (3列×3行)
 */
export const steelPileSampleProject: ProjectData = {
  ...defaultProject,
  project: {
    ...defaultProject.project,
    id: 'sample_steel_02',
    title: '鋼管杭基礎設計例 (φ1000mm 板厚区分)',
    bridgeName: '臨海大橋 A1橋台杭基礎',
  },
  pileSpecs: {
    'spec-steel-800': {
      id: 'spec-steel-800',
      pileType: 'steel_pipe',
      method: 'inner_excavation',
      bearingType: 'end_bearing',
      diameter: 1.0,
      length: 36.9,
      wallThickness: 17.0,
      corrosionAllowance: 1.0,
      modulusE: 2.0e8, // 200,000 N/mm² = 2.0e8 kN/m²
      momentOfInertiaI: Math.PI * (0.998 ** 4 - 0.966 ** 4) / 64,
      crossSectionAreaA: Math.PI * (0.998 ** 2 - 0.966 ** 2) / 4,
      allowableCompressiveStress: 140.0,
      allowableTensileStress: 140.0,
      allowableShearStress: 80.0,
      steelYieldStrength: 315.0,
      sectionSegments: [
        { id: 'S1', depthTop: 0, depthBottom: 8.9, wallThickness: 17, corrosionAllowance: 1, steelYieldStrength: 315 },
        { id: 'S2', depthTop: 8.9, depthBottom: 36.9, wallThickness: 12, corrosionAllowance: 1, steelYieldStrength: 235 },
      ],
    },
  },
  pileNodes: [
    { id: 'sp1', rowIndex: 0, colIndex: 0, x: -2.0, y: -2.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp2', rowIndex: 0, colIndex: 1, x: 0.0, y: -2.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp3', rowIndex: 0, colIndex: 2, x: 2.0, y: -2.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp4', rowIndex: 1, colIndex: 0, x: -2.0, y: 0.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp5', rowIndex: 1, colIndex: 1, x: 0.0, y: 0.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp6', rowIndex: 1, colIndex: 2, x: 2.0, y: 0.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp7', rowIndex: 2, colIndex: 0, x: -2.0, y: 2.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp8', rowIndex: 2, colIndex: 1, x: 0.0, y: 2.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
    { id: 'sp9', rowIndex: 2, colIndex: 2, x: 2.0, y: 2.0, inclinationAngle: 0, pileSpecId: 'spec-steel-800' },
  ],
};

/**
 * kiso-Kui_6を参考にしたPHC B種杭サンプル。
 * 杭頭1.5mは中詰め区間、以深は一般PHC断面としてM-φ骨格を切り替える。
 */
export const phcPileSampleProject: ProjectData = {
  ...defaultProject,
  project: {
    ...defaultProject.project,
    id: 'sample_phc_03',
    title: 'PHC杭基礎設計例 (B種 φ600mm)',
    bridgeName: 'PHC杭・プレボーリング工法 計算例',
  },
  pileSpecs: {
    'spec-phc-600': {
      id: 'spec-phc-600',
      pileType: 'phc',
      method: 'pre_boring',
      bearingType: 'end_bearing',
      diameter: 0.6,
      length: 14.9,
      phcClass: 'B',
      phcWallThickness: 90,
      wallThickness: 90,
      modulusE: 4.2315e7,
      momentOfInertiaI: Math.PI * (0.6 ** 4 - 0.42 ** 4) / 64,
      crossSectionAreaA: Math.PI * (0.6 ** 2 - 0.42 ** 2) / 4,
      concreteStrengthFck: 80,
      effectivePrestress: 8,
      pcSteelArea: 16.54,
      pcSteelRadius: 260,
      pcSteelYieldStrength: 1250,
      pcSteelUltimateStrength: 1400,
      pcSteelModulusE: 200000,
      infillConcreteLength: 1.5,
      allowableCompressiveStress: 27,
      allowableTensileStress: 5,
      allowableShearStress: 1.7,
      sectionSegments: [
        { id: 'P1', depthTop: 0, depthBottom: 1.5, wallThickness: 90, pcSteelArea: 16.54, pcSteelRadius: 260, concreteInfilled: true },
        { id: 'P2', depthTop: 1.5, depthBottom: 14.9, wallThickness: 90, pcSteelArea: 16.54, pcSteelRadius: 260, concreteInfilled: false },
      ],
    },
  },
  pileNodes: defaultProject.pileNodes.map((node) => ({
    ...node,
    id: node.id.replace('p', 'phc'),
    pileSpecId: 'spec-phc-600',
  })),
  loadCases: [
    { ...defaultProject.loadCases[0], id: 'phc-normal', name: '常時 (死荷重)', verticalForceV: 2673.6, horizontalForceH: 0, momentM: 0 },
    { ...defaultProject.loadCases[1], id: 'phc-wind', verticalForceV: 2673.6, horizontalForceH: 300, momentM: 600 },
    { ...defaultProject.loadCases[2], id: 'phc-l1', verticalForceV: 2673.6, horizontalForceH: 600, momentM: 1200 },
    { ...defaultProject.loadCases[3], id: 'phc-l2', verticalForceV: 2673.6, horizontalForceH: 900, momentM: 1800 },
  ],
};

const scTransformedProperties = (diameter: number, steelThicknessMm: number, concreteThicknessMm: number, corrosionMm = 1, modulusRatio = 6) => {
  const effectiveOuter = diameter - 2 * corrosionMm / 1000;
  const steelInner = diameter - 2 * steelThicknessMm / 1000;
  const concreteInner = diameter - 2 * concreteThicknessMm / 1000;
  const steelArea = Math.PI * (effectiveOuter ** 2 - steelInner ** 2) / 4;
  const concreteArea = Math.PI * (steelInner ** 2 - concreteInner ** 2) / 4;
  const steelInertia = Math.PI * (effectiveOuter ** 4 - steelInner ** 4) / 64;
  const concreteInertia = Math.PI * (steelInner ** 4 - concreteInner ** 4) / 64;
  return {
    crossSectionAreaA: concreteArea + modulusRatio * steelArea,
    momentOfInertiaI: concreteInertia + modulusRatio * steelInertia,
  };
};

/** kiso-Kui_11のφ700 SC杭・2断面区分を再現するサンプル。 */
export const scPileSampleProject: ProjectData = {
  ...defaultProject,
  project: {
    ...defaultProject.project,
    id: 'sample_sc_04',
    title: 'SC杭基礎設計例 (φ700mm・2断面区分)',
    bridgeName: 'SC杭・プレボーリング工法 計算例',
  },
  pileSpecs: {
    'spec-sc-700': {
      id: 'spec-sc-700', pileType: 'sc', method: 'pre_boring', bearingType: 'end_bearing',
      diameter: 0.7, length: 30.9, wallThickness: 14, corrosionAllowance: 1,
      scConcreteWallThickness: 100, steelModulusRatio: 6, modulusE: 3.5e7,
      ...scTransformedProperties(0.7, 14, 100),
      concreteStrengthFck: 80, steelYieldStrength: 315,
      allowableCompressiveStress: 27, allowableSteelStress: 185,
      allowableShearStress: 1.7, allowableSteelShearStress: 105,
      sectionSegments: [
        { id: 'SC1', sectionPileType: 'sc', depthTop: 0, depthBottom: 10, wallThickness: 14, concreteWallThickness: 100, corrosionAllowance: 1, steelYieldStrength: 315, modulusE: 3.5e7 },
        { id: 'SC2', sectionPileType: 'sc', depthTop: 10, depthBottom: 30.9, wallThickness: 12, concreteWallThickness: 100, corrosionAllowance: 1, steelYieldStrength: 235, modulusE: 3.5e7 },
      ],
    },
  },
  pileNodes: defaultProject.pileNodes.map((node) => ({ ...node, id: node.id.replace('p', 'sc'), pileSpecId: 'spec-sc-700' })),
  loadCases: [
    { ...defaultProject.loadCases[0], id: 'sc-normal', name: '常時 (死荷重)', verticalForceV: 3894.6, horizontalForceH: 0, momentM: 0 },
    { ...defaultProject.loadCases[1], id: 'sc-wind', verticalForceV: 3894.6, horizontalForceH: 360, momentM: 700 },
    { ...defaultProject.loadCases[2], id: 'sc-l1', verticalForceV: 3894.6, horizontalForceH: 700, momentM: 1400 },
    { ...defaultProject.loadCases[3], id: 'sc-l2', verticalForceV: 3894.6, horizontalForceH: 1100, momentM: 2200 },
  ],
};

/** kiso-Kui_10のSC上杭＋PHC下杭を深度で切り替える複合杭サンプル。 */
export const scPhcSampleProject: ProjectData = {
  ...defaultProject,
  project: {
    ...defaultProject.project,
    id: 'sample_sc_phc_05',
    title: 'SC＋PHC複合杭基礎設計例 (φ600mm)',
    bridgeName: 'SC上杭・PHC下杭 プレボーリング工法 計算例',
  },
  pileSpecs: {
    'spec-sc-phc-600': {
      id: 'spec-sc-phc-600', pileType: 'sc_phc', method: 'pre_boring', bearingType: 'end_bearing',
      diameter: 0.6, length: 14.9, wallThickness: 20, corrosionAllowance: 1,
      scConcreteWallThickness: 90, steelModulusRatio: 6, modulusE: 3.5e7,
      ...scTransformedProperties(0.6, 20, 90),
      concreteStrengthFck: 80, steelYieldStrength: 235,
      phcClass: 'B', phcWallThickness: 90, effectivePrestress: 8,
      pcSteelArea: 14.08, pcSteelRadius: 260, pcSteelYieldStrength: 1250,
      pcSteelUltimateStrength: 1400, pcSteelModulusE: 200000,
      allowableCompressiveStress: 27, allowableSteelStress: 140,
      allowableTensileStress: 5, allowableShearStress: 1.7,
      sectionSegments: [
        { id: 'SC1', sectionPileType: 'sc', depthTop: 0, depthBottom: 5, wallThickness: 20, concreteWallThickness: 90, corrosionAllowance: 1, steelYieldStrength: 235, modulusE: 3.5e7 },
        { id: 'PHC-B', sectionPileType: 'phc', depthTop: 5, depthBottom: 10, wallThickness: 90, concreteWallThickness: 90, phcClass: 'B', effectivePrestress: 8, pcSteelArea: 14.08, pcSteelRadius: 260, pcSteelYieldStrength: 1250, pcSteelUltimateStrength: 1400, modulusE: 4e7 },
        { id: 'PHC-A', sectionPileType: 'phc', depthTop: 10, depthBottom: 14.9, wallThickness: 90, concreteWallThickness: 90, phcClass: 'A', effectivePrestress: 4, pcSteelArea: 6.93, pcSteelRadius: 260, pcSteelYieldStrength: 1250, pcSteelUltimateStrength: 1400, modulusE: 4e7 },
      ],
    },
  },
  pileNodes: defaultProject.pileNodes.map((node) => ({ ...node, id: node.id.replace('p', 'mix'), pileSpecId: 'spec-sc-phc-600' })),
  loadCases: [
    { ...defaultProject.loadCases[0], id: 'mix-normal', name: '常時 (死荷重)', verticalForceV: 2673.6, horizontalForceH: 0, momentM: 0 },
    { ...defaultProject.loadCases[1], id: 'mix-wind', verticalForceV: 2673.6, horizontalForceH: 300, momentM: 600 },
    { ...defaultProject.loadCases[2], id: 'mix-l1', verticalForceV: 2673.6, horizontalForceH: 600, momentM: 1200 },
    { ...defaultProject.loadCases[3], id: 'mix-l2', verticalForceV: 2673.6, horizontalForceH: 900, momentM: 1800 },
  ],
};

/** kiso-Kui_1の2柱・テーパー底版形状を参考にした底版詳細照査サンプル。 */
export const twoColumnFootingSampleProject: ProjectData = {
  ...defaultProject,
  project: {
    ...defaultProject.project,
    id: 'sample_two_column_footing_06',
    title: '2柱テーパー底版・柱間断面照査例',
    bridgeName: '2柱式橋脚 杭基礎底版計算例',
  },
  footing: {
    ...defaultProject.footing,
    lengthX: 11.4,
    lengthY: 8.4,
    thickness: 2.5,
    edgeThicknessX: 2.5,
    edgeThicknessY: 2.0,
    columnLengthX: 2.5,
    columnLengthY: 2.0,
    columnCountX: 2,
    columnCountY: 1,
    columnSpacingX: 6.0,
    columnSpacingY: 4.0,
  },
  pileNodes: [-4.5, -1.5, 1.5, 4.5].flatMap((x, colIndex) =>
    [-2, 0, 2].map((y, rowIndex) => ({
      id: `tf${colIndex * 3 + rowIndex + 1}`,
      rowIndex,
      colIndex,
      x,
      y,
      inclinationAngle: 0,
      pileSpecId: 'spec-rc-1200',
    })),
  ),
  loadCases: defaultProject.loadCases.map((loadCase) => ({
    ...loadCase,
    id: `tf-${loadCase.id}`,
    verticalForceV: loadCase.verticalForceV * 2,
    horizontalForceH: loadCase.horizontalForceH * 1.5,
    momentM: loadCase.momentM * 1.5,
  })),
};

/** kiso-Kui_5を参考にした既設鋼管杭9本＋増し場所打ち杭8本の施工段階解析例。 */
export const mixedPileRetrofitSampleProject: ProjectData = {
  ...defaultProject,
  project: {
    ...defaultProject.project,
    id: 'sample_mixed_retrofit_07',
    title: '既設杭＋増し杭 混合杭基礎施工段階解析例',
    bridgeName: '既設橋脚耐震補強 増し杭基礎計算例',
  },
  pileSpecs: {
    'spec-existing-steel-600': {
      id: 'spec-existing-steel-600', pileType: 'steel_pipe', method: 'driven_hammer', bearingType: 'end_bearing',
      diameter: 0.6, length: 15, wallThickness: 14, corrosionAllowance: 2,
      modulusE: 2e8,
      axialSpringKvOverride: 314099,
      momentOfInertiaI: Math.PI * (0.596 ** 4 - 0.572 ** 4) / 64,
      crossSectionAreaA: Math.PI * (0.596 ** 2 - 0.572 ** 2) / 4,
      allowableCompressiveStress: 140, allowableTensileStress: 140,
      allowableShearStress: 80, steelYieldStrength: 235,
      sectionSegments: [
        { id: 'EX-S1', depthTop: 0, depthBottom: 15, wallThickness: 14, corrosionAllowance: 2, steelYieldStrength: 235 },
      ],
      pileHeadJoint: {
        method: 'A', embedmentLength: 600, verticalEffectiveDepth: 1500,
        pulloutEffectiveDepth: 100, horizontalEffectiveDepth: 750,
      },
    },
    'spec-added-rc-1000': {
      id: 'spec-added-rc-1000', pileType: 'cast_in_place_rc', method: 'cast_in_place', bearingType: 'end_bearing',
      diameter: 1, length: 15, modulusE: 2.5e7,
      axialSpringKvOverride: 412334,
      momentOfInertiaI: Math.PI * 1 ** 4 / 64,
      crossSectionAreaA: Math.PI * 1 ** 2 / 4,
      concreteStrengthFck: 24, rebarType: 'SD295', rebarDiameter: 29, rebarCount: 20,
      rebarCover: 100, stirrupDiameter: 13, stirrupPitch: 150,
      allowableCompressiveStress: 8, allowableTensileStress: 180, allowableShearStress: 0.23,
      pileHeadJoint: {
        method: 'B', embedmentLength: 100, verticalEffectiveDepth: 1500,
        pulloutEffectiveDepth: 100, horizontalEffectiveDepth: 750,
        virtualSectionDiameter: 1200,
        rebarLayers: [{
          id: 'J1', type: 'anchor', diameter: 22, count: 16, cover: 250,
          allowableTensileStress: 180, bondStress: 1.6, availableAnchorageLength: 1500,
        }],
      },
    },
  },
  footing: {
    ...defaultProject.footing,
    lengthX: 9,
    lengthY: 9,
    thickness: 2,
  },
  pileNodes: [
    ...[-1.5, 0, 1.5].flatMap((x, colIndex) => [-1.5, 0, 1.5].map((y, rowIndex) => ({
      id: `ex${colIndex * 3 + rowIndex + 1}`, rowIndex, colIndex, x, y,
      inclinationAngle: 0, pileSpecId: 'spec-existing-steel-600', constructionRole: 'existing' as const,
    }))),
    ...[
      [-3, -3], [-3, 0], [-3, 3], [0, -3], [0, 3], [3, -3], [3, 0], [3, 3],
    ].map(([x, y], index) => ({
      id: `add${index + 1}`, rowIndex: index, colIndex: index, x, y,
      inclinationAngle: 0, pileSpecId: 'spec-added-rc-1000', constructionRole: 'added' as const,
    })),
  ],
  loadCases: [
    {
      id: 'retrofit-existing-dead', name: '既設死荷重時', type: 'normal',
      verticalForceV: 5553, horizontalForceH: 0, momentM: 0,
      allowableStressFactor: 1, safetyFactorBearing: 3, safetyFactorPullout: 6,
      allowableDisplacement: 15, constructionStage: 'existing_only', includeFootingWeight: false,
    },
    {
      id: 'retrofit-normal', name: '補強後 常時', type: 'normal',
      verticalForceV: 10159, horizontalForceH: 0, momentM: 0,
      allowableStressFactor: 1, safetyFactorBearing: 3, safetyFactorPullout: 6,
      allowableDisplacement: 15, constructionStage: 'post_retrofit',
      baselineLoadCaseId: 'retrofit-existing-dead', includeFootingWeight: false,
    },
    {
      id: 'retrofit-seismic-l1', name: '補強後 地震時L1', type: 'seismic_l1',
      verticalForceV: 8957, horizontalForceH: 2239.5, momentM: 11958.1,
      allowableStressFactor: 1.5, safetyFactorBearing: 2, safetyFactorPullout: 3,
      allowableDisplacement: 15, constructionStage: 'post_retrofit',
      baselineLoadCaseId: 'retrofit-existing-dead', includeFootingWeight: false,
    },
  ],
};
