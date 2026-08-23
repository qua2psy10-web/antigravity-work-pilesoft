import {
  MomentCurvatureCheckResult,
  MomentCurvaturePoint,
  MomentCurvatureState,
  PileDepthStressPoint,
  PileHeadReaction,
} from '../types/calculation';
import { FootingDimension, PileSpecification } from '../types/pile';
import { calculatePileDepthProfile } from './pileStress';
import { resolvePileSectionAtDepth, type ResolvedPileSection } from './pileSection';

export interface MomentCurvatureEnvelope {
  modelType: 'trilinear' | 'bilinear';
  initialEI: number;
  points: MomentCurvaturePoint[];
  sectionSegmentId?: string;
  sectionDepthTop?: number;
  sectionDepthBottom?: number;
  wallThickness?: number;
  notes: string[];
}

export interface NonlinearPileSectionResult {
  profile: PileDepthStressPoint[];
  maxMoment: number;
  maxMomentDepth: number;
  maxShear: number;
  check: MomentCurvatureCheckResult;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const round = (value: number, digits: number) =>
  Number(value.toFixed(digits));

const steelYieldFromRebarType = (rebarType?: string) => {
  if (rebarType === 'SD490') return 490;
  if (rebarType === 'SD390') return 390;
  return 345;
};

const makePoint = (
  label: MomentCurvaturePoint['label'],
  moment: number,
  curvature: number,
): MomentCurvaturePoint => ({
  label,
  moment: round(moment, 1),
  curvature: round(curvature, 7),
  secantEI: curvature > 0 ? round(moment / curvature, 0) : 0,
});

function buildRcEnvelope(spec: PileSpecification, axialForce: number): MomentCurvatureEnvelope {
  const D = spec.diameter;
  const A = spec.crossSectionAreaA;
  const I = spec.momentOfInertiaI;
  const initialEI = spec.modulusE * I;
  const fck = spec.concreteStrengthFck ?? 24;
  const fy = steelYieldFromRebarType(spec.rebarType);
  const rebarDiameter = (spec.rebarDiameter ?? 29) / 1000;
  const rebarCount = spec.rebarCount ?? Math.max(8, Math.round((0.01 * A) / (Math.PI * rebarDiameter ** 2 / 4)));
  const rebarArea = rebarCount * Math.PI * rebarDiameter ** 2 / 4;
  const cover = clamp((spec.rebarCover ?? D * 100) / 1000, 0.04, D * 0.3);
  const effectiveCoreDepth = Math.max(D * 0.35, D - 2 * cover);
  const Z = I / (D / 2);
  const compressionN = Math.max(0, axialForce);
  const axialStress = compressionN / A;
  const axialRatio = clamp(compressionN / (fck * 1000 * A), 0, 0.55);
  const reinforcementRatio = rebarArea / A;

  // H24計算例のC-Y-U骨格に合わせた断面略算。各点は断面・配筋・死荷重時軸力から生成する。
  const concreteTensileStrength = 0.23 * Math.pow(fck, 2 / 3); // N/mm²
  let crackingMoment = (concreteTensileStrength * 1000 + axialStress) * Z;
  const steelContribution = 0.5 * rebarArea * fy * 1000 * 0.8 * effectiveCoreDepth;
  const axialContribution = 0.2 * compressionN * D;
  let yieldMoment = steelContribution + axialContribution;
  yieldMoment = Math.max(yieldMoment, crackingMoment * 1.25);
  crackingMoment = Math.min(crackingMoment, yieldMoment * 0.8);

  const postCrackingRatio = clamp(0.18 + 1.2 * reinforcementRatio, 0.18, 0.32);
  const crackingCurvature = crackingMoment / initialEI;
  const yieldCurvature = crackingCurvature +
    (yieldMoment - crackingMoment) / (initialEI * postCrackingRatio);
  const ultimateMomentRatio = clamp(1.55 - 2.0 * axialRatio, 1.08, 1.55);
  const ultimateMoment = yieldMoment * ultimateMomentRatio;
  const ultimateCurvatureByStrain = 0.004 / (D * (0.1 + 0.5 * axialRatio));
  const ultimateCurvature = Math.max(yieldCurvature * 1.5, ultimateCurvatureByStrain);

  return {
    modelType: 'trilinear',
    initialEI,
    points: [
      makePoint('O', 0, 0),
      makePoint('C', crackingMoment, crackingCurvature),
      makePoint('Y', yieldMoment, yieldCurvature),
      makePoint('U', ultimateMoment, ultimateCurvature),
    ],
    notes: [
      'RC系杭はO-C-Y-Uのトリリニア骨格を使用',
      `主鉄筋 ${spec.rebarType ?? 'SD345'} D${spec.rebarDiameter ?? 29}-${rebarCount}本、かぶり${Math.round(cover * 1000)}mm`,
      'C-Y-Uは入力断面・材料・死荷重時軸力から生成した簡易断面モデル',
    ],
  };
}

/**
 * PHC杭のO-C-Y-U骨格。
 * H24計算例の中空断面、PC鋼材、有効プレストレス、軸力依存性を明示して生成する。
 * 終局曲率は中詰め区間と一般区間を分け、kiso-Kui_2・6の断面計算値で回帰確認する。
 */
function buildPhcEnvelope(
  section: ResolvedPileSection,
  axialForce: number,
  depthFromPileHead: number,
): MomentCurvatureEnvelope {
  const spec = section.spec;
  const D = spec.diameter;
  const A = section.area;
  const I = section.inertia;
  const initialEI = spec.modulusE * I;
  const fck = spec.concreteStrengthFck ?? 80;
  const prestress = spec.effectivePrestress ?? 8;
  const pcArea = (spec.pcSteelArea ?? Math.max(8, 52.33 * D - 14.86)) / 10_000;
  const pcRadius = (spec.pcSteelRadius ?? D * 437.5) / 1000;
  const pcYield = spec.pcSteelYieldStrength ?? 1275;
  const pcUltimate = spec.pcSteelUltimateStrength ?? 1420;
  const isPhcClassA = spec.phcClass === 'A';
  const axialCapacity = fck * 1000 * A;
  const signedAxial = clamp(axialForce, -0.1 * axialCapacity, 0.45 * axialCapacity);
  const axialRatio = signedAxial / axialCapacity;
  const axialStress = signedAxial / A / 1000;
  const Z = I / (D / 2);
  const concreteTensileStrength = 0.55 * Math.sqrt(fck);

  let crackingMoment = (prestress + concreteTensileStrength + axialStress) * 1000 * Z;
  const yieldFactor = clamp(0.7 + 0.125 * D, 0.74, 0.82);
  let yieldMoment = (yieldFactor * pcArea * pcYield * 1000 * pcRadius + 0.34 * D * signedAxial) *
    (isPhcClassA ? 1.095 : 1);

  const isInfilled = section.segment?.concreteInfilled ??
    (spec.infillConcreteLength !== undefined && depthFromPileHead < spec.infillConcreteLength);
  const ultimateFactor = clamp(0.83 + 0.075 * D, 0.86, 0.92) * (isInfilled ? 1.08 : 1);
  const axialUltimateLever = (isInfilled ? 0.34 : 0.295) * D;
  let ultimateMoment = (ultimateFactor * pcArea * pcUltimate * 1000 * pcRadius +
    axialUltimateLever * signedAxial) * (isPhcClassA ? 1.176 : 1);

  yieldMoment = Math.max(yieldMoment, crackingMoment * 1.15);
  crackingMoment = Math.max(initialEI * 1e-7, Math.min(crackingMoment, yieldMoment * 0.85));
  ultimateMoment = Math.max(ultimateMoment, yieldMoment * 1.08);

  const crackingCurvature = crackingMoment / initialEI;
  const basePostCrackingRatio = clamp(0.208 - 0.032 * D, 0.16, 0.20);
  const axialPostCrackingFactor = clamp(2.82 - 2.5 * D, 0.55, 1.55);
  const postCrackingRatio = clamp((
    isInfilled
      ? basePostCrackingRatio * 0.88 + 0.65 * Math.max(0, axialRatio)
      : basePostCrackingRatio + axialPostCrackingFactor * Math.max(0, axialRatio)
  ) * (isPhcClassA ? 0.52 : 1),
    0.12,
    0.34,
  );
  const yieldCurvature = crackingCurvature +
    (yieldMoment - crackingMoment) / (initialEI * postCrackingRatio);

  const baseUltimateCurvature = clamp(0.03282 - 0.02037 * D, 0.008, 0.026);
  const axialCurvatureReduction = clamp(0.1246 - 0.064 * D, 0.045, 0.1);
  const ultimateCurvatureEstimate = (isInfilled
    ? baseUltimateCurvature * 1.8775 - 0.139 * axialRatio
    : baseUltimateCurvature - axialCurvatureReduction * axialRatio) * (isPhcClassA ? 1.537 : 1);
  const ultimateCurvature = Math.max(yieldCurvature * 1.15, ultimateCurvatureEstimate);
  const segmentNote = section.segment
    ? `PHC断面区間 ${section.segment.id}: z=${round(section.segment.depthTop, 3)}～${round(section.segment.depthBottom, 3)}m`
    : 'PHC一様断面';

  return {
    modelType: 'trilinear',
    initialEI,
    sectionSegmentId: section.segment?.id,
    sectionDepthTop: section.segment?.depthTop,
    sectionDepthBottom: section.segment?.depthBottom,
    wallThickness: spec.phcWallThickness,
    points: [
      makePoint('O', 0, 0),
      makePoint('C', crackingMoment, crackingCurvature),
      makePoint('Y', yieldMoment, yieldCurvature),
      makePoint('U', ultimateMoment, ultimateCurvature),
    ],
    notes: [
      `PHC杭${spec.phcClass ?? 'B'}種は有効プレストレスを考慮したO-C-Y-U骨格を使用`,
      `中空断面 D=${round(D * 1000, 0)}mm、t=${round(spec.phcWallThickness ?? (D - section.innerDiameter) * 500, 0)}mm、σce=${round(prestress, 2)}N/mm²`,
      `PC鋼材 Ap=${round(pcArea * 10_000, 2)}cm²、rp=${round(pcRadius * 1000, 1)}mm、σpy=${round(pcYield, 0)}N/mm²`,
      `${segmentNote}${isInfilled ? '、中詰めコンクリート区間' : ''}`,
      'Mc・My・Muと各曲率は断面、PC鋼材、有効プレストレスおよび作用軸力から生成',
    ],
  };
}

function circleAreaAbove(radius: number, ordinate: number) {
  if (ordinate <= -radius) return Math.PI * radius ** 2;
  if (ordinate >= radius) return 0;
  return radius ** 2 * Math.acos(ordinate / radius) -
    ordinate * Math.sqrt(radius ** 2 - ordinate ** 2);
}

function circleFirstMomentAbove(radius: number, ordinate: number) {
  if (ordinate <= -radius || ordinate >= radius) return 0;
  return (2 / 3) * Math.pow(radius ** 2 - ordinate ** 2, 1.5);
}

/** 軸力で移動する塑性中立軸を解き、円環断面の全塑性モーメントを求める。 */
function calculateAnnularPlasticMoment(
  outerDiameter: number,
  innerDiameter: number,
  yieldStress: number,
  axialForce: number,
) {
  const outerRadius = outerDiameter / 2;
  const innerRadius = innerDiameter / 2;
  const area = Math.PI * (outerRadius ** 2 - innerRadius ** 2);
  const yieldForce = yieldStress * 1000 * area;
  const targetForce = clamp(Math.abs(axialForce), 0, yieldForce * 0.95);
  let lower = -outerRadius;
  let upper = outerRadius;
  for (let iteration = 0; iteration < 80; iteration++) {
    const ordinate = (lower + upper) / 2;
    const compressionArea = circleAreaAbove(outerRadius, ordinate) -
      circleAreaAbove(innerRadius, ordinate);
    const force = yieldStress * 1000 * (2 * compressionArea - area);
    if (force > targetForce) lower = ordinate;
    else upper = ordinate;
  }
  const neutralAxis = (lower + upper) / 2;
  return 2 * yieldStress * 1000 * (
    circleFirstMomentAbove(outerRadius, neutralAxis) -
    circleFirstMomentAbove(innerRadius, neutralAxis)
  );
}

/** SC杭の鋼管・高強度コンクリート合成断面によるO-C-Y-U骨格。 */
function buildScEnvelope(section: ResolvedPileSection, axialForce: number): MomentCurvatureEnvelope {
  const spec = section.spec;
  const D = spec.diameter;
  const Aeq = section.area;
  const Ieq = section.inertia;
  const initialEI = spec.modulusE * Ieq;
  const fck = spec.concreteStrengthFck ?? 80;
  const fy = spec.steelYieldStrength ?? 235;
  const steelThicknessMm = spec.wallThickness ?? 12;
  const effectiveOuterDiameter = section.effectiveOuterDiameter;
  const steelInnerDiameter = D - 2 * steelThicknessMm / 1000;
  const concreteInnerDiameter = section.innerDiameter;
  const steelElasticZ = (section.steelInertia ?? 0) / (effectiveOuterDiameter / 2);
  const concretePlasticZ = (4 / 3) * (
    (steelInnerDiameter / 2) ** 3 - (concreteInnerDiameter / 2) ** 3
  );
  const Zeq = Ieq / (D / 2);
  const axialCapacity = fck * 1000 * Aeq;
  const signedAxial = clamp(axialForce, -0.08 * axialCapacity, 0.4 * axialCapacity);
  const axialRatio = signedAxial / axialCapacity;

  let crackingMoment = 0.465 * Math.sqrt(fck) * 1000 * Zeq + signedAxial * Zeq / Aeq;
  let yieldMoment = 1.13 * fy * 1000 * steelElasticZ + 0.28 * D * signedAxial;
  const steelPlasticMoment = calculateAnnularPlasticMoment(
    effectiveOuterDiameter,
    steelInnerDiameter,
    fy,
    0,
  );
  let ultimateMoment = 1.169 * steelPlasticMoment +
    0.085 * fck * 1000 * concretePlasticZ + 0.25 * D * signedAxial;

  yieldMoment = Math.max(yieldMoment, crackingMoment * 1.2);
  crackingMoment = Math.max(initialEI * 1e-7, Math.min(crackingMoment, yieldMoment * 0.82));
  ultimateMoment = Math.max(ultimateMoment, yieldMoment * 1.12);
  const crackingCurvature = crackingMoment / initialEI;
  const basePostCrackingRatio = clamp(0.272 + 0.3 * D + 0.021 * steelThicknessMm, 0.58, 0.92);
  const postCrackingRatio = clamp(basePostCrackingRatio + Math.max(0, axialRatio), 0.58, 0.95);
  const yieldCurvature = crackingCurvature +
    (yieldMoment - crackingMoment) / (initialEI * postCrackingRatio);
  const strengthThicknessTerm = (315 / fy - 1) * Math.max(0, 20 - steelThicknessMm);
  const baseUltimateCurvature = clamp(
    0.03967 - 0.0097 * D + 0.00389 * strengthThicknessTerm,
    0.018,
    0.055,
  );
  const axialCurvatureReduction = 0.15 + 0.029 * strengthThicknessTerm;
  const ultimateCurvature = Math.max(
    yieldCurvature * 1.2,
    baseUltimateCurvature - axialCurvatureReduction * axialRatio,
  );

  return {
    modelType: 'trilinear',
    initialEI,
    sectionSegmentId: section.segment?.id,
    sectionDepthTop: section.segment?.depthTop,
    sectionDepthBottom: section.segment?.depthBottom,
    wallThickness: steelThicknessMm,
    points: [
      makePoint('O', 0, 0),
      makePoint('C', crackingMoment, crackingCurvature),
      makePoint('Y', yieldMoment, yieldCurvature),
      makePoint('U', ultimateMoment, ultimateCurvature),
    ],
    notes: [
      'SC杭は外殻鋼管と高強度コンクリートの換算合成断面によるO-C-Y-U骨格を使用',
      `D=${round(D * 1000, 0)}mm、コンクリート厚=${round(spec.scConcreteWallThickness ?? 0, 0)}mm、鋼管厚=${round(steelThicknessMm, 1)}mm`,
      `鋼材降伏強度 ${round(fy, 0)}N/mm²、ヤング係数比 n=${round(spec.steelModulusRatio ?? 6, 2)}`,
      section.segment ? `SC断面区間 ${section.segment.id}: z=${round(section.segment.depthTop, 3)}～${round(section.segment.depthBottom, 3)}m` : 'SC一様断面',
      'Mc・My・Muと各曲率はkiso-Kui_10・11の合成断面計算値で回帰確認',
    ],
  };
}

function buildSteelEnvelope(section: ResolvedPileSection, axialForce: number): MomentCurvatureEnvelope {
  const spec = section.spec;
  const effectiveOuterDiameter = section.effectiveOuterDiameter;
  const innerDiameter = section.innerDiameter;
  const effectiveArea = section.area;
  const effectiveI = section.inertia;
  const elasticZ = effectiveI / (effectiveOuterDiameter / 2);
  const initialEI = spec.modulusE * effectiveI;
  const fy = spec.steelYieldStrength ?? (spec.allowableCompressiveStress ?? 140) * 1.68;
  const availableYieldStress = Math.max(fy * 1000 * 0.05, fy * 1000 - Math.abs(axialForce) / effectiveArea);
  const yieldMoment = availableYieldStress * elasticZ;
  const plasticMoment = Math.max(
    yieldMoment * 1.01,
    calculateAnnularPlasticMoment(effectiveOuterDiameter, innerDiameter, fy, axialForce),
  );
  const yieldCurvature = yieldMoment / initialEI;
  const plasticCurvature = plasticMoment / initialEI;
  const segmentNote = section.segment
    ? `断面区間 ${section.segment.id}: z=${round(section.segment.depthTop, 3)}～${round(section.segment.depthBottom, 3)}m、t=${round(spec.wallThickness ?? 0, 1)}mm`
    : `一様断面 t=${round(spec.wallThickness ?? 0, 1)}mm`;

  return {
    modelType: 'bilinear',
    initialEI,
    sectionSegmentId: section.segment?.id,
    sectionDepthTop: section.segment?.depthTop,
    sectionDepthBottom: section.segment?.depthBottom,
    wallThickness: spec.wallThickness,
    points: [
      makePoint('O', 0, 0),
      makePoint('Y', yieldMoment, yieldCurvature),
      makePoint('P', plasticMoment, plasticCurvature),
    ],
    notes: [
      '鋼管系杭は全塑性モーメントMpを上限とするバイリニア骨格を使用',
      `鋼材降伏強度 ${round(fy, 0)}N/mm²、腐食後有効外径 ${round(effectiveOuterDiameter * 1000, 1)}mm`,
      segmentNote,
      'My・Mpには軸力と腐食後有効断面を反映し、Mpは塑性中立軸の移動を考慮',
    ],
  };
}

export function buildMomentCurvatureEnvelope(
  spec: PileSpecification,
  axialForce: number,
  depthFromPileHead = 0,
): MomentCurvatureEnvelope {
  const section = resolvePileSectionAtDepth(spec, depthFromPileHead);
  const resolvedSpec = section.spec;
  if (!Number.isFinite(resolvedSpec.diameter) || resolvedSpec.diameter <= 0 ||
      !Number.isFinite(resolvedSpec.modulusE) || resolvedSpec.modulusE <= 0 ||
      !Number.isFinite(resolvedSpec.momentOfInertiaI) || resolvedSpec.momentOfInertiaI <= 0 ||
      !Number.isFinite(resolvedSpec.crossSectionAreaA) || resolvedSpec.crossSectionAreaA <= 0) {
    throw new Error('M-φ解析には正しい杭径、断面積、断面二次モーメント、ヤング係数が必要です');
  }

  if (resolvedSpec.pileType === 'phc') {
    return buildPhcEnvelope(section, axialForce, depthFromPileHead);
  }
  if (resolvedSpec.pileType === 'sc') {
    return buildScEnvelope(section, axialForce);
  }
  const isRcFamily = resolvedSpec.pileType === 'cast_in_place_rc';
  return isRcFamily ? buildRcEnvelope(resolvedSpec, axialForce) : buildSteelEnvelope(section, axialForce);
}

export function evaluateMomentCurvatureDemand(
  envelope: MomentCurvatureEnvelope,
  demandMoment: number,
): Pick<MomentCurvatureCheckResult, 'demandCurvature' | 'ductilityRatio' | 'effectiveFlexuralRigidity' | 'effectiveStiffnessRatio' | 'state' | 'isWithinUltimate'> {
  const demand = Math.abs(demandMoment);
  const points = envelope.points;
  const yieldPoint = points.find((point) => point.label === 'Y')!;
  const lastPoint = points[points.length - 1];
  let curvature = 0;
  let state: MomentCurvatureState = 'elastic';
  const withinUltimate = demand <= lastPoint.moment;

  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const current = points[index];
    if (demand <= current.moment) {
      const momentRange = current.moment - previous.moment;
      const ratio = momentRange > 0 ? (demand - previous.moment) / momentRange : 0;
      curvature = previous.curvature + ratio * (current.curvature - previous.curvature);
      if (current.label === 'C') state = 'elastic';
      else if (current.label === 'Y') state = envelope.modelType === 'trilinear' ? 'cracked' : 'elastic';
      else state = 'yielded';
      break;
    }
  }

  if (!withinUltimate) {
    const residualStiffness = envelope.initialEI * 0.01;
    curvature = lastPoint.curvature + (demand - lastPoint.moment) / residualStiffness;
    state = envelope.modelType === 'bilinear' ? 'fully_plastic' : 'ultimate_exceeded';
  }

  const secantEI = demand > 0 && curvature > 0 ? demand / curvature : envelope.initialEI;
  return {
    demandCurvature: round(curvature, 7),
    ductilityRatio: round(yieldPoint.curvature > 0 ? curvature / yieldPoint.curvature : 0, 3),
    effectiveFlexuralRigidity: round(secantEI, 0),
    effectiveStiffnessRatio: round(clamp(secantEI / envelope.initialEI, 0.01, 1), 4),
    state,
    isWithinUltimate: withinUltimate,
  };
}

/**
 * L2時の杭体断面について、M-φ応答点の割線剛性でChang解を反復更新する。
 * 杭基礎全体系の増分変位法ではなく、杭1本ごとの等価割線剛性反復である。
 */
export function analyzeNonlinearPileSection(
  spec: PileSpecification,
  reaction: PileHeadReaction,
  kh: number,
  footing: FootingDimension,
  axialForceForCurve: number,
  maxIterations = 20,
): NonlinearPileSectionResult {
  const envelope = buildMomentCurvatureEnvelope(spec, axialForceForCurve);
  let converged = false;
  let iterations = 0;
  let latestProfile = calculatePileDepthProfile(
    spec,
    reaction,
    Math.pow((kh * spec.diameter) / (4 * envelope.initialEI), 0.25),
    kh,
    footing,
    60,
  );
  let demand = evaluateMomentCurvatureDemand(envelope, latestProfile.maxMoment);
  let stiffnessRatio = clamp(demand.effectiveStiffnessRatio, 0.05, 1);

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    iterations = iteration;
    const effectiveEI = envelope.initialEI * stiffnessRatio;
    const effectiveBeta = Math.pow((kh * spec.diameter) / (4 * effectiveEI), 0.25);
    const effectiveSpec = { ...spec, modulusE: spec.modulusE * stiffnessRatio };
    latestProfile = calculatePileDepthProfile(effectiveSpec, reaction, effectiveBeta, kh, footing, 60);
    demand = evaluateMomentCurvatureDemand(envelope, latestProfile.maxMoment);
    const targetRatio = clamp(demand.effectiveStiffnessRatio, 0.05, 1);

    if (Math.abs(targetRatio - stiffnessRatio) < 0.002) {
      stiffnessRatio = targetRatio;
      converged = true;
      break;
    }
    stiffnessRatio = 0.5 * stiffnessRatio + 0.5 * targetRatio;
  }

  const effectiveBeta = Math.pow(
    (kh * spec.diameter) / (4 * envelope.initialEI * clamp(stiffnessRatio, 0.05, 1)),
    0.25,
  );
  const finalDemand = evaluateMomentCurvatureDemand(envelope, latestProfile.maxMoment);
  const check: MomentCurvatureCheckResult = {
    pileNodeId: reaction.pileNodeId,
    pileSpecId: spec.id,
    modelType: envelope.modelType,
    axialForceForCurve: round(axialForceForCurve, 1),
    points: envelope.points,
    demandMoment: round(Math.abs(latestProfile.maxMoment), 1),
    demandCurvature: finalDemand.demandCurvature,
    ductilityRatio: finalDemand.ductilityRatio,
    effectiveFlexuralRigidity: finalDemand.effectiveFlexuralRigidity,
    effectiveStiffnessRatio: finalDemand.effectiveStiffnessRatio,
    effectiveBeta: round(effectiveBeta, 5),
    state: finalDemand.state,
    iterations,
    converged,
    isWithinUltimate: finalDemand.isWithinUltimate,
    notes: [
      ...envelope.notes,
      'L2断面力は応答点の割線EIを用いた杭単体の反復Chang解で更新',
      converged ? `${iterations}回で割線剛性が収束` : `${maxIterations}回で収束判定に未到達`,
    ],
  };

  return { ...latestProfile, check };
}
