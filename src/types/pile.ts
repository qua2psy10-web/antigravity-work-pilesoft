// 杭仕様および杭配置の型定義

export type PileType = 
  | 'cast_in_place_rc'  // 場所打ち杭 (RC)
  | 'steel_pipe'        // 鋼管杭
  | 'phc'               // PHC杭 (高強度プレストレストコンクリート杭)
  | 'sc'                // SC杭 (外殻鋼管付きコンクリート杭)
  | 'sc_phc'            // SC杭＋PHC杭の複合杭
  | 'steel_soil_cement' // 鋼管ソイルセメント杭
  | 'h_beam'            // H形鋼杭
  | 'rotary_steel';     // 回転杭工法

export type PileMethod =
  | 'cast_in_place'     // 場所打ち杭工法 (オールケーシング/リバース/アースドリル)
  | 'driven_hammer'     // 打込み杭工法 (打撃/油圧ハンマ)
  | 'driven_vibro'      // 打込み杭工法 (バイブロハンマ)
  | 'inner_excavation'  // 中掘り杭工法 (セメントミルク攪拌方式/最終打撃)
  | 'pre_boring'        // プレボーリング杭工法
  | 'soil_cement'       // 鋼管ソイルセメント杭工法
  | 'rotary';           // 回転圧入工法

export type PileBearingType =
  | 'end_bearing'       // 支持杭
  | 'friction'          // 摩擦杭
  | 'semi_end_bearing'; // 支持杭と同等な安全率を有する摩擦杭

export type PileHeadJointType =
  | 'rigid'             // 剛結 (結合方法A または 結合方法B)
  | 'hinge'             // ヒンジ結合
  | 'semi_rigid';       // 弾性バネ結合

export type PileHeadConnectionMethod = 'A' | 'B';

export interface PileHeadRebarLayer {
  id: string;
  type: 'anchor' | 'welded'; // 定着鉄筋 / 杭外周への溶接鉄筋
  diameter: number;          // 鉄筋径 d (mm)
  count: number;             // 本数
  cover: number;             // 仮想RC断面外縁から鉄筋中心まで (mm)
  allowableTensileStress: number; // 常時許容引張応力度 σsa (N/mm²)
  bondStress: number;        // 許容付着応力度 τoa (N/mm²)
  availableAnchorageLength: number; // フーチング内で確保できる定着長 (mm)
  weldLegSize?: number;      // すみ肉溶接脚長 λ (mm)
  allowableWeldShearStress?: number; // 許容せん断応力度 τsa (N/mm²)
  providedWeldLength?: number; // 1本当たりの実溶接長 (mm)
}

export interface PileHeadJointSpecification {
  method: PileHeadConnectionMethod;
  embedmentLength: number;       // 杭のフーチング内埋込み長 L (mm)
  verticalEffectiveDepth: number;// 鉛直押抜きせん断の有効厚 h (mm)
  pulloutEffectiveDepth: number; // 引抜きせん断の抵抗厚 ht (mm、方法A)
  horizontalEffectiveDepth?: number; // 水平押抜きの有効厚 h' (mm、未指定は端距離から算定)
  virtualSectionDiameter?: number; // 仮想RC断面直径 Do (mm、方法B)
  rebarLayers?: PileHeadRebarLayer[];
}

export interface PileSectionSegment {
  id: string;
  depthTop: number;          // 杭頭からの区間上端 z (m)
  depthBottom: number;       // 杭頭からの区間下端 z (m)
  wallThickness: number;     // 鋼管肉厚 t (mm)
  corrosionAllowance?: number; // 外側腐食代 (mm)
  steelYieldStrength?: number;  // 区間ごとの降伏強度 σy (N/mm²)
  pcSteelArea?: number;         // PHC杭のPC鋼材量 Ap (cm²)
  pcSteelRadius?: number;       // PHC杭のPC鋼材配置半径 rp (mm)
  concreteInfilled?: boolean;   // 杭中空部の中詰めコンクリート有無
  sectionPileType?: 'sc' | 'phc'; // 複合杭における区間杭種
  concreteWallThickness?: number; // SC/PHCコンクリート厚 (mm)
  effectivePrestress?: number;  // PHC区間の有効プレストレス σce (N/mm²)
  phcClass?: 'A' | 'B' | 'C';   // PHC区間の種別
  pcSteelYieldStrength?: number; // 区間PC鋼材降伏強度 (N/mm²)
  pcSteelUltimateStrength?: number; // 区間PC鋼材引張強度 (N/mm²)
  modulusE?: number;             // 区間ヤング係数 E (kN/m²)
}

export interface PileSpecification {
  id: string;
  pileType: PileType;
  method: PileMethod;
  bearingType: PileBearingType;
  diameter: number;         // 杭径 D (m, 例: 1.0, 1.2, 1.5)
  steelPipeDiameter?: number; // 鋼管ソイルセメント杭の鋼管径 (m)。diameter は固化体径
  length: number;           // 杭長 L (m)
  wallThickness?: number;   // 鋼管肉厚 t (mm, 鋼管杭用)
  corrosionAllowance?: number; // 腐食代 (mm, 鋼管杭用, 例: 1.0mm)
  modulusE: number;         // ヤング係数 E (kN/m², 例: RC=2.5e7, 鋼材=2.0e8)
  momentOfInertiaI: number; // 断面二次モーメント I (m⁴)
  crossSectionAreaA: number;// 断面積 A (m²)
  axialSpringKvOverride?: number; // 軸方向バネ定数 Kv の直接指定値 (kN/m)。未指定時は自動算定
  concreteStrengthFck?: number; // 設計基準強度 σck (N/mm², 例: 24, 30)
  phcClass?: 'A' | 'B' | 'C';   // PHC杭種別
  phcWallThickness?: number;    // PHC杭厚さ t (mm)
  effectivePrestress?: number;  // 有効プレストレス σce (N/mm²)
  pcSteelArea?: number;         // PC鋼材量 Ap (cm²)
  pcSteelRadius?: number;       // PC鋼材配置半径 rp (mm)
  pcSteelYieldStrength?: number; // PC鋼材降伏強度 σpy (N/mm²)
  pcSteelUltimateStrength?: number; // PC鋼材引張強度 σpu (N/mm²)
  pcSteelModulusE?: number;     // PC鋼材ヤング係数 Ep (N/mm²)
  infillConcreteLength?: number; // 杭頭からの中詰めコンクリート長 (m)
  scConcreteWallThickness?: number; // SC杭コンクリート厚 (mm)
  steelModulusRatio?: number;    // SC杭の鋼材/コンクリートヤング係数比 n
  rebarType?: string;       // 主鉄筋種類 (SD345, SD390, SD490)
  rebarDiameter?: number;   // 主鉄筋径 D (mm, 例: 25, 29, 32)
  rebarCount?: number;      // 主鉄筋本数
  rebarCover?: number;      // かぶり厚 (mm, 例: 100)
  stirrupDiameter?: number; // 帯鉄筋径 (mm, 例: 13, 16)
  stirrupPitch?: number;    // 帯鉄筋ピッチ (mm, 例: 150)
  allowableCompressiveStress?: number; // 許容圧縮応力度 (N/mm²)
  allowableTensileStress?: number;     // 許容引張鉄筋応力度 (N/mm²)
  allowableShearStress?: number;       // 許容せん断応力度 (N/mm²)
  allowableSteelStress?: number;       // SC外殻鋼管の許容応力度 (N/mm²)
  allowableSteelShearStress?: number;  // SC外殻鋼管の許容せん断応力度 (N/mm²)
  steelYieldStrength?: number;         // 鋼管の降伏強度 σy (N/mm², 例: SKK400=235, SKK490=315)
  sectionSegments?: PileSectionSegment[]; // 杭頭からの鋼管板厚・材質区分
  pileHeadJoint?: PileHeadJointSpecification; // 杭頭結合方法A/Bと補強・定着条件
}

export interface PileNode {
  id: string;
  rowIndex: number;     // 行番号 (Y方向)
  colIndex: number;     // 列番号 (X方向)
  x: number;            // フーチング重心からのX座標 (m, 橋軸方向または直角方向)
  y: number;            // フーチング重心からのY座標 (m)
  inclinationAngle: number; // 傾斜角 θ (deg, 0:鉛直, 正:外開き/傾斜)
  isOmitted?: boolean;  // 中抜きフラグ
  pileSpecId: string;   // 適用する杭仕様ID
  constructionRole?: 'existing' | 'added'; // 補強基礎の施工段階区分（未指定は既設相当）
}

export interface FootingDimension {
  lengthX: number;      // フーチング長さ Lx (m)
  lengthY: number;      // フーチング幅 Ly (m)
  thickness: number;    // フーチング厚 Df (m)
  depthGL: number;      // フーチング底面深さ GL-m (杭頭位置)
  embedmentDepth: number; // 根入れ深さ (m)
  concreteStrengthFck: number; // フーチングコンクリート強度 (N/mm²)
  unitWeightConcrete: number; // 単位体積重量 (kN/m³, 通常 24.5)
  unitWeightWater?: number; // 水の単位体積重量 (kN/m³, 通常 9.8)
  columnLengthX?: number; // 橋脚柱・躯体幅 X方向 (m)
  columnLengthY?: number; // 橋脚柱・躯体幅 Y方向 (m)
  edgeThickness?: number; // テーパー底版の端部厚 (m)。未指定時は等厚
  edgeThicknessX?: number; // X方向端部厚 (m)
  edgeThicknessY?: number; // Y方向端部厚 (m)
  columnCountX?: number; // X方向の柱本数
  columnCountY?: number; // Y方向の柱本数
  columnSpacingX?: number; // X方向の柱中心間隔 (m)
  columnSpacingY?: number; // Y方向の柱中心間隔 (m)
  rebarYieldStrength?: number; // 底版主鉄筋の降伏強度 (N/mm²)
  topRebarDiameterX?: number; // X方向上側主鉄筋径 (mm)
  topRebarSpacingX?: number; // X方向上側主鉄筋ピッチ (mm)
  bottomRebarDiameterX?: number; // X方向下側主鉄筋径 (mm)
  bottomRebarSpacingX?: number; // X方向下側主鉄筋ピッチ (mm)
  topRebarDiameterY?: number; // Y方向上側主鉄筋径 (mm)
  topRebarSpacingY?: number; // Y方向上側主鉄筋ピッチ (mm)
  bottomRebarDiameterY?: number; // Y方向下側主鉄筋径 (mm)
  bottomRebarSpacingY?: number; // Y方向下側主鉄筋ピッチ (mm)
  topRebarCover?: number; // 上側主鉄筋かぶり (mm)
  bottomRebarCover?: number; // 下側主鉄筋かぶり (mm)
  shearRebarDiameter?: number; // 斜引張鉄筋径 (mm)
  shearRebarSpacing?: number; // 斜引張鉄筋間隔 (mm)
  shearRebarLegs?: number; // 単位幅内で有効な斜引張鉄筋の脚数
}
