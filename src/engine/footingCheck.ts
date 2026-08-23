import {
  FootingCheckResult,
  FootingDirectionCheckResult,
  FootingInterColumnCheckResult,
  FootingPunchingCheckResult,
  PileHeadReaction,
} from '../types/calculation';
import { FootingDimension } from '../types/pile';

const round = (value: number, digits: number) => Number(value.toFixed(digits));
const barArea = (diameter: number) => Math.PI * diameter ** 2 / 4;

interface DirectionInput {
  direction: 'X' | 'Y';
  footingLength: number;
  columnDimension: number;
  columnCenters: number[];
  effectiveWidth: number;
  topDiameter: number;
  topSpacing: number;
  bottomDiameter: number;
  bottomSpacing: number;
}

const centeredCoordinates = (count: number, spacing: number) =>
  Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * spacing);

export function footingThicknessAt(
  coordinate: number,
  footingLength: number,
  fullThickness: number,
  edgeThickness: number,
  exteriorFaceNegative: number,
  exteriorFacePositive: number,
) {
  const edge = Math.min(fullThickness, Math.max(0.1, edgeThickness));
  if (edge >= fullThickness || (coordinate >= exteriorFaceNegative && coordinate <= exteriorFacePositive)) return fullThickness;
  if (coordinate < exteriorFaceNegative) {
    const start = -footingLength / 2;
    const ratio = (coordinate - start) / Math.max(1e-9, exteriorFaceNegative - start);
    return edge + (fullThickness - edge) * Math.min(1, Math.max(0, ratio));
  }
  const end = footingLength / 2;
  const ratio = (end - coordinate) / Math.max(1e-9, end - exteriorFacePositive);
  return edge + (fullThickness - edge) * Math.min(1, Math.max(0, ratio));
}

function sectionCapacity(thickness: number, topCover: number, bottomCover: number, input: DirectionInput, footing: FootingDimension) {
  const fy = footing.rebarYieldStrength ?? 295;
  const thicknessMm = thickness * 1000;
  const dBottom = Math.max(100, thicknessMm - bottomCover - input.bottomDiameter / 2);
  const dTop = Math.max(100, thicknessMm - topCover - input.topDiameter / 2);
  const bottomAs = barArea(input.bottomDiameter) * 1000 / input.bottomSpacing;
  const topAs = barArea(input.topDiameter) * 1000 / input.topSpacing;
  const positiveCapacity = 0.9 * bottomAs * fy * dBottom / 1e6;
  const negativeCapacity = 0.9 * topAs * fy * dTop / 1e6;
  return { fy, dBottom, dTop, bottomAs, topAs, positiveCapacity, negativeCapacity };
}

function shearCapacity(effectiveDepth: number, footing: FootingDimension) {
  const fy = footing.rebarYieldStrength ?? 295;
  const concreteShearStress = 0.2 * Math.pow(footing.concreteStrengthFck, 1 / 3);
  const concrete = concreteShearStress * 1000 * effectiveDepth / 1000;
  const diameter = footing.shearRebarDiameter ?? 16;
  const spacing = footing.shearRebarSpacing ?? 250;
  const legs = footing.shearRebarLegs ?? 2;
  const rebar = legs * barArea(diameter) * fy * effectiveDepth / spacing / 1000;
  return { concrete, rebar, total: concrete + rebar };
}

const projectedReactions = (direction: 'X' | 'Y', reactions: PileHeadReaction[]) =>
  reactions.map((reaction) => ({ reaction, coordinate: direction === 'X' ? reaction.x : reaction.y }));

function checkDirection(input: DirectionInput, reactions: PileHeadReaction[], footing: FootingDimension): FootingDirectionCheckResult {
  const topCover = footing.topRebarCover ?? 110;
  const bottomCover = footing.bottomRebarCover ?? 150;
  const full = sectionCapacity(footing.thickness, topCover, bottomCover, input, footing);
  const halfColumn = input.columnDimension / 2;
  const exteriorFaceNegative = input.columnCenters[0] - halfColumn;
  const exteriorFacePositive = input.columnCenters.at(-1)! + halfColumn;
  const coordinates = projectedReactions(input.direction, reactions);
  const sideMoment = (positiveSide: boolean) => coordinates.reduce((sum, item) => {
    const face = positiveSide ? exteriorFacePositive : exteriorFaceNegative;
    const isOutside = positiveSide ? item.coordinate > face : item.coordinate < face;
    if (!isOutside) return sum;
    const lateralEnvelope = input.direction === 'X'
      ? Math.abs(item.reaction.bendingMomentM) + Math.abs(item.reaction.shearForceH) * full.dBottom / 2000
      : 0;
    return sum + item.reaction.axialForceP * Math.abs(item.coordinate - face) + lateralEnvelope;
  }, 0);
  const momentCandidates = [sideMoment(true), sideMoment(false)];
  const positiveMoment = Math.max(0, ...momentCandidates) / input.effectiveWidth;
  const negativeMoment = Math.abs(Math.min(0, ...momentCandidates)) / input.effectiveWidth;
  const requiredBottomAs = positiveMoment * 1e6 / (0.9 * full.fy * full.dBottom);
  const requiredTopAs = negativeMoment * 1e6 / (0.9 * full.fy * full.dTop);
  const flexureUtilization = Math.max(positiveMoment / Math.max(full.positiveCapacity, 1e-9), negativeMoment / Math.max(full.negativeCapacity, 1e-9));
  const nominalDistance = full.dBottom / 1000;
  const negativeShearCoordinate = exteriorFaceNegative - nominalDistance;
  const positiveShearCoordinate = exteriorFacePositive + nominalDistance;
  const localThickness = Math.min(
    footingThicknessAt(negativeShearCoordinate, input.footingLength, footing.thickness, (input.direction === 'X' ? footing.edgeThicknessX : footing.edgeThicknessY) ?? footing.edgeThickness ?? footing.thickness, exteriorFaceNegative, exteriorFacePositive),
    footingThicknessAt(positiveShearCoordinate, input.footingLength, footing.thickness, (input.direction === 'X' ? footing.edgeThicknessX : footing.edgeThicknessY) ?? footing.edgeThickness ?? footing.thickness, exteriorFaceNegative, exteriorFacePositive),
  );
  const localDepth = Math.max(100, localThickness * 1000 - bottomCover - input.bottomDiameter / 2);
  const sideShear = (positiveSide: boolean) => coordinates.reduce((sum, item) => {
    const section = positiveSide ? positiveShearCoordinate : negativeShearCoordinate;
    const isBeyond = positiveSide ? item.coordinate > section : item.coordinate < section;
    return isBeyond ? sum + Math.abs(item.reaction.axialForceP) : sum;
  }, 0);
  const designShear = Math.max(sideShear(true), sideShear(false)) / input.effectiveWidth;
  const shear = shearCapacity(localDepth, footing);
  const shearUtilization = designShear / Math.max(shear.total, 1e-9);
  return {
    direction: input.direction, effectiveWidth: round(input.effectiveWidth, 3), effectiveDepthBottom: round(full.dBottom, 1), effectiveDepthTop: round(full.dTop, 1),
    positiveMoment: round(positiveMoment, 2), negativeMoment: round(negativeMoment, 2), bottomRebarArea: round(full.bottomAs, 1), topRebarArea: round(full.topAs, 1),
    requiredBottomRebarArea: round(requiredBottomAs, 1), requiredTopRebarArea: round(requiredTopAs, 1), positiveMomentCapacity: round(full.positiveCapacity, 2), negativeMomentCapacity: round(full.negativeCapacity, 2),
    flexureUtilization: round(flexureUtilization, 3), designShear: round(designShear, 2), concreteShearCapacity: round(shear.concrete, 2), shearRebarCapacity: round(shear.rebar, 2),
    shearCapacity: round(shear.total, 2), shearUtilization: round(shearUtilization, 3), isFlexurePass: flexureUtilization <= 1, isShearPass: shearUtilization <= 1,
  };
}

function checkInterColumn(input: DirectionInput, reactions: PileHeadReaction[], footing: FootingDimension): FootingInterColumnCheckResult[] {
  if (input.columnCenters.length < 2) return [];
  const capacity = sectionCapacity(footing.thickness, footing.topRebarCover ?? 110, footing.bottomRebarCover ?? 150, input, footing);
  const projected = projectedReactions(input.direction, reactions);
  const totalColumnLoad = reactions.reduce((sum, reaction) => sum + reaction.axialForceP, 0);
  const loadPerColumnLine = totalColumnLoad / input.columnCenters.length;
  const internalMoment = (coordinate: number) => {
    const pileMoment = projected.reduce((sum, item) => item.coordinate <= coordinate ? sum + item.reaction.axialForceP * (coordinate - item.coordinate) : sum, 0);
    const columnMoment = input.columnCenters.reduce((sum, center) => center <= coordinate ? sum + loadPerColumnLine * (coordinate - center) : sum, 0);
    return (pileMoment - columnMoment) / input.effectiveWidth;
  };
  const internalShear = (coordinate: number) => {
    const pileForce = projected.reduce((sum, item) => item.coordinate <= coordinate ? sum + item.reaction.axialForceP : sum, 0);
    const columnForce = input.columnCenters.reduce((sum, center) => center <= coordinate ? sum + loadPerColumnLine : sum, 0);
    return Math.abs(pileForce - columnForce) / input.effectiveWidth;
  };
  return input.columnCenters.slice(0, -1).map((leftCenter, index) => {
    const rightCenter = input.columnCenters[index + 1];
    const leftFace = leftCenter + input.columnDimension / 2;
    const rightFace = rightCenter - input.columnDimension / 2;
    const clearSpan = rightFace - leftFace;
    const candidates = Array.from({ length: 41 }, (_, point) => leftFace + clearSpan * point / 40);
    projected.forEach((item) => { if (item.coordinate > leftFace && item.coordinate < rightFace) candidates.push(item.coordinate); });
    const moments = candidates.map(internalMoment);
    const positiveMoment = Math.max(0, ...moments);
    const negativeMoment = Math.abs(Math.min(0, ...moments));
    const flexureUtilization = Math.max(positiveMoment / Math.max(capacity.positiveCapacity, 1e-9), negativeMoment / Math.max(capacity.negativeCapacity, 1e-9));
    const shearOffset = Math.min(footing.thickness / 2, clearSpan / 2);
    const designShear = Math.max(internalShear(leftFace + shearOffset), internalShear(rightFace - shearOffset));
    const shear = shearCapacity(capacity.dBottom, footing);
    const shearUtilization = designShear / Math.max(shear.total, 1e-9);
    return {
      direction: input.direction, pairLabel: `${input.direction}${index + 1}-${index + 2}`, clearSpan: round(clearSpan, 3), effectiveDepth: round(capacity.dBottom, 1),
      positiveMoment: round(positiveMoment, 2), negativeMoment: round(negativeMoment, 2), positiveMomentCapacity: round(capacity.positiveCapacity, 2), negativeMomentCapacity: round(capacity.negativeCapacity, 2),
      flexureUtilization: round(flexureUtilization, 3), designShear: round(designShear, 2), shearCapacity: round(shear.total, 2), shearUtilization: round(shearUtilization, 3),
      isFlexurePass: flexureUtilization <= 1, isShearPass: shearUtilization <= 1,
    };
  });
}

function checkPunching(footing: FootingDimension, reactions: PileHeadReaction[], centersX: number[], centersY: number[], effectiveDepth: number) {
  const dMetres = effectiveDepth / 1000;
  const columnX = footing.columnLengthX ?? 2;
  const columnY = footing.columnLengthY ?? 2;
  const criticalHalfX = columnX / 2 + dMetres / 2;
  const criticalHalfY = columnY / 2 + dMetres / 2;
  const totalCompression = reactions.reduce((sum, reaction) => sum + Math.max(0, reaction.axialForceP), 0);
  const columnLoad = totalCompression / (centersX.length * centersY.length);
  const criticalPerimeter = 2 * ((columnX + dMetres) + (columnY + dMetres));
  const capacity = 0.25 * Math.sqrt(footing.concreteStrengthFck) * criticalPerimeter * 1000 * effectiveDepth / 1000;
  const checks: FootingPunchingCheckResult[] = [];
  centersY.forEach((cy, yIndex) => centersX.forEach((cx, xIndex) => {
    const inside = reactions.reduce((sum, reaction) => Math.abs(reaction.x - cx) <= criticalHalfX && Math.abs(reaction.y - cy) <= criticalHalfY ? sum + Math.max(0, reaction.axialForceP) : sum, 0);
    const demand = Math.max(0, columnLoad - inside);
    const utilization = demand / Math.max(capacity, 1e-9);
    checks.push({ columnId: `C${yIndex * centersX.length + xIndex + 1}`, columnX: round(cx, 3), columnY: round(cy, 3), criticalPerimeter: round(criticalPerimeter, 3), effectiveDepth: round(effectiveDepth, 1), designShear: round(demand, 2), capacity: round(capacity, 2), utilization: round(utilization, 3), isPass: utilization <= 1 });
  }));
  return checks;
}

export function checkFootingSlab(loadCaseId: string, footing: FootingDimension, reactions: PileHeadReaction[]): FootingCheckResult {
  const columnX = footing.columnLengthX ?? 2;
  const columnY = footing.columnLengthY ?? 2;
  const countX = Math.max(1, Math.round(footing.columnCountX ?? 1));
  const countY = Math.max(1, Math.round(footing.columnCountY ?? 1));
  const spacingX = countX > 1 ? footing.columnSpacingX ?? columnX * 2 : 0;
  const spacingY = countY > 1 ? footing.columnSpacingY ?? columnY * 2 : 0;
  const edgeThicknessX = footing.edgeThicknessX ?? footing.edgeThickness ?? footing.thickness;
  const edgeThicknessY = footing.edgeThicknessY ?? footing.edgeThickness ?? footing.thickness;
  if (columnX <= 0 || columnY <= 0 || columnX >= footing.lengthX || columnY >= footing.lengthY) throw new Error('底版照査では柱寸法を底版寸法より小さい正の値にしてください');
  if ([edgeThicknessX, edgeThicknessY].some((value) => value <= 0 || value > footing.thickness)) throw new Error('テーパー底版の端部厚は0より大きく柱部厚以下にしてください');
  if ((countX - 1) * spacingX + columnX >= footing.lengthX || (countY - 1) * spacingY + columnY >= footing.lengthY) throw new Error('複数柱の配置範囲は底版寸法内に収めてください');
  const positiveInputs = [footing.thickness, footing.concreteStrengthFck, footing.rebarYieldStrength ?? 295, footing.topRebarDiameterX ?? 22, footing.topRebarSpacingX ?? 125, footing.bottomRebarDiameterX ?? 32, footing.bottomRebarSpacingX ?? 125, footing.topRebarDiameterY ?? 32, footing.topRebarSpacingY ?? 125, footing.bottomRebarDiameterY ?? 25, footing.bottomRebarSpacingY ?? 125, footing.shearRebarDiameter ?? 16, footing.shearRebarSpacing ?? 250, footing.shearRebarLegs ?? 2];
  if (positiveInputs.some((value) => !Number.isFinite(value) || value <= 0)) throw new Error('底版照査の厚さ、材料強度、鉄筋径・間隔・脚数は正の値にしてください');
  const centersX = centeredCoordinates(countX, spacingX);
  const centersY = centeredCoordinates(countY, spacingY);
  const inputs: DirectionInput[] = [
    { direction: 'X', footingLength: footing.lengthX, columnDimension: columnX, columnCenters: centersX, effectiveWidth: footing.lengthY, topDiameter: footing.topRebarDiameterX ?? 22, topSpacing: footing.topRebarSpacingX ?? 125, bottomDiameter: footing.bottomRebarDiameterX ?? 32, bottomSpacing: footing.bottomRebarSpacingX ?? 125 },
    { direction: 'Y', footingLength: footing.lengthY, columnDimension: columnY, columnCenters: centersY, effectiveWidth: footing.lengthX, topDiameter: footing.topRebarDiameterY ?? 32, topSpacing: footing.topRebarSpacingY ?? 125, bottomDiameter: footing.bottomRebarDiameterY ?? 25, bottomSpacing: footing.bottomRebarSpacingY ?? 125 },
  ];
  const directions = inputs.map((input) => checkDirection(input, reactions, footing));
  const interColumnChecks = inputs.flatMap((input) => checkInterColumn(input, reactions, footing));
  const effectiveDepth = Math.min(...directions.map((direction) => direction.effectiveDepthBottom));
  const punchingChecks = checkPunching(footing, reactions, centersX, centersY, effectiveDepth);
  const punching = punchingChecks.reduce((governing, check) => check.utilization > governing.utilization ? check : governing);
  const isPass = directions.every((direction) => direction.isFlexurePass && direction.isShearPass) && interColumnChecks.every((check) => check.isFlexurePass && check.isShearPass) && punchingChecks.every((check) => check.isPass);
  return {
    loadCaseId, directions, punching, punchingChecks, interColumnChecks, isPass,
    notes: [
      `${edgeThicknessX < footing.thickness || edgeThicknessY < footing.thickness ? '方向別テーパー底版' : '等厚底版'}：X方向端部厚${edgeThicknessX.toFixed(2)}m、Y方向端部厚${edgeThicknessY.toFixed(2)}m、柱部厚${footing.thickness.toFixed(2)}mとして局部有効高を算定`,
      `柱配置 ${countX}列×${countY}行。張出部は外側柱前面、柱間は最大・最小曲げと柱前面からh/2位置のせん断を照査`,
      '柱間断面は杭反力と各柱へ均等配分した鉛直作用の簡易梁モデルで算定',
      '押抜きせん断は柱ごとの危険周長を照査し、最大照査比を支配値として表示',
      '有効幅換算、上載土・浮力の個別分解、局部荷重分散は別途確認が必要',
    ],
  };
}
