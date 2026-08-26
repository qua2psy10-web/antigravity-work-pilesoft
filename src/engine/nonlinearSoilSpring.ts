import type { SoilLayer } from '../types/soil';
import type { SeismicReductionLevel } from './bearingCapacity';

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const toRadians = (degrees: number) => degrees * Math.PI / 180;

export interface LayerwiseSoilSpringContext {
  layers: SoilLayer[];
  waterLevel: number;
  depth: number;
  diameter: number;
  referenceBeta: number;
  reductionLevel: SeismicReductionLevel;
  transversePileSpacing?: number;
  isLeadingRow: boolean;
}

export interface LayerwiseSoilSpringProperties {
  layer: SoilLayer;
  alphaK: number;
  etaK: number;
  alphaP: number;
  etaP: number;
  rowFactor: number;
  reductionFactor: number;
  passivePressureCoefficient: number;
  passiveEarthPressure: number; // pEp (kN/m²)
  linearKh: number; // kHE (kN/m³)
  ultimateStress: number; // pHU (kN/m²)
  linearPerLength: number; // kHE D (kN/m²)
  ultimatePerLength: number; // pHU D (kN/m)
}

export function soilLayerAt(layers: SoilLayer[], depth: number) {
  return layers.find((layer, index) =>
    depth >= layer.depthTop && (depth < layer.depthBottom || index === layers.length - 1),
  ) ??
    layers[layers.length - 1];
}

export function effectiveVerticalStress(
  layers: SoilLayer[],
  waterLevel: number,
  depth: number,
) {
  let stress = 0;
  for (const layer of layers) {
    const top = Math.max(0, layer.depthTop);
    const bottom = Math.min(depth, layer.depthBottom);
    if (bottom <= top) continue;
    const dryBottom = Math.min(bottom, waterLevel);
    if (dryBottom > top) stress += (dryBottom - top) * layer.unitWeight;
    const wetTop = Math.max(top, waterLevel);
    if (bottom > wetTop) {
      stress += (bottom - wetTop) * Math.max(0.1, layer.unitWeightSat - 9.8);
    }
  }
  return stress;
}

/**
 * 平坦地盤・壁面摩擦角 δE=-φ/6 とした受働土圧係数。
 * 参照計算例の pEp 算定式に合わせる。
 */
export function calculatePassivePressureCoefficient(frictionAngle: number) {
  const phi = toRadians(clamp(frictionAngle, 0, 50));
  const delta = -phi / 6;
  const root = Math.sqrt(Math.max(
    0,
    Math.sin(phi - delta) * Math.sin(phi) / Math.max(1e-9, Math.cos(delta)),
  ));
  const denominator = Math.cos(delta) * (1 - root) ** 2;
  return Math.cos(phi) ** 2 / Math.max(1e-9, denominator);
}

function defaultFrictionAngle(layer: SoilLayer) {
  if (layer.soilType === 'clay') return layer.internalFrictionAngle ?? 0;
  return layer.internalFrictionAngle ?? clamp(15 + Math.sqrt(15 * Math.max(0, layer.nValue)), 20, 45);
}

function defaultCohesion(layer: SoilLayer) {
  return layer.cohesion ?? (layer.soilType === 'clay' ? 6 * Math.max(1, layer.nValue) : 0);
}

function defaultAlphaP(layer: SoilLayer) {
  if (layer.soilType === 'clay') return layer.nValue <= 2 ? 1 : 1.5;
  if (layer.soilType === 'rock') return 1;
  return 3;
}

function reductionFactor(layer: SoilLayer, level: SeismicReductionLevel) {
  if (level === 'l2') return clamp(layer.deLevel2 ?? 1, 0, 1);
  if (level === 'l1') return clamp(layer.deLevel1 ?? 1, 0, 1);
  return 1;
}

export function calculateLayerwiseSoilSpring(
  context: LayerwiseSoilSpringContext,
): LayerwiseSoilSpringProperties {
  const layer = soilLayerAt(context.layers, context.depth);
  if (!layer) throw new Error('杭深度に対応する土層がありません');
  const alphaK = Math.max(0, layer.pyAlphaK ?? 1.5);
  const etaK = Math.max(0, layer.pyEtaK ?? (2 / 3));
  const alphaP = Math.max(0, layer.pyAlphaP ?? defaultAlphaP(layer));
  const isSandLike = layer.soilType === 'sand' || layer.soilType === 'gravel';
  const automaticCombinedP = isSandLike && Number.isFinite(context.transversePileSpacing)
    ? Math.min(alphaP, Math.max(0, context.transversePileSpacing!) / context.diameter)
    : alphaP;
  const etaP = Math.max(0, layer.pyEtaP ?? (alphaP > 0 ? automaticCombinedP / alphaP : 0));
  const rowFactor = isSandLike && !context.isLeadingRow
    ? clamp(layer.pyRearRowFactor ?? 0.5, 0, 1)
    : 1;
  const de = reductionFactor(layer, context.reductionLevel);
  const frictionAngle = defaultFrictionAngle(layer);
  const cohesion = Math.max(0, defaultCohesion(layer));
  const passivePressureCoefficient = calculatePassivePressureCoefficient(frictionAngle);
  const verticalStress = effectiveVerticalStress(context.layers, context.waterLevel, context.depth);
  const passiveEarthPressure = passivePressureCoefficient * verticalStress +
    2 * cohesion * Math.sqrt(passivePressureCoefficient);

  const deformationModulus = Math.max(0, layer.deformationModulusE0 ?? 2800 * Math.max(0, layer.nValue));
  const seismicModulusFactor = context.reductionLevel === 'none' ? 1 : 2;
  const loadingWidth = Math.sqrt(context.diameter / Math.max(1e-9, context.referenceBeta));
  const baseKh = deformationModulus > 0
    ? (seismicModulusFactor * deformationModulus / 0.3) * (loadingWidth / 0.3) ** -0.75
    : 0;
  const linearKh = alphaK * etaK * de * baseKh;
  const ultimateStress = alphaP * etaP * rowFactor * de * passiveEarthPressure;

  return {
    layer,
    alphaK,
    etaK,
    alphaP,
    etaP,
    rowFactor,
    reductionFactor: de,
    passivePressureCoefficient,
    passiveEarthPressure,
    linearKh,
    ultimateStress,
    linearPerLength: linearKh * context.diameter,
    ultimatePerLength: ultimateStress * context.diameter,
  };
}
