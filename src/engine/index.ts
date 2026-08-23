import { GroundCondition } from '../types/soil';
import { PileSpecification, PileNode, FootingDimension } from '../types/pile';
import { LoadCase } from '../types/load';
import {
  CalculationResult,
  ConstructionStageResult,
  MomentCurvatureCheckResult,
  PileCapacityCheckResult,
  PileDepthStressPoint,
  PileHeadJointCheckResult,
  SectionStressCheckResult,
} from '../types/calculation';
import { calculateLiquefaction } from './liquefaction';
import {
  calculateAllowableCapacity,
  calculateBearingCapacity,
  SeismicReductionLevel,
} from './bearingCapacity';
import { calculateSubgradeReactionAndSprings } from './subgradeReaction';
import { MatrixSolveResult, solvePileGroupDisplacement } from './matrixSolver';
import { calculatePileDepthProfile } from './pileStress';
import { checkPileSectionStress } from './sectionCheck';
import { checkPileHeadJoint } from './pileHeadCheck';
import { analyzeNonlinearPileSection } from './momentCurvature';
import { buildLoadDisplacementCurve } from './loadDisplacement';
import { checkFootingSlab } from './footingCheck';
import {
  canRunPileGroupIncrementalAnalysis,
  runPileGroupIncrementalAnalysis,
} from './incrementalNonlinear';
import { calculateBuoyancy } from './buoyancy';

function combineConstructionStageResults(
  baseline: MatrixSolveResult,
  incremental: MatrixSolveResult,
  pileNodes: PileNode[],
): MatrixSolveResult {
  const baselineByPile = new Map(baseline.reactions.map((reaction) => [reaction.pileNodeId, reaction]));
  const nodeById = new Map(pileNodes.map((node) => [node.id, node]));
  return {
    displacement: {
      deltaX: Number((baseline.displacement.deltaX + incremental.displacement.deltaX).toFixed(2)),
      deltaY: Number((baseline.displacement.deltaY + incremental.displacement.deltaY).toFixed(2)),
      alpha: Number((baseline.displacement.alpha + incremental.displacement.alpha).toFixed(6)),
    },
    reactions: incremental.reactions.map((reaction, index) => {
      const node = nodeById.get(reaction.pileNodeId);
      const initial = node?.constructionRole === 'added' ? undefined : baselineByPile.get(reaction.pileNodeId);
      return {
        ...reaction,
        index: index + 1,
        axialForceP: Number(((initial?.axialForceP ?? 0) + reaction.axialForceP).toFixed(1)),
        shearForceH: Number(((initial?.shearForceH ?? 0) + reaction.shearForceH).toFixed(1)),
        bendingMomentM: Number(((initial?.bendingMomentM ?? 0) + reaction.bendingMomentM).toFixed(1)),
        displacementDelta: Number(((initial?.displacementDelta ?? 0) + reaction.displacementDelta).toFixed(2)),
        rotationAngleRad: Number(((initial?.rotationAngleRad ?? 0) + reaction.rotationAngleRad).toFixed(6)),
      };
    }),
  };
}

function summarizeConstructionStage(
  loadCase: LoadCase,
  baselineLoadCase: LoadCase | undefined,
  pileNodes: PileNode[],
  reactions: CalculationResult['pileReactions'],
): ConstructionStageResult | undefined {
  if (!loadCase.constructionStage) return undefined;
  const nodeById = new Map(pileNodes.map((node) => [node.id, node]));
  const roles = loadCase.constructionStage === 'existing_only'
    ? (['existing'] as const)
    : (['existing', 'added'] as const);
  const roleSummaries = roles.map((role) => {
    const roleReactions = reactions.filter((reaction) =>
      (nodeById.get(reaction.pileNodeId)?.constructionRole ?? 'existing') === role,
    );
    return {
      role,
      pileCount: roleReactions.length,
      totalAxialForce: Number(roleReactions.reduce((sum, reaction) => sum + reaction.axialForceP, 0).toFixed(1)),
      totalHorizontalForce: Number(roleReactions.reduce((sum, reaction) => sum + reaction.shearForceH, 0).toFixed(1)),
      maxCompression: Number(Math.max(0, ...roleReactions.map((reaction) => reaction.axialForceP)).toFixed(1)),
      maxTension: Number(Math.min(0, ...roleReactions.map((reaction) => reaction.axialForceP)).toFixed(1)),
    };
  });
  return {
    mode: loadCase.constructionStage,
    baselineLoadCaseId: baselineLoadCase?.id,
    baselineLoadCaseName: baselineLoadCase?.name,
    incrementalVerticalForce: Number((loadCase.verticalForceV - (baselineLoadCase?.verticalForceV ?? 0)).toFixed(1)),
    incrementalHorizontalForce: Number((loadCase.horizontalForceH - (baselineLoadCase?.horizontalForceH ?? 0)).toFixed(1)),
    incrementalMoment: Number((loadCase.momentM - (baselineLoadCase?.momentM ?? 0)).toFixed(1)),
    roleSummaries,
    notes: loadCase.constructionStage === 'existing_only'
      ? ['既設死荷重は既設杭のみで負担する']
      : ['既設死荷重ケースとの差分を全杭で負担し、既設杭の反力・変位に既設死荷重分を加算する'],
  };
}

/**
 * 杭基礎設計 全体一括計算エンジン
 */
export function runFullDesignCalculation(
  ground: GroundCondition,
  pileSpecs: { [id: string]: PileSpecification },
  pileNodes: PileNode[],
  footing: FootingDimension,
  loadCases: LoadCase[]
): CalculationResult[] {
  if (Object.keys(pileSpecs).length === 0) {
    throw new Error('杭仕様を少なくとも 1 件入力してください');
  }
  const pileNodeById = new Map(pileNodes.map((node) => [node.id, node]));
  const loadCaseById = new Map(loadCases.map((loadCase) => [loadCase.id, loadCase]));
  for (const node of pileNodes) {
    if (!node.isOmitted && !pileSpecs[node.pileSpecId]) {
      throw new Error(`杭節点 ${node.id} に設定された杭仕様 ${node.pileSpecId} が見つかりません`);
    }
  }

  // 1. 各杭仕様の支持力計算
  const defaultSpecId = Object.keys(pileSpecs)[0];

  // 2. 各荷重ケースに対する安定計算・断面計算
  const results: CalculationResult[] = [];
  const effectiveLayersByLoadCase: Record<string, typeof ground.layers> = {};
  const springsByLoadCase: Record<string, Record<string, ReturnType<typeof calculateSubgradeReactionAndSprings>>> = {};
  const constructionBaselineById = new Map<string, { loadCase: LoadCase; analysisLoadCase: LoadCase; solve: MatrixSolveResult }>();
  const analysisLoadCaseById = new Map<string, LoadCase>();

  for (const loadCase of loadCases) {
    const buoyancy = calculateBuoyancy(footing, loadCase, ground.groundWaterLevel);
    const analysisLoadCase: LoadCase = {
      ...loadCase,
      verticalForceV: buoyancy.designVerticalForce,
      includeFootingWeight: false,
      buoyancyMode: 'ignore',
    };
    analysisLoadCaseById.set(loadCase.id, analysisLoadCase);
    const seismicReduction: SeismicReductionLevel = loadCase.type === 'seismic_l1'
      ? 'l1'
      : loadCase.type === 'seismic_l2_t1' || loadCase.type === 'seismic_l2_t2'
        ? 'l2'
        : 'none';
    const liquefactionL2Intensity = loadCase.type === 'seismic_l2_t2'
      ? ground.seismicIntensityL2Type2
      : ground.seismicIntensityL2Type1;

    // 地盤の液状化判定更新
    const liqResults = calculateLiquefaction(
      ground.layers,
      ground.groundWaterLevel,
      ground.seismicIntensityL1,
      liquefactionL2Intensity
    );

    // 液状化低減を反映した土層リスト作成
    const effectiveLayers = ground.layers.map((layer) => {
      const lr = liqResults.find((r) => r.layerId === layer.id);
      return {
        ...layer,
        deLevel1: lr?.deLevel1 ?? 1.0,
        deLevel2: lr?.deLevel2 ?? 1.0,
      };
    });
    effectiveLayersByLoadCase[loadCase.id] = effectiveLayers;

    // 杭仕様ごとに支持力・バネを算定する。
    const bearingBySpec: Record<string, ReturnType<typeof calculateBearingCapacity>> = {};
    for (const specId in pileSpecs) {
      bearingBySpec[specId] = calculateBearingCapacity(
        pileSpecs[specId],
        effectiveLayers,
        footing,
        seismicReduction
      );
    }
    // 各杭仕様のバネマトリックス算定
    const springsMap: Record<string, ReturnType<typeof calculateSubgradeReactionAndSprings>> = {};
    for (const specId in pileSpecs) {
      springsMap[specId] = calculateSubgradeReactionAndSprings(
        pileSpecs[specId],
        effectiveLayers,
        footing,
        'rigid',
        seismicReduction,
        bearingBySpec[specId].kv
      );
    }
    springsByLoadCase[loadCase.id] = springsMap;

    // 杭基礎全体の変位法連立方程式求解
    let baselineLoadCase: LoadCase | undefined;
    let solveRes: MatrixSolveResult;
    if (loadCase.constructionStage === 'existing_only') {
      const existingPiles = pileNodes.filter((node) =>
        !node.isOmitted && (node.constructionRole ?? 'existing') === 'existing',
      );
      if (existingPiles.length === 0) throw new Error('既設死荷重を負担する既設杭がありません');
      solveRes = solvePileGroupDisplacement(existingPiles, pileSpecs, springsMap, footing, analysisLoadCase);
      constructionBaselineById.set(loadCase.id, { loadCase, analysisLoadCase, solve: solveRes });
    } else if (loadCase.constructionStage === 'post_retrofit') {
      const baseline = loadCase.baselineLoadCaseId
        ? constructionBaselineById.get(loadCase.baselineLoadCaseId)
        : undefined;
      if (!baseline) throw new Error(`補強後ケース ${loadCase.name} の既設死荷重ケースを先に配置してください`);
      baselineLoadCase = baseline.loadCase;
      const incrementalLoad: LoadCase = {
        ...loadCase,
        id: `${loadCase.id}-increment`,
        name: `${loadCase.name} 増分`,
        verticalForceV: analysisLoadCase.verticalForceV - baseline.analysisLoadCase.verticalForceV,
        horizontalForceH: loadCase.horizontalForceH - baseline.loadCase.horizontalForceH,
        momentM: loadCase.momentM - baseline.loadCase.momentM,
        includeFootingWeight: false,
        constructionStage: undefined,
        baselineLoadCaseId: undefined,
      };
      const incremental = solvePileGroupDisplacement(
        pileNodes,
        pileSpecs,
        springsMap,
        footing,
        incrementalLoad,
      );
      solveRes = combineConstructionStageResults(baseline.solve, incremental, pileNodes);
    } else {
      solveRes = solvePileGroupDisplacement(pileNodes, pileSpecs, springsMap, footing, analysisLoadCase);
    }
    const constructionStage = summarizeConstructionStage(
      loadCase,
      baselineLoadCase,
      pileNodes,
      solveRes.reactions,
    );

    // 各杭の深度別プロファイル・断面照査・杭頭照査
    const pileProfiles: Record<string, PileDepthStressPoint[]> = {};
    const sectionChecks: SectionStressCheckResult[] = [];
    const jointChecks: PileHeadJointCheckResult[] = [];

    let maxDisplacement = Math.abs(solveRes.displacement.deltaX);
    let maxCompression = 0;
    let maxTension = 0;

    for (const reaction of solveRes.reactions) {
      const node = pileNodeById.get(reaction.pileNodeId);
      if (!node) {
        throw new Error(`杭節点 ${reaction.pileNodeId} が見つかりません`);
      }
      const spec = pileSpecs[node.pileSpecId];
      const spring = springsMap[node.pileSpecId];

      // 深度別プロファイル (Changの解)
      const { profile, maxMoment, maxMomentDepth, maxShear } = calculatePileDepthProfile(
        spec,
        reaction,
        spring.beta,
        spring.kh,
        footing,
        50
      );

      pileProfiles[node.id] = profile;

      // 断面応力度照査
      const secCheck = checkPileSectionStress(
        spec,
        loadCase,
        node.id,
        maxMoment,
        maxMomentDepth,
        reaction.axialForceP,
        maxShear
      );
      sectionChecks.push(secCheck);

      // 杭頭結合部照査
      const jCheck = checkPileHeadJoint(
        spec,
        footing,
        loadCase,
        node.id,
        reaction.axialForceP,
        reaction.shearForceH,
        reaction.bendingMomentM,
        node,
      );
      jointChecks.push(jCheck);

      // 極値記録
      maxDisplacement = Math.max(maxDisplacement, Math.abs(reaction.displacementDelta));
      if (reaction.axialForceP > maxCompression) maxCompression = reaction.axialForceP;
      if (reaction.axialForceP < maxTension) maxTension = reaction.axialForceP;
    }

    // 杭仕様と荷重ケースごとの支持力限界照査
    const pileCapacityChecks: PileCapacityCheckResult[] = solveRes.reactions.map((reaction) => {
      const node = pileNodeById.get(reaction.pileNodeId);
      if (!node) {
        throw new Error(`杭節点 ${reaction.pileNodeId} の仕様が見つかりません`);
      }
      const capacity = bearingBySpec[node.pileSpecId];
      if (!capacity) {
        throw new Error(`杭仕様 ${node.pileSpecId} の支持力が見つかりません`);
      }
      const allowable = calculateAllowableCapacity(
        capacity,
        loadCase.safetyFactorBearing,
        loadCase.safetyFactorPullout
      );
      return {
        pileNodeId: node.id,
        pileSpecId: node.pileSpecId,
        axialForceP: reaction.axialForceP,
        allowableBearing: allowable.bearing,
        allowablePullout: allowable.pullout,
        isBearingOk: reaction.axialForceP <= allowable.bearing,
        isPulloutOk: Math.max(0, -reaction.axialForceP) <= allowable.pullout,
      };
    });
    const governingCapacityCheck = pileCapacityChecks.reduce((governing, current) => {
      const governingUtilization = Math.max(
        Math.max(0, governing.axialForceP) / governing.allowableBearing,
        Math.max(0, -governing.axialForceP) / governing.allowablePullout
      );
      const currentUtilization = Math.max(
        Math.max(0, current.axialForceP) / current.allowableBearing,
        Math.max(0, -current.axialForceP) / current.allowablePullout
      );
      return currentUtilization > governingUtilization ? current : governing;
    });

    const isBearingOk = pileCapacityChecks.every((check) => check.isBearingOk);
    const isPulloutOk = pileCapacityChecks.every((check) => check.isPulloutOk);
    const isDispOk = maxDisplacement <= loadCase.allowableDisplacement;
    const isSectionAllOk = sectionChecks.every((c) => c.isPass);
    const isJointAllOk = jointChecks.every((c) => c.isPass);
    const footingCheck = checkFootingSlab(loadCase.id, footing, solveRes.reactions);

    const isStable = isBearingOk && isPulloutOk && isDispOk && isSectionAllOk && isJointAllOk && footingCheck.isPass;

    results.push({
      loadCaseId: loadCase.id,
      loadCaseName: loadCase.name,
      loadCaseType: loadCase.type,
      springMatrix: springsMap[defaultSpecId],
      springMatricesBySpec: springsMap,
      footingDisplacement: solveRes.displacement,
      pileReactions: solveRes.reactions,
      pileDepthProfiles: pileProfiles,
      bearingCapacity: bearingBySpec[defaultSpecId],
      bearingCapacitiesBySpec: bearingBySpec,
      sectionChecks,
      jointChecks,
      momentCurvatureChecks: [],
      footingCheck,
      buoyancy,
      constructionStage,
      pileCapacityChecks,
      allowableBearingKn: governingCapacityCheck.allowableBearing,
      allowablePulloutKn: governingCapacityCheck.allowablePullout,
      allowableDisplacementMm: loadCase.allowableDisplacement,
      maxDisplacementMm: maxDisplacement,
      maxAxialCompressionKn: maxCompression,
      maxAxialTensionKn: maxTension,
      isStable,
    });
  }

  // 対応する鉛直杭は深度方向の非線形Winkler増分解析を行う。
  // その他の杭種・斜杭は、既存の杭単体M-φ割線反復へフォールバックする。
  const normalResult = results.find((result) => result.loadCaseType === 'normal');
  const normalAxialByPile = new Map(
    normalResult?.pileReactions.map((reaction) => [reaction.pileNodeId, reaction.axialForceP]) ?? [],
  );

  for (const result of results) {
    if (result.loadCaseType !== 'seismic_l2_t1' && result.loadCaseType !== 'seismic_l2_t2') continue;
    const loadCase = analysisLoadCaseById.get(result.loadCaseId) ?? loadCaseById.get(result.loadCaseId);
    if (!loadCase) continue;
    const springsMap = springsByLoadCase[result.loadCaseId];
    const effectiveLayers = effectiveLayersByLoadCase[result.loadCaseId];

    if (canRunPileGroupIncrementalAnalysis(pileNodes, pileSpecs)) {
      const incremental = runPileGroupIncrementalAnalysis(
        ground,
        effectiveLayers,
        pileSpecs,
        pileNodes,
        footing,
        loadCase,
        springsMap,
      );
      result.pileReactions = incremental.designReactions;
      result.footingDisplacement = incremental.designDisplacement;
      result.pileDepthProfiles = incremental.designProfiles;
      result.momentCurvatureChecks = incremental.checks;
      result.loadDisplacementCurve = incremental.curve;
      result.maxDisplacementMm = incremental.curve.designDisplacement;
      result.sectionChecks = incremental.designReactions.map((reaction) => {
        const node = pileNodeById.get(reaction.pileNodeId)!;
        const profile = incremental.designProfiles[node.id];
        const maxMomentPoint = profile.reduce((current, point) =>
          Math.abs(point.momentM) > Math.abs(current.momentM) ? point : current,
        );
        const maxShearPoint = profile.reduce((current, point) =>
          Math.abs(point.shearForceS) > Math.abs(current.shearForceS) ? point : current,
        );
        return checkPileSectionStress(
          pileSpecs[node.pileSpecId],
          loadCase,
          node.id,
          maxMomentPoint.momentM,
          maxMomentPoint.depthZ,
          reaction.axialForceP,
          maxShearPoint.shearForceS,
        );
      });
      result.jointChecks = incremental.designReactions.map((reaction) => {
        const node = pileNodeById.get(reaction.pileNodeId)!;
        return checkPileHeadJoint(
          pileSpecs[node.pileSpecId],
          footing,
          loadCase,
          node.id,
          reaction.axialForceP,
          reaction.shearForceH,
          reaction.bendingMomentM,
          node,
        );
      });
      result.pileCapacityChecks = result.pileCapacityChecks.map((check) => {
        const reaction = incremental.designReactions.find((item) => item.pileNodeId === check.pileNodeId)!;
        return {
          ...check,
          axialForceP: reaction.axialForceP,
          isBearingOk: reaction.axialForceP <= check.allowableBearing,
          isPulloutOk: Math.max(0, -reaction.axialForceP) <= check.allowablePullout,
        };
      });
      result.footingCheck = checkFootingSlab(loadCase.id, footing, incremental.designReactions);
      result.maxAxialCompressionKn = Math.max(0, ...incremental.designReactions.map((reaction) => reaction.axialForceP));
      result.maxAxialTensionKn = Math.min(0, ...incremental.designReactions.map((reaction) => reaction.axialForceP));
    } else {

      const nonlinearChecks: MomentCurvatureCheckResult[] = [];
      const updatedSectionChecks: SectionStressCheckResult[] = [];
      const updatedProfiles: Record<string, PileDepthStressPoint[]> = { ...result.pileDepthProfiles };

      for (const reaction of result.pileReactions) {
        const node = pileNodeById.get(reaction.pileNodeId);
        if (!node) continue;
        const spec = pileSpecs[node.pileSpecId];
        const hasNormalAxialForce = normalAxialByPile.has(node.id);
        const axialForceForCurve = normalAxialByPile.get(node.id) ?? reaction.axialForceP;
        const nonlinear = analyzeNonlinearPileSection(
          spec,
          reaction,
          springsMap[node.pileSpecId].kh,
          footing,
          axialForceForCurve,
        );
        if (!hasNormalAxialForce) {
          nonlinear.check.notes.push('常時荷重ケースがないため、当該L2ケースの軸力でM-φ骨格を作成');
        }
        nonlinearChecks.push(nonlinear.check);
        updatedProfiles[node.id] = nonlinear.profile;
        updatedSectionChecks.push(checkPileSectionStress(
          spec,
          loadCase,
          node.id,
          nonlinear.maxMoment,
          nonlinear.maxMomentDepth,
          reaction.axialForceP,
          nonlinear.maxShear,
        ));
      }

      result.momentCurvatureChecks = nonlinearChecks;
      result.loadDisplacementCurve = buildLoadDisplacementCurve(
        nonlinearChecks,
        loadCase.horizontalForceH,
        loadCase.momentM,
        result.maxDisplacementMm,
      );
      result.maxDisplacementMm = result.loadDisplacementCurve.designDisplacement;
      result.pileDepthProfiles = updatedProfiles;
      result.sectionChecks = updatedSectionChecks;
    }
    const isCapacityOk = result.pileCapacityChecks.every((check) => check.isBearingOk && check.isPulloutOk);
    const isDisplacementOk = result.maxDisplacementMm <= result.allowableDisplacementMm;
    const isSectionOk = result.sectionChecks.every((check) => check.isPass);
    const isJointOk = result.jointChecks.every((check) => check.isPass);
    const isMomentCurvatureOk = result.momentCurvatureChecks.every(
      (check) => check.isWithinUltimate && check.converged,
    );
    const isYieldUltimateOk = result.loadDisplacementCurve.yieldCheck.isWithinUltimateAtDesignLoad;
    result.isStable = isCapacityOk && isDisplacementOk && isSectionOk && isJointOk &&
      isMomentCurvatureOk && isYieldUltimateOk && result.footingCheck.isPass;
  }

  return results;
}
