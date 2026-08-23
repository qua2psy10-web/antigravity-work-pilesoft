import { BuoyancyResult } from '../types/calculation';
import { LoadCase } from '../types/load';
import { FootingDimension } from '../types/pile';

const round = (value: number, digits = 2) => Number(value.toFixed(digits));

/**
 * 地下水位に応じた底版・脚柱の静水圧浮力を算定する簡易モデル。
 * 水位はGLから下向きを正、footing.depthGLは底版下面深度とする。
 */
export function calculateBuoyancy(
  footing: FootingDimension,
  loadCase: LoadCase,
  defaultWaterLevelGL: number,
): BuoyancyResult {
  const mode = loadCase.buoyancyMode ?? 'ignore';
  const waterLevelGL = loadCase.waterLevelGL ?? defaultWaterLevelGL;
  const gammaWater = footing.unitWeightWater ?? 9.8;
  const planArea = footing.lengthX * footing.lengthY;
  const footingVolume = planArea * footing.thickness;
  const footingGrossWeight = footingVolume * footing.unitWeightConcrete;
  const includedFootingWeight = loadCase.includeFootingWeight === false ? 0 : footingGrossWeight;
  const footingTopDepth = footing.depthGL - footing.thickness;
  const waterHeightAboveFootingBottom = Math.max(0, footing.depthGL - waterLevelGL);
  const footingSubmergedHeight = Math.min(footing.thickness, waterHeightAboveFootingBottom);
  const footingBuoyantForce = planArea * footingSubmergedHeight * gammaWater;
  const columnSubmergedHeight = Math.max(0, footingTopDepth - waterLevelGL);
  const columnCount = Math.max(1, Math.round(footing.columnCountX ?? 1)) *
    Math.max(1, Math.round(footing.columnCountY ?? 1));
  const columnPlanArea = (footing.columnLengthX ?? 0) * (footing.columnLengthY ?? 0) * columnCount;
  const columnBuoyantForce = columnPlanArea * columnSubmergedHeight * gammaWater;
  const totalPotentialBuoyantForce = footingBuoyantForce + columnBuoyantForce;
  const appliedBuoyantForce = mode === 'consider' ? totalPotentialBuoyantForce : 0;
  const designVerticalForce = loadCase.verticalForceV + includedFootingWeight - appliedBuoyantForce;

  if (![waterLevelGL, gammaWater, planArea, footing.thickness, loadCase.verticalForceV].every(Number.isFinite)) {
    throw new Error('浮力計算の水位、単位体積重量、底版寸法および鉛直力は有限値で入力してください');
  }
  if (gammaWater <= 0 || planArea <= 0 || footing.thickness <= 0) {
    throw new Error('浮力計算の水の単位体積重量および底版寸法は正の値にしてください');
  }

  return {
    mode,
    waterLevelGL: round(waterLevelGL, 3),
    waterHeightAboveFootingBottom: round(waterHeightAboveFootingBottom, 3),
    footingSubmergedHeight: round(footingSubmergedHeight, 3),
    columnSubmergedHeight: round(columnSubmergedHeight, 3),
    footingGrossWeight: round(footingGrossWeight),
    includedFootingWeight: round(includedFootingWeight),
    footingBuoyantForce: round(footingBuoyantForce),
    columnBuoyantForce: round(columnBuoyantForce),
    totalPotentialBuoyantForce: round(totalPotentialBuoyantForce),
    appliedBuoyantForce: round(appliedBuoyantForce),
    inputVerticalForce: round(loadCase.verticalForceV),
    designVerticalForce: round(designVerticalForce),
    notes: [
      '底版浮力は水位以下の底版排水体積×水の単位体積重量で算定',
      '水位が底版上面より高い場合は柱断面積×浸水高さの脚柱浮力を加算',
      '上載土の有効重量、土被り形状および躯体開口による排水体積控除は別途確認',
    ],
  };
}
