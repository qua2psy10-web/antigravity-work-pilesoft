import type { PileSectionSegment, PileSpecification } from '../types/pile';

const STEEL_SECTION_TYPES = new Set([
  'steel_pipe',
  'steel_soil_cement',
  'rotary_steel',
]);

export interface ResolvedPileSection {
  spec: PileSpecification;
  segment?: PileSectionSegment;
  structuralDiameter: number;
  effectiveOuterDiameter: number;
  innerDiameter: number;
  area: number;
  inertia: number;
  concreteArea?: number;
  steelArea?: number;
  concreteInertia?: number;
  steelInertia?: number;
}

export const isSteelCircularPile = (spec: PileSpecification) =>
  STEEL_SECTION_TYPES.has(spec.pileType);

export const getPileStructuralDiameter = (spec: PileSpecification) =>
  spec.pileType === 'steel_soil_cement'
    ? (spec.steelPipeDiameter ?? spec.diameter)
    : spec.diameter;

export const getPileSoilInteractionDiameter = (spec: PileSpecification) => spec.diameter;

function sortedSegments(spec: PileSpecification) {
  return [...(spec.sectionSegments ?? [])].sort((a, b) => a.depthTop - b.depthTop);
}

export function sectionSegmentAtDepth(spec: PileSpecification, depthFromPileHead: number) {
  const segments = sortedSegments(spec);
  if (segments.length === 0) return undefined;
  const depth = Math.min(spec.length, Math.max(0, depthFromPileHead));
  return segments.find((segment, index) =>
    depth >= segment.depthTop &&
    (depth < segment.depthBottom || (index === segments.length - 1 && depth <= segment.depthBottom)),
  );
}

export function resolvePileSectionAtDepth(
  spec: PileSpecification,
  depthFromPileHead = 0,
): ResolvedPileSection {
  const structuralDiameter = getPileStructuralDiameter(spec);
  const segment = sectionSegmentAtDepth(spec, depthFromPileHead);
  const sectionPileType = spec.pileType === 'sc_phc'
    ? (segment?.sectionPileType ?? 'sc')
    : spec.pileType;
  if (sectionPileType === 'phc') {
    const wallThickness = segment?.concreteWallThickness ?? segment?.wallThickness ?? spec.phcWallThickness ?? spec.wallThickness ?? structuralDiameter * 150;
    const thickness = Math.min(structuralDiameter / 2 - 0.001, Math.max(0.001, wallThickness / 1000));
    const innerDiameter = Math.max(0, structuralDiameter - 2 * thickness);
    const area = Math.PI * (structuralDiameter ** 2 - innerDiameter ** 2) / 4;
    const inertia = Math.PI * (structuralDiameter ** 4 - innerDiameter ** 4) / 64;
    const resolvedSpec: PileSpecification = {
      ...spec,
      pileType: 'phc',
      modulusE: segment?.modulusE ?? spec.modulusE,
      phcWallThickness: wallThickness,
      wallThickness,
      pcSteelArea: segment?.pcSteelArea ?? spec.pcSteelArea,
      pcSteelRadius: segment?.pcSteelRadius ?? spec.pcSteelRadius,
      effectivePrestress: segment?.effectivePrestress ?? spec.effectivePrestress,
      phcClass: segment?.phcClass ?? spec.phcClass,
      pcSteelYieldStrength: segment?.pcSteelYieldStrength ?? spec.pcSteelYieldStrength,
      pcSteelUltimateStrength: segment?.pcSteelUltimateStrength ?? spec.pcSteelUltimateStrength,
      crossSectionAreaA: area,
      momentOfInertiaI: inertia,
      sectionSegments: undefined,
    };
    return {
      spec: resolvedSpec,
      segment,
      structuralDiameter,
      effectiveOuterDiameter: structuralDiameter,
      innerDiameter,
      area,
      inertia,
    };
  }
  if (sectionPileType === 'sc') {
    const steelThickness = Math.max(0.001, (segment?.wallThickness ?? spec.wallThickness ?? 12) / 1000);
    const concreteThickness = Math.min(
      structuralDiameter / 2 - 0.001,
      Math.max(0.001, (segment?.concreteWallThickness ?? spec.scConcreteWallThickness ?? structuralDiameter * 145) / 1000),
    );
    const corrosion = Math.min(
      Math.max(0, (segment?.corrosionAllowance ?? spec.corrosionAllowance ?? 0) / 1000),
      Math.max(0, steelThickness - 0.001),
    );
    const effectiveOuterDiameter = structuralDiameter - 2 * corrosion;
    const steelInnerDiameter = Math.max(0, structuralDiameter - 2 * steelThickness);
    const concreteInnerDiameter = Math.max(0, structuralDiameter - 2 * concreteThickness);
    const steelArea = Math.PI * (effectiveOuterDiameter ** 2 - steelInnerDiameter ** 2) / 4;
    const concreteArea = Math.PI * (steelInnerDiameter ** 2 - concreteInnerDiameter ** 2) / 4;
    const steelInertia = Math.PI * (effectiveOuterDiameter ** 4 - steelInnerDiameter ** 4) / 64;
    const concreteInertia = Math.PI * (steelInnerDiameter ** 4 - concreteInnerDiameter ** 4) / 64;
    const modulusRatio = spec.steelModulusRatio ?? 6;
    const area = concreteArea + modulusRatio * steelArea;
    const inertia = concreteInertia + modulusRatio * steelInertia;
    const resolvedSpec: PileSpecification = {
      ...spec,
      pileType: 'sc',
      modulusE: segment?.modulusE ?? spec.modulusE,
      wallThickness: steelThickness * 1000,
      corrosionAllowance: corrosion * 1000,
      scConcreteWallThickness: concreteThickness * 1000,
      steelYieldStrength: segment?.steelYieldStrength ?? spec.steelYieldStrength,
      crossSectionAreaA: area,
      momentOfInertiaI: inertia,
      sectionSegments: undefined,
    };
    return {
      spec: resolvedSpec,
      segment,
      structuralDiameter,
      effectiveOuterDiameter,
      innerDiameter: concreteInnerDiameter,
      area,
      inertia,
      concreteArea,
      steelArea,
      concreteInertia,
      steelInertia,
    };
  }
  if (!isSteelCircularPile(spec)) {
    return {
      spec,
      structuralDiameter,
      effectiveOuterDiameter: structuralDiameter,
      innerDiameter: 0,
      area: spec.crossSectionAreaA,
      inertia: spec.momentOfInertiaI,
    };
  }

  const wallThickness = segment?.wallThickness ?? spec.wallThickness ?? Math.max(9, structuralDiameter * 15);
  const corrosionAllowance = segment?.corrosionAllowance ?? spec.corrosionAllowance ?? 0;
  const thickness = Math.max(0.001, wallThickness / 1000);
  const corrosion = Math.min(
    Math.max(0, corrosionAllowance / 1000),
    Math.max(0, thickness - 0.001),
  );
  // 参考計算例と同じく外側腐食代を外径から控除し、元の内径は保持する。
  const effectiveOuterDiameter = Math.max(structuralDiameter * 0.5, structuralDiameter - 2 * corrosion);
  const innerDiameter = Math.max(0, structuralDiameter - 2 * thickness);
  const area = Math.PI * (effectiveOuterDiameter ** 2 - innerDiameter ** 2) / 4;
  const inertia = Math.PI * (effectiveOuterDiameter ** 4 - innerDiameter ** 4) / 64;
  const resolvedSpec: PileSpecification = {
    ...spec,
    diameter: structuralDiameter,
    wallThickness,
    corrosionAllowance,
    steelYieldStrength: segment?.steelYieldStrength ?? spec.steelYieldStrength,
    crossSectionAreaA: area,
    momentOfInertiaI: inertia,
    sectionSegments: undefined,
  };

  return {
    spec: resolvedSpec,
    segment,
    structuralDiameter,
    effectiveOuterDiameter,
    innerDiameter,
    area,
    inertia,
  };
}

export function calculateScPileWeight(spec: PileSpecification) {
  const segments = sortedSegments(spec);
  const ranges = segments.length > 0
    ? segments.map((segment) => ({ top: segment.depthTop, bottom: segment.depthBottom }))
    : [{ top: 0, bottom: spec.length }];
  let weight = 0;
  for (const range of ranges) {
    const top = Math.max(0, range.top);
    const bottom = Math.min(spec.length, range.bottom);
    if (bottom <= top) continue;
    const section = resolvePileSectionAtDepth(spec, (top + bottom) / 2);
    const length = bottom - top;
    if (section.spec.pileType === 'sc') {
      weight += ((section.concreteArea ?? 0) * 24.5 + (section.steelArea ?? 0) * 78.5) * length;
    } else {
      weight += section.area * 24.5 * length;
    }
  }
  return weight;
}

export function calculatePileMaterialVolume(spec: PileSpecification) {
  if (!isSteelCircularPile(spec) || !spec.sectionSegments?.length) {
    return spec.crossSectionAreaA * spec.length;
  }
  const segments = sortedSegments(spec);
  let volume = 0;
  let coveredTo = 0;
  for (const segment of segments) {
    const top = Math.max(coveredTo, Math.max(0, segment.depthTop));
    const bottom = Math.min(spec.length, segment.depthBottom);
    if (bottom <= top) continue;
    if (top > coveredTo) volume += spec.crossSectionAreaA * (top - coveredTo);
    const resolved = resolvePileSectionAtDepth(spec, (top + bottom) / 2);
    volume += resolved.area * (bottom - top);
    coveredTo = bottom;
  }
  if (coveredTo < spec.length) volume += spec.crossSectionAreaA * (spec.length - coveredTo);
  return volume;
}
