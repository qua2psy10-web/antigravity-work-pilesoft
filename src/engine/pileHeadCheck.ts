import {
  FootingDimension,
  PileHeadJointSpecification,
  PileHeadRebarLayer,
  PileNode,
  PileSpecification,
} from '../types/pile';
import { LoadCase } from '../types/load';
import {
  PileHeadJointCheckResult,
  PileHeadJointRebarLayerCheck,
} from '../types/calculation';

const STEEL_MODULUS = 200_000; // N/mm²
const CONCRETE_MODULUS = 25_000; // N/mm²
const concreteFiberCache = new Map<number, Array<{ area: number; y: number }>>();

const REBAR_PROPERTIES: Record<number, { area: number; perimeter: number }> = {
  13: { area: 126.7, perimeter: 40 },
  16: { area: 198.6, perimeter: 50 },
  19: { area: 286.5, perimeter: 60 },
  22: { area: 387.1, perimeter: 70 },
  25: { area: 506.7, perimeter: 80 },
  29: { area: 642.4, perimeter: 90 },
  32: { area: 794.2, perimeter: 100 },
  35: { area: 956.6, perimeter: 110 },
  38: { area: 1_140, perimeter: 120 },
  41: { area: 1_340, perimeter: 130 },
  51: { area: 2_027, perimeter: 160 },
};

interface VirtualRcSolution {
  concreteStress: number;
  rebarStressByLayer: Record<string, number>;
  neutralAxisDepth: number;
}

function round(value: number, digits = 3): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function ratio(demand: number, capacity: number): number {
  if (demand <= 0) return 0;
  return capacity > 0 ? demand / capacity : Number.POSITIVE_INFINITY;
}

function getRebarProperties(diameter: number): { area: number; perimeter: number } {
  const nominal = REBAR_PROPERTIES[Math.round(diameter)];
  if (nominal) return nominal;
  return {
    area: Math.PI * diameter ** 2 / 4,
    perimeter: Math.PI * diameter,
  };
}

function defaultAllowablePunchingShear(fck: number): number {
  if (fck <= 21) return 0.85;
  if (fck <= 24) return 0.90;
  if (fck <= 30) return 0.95;
  return 1.00;
}

function isSteelPile(spec: PileSpecification): boolean {
  return spec.pileType === 'steel_pipe'
    || spec.pileType === 'steel_soil_cement'
    || spec.pileType === 'rotary_steel'
    || spec.pileType === 'sc'
    || spec.pileType === 'sc_phc';
}

/**
 * 旧データにも杭頭結合条件を補う。入力画面と計算エンジンで同じ初期値を使用する。
 */
export function resolvePileHeadJointSpecification(
  spec: PileSpecification,
  footing: FootingDimension,
): PileHeadJointSpecification {
  const diameter = spec.diameter * 1000;
  const steelPile = isSteelPile(spec);
  const rebarDiameter = steelPile ? 29 : 25;
  const fck = footing.concreteStrengthFck || 24;
  const allowableRebarStress = spec.rebarType === 'SD295' ? 180 : 200;
  const bondStress = fck >= 24 ? 1.6 : fck >= 21 ? 1.4 : 1.2;
  const defaultLayer: PileHeadRebarLayer = {
    id: 'J1',
    type: steelPile ? 'welded' : 'anchor',
    diameter: rebarDiameter,
    count: 24,
    cover: steelPile ? 100 : 250,
    allowableTensileStress: allowableRebarStress,
    bondStress,
    availableAnchorageLength: Math.max(100, footing.thickness * 1000 - (footing.bottomRebarCover ?? 150) - 100),
    weldLegSize: steelPile ? 6 : undefined,
    allowableWeldShearStress: steelPile ? 0.3 * (spec.steelYieldStrength ?? 235) : undefined,
    providedWeldLength: steelPile ? 200 : undefined,
  };
  const defaults: PileHeadJointSpecification = {
    method: 'B',
    embedmentLength: 100,
    verticalEffectiveDepth: Math.max(100, footing.thickness * 1000 - 500),
    pulloutEffectiveDepth: 100,
    virtualSectionDiameter: diameter + 200,
    rebarLayers: [defaultLayer],
  };
  const input = spec.pileHeadJoint;
  if (!input) return defaults;
  return {
    ...defaults,
    ...input,
    rebarLayers: input.rebarLayers ?? defaults.rebarLayers,
  };
}

function createConcreteFibers(radius: number): Array<{ area: number; y: number }> {
  const cached = concreteFiberCache.get(radius);
  if (cached) return cached;
  const fibers: Array<{ area: number; y: number }> = [];
  const sliceCount = 72;
  const dy = 2 * radius / sliceCount;
  for (let index = 0; index < sliceCount; index += 1) {
    const y = -radius + (index + 0.5) * dy;
    const halfWidth = Math.sqrt(Math.max(0, radius ** 2 - y ** 2));
    fibers.push({ area: 2 * halfWidth * dy, y });
  }
  concreteFiberCache.set(radius, fibers);
  return fibers;
}

function createRebarFibers(
  diameter: number,
  layers: PileHeadRebarLayer[],
  areaScale: number,
): Array<{ area: number; y: number; layerId: string }> {
  const radius = diameter / 2;
  return layers.flatMap((layer) => {
    const count = Math.max(1, Math.round(layer.count));
    const barRadius = Math.max(1, radius - layer.cover);
    const area = getRebarProperties(layer.diameter).area * areaScale;
    return Array.from({ length: count }, (_, index) => ({
      area,
      y: barRadius * Math.sin(2 * Math.PI * index / count),
      layerId: layer.id,
    }));
  });
}

function solveVirtualRcSection(
  diameter: number,
  layers: PileHeadRebarLayer[],
  axialForce: number,
  moment: number,
  areaScale = 1,
): VirtualRcSolution {
  const radius = diameter / 2;
  const concreteFibers = createConcreteFibers(radius);
  const rebarFibers = createRebarFibers(diameter, layers, areaScale);
  const concreteArea = Math.PI * radius ** 2;
  const concreteInertia = Math.PI * diameter ** 4 / 64;
  const steelArea = rebarFibers.reduce((sum, fiber) => sum + fiber.area, 0);
  const steelInertia = rebarFibers.reduce((sum, fiber) => sum + fiber.area * fiber.y ** 2, 0);
  const targetN = axialForce * 1000;
  const targetM = Math.abs(moment) * 1_000_000;

  let axialStrain = targetN / Math.max(1, CONCRETE_MODULUS * concreteArea + STEEL_MODULUS * steelArea);
  let curvature = targetM / Math.max(1, CONCRETE_MODULUS * concreteInertia + STEEL_MODULUS * steelInertia);

  for (let iteration = 0; iteration < 60; iteration += 1) {
    let internalN = 0;
    let internalM = 0;
    let j11 = 0;
    let j12 = 0;
    let j22 = 0;

    for (const fiber of concreteFibers) {
      const strain = axialStrain + curvature * fiber.y;
      if (strain <= 0) continue; // 引張側コンクリートを無視
      const stiffness = CONCRETE_MODULUS * fiber.area;
      const force = stiffness * strain;
      internalN += force;
      internalM += force * fiber.y;
      j11 += stiffness;
      j12 += stiffness * fiber.y;
      j22 += stiffness * fiber.y ** 2;
    }
    for (const fiber of rebarFibers) {
      const stiffness = STEEL_MODULUS * fiber.area;
      const strain = axialStrain + curvature * fiber.y;
      const force = stiffness * strain;
      internalN += force;
      internalM += force * fiber.y;
      j11 += stiffness;
      j12 += stiffness * fiber.y;
      j22 += stiffness * fiber.y ** 2;
    }

    const residualN = targetN - internalN;
    const residualM = targetM - internalM;
    if (Math.abs(residualN) < 0.1 && Math.abs(residualM) < 100) break;
    const determinant = j11 * j22 - j12 ** 2;
    if (Math.abs(determinant) < 1e-12) break;
    axialStrain += (residualN * j22 - residualM * j12) / determinant;
    curvature += (j11 * residualM - j12 * residualN) / determinant;
  }

  let concreteStress = 0;
  for (const fiber of concreteFibers) {
    concreteStress = Math.max(concreteStress, CONCRETE_MODULUS * Math.max(0, axialStrain + curvature * fiber.y));
  }
  const rebarStressByLayer: Record<string, number> = {};
  for (const fiber of rebarFibers) {
    const stress = Math.abs(STEEL_MODULUS * (axialStrain + curvature * fiber.y));
    rebarStressByLayer[fiber.layerId] = Math.max(rebarStressByLayer[fiber.layerId] ?? 0, stress);
  }
  const neutralAxisDepth = Math.abs(curvature) > 1e-15
    ? Math.max(0, Math.min(diameter, radius - (-axialStrain / curvature)))
    : 0;
  return { concreteStress, rebarStressByLayer, neutralAxisDepth };
}

function virtualRcStressRatio(
  solution: VirtualRcSolution,
  layers: PileHeadRebarLayer[],
  allowableConcreteStress: number,
  stressFactor: number,
): number {
  let governing = ratio(solution.concreteStress, allowableConcreteStress);
  for (const layer of layers) {
    governing = Math.max(
      governing,
      ratio(solution.rebarStressByLayer[layer.id] ?? 0, layer.allowableTensileStress * stressFactor),
    );
  }
  return governing;
}

function requiredRebarArea(
  diameter: number,
  layers: PileHeadRebarLayer[],
  axialForce: number,
  moment: number,
  allowableConcreteStress: number,
  stressFactor: number,
  providedArea: number,
): number {
  const checkRatio = (scale: number) => virtualRcStressRatio(
    solveVirtualRcSection(diameter, layers, axialForce, moment, scale),
    layers,
    allowableConcreteStress,
    stressFactor,
  );
  let lower = 0.01;
  let upper = 1;
  while (checkRatio(upper) > 1 && upper < 64) upper *= 2;
  if (checkRatio(upper) > 1) return providedArea * upper;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const middle = (lower + upper) / 2;
    if (checkRatio(middle) <= 1) upper = middle;
    else lower = middle;
  }
  return providedArea * upper;
}

function rebarLayerCheck(
  layer: PileHeadRebarLayer,
  stress: number,
  stressFactor: number,
): PileHeadJointRebarLayerCheck {
  const properties = getRebarProperties(layer.diameter);
  const providedArea = properties.area * layer.count;
  const developmentLength = layer.allowableTensileStress * properties.area
    / Math.max(0.001, layer.bondStress * properties.perimeter);
  const requiredAnchorageLength = developmentLength + 10 * layer.diameter;
  const anchorageUtilization = ratio(requiredAnchorageLength, layer.availableAnchorageLength);
  const allowableRebarStress = layer.allowableTensileStress * stressFactor;
  let requiredWeldLength: number | undefined;
  let weldUtilization = 0;
  if (layer.type === 'welded') {
    const leg = Math.max(0.1, layer.weldLegSize ?? 6);
    const allowableWeld = Math.max(0.1, layer.allowableWeldShearStress ?? 70.5);
    requiredWeldLength = layer.allowableTensileStress * properties.area / (2 * 0.7 * leg * allowableWeld);
    weldUtilization = ratio(requiredWeldLength, layer.providedWeldLength ?? 0);
  }
  const isPass = stress <= allowableRebarStress
    && anchorageUtilization <= 1
    && weldUtilization <= 1;
  return {
    id: layer.id,
    type: layer.type,
    diameter: layer.diameter,
    count: layer.count,
    providedArea: round(providedArea, 1),
    rebarStress: round(stress, 2),
    allowableRebarStress: round(allowableRebarStress, 2),
    developmentLength: round(developmentLength, 0),
    requiredAnchorageLength: round(requiredAnchorageLength, 0),
    availableAnchorageLength: round(layer.availableAnchorageLength, 0),
    anchorageUtilization: round(anchorageUtilization, 3),
    requiredWeldLength: requiredWeldLength === undefined ? undefined : round(requiredWeldLength, 0),
    providedWeldLength: layer.providedWeldLength,
    weldUtilization: layer.type === 'welded' ? round(weldUtilization, 3) : undefined,
    isPass,
  };
}

/**
 * 杭頭とフーチング結合部の詳細照査。
 * 方法Aは深い埋込みによる支圧抵抗、方法Bは浅い埋込みと仮想RC断面を組み合わせる。
 */
export function checkPileHeadJoint(
  spec: PileSpecification,
  footing: FootingDimension,
  loadCase: LoadCase,
  pileNodeId: string,
  axialForceP: number,
  shearForceH: number,
  momentM: number,
  pileNode?: PileNode,
): PileHeadJointCheckResult {
  const fck = footing.concreteStrengthFck || 24;
  const stressFactor = loadCase.allowableStressFactor;
  const joint = resolvePileHeadJointSpecification(spec, footing);
  const diameter = spec.diameter * 1000;
  const embedment = Math.max(1, joint.embedmentLength);
  const verticalDepth = Math.max(1, joint.verticalEffectiveDepth);
  const pulloutDepth = Math.max(1, joint.pulloutEffectiveDepth);
  const calculatedEdgeDepth = pileNode
    ? footing.lengthX * 500 - Math.abs(pileNode.x * 1000) - diameter / 2
    : (footing.lengthX * 1000 - diameter) / 2;
  const horizontalDepth = Math.max(1, joint.horizontalEffectiveDepth ?? calculatedEdgeDepth);
  if (!Number.isFinite(diameter) || diameter <= 0 || !Number.isFinite(verticalDepth)) {
    throw new Error('杭頭照査には正の杭径、埋込み長および有効厚が必要です');
  }

  const compression = Math.max(0, axialForceP);
  const tension = Math.max(0, -axialForceP);
  const horizontalForce = Math.abs(shearForceH);
  const moment = Math.abs(momentM);
  const allowableBearing = 0.3 * fck * stressFactor;
  const allowablePunching = defaultAllowablePunchingShear(fck);

  const verticalBearingStress = compression * 1000 / (Math.PI * diameter ** 2 / 4);
  const verticalPunchingStress = compression * 1000
    / (Math.PI * (diameter + verticalDepth) * verticalDepth);
  const pulloutPunchingStress = joint.method === 'A'
    ? tension * 1000 / (Math.PI * (diameter + pulloutDepth) * pulloutDepth)
    : 0;
  const horizontalBearingStress = horizontalForce * 1000 / (diameter * embedment)
    + (joint.method === 'A' ? 6 * moment * 1_000_000 / (diameter * embedment ** 2) : 0);
  const horizontalPunchingStress = horizontalForce * 1000
    / (horizontalDepth * (2 * embedment + diameter + 2 * horizontalDepth));

  const verticalBearingUtilization = ratio(verticalBearingStress, allowableBearing);
  const verticalPunchingUtilization = ratio(verticalPunchingStress, allowablePunching);
  const pulloutPunchingUtilization = ratio(pulloutPunchingStress, allowablePunching);
  const horizontalBearingUtilization = ratio(horizontalBearingStress, allowableBearing);
  const horizontalPunchingUtilization = ratio(horizontalPunchingStress, allowablePunching);

  const notes = [
    `結合方法${joint.method}: 埋込み長 L=${round(embedment, 0)} mm`,
    joint.horizontalEffectiveDepth === undefined
      ? '水平押抜き有効厚h\'はX方向の杭縁端距離から算定'
      : '水平押抜き有効厚h\'は入力指定値を使用',
  ];

  let virtualSectionDiameter: number | undefined;
  let virtualRcConcreteStress: number | undefined;
  let allowableVirtualRcConcreteStress: number | undefined;
  let virtualRcRebarStress: number | undefined;
  let allowableVirtualRcRebarStress: number | undefined;
  let neutralAxisDepth: number | undefined;
  let providedRebarArea: number | undefined;
  let requiredArea: number | undefined;
  let virtualRatio = 0;
  let layerChecks: PileHeadJointRebarLayerCheck[] = [];

  if (joint.method === 'B') {
    const layers = joint.rebarLayers ?? [];
    virtualSectionDiameter = Math.max(diameter + 1, joint.virtualSectionDiameter ?? diameter + 200);
    allowableVirtualRcConcreteStress = fck / 3 * stressFactor;
    const solution = solveVirtualRcSection(
      virtualSectionDiameter,
      layers,
      axialForceP,
      moment,
    );
    virtualRcConcreteStress = solution.concreteStress;
    neutralAxisDepth = solution.neutralAxisDepth;
    providedRebarArea = layers.reduce((sum, layer) => (
      sum + getRebarProperties(layer.diameter).area * layer.count
    ), 0);
    if (layers.length > 0 && providedRebarArea > 0) {
      requiredArea = requiredRebarArea(
        virtualSectionDiameter,
        layers,
        axialForceP,
        moment,
        allowableVirtualRcConcreteStress,
        stressFactor,
        providedRebarArea,
      );
      layerChecks = layers.map((layer) => rebarLayerCheck(
        layer,
        solution.rebarStressByLayer[layer.id] ?? 0,
        stressFactor,
      ));
      virtualRcRebarStress = Math.max(...layerChecks.map((check) => check.rebarStress));
      allowableVirtualRcRebarStress = Math.min(...layerChecks.map((check) => check.allowableRebarStress));
      virtualRatio = virtualRcStressRatio(
        solution,
        layers,
        allowableVirtualRcConcreteStress,
        stressFactor,
      );
    } else {
      virtualRatio = moment > 0 || tension > 0 ? Number.POSITIVE_INFINITY : ratio(
        solution.concreteStress,
        allowableVirtualRcConcreteStress,
      );
      notes.push('方法Bの補強鉄筋が未設定');
    }
    notes.push('仮想RC断面はコンクリート引張を無視した平面保持の数値積分で照査');
  } else {
    notes.push('方法Aは杭頭モーメントを埋込み部の水平支圧で照査');
  }

  const anchorageUtilization = layerChecks.length > 0
    ? Math.max(...layerChecks.map((check) => check.anchorageUtilization))
    : 0;
  const weldUtilization = layerChecks.length > 0
    ? Math.max(...layerChecks.map((check) => check.weldUtilization ?? 0))
    : 0;
  const checks = [
    { name: '鉛直支圧', utilization: verticalBearingUtilization },
    { name: '鉛直押抜き', utilization: verticalPunchingUtilization },
    { name: '引抜きせん断', utilization: pulloutPunchingUtilization },
    { name: '水平支圧', utilization: horizontalBearingUtilization },
    { name: '水平押抜き', utilization: horizontalPunchingUtilization },
    { name: '仮想RC断面', utilization: virtualRatio },
    { name: '鉄筋定着', utilization: anchorageUtilization },
    { name: '鉄筋溶接', utilization: weldUtilization },
  ];
  const governing = checks.reduce((current, check) => (
    check.utilization > current.utilization ? check : current
  ));
  const isPass = governing.utilization <= 1 && layerChecks.every((check) => check.isPass);

  return {
    loadCaseId: loadCase.id,
    pileNodeId,
    connectionMethod: joint.method,
    pileDiameter: round(diameter, 0),
    embedmentLength: round(embedment, 0),
    verticalEffectiveDepth: round(verticalDepth, 0),
    horizontalEffectiveDepth: round(horizontalDepth, 0),
    pulloutEffectiveDepth: round(pulloutDepth, 0),
    verticalBearingStress: round(verticalBearingStress, 3),
    allowableVerticalBearingStress: round(allowableBearing, 3),
    punchingShearStress: round(verticalPunchingStress, 3),
    allowablePunchingShear: round(allowablePunching, 3),
    bearingStress: round(verticalBearingStress, 3),
    allowableBearingStress: round(allowableBearing, 3),
    pulloutPunchingStress: round(pulloutPunchingStress, 3),
    allowablePulloutPunchingStress: round(allowablePunching, 3),
    horizontalBearingStress: round(horizontalBearingStress, 3),
    allowableHorizontalBearingStress: round(allowableBearing, 3),
    horizontalPunchingStress: round(horizontalPunchingStress, 3),
    allowableHorizontalPunchingStress: round(allowablePunching, 3),
    virtualSectionDiameter: virtualSectionDiameter === undefined ? undefined : round(virtualSectionDiameter, 0),
    virtualRcConcreteStress: virtualRcConcreteStress === undefined ? undefined : round(virtualRcConcreteStress, 2),
    allowableVirtualRcConcreteStress: allowableVirtualRcConcreteStress === undefined ? undefined : round(allowableVirtualRcConcreteStress, 2),
    virtualRcRebarStress: virtualRcRebarStress === undefined ? undefined : round(virtualRcRebarStress, 2),
    allowableVirtualRcRebarStress: allowableVirtualRcRebarStress === undefined ? undefined : round(allowableVirtualRcRebarStress, 2),
    neutralAxisDepth: neutralAxisDepth === undefined ? undefined : round(neutralAxisDepth, 1),
    providedRebarArea: providedRebarArea === undefined ? undefined : round(providedRebarArea, 1),
    requiredRebarArea: requiredArea === undefined ? undefined : round(requiredArea, 1),
    rebarLayerChecks: layerChecks,
    virtualRcStressRatio: round(virtualRatio, 3),
    verticalBearingUtilization: round(verticalBearingUtilization, 3),
    verticalPunchingUtilization: round(verticalPunchingUtilization, 3),
    pulloutPunchingUtilization: round(pulloutPunchingUtilization, 3),
    horizontalBearingUtilization: round(horizontalBearingUtilization, 3),
    horizontalPunchingUtilization: round(horizontalPunchingUtilization, 3),
    anchorageUtilization: round(anchorageUtilization, 3),
    weldUtilization: round(weldUtilization, 3),
    governingUtilization: round(governing.utilization, 3),
    governingCheck: governing.name,
    notes,
    isPass,
  };
}
