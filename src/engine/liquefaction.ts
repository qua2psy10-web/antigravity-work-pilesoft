import { LiquefactionApplicability, LiquefactionResult, SoilLayer } from '../types/soil';

/**
 * 液状化判定 (FL法) および低減係数 De の算定
 * 道路橋示方書・同解説 V 耐震設計編を参照した簡易式
 */

const round = (value: number, digits: number) => Number(value.toFixed(digits));

function calculateVerticalStressAtDepth(
  layers: SoilLayer[],
  depth: number,
  groundWaterLevel: number,
): { total: number; effective: number } {
  let total = 0;
  for (const layer of layers) {
    const top = Math.max(0, layer.depthTop);
    const bottom = Math.min(depth, layer.depthBottom);
    if (bottom <= top) continue;
    const wetBottom = Math.min(bottom, groundWaterLevel);
    const wetThickness = Math.max(0, wetBottom - top);
    const saturatedTop = Math.max(top, groundWaterLevel);
    const saturatedThickness = Math.max(0, bottom - saturatedTop);
    total += wetThickness * layer.unitWeight + saturatedThickness * layer.unitWeightSat;
  }
  const porePressure = 9.8 * Math.max(0, depth - groundWaterLevel);
  return { total, effective: Math.max(1, total - porePressure) };
}

function determineApplicability(
  layer: SoilLayer,
  midDepth: number,
  groundWaterLevel: number,
): { applicability: LiquefactionApplicability; reason: string } {
  if (!layer.isLiquefiable) return { applicability: 'not_selected', reason: '液状化検討対象に未指定' };
  if (midDepth <= groundWaterLevel) return { applicability: 'above_groundwater', reason: '地下水位より上' };
  if (midDepth > 20) return { applicability: 'below_20m', reason: '地表面から20m以深' };
  if (layer.soilType !== 'sand' && layer.soilType !== 'gravel') {
    return { applicability: 'soil_type', reason: '砂質土・礫質土以外' };
  }
  if (layer.nValue >= 30) return { applicability: 'dense_soil', reason: 'N値30以上' };
  if ((layer.fc ?? 0) > 35 && (layer.plasticityIndex ?? 15) >= 15) {
    return { applicability: 'fine_content', reason: 'Fc>35%かつIp>=15' };
  }
  return { applicability: 'candidate', reason: '液状化判定対象' };
}

export function liquefactionReductionFactor(fl: number, depth: number): number {
  if (fl >= 1.0) return 1.0;
  if (depth <= 10) {
    if (fl <= 0.6) return 0.0;
    if (fl <= 0.8) return 1 / 3;
    return 2 / 3;
  }
  if (depth <= 20) {
    if (fl <= 0.6) return 1 / 3;
    return 2 / 3;
  }
  return 1.0;
}

/**
 * 各土層の液状化判定とDe値を算定
 */
export function calculateLiquefaction(
  layers: SoilLayer[],
  groundWaterLevel: number,
  seismicIntensityL1: number = 0.2,
  seismicIntensityL2: number = 0.8
): LiquefactionResult[] {
  return layers.map((layer) => {
    const midDepth = (layer.depthTop + layer.depthBottom) / 2;
    const stresses = calculateVerticalStressAtDepth(layers, midDepth, groundWaterLevel);
    const applicability = determineApplicability(layer, midDepth, groundWaterLevel);

    // 液状化対象層か判定:
    // 1. 地下水位以深
    // 2. 地表面から20m以浅
    // 3. 砂質土(S) または 礫質土(G)
    // 4. 細粒分含有率 Fc <= 35% または 塑性指数 Ip < 15
    if (applicability.applicability !== 'candidate') {
      return {
        layerId: layer.id,
        applicability: applicability.applicability,
        applicabilityReason: applicability.reason,
        isLiquefied: false,
        midDepth: round(midDepth, 2),
        totalOverburden: round(stresses.total, 2),
        effectiveOverburden: round(stresses.effective, 2),
        normalizedNValue: 0,
        resistanceRatioR: 0,
        depthReductionRd: round(Math.max(0.5, 1 - 0.015 * midDepth), 3),
        stressRatioL1: 0,
        stressRatioL2: 0,
        flLevel1: 99,
        flLevel2: 99,
        flValue: 99.0,
        deLevel1: 1.0,
        deLevel2: 1.0,
        isManualDeLevel1: false,
        isManualDeLevel2: false,
      };
    }

    // 動的せん断強度比 R の簡易算定 (道示V)
    // N1 = 170 * N / (σv' + 70)
    const sigVp = Math.max(20, stresses.effective);
    const n1 = Math.min(50, (170 * layer.nValue) / (sigVp + 70));
    
    // 動的せん断強度比 R
    let R = 0.088 * Math.sqrt(n1 / 1.7);
    if (layer.fc && layer.fc > 5) {
      // 細粒分補正
      const deltaR = 0.0035 * layer.fc;
      R += deltaR;
    }
    R = Math.max(0.1, Math.min(0.6, R));

    // 地震時せん断応力比 L
    // L1: L = (kh / g) * (σv / σv') * rd
    const rd = Math.max(0.5, 1.0 - 0.015 * midDepth);
    const l1_stress = seismicIntensityL1 * (stresses.total / sigVp) * rd;
    const l2_stress = seismicIntensityL2 * (stresses.total / sigVp) * rd;

    const fl_l1 = Math.max(0.1, R / Math.max(0.05, l1_stress));
    const fl_l2 = Math.max(0.1, R / Math.max(0.05, l2_stress));

    const de1 = layer.deLevel1 ?? liquefactionReductionFactor(fl_l1, midDepth);
    const de2 = layer.deLevel2 ?? liquefactionReductionFactor(fl_l2, midDepth);

    return {
      layerId: layer.id,
      applicability: applicability.applicability,
      applicabilityReason: applicability.reason,
      isLiquefied: fl_l2 < 1.0,
      midDepth: round(midDepth, 2),
      totalOverburden: round(stresses.total, 2),
      effectiveOverburden: round(stresses.effective, 2),
      normalizedNValue: round(n1, 2),
      resistanceRatioR: round(R, 3),
      depthReductionRd: round(rd, 3),
      stressRatioL1: round(l1_stress, 3),
      stressRatioL2: round(l2_stress, 3),
      flLevel1: round(fl_l1, 2),
      flLevel2: round(fl_l2, 2),
      flValue: round(fl_l2, 2),
      deLevel1: round(de1, 3),
      deLevel2: round(de2, 3),
      isManualDeLevel1: layer.deLevel1 !== undefined,
      isManualDeLevel2: layer.deLevel2 !== undefined,
    };
  });
}
