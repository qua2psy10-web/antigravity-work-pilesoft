// 土層および地盤条件の型定義

export type SoilType = 
  | 'sand'      // 砂質土 (S)
  | 'clay'      // 粘性土 (C)
  | 'gravel'    // 礫質土 (G)
  | 'rock';     // 岩盤 (R)

export interface SoilLayer {
  id: string;
  name: string;
  depthTop: number;       // 層上面深度 (m) - GLからの深さ
  depthBottom: number;    // 層下面深度 (m) - GLからの深さ
  thickness: number;     // 層厚 (m)
  soilType: SoilType;
  nValue: number;         // 平均N値
  unitWeight: number;    // 湿潤単位体積重量 γ (kN/m³)
  unitWeightSat: number; // 飽和単位体積重量 γsat (kN/m³)
  cohesion?: number;      // 粘着力 c (kN/m²) - 主に粘性土用 (c = 6N ~ 10N等)
  internalFrictionAngle?: number; // 内部摩擦角 φ (deg) - 主に砂質土用 (φ = 15 + √(15N)等)
  deformationModulusE0?: number; // 常時の地盤変形係数 αE0 (kN/m²)。未指定時は 2800N
  pyAlphaK?: number;    // 単杭の水平地盤反力係数補正 αk。未指定時は 1.5
  pyEtaK?: number;      // 群杭の水平地盤反力係数補正 ηk。未指定時は 2/3
  pyAlphaP?: number;    // 単杭の水平地盤反力度上限補正 αp。未指定時は土質・N値から自動
  pyEtaP?: number;      // 群杭の水平地盤反力度上限補正 ηp。未指定時は杭間隔から自動
  pyRearRowFactor?: number; // 砂質地盤の後列杭上限低減。未指定時は 0.5
  fc?: number;           // 細粒分含有率 Fc (%) - 液状化判定用
  d50?: number;          // 平均粒径 D50 (mm) - 液状化判定用
  plasticityIndex?: number; // 塑性指数 Ip - 細粒分を含む土の液状化判定用
  isLiquefiable?: boolean; // 液状化対象層か
  deLevel1?: number;     // レベル1低減係数 De (自動算定または手動入力)
  deLevel2?: number;     // レベル2低減係数 De
}

export type LiquefactionApplicability =
  | 'candidate'
  | 'not_selected'
  | 'above_groundwater'
  | 'below_20m'
  | 'soil_type'
  | 'dense_soil'
  | 'fine_content';

export interface LiquefactionResult {
  layerId: string;
  applicability: LiquefactionApplicability;
  applicabilityReason: string;
  isLiquefied: boolean;
  midDepth: number;
  totalOverburden: number;      // 層中央の全上載圧 σv (kN/m²)
  effectiveOverburden: number;  // 層中央の有効上載圧 σv' (kN/m²)
  normalizedNValue: number;     // 換算N値 N1
  resistanceRatioR: number;     // 動的せん断強度比 R
  depthReductionRd: number;     // 深さ方向低減係数 rd
  stressRatioL1: number;        // L1地震時せん断応力比 L
  stressRatioL2: number;        // L2地震時せん断応力比 L
  flLevel1: number;             // L1液状化抵抗率 FL
  flLevel2: number;             // L2液状化抵抗率 FL
  flValue: number;              // 後方互換用: flLevel2
  deLevel1: number;
  deLevel2: number;
  isManualDeLevel1: boolean;
  isManualDeLevel2: boolean;
}

export interface GroundCondition {
  groundWaterLevel: number; // 地下水位 GL-m
  seismicIntensityL1: number; // レベル1 設計水平震度 kh (例: 0.20)
  seismicIntensityL2Type1: number; // レベル2 タイプI 設計水平震度 khgL (例: 0.80)
  seismicIntensityL2Type2: number; // レベル2 タイプII 設計水平震度 khgL (例: 1.60)
  groundType: 'I' | 'II' | 'III'; // 地盤種別（I種：良質、II種：普通、III種：軟弱）
  characteristicPeriodTg?: number; // 地盤の固有周期 Tg (s)
  layers: SoilLayer[];
}
