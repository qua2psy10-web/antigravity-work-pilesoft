import { PileSpecification } from '../types/pile';
import { LoadCase } from '../types/load';
import { SectionStressCheckResult } from '../types/calculation';
import { resolvePileSectionAtDepth } from './pileSection';

const roundStress = (value: number) => Number(value.toFixed(2));

/**
 * 杭体の断面応力度照査 (RC杭・鋼管杭)
 * 道路橋示方書・同解説 IV 下部構造編 準拠
 */

export function checkPileSectionStress(
  spec: PileSpecification,
  loadCase: LoadCase,
  pileNodeId: string,
  maxMomentM: number,
  maxMomentDepthZ: number,
  axialForceN: number,
  maxShearForceS: number
): SectionStressCheckResult {
  const stressFactor = loadCase.allowableStressFactor; // 許容応力度割増係数 (常時1.0, 地震時1.50)
  const resolvedSection = resolvePileSectionAtDepth(spec, maxMomentDepthZ);
  const sectionSpec = resolvedSection.spec;
  const D = sectionSpec.diameter; // m
  const A = sectionSpec.crossSectionAreaA; // m²
  const I = sectionSpec.momentOfInertiaI;   // m⁴
  if (!Number.isFinite(D) || D <= 0 || !Number.isFinite(A) || A <= 0 || !Number.isFinite(I) || I <= 0) {
    throw new Error('断面照査には杭径、断面積、断面二次モーメントの正しい入力が必要です');
  }
  const Z = (2.0 * I) / D;           // 断面係数 Z = I / (D/2) (m³)

  const notes: string[] = [];
  let isPass = true;

  if (sectionSpec.pileType === 'sc') {
    // SC杭はコンクリートを基準とした換算断面でひずみを求め、鋼管応力度をn倍する。
    const modulusRatio = sectionSpec.steelModulusRatio ?? 6;
    const allowableSigCa = (sectionSpec.allowableCompressiveStress ?? (sectionSpec.concreteStrengthFck ?? 80) / 3) * stressFactor;
    const allowableSteel = (sectionSpec.allowableSteelStress ?? (sectionSpec.steelYieldStrength === 315 ? 185 : 140)) * stressFactor;
    const allowableTau = (sectionSpec.allowableShearStress ?? 1.7) * stressFactor;
    const N_N = axialForceN * 1000;
    const M_Nmm = Math.abs(maxMomentM) * 1e6;
    const S_N = Math.abs(maxShearForceS) * 1000;
    const A_mm2 = A * 1e6;
    const Z_mm3 = Z * 1e9;
    const axialStress = N_N / A_mm2;
    const bendingStress = M_Nmm / Z_mm3;
    const concreteStress = Math.max(0, axialStress + bendingStress);
    const steelStress = modulusRatio * Math.max(
      Math.abs(axialStress + bendingStress),
      Math.abs(axialStress - bendingStress),
    );
    const concreteAreaMm2 = Math.max(1, (resolvedSection.concreteArea ?? A) * 1e6);
    const shearStress = 4 * S_N / (3 * concreteAreaMm2);
    const sigC = roundStress(concreteStress);
    const sigS = roundStress(steelStress);
    const tau = roundStress(shearStress);
    if (sigC > allowableSigCa) {
      isPass = false;
      notes.push(`SCコンクリート圧縮応力度が許容値を超過 (σc=${sigC} > σca=${allowableSigCa.toFixed(1)} N/mm²)`);
    }
    if (sigS > allowableSteel) {
      isPass = false;
      notes.push(`SC外殻鋼管応力度が許容値を超過 (σs=${sigS} > σsa=${allowableSteel.toFixed(1)} N/mm²)`);
    }
    if (tau > allowableTau) {
      isPass = false;
      notes.push(`SCコンクリートせん断応力度が許容値を超過 (τ=${tau} > τa=${allowableTau.toFixed(2)} N/mm²)`);
    }
    if (isPass) notes.push('SC合成断面のコンクリート・外殻鋼管許容応力度を満足しています (OK)');
    notes.push(`照査断面 z=${maxMomentDepthZ.toFixed(2)}m、鋼管t=${(sectionSpec.wallThickness ?? 0).toFixed(1)}mm、換算係数n=${modulusRatio.toFixed(1)}`);
    return {
      loadCaseId: loadCase.id,
      loadCaseName: loadCase.name,
      pileNodeId,
      maxMomentM,
      maxMomentDepthZ,
      axialForceN,
      maxShearForceS,
      compressiveStressC: sigC,
      allowableCompressiveStressC: roundStress(allowableSigCa),
      steelStressSigma: sigS,
      allowableSteelStressSigma: roundStress(allowableSteel),
      shearStressTau: tau,
      allowableShearStressTau: roundStress(allowableTau),
      isPass,
      notes,
    };
  }

  if (sectionSpec.pileType === 'cast_in_place_rc' || sectionSpec.pileType === 'phc') {
    // === 場所打ちRC杭 / 既製コンクリート杭の照査 ===
    const fck = sectionSpec.concreteStrengthFck || 24.0; // N/mm²
    
    // 基本許容応力度 (道示IV)
    const baseSigCa = sectionSpec.allowableCompressiveStress ?? fck / 3.0;
    const baseSigSa = sectionSpec.allowableTensileStress ?? 180.0;
    const baseTauA = sectionSpec.allowableShearStress ?? 0.36;

    const allowableSigCa = baseSigCa * stressFactor;
    const allowableSigSa = baseSigSa * stressFactor;
    const allowableTauA = baseTauA * stressFactor;

    // 断面力 (単位変換: kN -> N, m -> mm)
    const N_N = axialForceN * 1000; // 圧縮正・引抜負を保持する
    const M_Nmm = Math.abs(maxMomentM) * 1e6;
    const S_N = Math.abs(maxShearForceS) * 1000;
    const A_mm2 = A * 1e6;
    const Z_mm3 = Z * 1e9;

    // 換算全断面での応力度略算 (道示実務簡便法)
    const axialStress = N_N / A_mm2;
    const sig_c = Math.max(0, axialStress + (M_Nmm / Z_mm3));
    const sig_s = sectionSpec.pileType === 'phc'
      ? M_Nmm / Z_mm3 - axialStress - (sectionSpec.effectivePrestress ?? 8)
      : M_Nmm / (Z_mm3 * 0.8) - axialStress;
    const tau = (4.0 * S_N) / (3.0 * A_mm2);

    const sigC_val = parseFloat(sig_c.toFixed(2));
    const sigS_val = parseFloat(Math.max(0, sig_s).toFixed(2));
    const tau_val = parseFloat(tau.toFixed(2));

    if (sigC_val > allowableSigCa) {
      isPass = false;
      notes.push(`コンクリート圧縮応力度が許容値を超過 (σc=${sigC_val} > σca=${allowableSigCa.toFixed(1)} N/mm²)`);
    }
    if (sigS_val > allowableSigSa) {
      isPass = false;
      notes.push(`${sectionSpec.pileType === 'phc' ? 'PHC引張縁応力度' : '主鉄筋引張応力度'}が許容値を超過 (σt=${sigS_val} > σta=${allowableSigSa.toFixed(1)} N/mm²)`);
    }
    if (tau_val > allowableTauA) {
      isPass = false;
      notes.push(`コンクリートせん断応力度が許容値を超過 (τ=${tau_val} > τa=${allowableTauA.toFixed(2)} N/mm²)。帯鉄筋の増強が必要です`);
    }

    if (isPass) {
      notes.push('すべての許容応力度を満足しています (OK)');
    }
    if (sectionSpec.pileType === 'phc') {
      notes.push(`有効プレストレス σce=${(sectionSpec.effectivePrestress ?? 8).toFixed(2)}N/mm²を引張縁応力度から控除`);
    }

    return {
      loadCaseId: loadCase.id,
      loadCaseName: loadCase.name,
      pileNodeId,
      maxMomentM,
      maxMomentDepthZ,
      axialForceN,
      maxShearForceS,
      compressiveStressC: sigC_val,
      allowableCompressiveStressC: parseFloat(allowableSigCa.toFixed(2)),
      tensileStressS: sigS_val,
      allowableTensileStressS: parseFloat(allowableSigSa.toFixed(2)),
      shearStressTau: tau_val,
      allowableShearStressTau: parseFloat(allowableTauA.toFixed(2)),
      isPass,
      notes,
    };
  } else {
    // === 鋼管杭 / H形鋼杭の照査 ===
    const baseSteelSigA = sectionSpec.allowableCompressiveStress ?? 140.0;
    const baseSteelTauA = sectionSpec.allowableShearStress ?? 80.0;
    const allowableSteelSigA = baseSteelSigA * stressFactor;
    const allowableSteelTauA = baseSteelTauA * stressFactor;

    const N_N = axialForceN * 1000;
    const M_Nmm = Math.abs(maxMomentM) * 1e6;
    const S_N = Math.abs(maxShearForceS) * 1000;
    const A_mm2 = A * 1e6;
    const Z_mm3 = Z * 1e9;

    const axialStress = N_N / A_mm2;
    const bendingStress = M_Nmm / Z_mm3;
    const sigma = Math.max(
      Math.abs(axialStress + bendingStress),
      Math.abs(axialStress - bendingStress)
    );
    const tau = (2.0 * S_N) / A_mm2;

    const sig_val = parseFloat(sigma.toFixed(2));
    const tau_val = parseFloat(tau.toFixed(2));

    if (sig_val > allowableSteelSigA) {
      isPass = false;
      notes.push(`鋼材合成応力度が許容値を超過 (σ=${sig_val} > σa=${allowableSteelSigA.toFixed(1)} N/mm²)`);
    }
    if (tau_val > allowableSteelTauA) {
      isPass = false;
      notes.push(`鋼材せん断応力度が許容値を超過 (τ=${tau_val} > τa=${allowableSteelTauA.toFixed(1)} N/mm²)`);
    }

    if (isPass) {
      notes.push('鋼材許容応力度を満足しています (OK)');
    }
    if (sectionSpec.wallThickness) {
      notes.push(`照査断面 z=${maxMomentDepthZ.toFixed(2)}m、t=${sectionSpec.wallThickness.toFixed(1)}mm`);
    }

    return {
      loadCaseId: loadCase.id,
      loadCaseName: loadCase.name,
      pileNodeId,
      maxMomentM,
      maxMomentDepthZ,
      axialForceN,
      maxShearForceS,
      steelStressSigma: sig_val,
      allowableSteelStressSigma: parseFloat(allowableSteelSigA.toFixed(2)),
      steelShearStressTau: tau_val,
      allowableSteelShearStressTau: parseFloat(allowableSteelTauA.toFixed(2)),
      isPass,
      notes,
    };
  }
}
