import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Download,
  FileJson,
  FileText,
  Printer,
} from 'lucide-react';
import { ProjectData } from '../../samples/defaultProjects';
import { CalculationResult, MomentCurvatureState, SectionStressCheckResult } from '../../types/calculation';
import { calculateLiquefaction } from '../../engine/liquefaction';
import { calculateBearingCapacity } from '../../engine/bearingCapacity';

interface ReportViewProps {
  projectData: ProjectData;
  results: CalculationResult[];
}

type ChapterStatus = 'complete' | 'partial';
interface Chapter {
  id: string;
  number: number;
  label: string;
  status: ChapterStatus;
}

const chapters: Chapter[] = [
  { id: 'report-conditions', number: 1, label: '設計条件', status: 'complete' },
  { id: 'report-stability', number: 2, label: '安定計算', status: 'complete' },
  { id: 'report-section', number: 3, label: '断面計算', status: 'complete' },
  { id: 'report-summary', number: 4, label: '結果一覧', status: 'complete' },
  { id: 'report-preliminary', number: 5, label: '予備計算', status: 'complete' },
  { id: 'report-joint', number: 6, label: '杭頭結合', status: 'complete' },
  { id: 'report-l2', number: 7, label: 'レベル2地震時', status: 'partial' },
  { id: 'report-footing', number: 8, label: '底版照査', status: 'partial' },
  { id: 'report-springs', number: 9, label: '基礎バネ', status: 'complete' },
];

const fmt = (value: number | undefined, digits = 1) =>
  value === undefined || !Number.isFinite(value)
    ? '-'
    : value.toLocaleString('ja-JP', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });

const formatGl = (depth: number | undefined) =>
  depth === undefined || !Number.isFinite(depth)
    ? '-'
    : `GL${depth >= 0 ? '-' : '+'}${Math.abs(depth).toFixed(2)} m`;

const pileTypeLabel: Record<string, string> = {
  cast_in_place_rc: '場所打ちRC杭',
  steel_pipe: '鋼管杭',
  phc: 'PHC杭',
  sc: 'SC杭',
  sc_phc: 'SC＋PHC複合杭',
  steel_soil_cement: '鋼管ソイルセメント杭',
  h_beam: 'H形鋼杭',
  rotary_steel: '回転杭',
};

const methodLabel: Record<string, string> = {
  cast_in_place: '場所打ち杭工法',
  driven_hammer: '打込み杭工法（打撃）',
  driven_vibro: '打込み杭工法（バイブロ）',
  inner_excavation: '中掘り杭工法',
  pre_boring: 'プレボーリング杭工法',
  soil_cement: '鋼管ソイルセメント杭工法',
  rotary: '回転圧入工法',
};

const soilTypeLabel: Record<string, string> = {
  sand: '砂質土',
  clay: '粘性土',
  gravel: '礫質土',
  rock: '岩盤',
};

const momentStateLabel: Record<MomentCurvatureState, string> = {
  elastic: '弾性',
  cracked: 'ひび割れ後',
  yielded: '降伏後',
  fully_plastic: '全塑性到達',
  ultimate_exceeded: '終局超過',
};

const governingCheck = (result: CalculationResult) =>
  result.sectionChecks.reduce<SectionStressCheckResult | undefined>(
    (current, check) =>
      !current || Math.abs(check.maxMomentM) > Math.abs(current.maxMomentM) ? check : current,
    undefined
  );

const stressPair = (check: SectionStressCheckResult) =>
  check.steelStressSigma !== undefined
    ? [check.steelStressSigma, check.allowableSteelStressSigma]
    : [check.compressiveStressC, check.allowableCompressiveStressC];

const summarizeLayerwiseSoil = (result: CalculationResult) => {
  const governingPileId = result.loadDisplacementCurve?.yieldCheck.governingPileNodeId ??
    Object.keys(result.pileDepthProfiles)[0];
  const profile = result.pileDepthProfiles[governingPileId] ?? [];
  const summaries = new Map<string, {
    id: string;
    name: string;
    minDepth: number;
    maxDepth: number;
    minKh: number;
    maxKh: number;
    minPHu: number;
    maxPHu: number;
    de: number;
    maxRatio: number;
  }>();
  profile.forEach((point) => {
    if (!point.soilLayerId) return;
    const current = summaries.get(point.soilLayerId);
    const kh = point.soilReactionCoefficient ?? 0;
    const pHu = point.soilReactionLimitStress ?? 0;
    if (!current) {
      summaries.set(point.soilLayerId, {
        id: point.soilLayerId,
        name: point.soilLayerName ?? point.soilLayerId,
        minDepth: point.groundDepthGL,
        maxDepth: point.groundDepthGL,
        minKh: kh,
        maxKh: kh,
        minPHu: pHu,
        maxPHu: pHu,
        de: point.soilReductionFactor ?? 1,
        maxRatio: point.soilYieldRatio ?? 0,
      });
      return;
    }
    current.minDepth = Math.min(current.minDepth, point.groundDepthGL);
    current.maxDepth = Math.max(current.maxDepth, point.groundDepthGL);
    current.minKh = Math.min(current.minKh, kh);
    current.maxKh = Math.max(current.maxKh, kh);
    current.minPHu = Math.min(current.minPHu, pHu);
    current.maxPHu = Math.max(current.maxPHu, pHu);
    current.maxRatio = Math.max(current.maxRatio, point.soilYieldRatio ?? 0);
  });
  return { governingPileId, rows: [...summaries.values()] };
};

const TableWrap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="max-w-full overflow-x-auto border border-slate-300">{children}</div>
);

const ReportSection: React.FC<{
  id: string;
  number: number;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ id, number, title, subtitle, children }) => (
  <section id={id} className="scroll-mt-28 space-y-3 print:break-before-page">
    <div className="border-b-2 border-slate-900 pb-1.5">
      <h2 className="text-[15px] font-black tracking-wide text-slate-950">
        {number}章 {title}
      </h2>
      {subtitle && <p className="mt-0.5 text-[9px] text-slate-500">{subtitle}</p>}
    </div>
    {children}
  </section>
);

const ChapterStatus: React.FC<{ status: ChapterStatus }> = ({ status }) =>
  status === 'complete' ? (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
      <CheckCircle2 className="h-3.5 w-3.5" /> 完了
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700">
      <CircleDashed className="h-3.5 w-3.5" /> 簡易
    </span>
  );

export const ReportView: React.FC<ReportViewProps> = ({ projectData, results }) => {
  const [activeChapter, setActiveChapter] = useState(chapters[0].id);
  const { project, ground, pileSpecs, footing, loadCases, pileNodes } = projectData;
  const spec = Object.values(pileSpecs)[0];
  const activePileNodes = pileNodes.filter((pile) => !pile.isOmitted);
  const pileNodeById = new Map(pileNodes.map((pile) => [pile.id, pile]));
  const constructionResults = results.filter((result) => result.constructionStage);
  const liquefactionType1 = calculateLiquefaction(ground.layers, ground.groundWaterLevel, ground.seismicIntensityL1, ground.seismicIntensityL2Type1);
  const liquefactionType2 = calculateLiquefaction(ground.layers, ground.groundWaterLevel, ground.seismicIntensityL1, ground.seismicIntensityL2Type2);
  const liquefactionType2ByLayer = new Map(liquefactionType2.map((result) => [result.layerId, result]));
  const effectiveLayersType1 = ground.layers.map((layer, index) => ({ ...layer, deLevel1: liquefactionType1[index].deLevel1, deLevel2: liquefactionType1[index].deLevel2 }));
  const effectiveLayersType2 = ground.layers.map((layer, index) => ({ ...layer, deLevel1: liquefactionType2[index].deLevel1, deLevel2: liquefactionType2[index].deLevel2 }));
  const liquefactionCapacityRows = Object.values(pileSpecs).map((pileSpec) => ({
    pileSpec,
    unreduced: calculateBearingCapacity(pileSpec, ground.layers, footing, 'none'),
    type1: calculateBearingCapacity(pileSpec, effectiveLayersType1, footing, 'l2'),
    type2: calculateBearingCapacity(pileSpec, effectiveLayersType2, footing, 'l2'),
  }));
  const allCasesPass = results.length > 0 && results.every((result) => result.isStable);
  const standardLabel =
    project.standard === 'R01_DOUJI'
      ? '道路橋示方書・同解説（令和元年版：本実装式の適合確認が必要）'
      : '道路橋示方書・同解説（平成24年3月版）';
  const l2Results = results.filter(
    (result) => result.loadCaseType === 'seismic_l2_t1' || result.loadCaseType === 'seismic_l2_t2'
  );
  const hasIncrementalAnalysis = l2Results.some(
    (result) => result.loadDisplacementCurve?.model === 'incremental_winkler'
  );
  const normalCapacity = results.find((result) => result.loadCaseType === 'normal')?.bearingCapacity;
  const seismicCapacity = results.find((result) => result.loadCaseType === 'seismic_l1')?.bearingCapacity;
  const resultRows = useMemo(
    () => results.map((result) => ({ result, governing: governingCheck(result) })),
    [results]
  );
  const resultByLoadCaseId = useMemo(
    () => new Map(results.map((result) => [result.loadCaseId, result])),
    [results],
  );
  const coverage = Math.round(
    chapters.reduce((sum, chapter) => sum + (chapter.status === 'complete' ? 1 : 0.5), 0) /
      chapters.length * 100,
  );

  if (!spec) {
    return <div className="m-4 border border-red-200 bg-red-50 p-4 text-sm text-red-700">杭仕様が未入力です。</div>;
  }

  const handlePrint = () => window.print();
  const handleExportJSON = () => {
    const href = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(projectData, null, 2))}`;
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = `${project.id}_pile_design.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };
  const goToChapter = (chapter: Chapter) => {
    setActiveChapter(chapter.id);
    document.getElementById(chapter.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="p-3 sm:p-4">
      <div className="no-print mb-3 flex flex-col gap-3 border border-slate-300 bg-white px-4 py-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-blue-700" />
          <div>
            <div className="text-sm font-black text-slate-900">詳細計算書プレビュー</div>
            <div className="text-[10px] text-slate-500">入力値・計算過程・判定を計算例の章構成で一体出力</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleExportJSON} className="inline-flex items-center gap-1.5 border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
            <FileJson className="h-4 w-4" /> JSON出力
          </button>
          <button onClick={handlePrint} className="inline-flex items-center gap-1.5 bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600">
            <Printer className="h-4 w-4" /> 印刷 / PDF出力
          </button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[210px_minmax(0,1fr)_250px] lg:items-start">
        <aside className="no-print border border-slate-300 bg-white shadow-sm lg:sticky lg:top-28">
          <div className="border-b border-slate-300 px-3 py-3 text-xs font-black">計算書章構成</div>
          <nav className="p-2" aria-label="計算書章構成">
            {chapters.map((chapter) => (
              <button key={chapter.id} onClick={() => goToChapter(chapter)} className={`flex w-full items-center gap-2 border-b border-slate-100 px-2 py-2.5 text-left last:border-b-0 ${activeChapter === chapter.id ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-50'}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center border text-[11px] font-black ${activeChapter === chapter.id ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white'}`}>{chapter.number}</span>
                <span className="min-w-0 flex-1 text-[11px] font-bold">{chapter.label}</span>
                <ChapterStatus status={chapter.status} />
              </button>
            ))}
          </nav>
          <p className="border-t border-slate-200 px-3 py-2 text-[9px] leading-4 text-slate-500">「簡易」は計算例の全詳細を未実装です。</p>
        </aside>

        <main className="min-w-0">
          <div className="no-print mb-2 flex items-center justify-between border border-slate-300 bg-white px-3 py-2 text-[10px] text-slate-600">
            <span>詳細計算書 / 全9章</span><span className="font-mono">A4縦・印刷倍率 100%</span>
          </div>
          <article className="mx-auto max-w-[210mm] space-y-10 bg-white px-5 py-7 text-[10px] leading-relaxed text-slate-900 shadow-xl sm:px-8 sm:py-10 print:max-w-none print:space-y-8 print:p-0 print:shadow-none">
            <header className="border-b-2 border-slate-900 pb-5 text-center">
              <p className="mb-2 text-[10px] font-bold text-slate-600">{standardLabel} 参照</p>
              <h1 className="text-xl font-black tracking-[0.22em]">杭基礎設計計算書</h1>
              <p className="mt-2 text-sm font-bold">{project.title}</p>
              <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-left text-[9px] sm:grid-cols-3">
                <span>構造物名：{project.bridgeName}</span><span>設計年月日：{project.date}</span><span>設計者：{project.author}</span>
                <span>所在地：{project.location}</span><span>データID：{project.id}</span><span>出力区分：詳細出力</span>
              </div>
            </header>

            <ReportSection id="report-conditions" number={1} title="設計条件">
              <h3 className="font-black">1.1 一般事項・杭の条件</h3>
              <TableWrap><table className="w-full min-w-[620px] border-collapse"><tbody>
                <tr className="border-b border-slate-300"><th className="w-28 bg-slate-100 p-1.5 text-left">適用基準</th><td className="p-1.5">{standardLabel}</td><th className="w-24 bg-slate-100 p-1.5 text-left">地盤種別</th><td className="p-1.5">{ground.groundType}種地盤</td></tr>
                <tr className="border-b border-slate-300"><th className="bg-slate-100 p-1.5 text-left">杭種・工法</th><td className="p-1.5">{pileTypeLabel[spec.pileType]} / {methodLabel[spec.method]}</td><th className="bg-slate-100 p-1.5 text-left">杭本数</th><td className="p-1.5">{activePileNodes.length} 本</td></tr>
                <tr className="border-b border-slate-300"><th className="bg-slate-100 p-1.5 text-left">杭径 D</th><td className="p-1.5">{fmt(spec.diameter * 1000, 0)} mm</td><th className="bg-slate-100 p-1.5 text-left">設計杭長 L</th><td className="p-1.5">{fmt(spec.length, 2)} m</td></tr>
                <tr><th className="bg-slate-100 p-1.5 text-left">許容圧縮応力度</th><td className="p-1.5">{fmt(spec.allowableCompressiveStress, 2)} N/mm²</td><th className="bg-slate-100 p-1.5 text-left">底版寸法</th><td className="p-1.5">{footing.lengthX} × {footing.lengthY} × {footing.thickness} m</td></tr>
                <tr><th className="bg-slate-100 p-1.5 text-left">底版形状</th><td className="p-1.5">X端部 {fmt(footing.edgeThicknessX ?? footing.edgeThickness ?? footing.thickness, 2)}m / Y端部 {fmt(footing.edgeThicknessY ?? footing.edgeThickness ?? footing.thickness, 2)}m / 柱部 {fmt(footing.thickness, 2)}m</td><th className="bg-slate-100 p-1.5 text-left">柱配置</th><td className="p-1.5">X方向 {footing.columnCountX ?? 1}本 × Y方向 {footing.columnCountY ?? 1}本</td></tr>
              </tbody></table></TableWrap>
              {spec.pileType === 'phc' ? <><h3 className="font-black">1.1.1 PHC杭材料</h3><TableWrap><table className="w-full min-w-[620px] border-collapse"><tbody><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">種別・厚さ</th><td className="p-1.5">{spec.phcClass ?? 'B'}種 / t={fmt(spec.phcWallThickness, 0)} mm</td><th className="bg-slate-100 p-1.5 text-left">有効プレストレス</th><td className="p-1.5">σce={fmt(spec.effectivePrestress, 2)} N/mm²</td></tr><tr><th className="bg-slate-100 p-1.5 text-left">PC鋼材</th><td className="p-1.5">Ap={fmt(spec.pcSteelArea, 2)} cm² / rp={fmt(spec.pcSteelRadius, 1)} mm</td><th className="bg-slate-100 p-1.5 text-left">強度</th><td className="p-1.5">σpy={fmt(spec.pcSteelYieldStrength, 0)} / σpu={fmt(spec.pcSteelUltimateStrength, 0)} N/mm²</td></tr></tbody></table></TableWrap></> : null}
              {spec.sectionSegments?.length ? <><h3 className="font-black">1.1.1 深度方向の断面区分</h3><TableWrap><table className="w-full min-w-[680px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">区間</th><th>杭種</th><th>杭頭からの深度 z (m)</th><th>鋼管/杭厚 t (mm)</th><th>コンクリート厚 (mm)</th><th>σy (N/mm²) / Ap (cm²)</th></tr></thead><tbody>{spec.sectionSegments.map((segment) => { const type = segment.sectionPileType ?? (spec.pileType === 'phc' ? 'phc' : spec.pileType === 'sc' ? 'sc' : 'steel'); return <tr key={segment.id} className="border-t border-slate-200"><td className="p-1.5 font-bold">{segment.id}</td><td>{type === 'phc' ? `PHC ${segment.phcClass ?? spec.phcClass ?? ''}` : type === 'sc' ? 'SC' : '鋼管'}</td><td>{fmt(segment.depthTop, 3)} - {fmt(segment.depthBottom, 3)}</td><td>{fmt(segment.wallThickness, 1)}</td><td>{type === 'steel' ? '-' : fmt(segment.concreteWallThickness ?? spec.scConcreteWallThickness ?? spec.phcWallThickness, 1)}</td><td>{type === 'phc' ? fmt(segment.pcSteelArea ?? spec.pcSteelArea, 2) : fmt(segment.steelYieldStrength ?? spec.steelYieldStrength, 0)}</td></tr>; })}</tbody></table></TableWrap></> : null}
              {Object.keys(pileSpecs).length > 1 ? <><h3 className="font-black">1.1.2 杭群構成</h3><TableWrap><table className="w-full min-w-[680px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">施工区分</th><th>杭仕様ID</th><th>杭種・工法</th><th>杭径</th><th>杭長</th><th>本数</th></tr></thead><tbody>{Object.values(pileSpecs).map((pileSpec) => { const assigned = activePileNodes.filter((node) => node.pileSpecId === pileSpec.id); const role = assigned[0]?.constructionRole; return <tr key={pileSpec.id} className="border-t border-slate-200"><td className="font-black">{role === 'added' ? '増し杭' : role === 'existing' ? '既設杭' : '一般'}</td><td>{pileSpec.id}</td><td>{pileTypeLabel[pileSpec.pileType]} / {methodLabel[pileSpec.method]}</td><td>{fmt(pileSpec.diameter * 1000, 0)} mm</td><td>{fmt(pileSpec.length, 2)} m</td><td>{assigned.length}本</td></tr>; })}</tbody></table></TableWrap></> : null}
              <h3 className="font-black">1.2 地層データ</h3>
              <TableWrap><table className="w-full min-w-[620px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">No.</th><th className="p-1.5 text-left">層名</th><th className="p-1.5">土質</th><th className="p-1.5">深度 GL-m</th><th className="p-1.5">N値</th><th className="p-1.5">γ</th><th className="p-1.5">液状化</th></tr></thead><tbody>
                {ground.layers.map((layer, index) => <tr key={layer.id} className="border-t border-slate-200"><td className="p-1.5">{index + 1}</td><td className="p-1.5 text-left">{layer.name}</td><td className="p-1.5">{soilTypeLabel[layer.soilType]}</td><td className="p-1.5">{fmt(layer.depthTop, 1)} - {fmt(layer.depthBottom, 1)}</td><td className="p-1.5">{fmt(layer.nValue, 0)}</td><td className="p-1.5">{fmt(layer.unitWeight, 1)}</td><td className="p-1.5">{layer.isLiquefiable ? '対象' : '対象外'}</td></tr>)}
              </tbody></table></TableWrap>
              <h3 className="font-black">1.2.1 液状化詳細照査（FL法・簡易）</h3>
              <TableWrap><table className="w-full min-w-[1120px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">No.</th><th className="text-left">層名</th><th>z</th><th>Fc / D50 / Ip</th><th>σv</th><th>σv&apos;</th><th>N1</th><th>R</th><th>L1 / FL1 / DE1</th><th>L2-I / FL / DE</th><th>L2-II / FL / DE</th><th>適用判定</th></tr></thead><tbody>{ground.layers.map((layer, index) => { const type1 = liquefactionType1[index]; const type2 = liquefactionType2ByLayer.get(layer.id) ?? type1; const candidate = type1.applicability === 'candidate'; return <tr key={`liq-${layer.id}`} className="border-t border-slate-200"><td className="p-1.5">{index + 1}</td><td className="text-left font-bold">{layer.name}</td><td>{fmt(type1.midDepth, 1)}</td><td>{fmt(layer.fc)} / {fmt(layer.d50, 2)} / {fmt(layer.plasticityIndex)}</td><td>{fmt(type1.totalOverburden, 2)}</td><td>{fmt(type1.effectiveOverburden, 2)}</td><td>{candidate ? fmt(type1.normalizedNValue, 2) : '-'}</td><td>{candidate ? fmt(type1.resistanceRatioR, 3) : '-'}</td><td>{candidate ? `${fmt(type1.stressRatioL1, 3)} / ${fmt(type1.flLevel1, 2)} / ${fmt(type1.deLevel1, 3)}` : '-'}</td><td>{candidate ? `${fmt(type1.stressRatioL2, 3)} / ${fmt(type1.flLevel2, 2)} / ${fmt(type1.deLevel2, 3)}` : '-'}</td><td>{candidate ? `${fmt(type2.stressRatioL2, 3)} / ${fmt(type2.flLevel2, 2)} / ${fmt(type2.deLevel2, 3)}` : '-'}</td><td>{type1.applicabilityReason}</td></tr>; })}</tbody></table></TableWrap>
              <div className="border-l-4 border-amber-500 bg-amber-50 p-3 text-amber-950"><div className="font-black">液状化式の適用範囲</div><p className="mt-1">N1=170N/(σv&apos;+70)、RはN1とFcによる簡易式、L=kh・(σv/σv&apos;)・rdを使用する。D50は入力・出力するが簡易R式には未使用であり、正式設計では粒度条件、補正N値、R-L曲線およびDE区分を適用基準と照合する。</p></div>
              <h3 className="font-black">1.3 作用力・浮力条件</h3>
              <TableWrap><table className="w-full min-w-[1100px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th className="p-1.5">施工段階</th><th>浮力</th><th>水位 GL-m</th><th>入力V</th><th>底版自重</th><th>底版浮力</th><th>脚柱浮力</th><th>解析Vd</th><th>H</th><th>M</th><th>押込/引抜 n</th></tr></thead><tbody>
                {loadCases.map((loadCase) => { const buoyancy = resultByLoadCaseId.get(loadCase.id)?.buoyancy; return <tr key={loadCase.id} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{loadCase.name}</td><td className="p-1.5">{loadCase.constructionStage === 'existing_only' ? '既設杭のみ' : loadCase.constructionStage === 'post_retrofit' ? '基準差分を全杭' : '一括載荷'}</td><td>{buoyancy?.mode === 'consider' ? '考慮' : '無視'}</td><td>{fmt(buoyancy?.waterLevelGL, 2)}</td><td>{fmt(loadCase.verticalForceV)}</td><td>{fmt(buoyancy?.includedFootingWeight)}</td><td>{fmt(buoyancy?.footingBuoyantForce)}</td><td>{fmt(buoyancy?.columnBuoyantForce)}</td><td className="font-bold">{fmt(buoyancy?.designVerticalForce)}</td><td>{fmt(loadCase.horizontalForceH)}</td><td>{fmt(loadCase.momentM)}</td><td>{fmt(loadCase.safetyFactorBearing, 2)} / {fmt(loadCase.safetyFactorPullout, 2)}</td></tr>; })}
              </tbody></table></TableWrap>
            </ReportSection>

            <ReportSection id="report-stability" number={2} title="安定計算" subtitle="剛体フーチング・変位法による簡易線形解析">
              <h3 className="font-black">2.1 地下水位・浮力による鉛直作用補正</h3>
              <div className="grid gap-3 sm:grid-cols-2"><div className="border border-slate-300 p-3"><div className="space-y-1 font-serif text-[11px]"><p>h<sub>w</sub> = max(0, D<sub>bottom</sub> - WL)</p><p>U<sub>F</sub> = γ<sub>w</sub> × A<sub>F</sub> × min(h<sub>w</sub>, t<sub>F</sub>)</p><p>U<sub>p</sub> = γ<sub>w</sub> × A<sub>p</sub> × max(0, h<sub>w</sub> - t<sub>F</sub>)</p><p>V<sub>d</sub> = V + W<sub>F</sub> - (U<sub>F</sub> + U<sub>p</sub>)</p></div></div><div className="border-l-4 border-amber-500 bg-amber-50 p-3 text-amber-950"><div className="font-black">適用範囲</div><p className="mt-1">静水圧による底版と脚柱の排水体積を対象とする簡易計算。上載土の有効重量、土被り形状、躯体開口および排水条件は別途確認する。</p></div></div>
              <TableWrap><table className="w-full min-w-[900px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th>水位</th><th>底版下面からの水位高</th><th>入力V</th><th>WF</th><th>UF</th><th>Up</th><th>適用浮力</th><th>Vd</th><th>区分</th></tr></thead><tbody>{results.map((result) => <tr key={`buoy-${result.loadCaseId}`} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td>{formatGl(result.buoyancy.waterLevelGL)}</td><td>{fmt(result.buoyancy.waterHeightAboveFootingBottom, 2)} m</td><td>{fmt(result.buoyancy.inputVerticalForce)}</td><td>{fmt(result.buoyancy.includedFootingWeight)}</td><td>{fmt(result.buoyancy.footingBuoyantForce)}</td><td>{fmt(result.buoyancy.columnBuoyantForce)}</td><td>{fmt(result.buoyancy.appliedBuoyantForce)}</td><td className="font-bold">{fmt(result.buoyancy.designVerticalForce)}</td><td>{result.buoyancy.mode === 'consider' ? '浮力考慮' : '浮力無視'}</td></tr>)}</tbody></table></TableWrap>
              {constructionResults.length > 0 ? <><div className="border-l-4 border-violet-600 bg-violet-50 p-3 text-violet-950"><div className="font-black">施工段階の重ね合わせ</div><p className="mt-1">既設死荷重は既設杭のみで負担する。補強後ケースでは基準ケースとの差分を全杭で負担し、既設杭の反力・変位に基準ケース分を加算する。</p></div><TableWrap><table className="w-full min-w-[780px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th>段階</th><th>ΔV</th><th>ΔH</th><th>ΔM</th><th>既設杭 ΣP</th><th>増し杭 ΣP</th></tr></thead><tbody>{constructionResults.map((result) => { const existing = result.constructionStage?.roleSummaries.find((summary) => summary.role === 'existing'); const added = result.constructionStage?.roleSummaries.find((summary) => summary.role === 'added'); return <tr key={`stage-${result.loadCaseId}`} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td>{result.constructionStage?.mode === 'existing_only' ? '既設杭のみ' : '補強後'}</td><td>{fmt(result.constructionStage?.incrementalVerticalForce)}</td><td>{fmt(result.constructionStage?.incrementalHorizontalForce)}</td><td>{fmt(result.constructionStage?.incrementalMoment)}</td><td>{fmt(existing?.totalAxialForce)}</td><td>{fmt(added?.totalAxialForce)}</td></tr>; })}</tbody></table></TableWrap></> : null}
              <TableWrap><table className="w-full min-w-[760px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th className="p-1.5">K1</th><th className="p-1.5">K2</th><th className="p-1.5">K3</th><th className="p-1.5">K4</th><th className="p-1.5">δx (mm)</th><th className="p-1.5">δy (mm)</th><th className="p-1.5">α (rad)</th></tr></thead><tbody>
                {results.map((result) => <tr key={result.loadCaseId} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td className="p-1.5">{fmt(result.springMatrix.k1, 0)}</td><td className="p-1.5">{fmt(result.springMatrix.k2, 0)}</td><td className="p-1.5">{fmt(result.springMatrix.k3, 0)}</td><td className="p-1.5">{fmt(result.springMatrix.k4, 0)}</td><td className="p-1.5">{fmt(result.footingDisplacement.deltaX, 3)}</td><td className="p-1.5">{fmt(result.footingDisplacement.deltaY, 3)}</td><td className="p-1.5">{fmt(result.footingDisplacement.alpha, 6)}</td></tr>)}
              </tbody></table></TableWrap>
              {results.map((result) => <div key={result.loadCaseId} className="space-y-1"><h3 className="font-black">{result.loadCaseName} 杭反力</h3><TableWrap><table className="w-full min-w-[660px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1">杭No.</th><th className="p-1">区分</th><th className="p-1">X</th><th className="p-1">Y</th><th className="p-1">P (kN)</th><th className="p-1">H (kN)</th><th className="p-1">M (kN·m)</th></tr></thead><tbody>{result.pileReactions.map((reaction) => { const role = pileNodeById.get(reaction.pileNodeId)?.constructionRole; return <tr key={reaction.pileNodeId} className="border-t border-slate-200"><td className="p-1">{reaction.pileNodeId}</td><td>{role === 'added' ? '増し杭' : role === 'existing' ? '既設杭' : '一般'}</td><td className="p-1">{fmt(reaction.x, 2)}</td><td className="p-1">{fmt(reaction.y, 2)}</td><td className="p-1">{fmt(reaction.axialForceP)}</td><td className="p-1">{fmt(reaction.shearForceH)}</td><td className="p-1">{fmt(reaction.bendingMomentM)}</td></tr>; })}</tbody></table></TableWrap></div>)}
            </ReportSection>

            <ReportSection id="report-section" number={3} title="断面計算" subtitle="Changの弾性梁解による深度別断面力と杭体応力度の簡易照査">
              <TableWrap><table className="w-full min-w-[700px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th className="p-1.5">杭No.</th><th className="p-1.5">Mmax</th><th className="p-1.5">深度</th><th className="p-1.5">Smax</th><th className="p-1.5">応力度 / 許容</th><th className="p-1.5">判定</th></tr></thead><tbody>
                {results.flatMap((result) => result.sectionChecks.map((check) => { const [actual, allowable] = stressPair(check); return <tr key={`${result.loadCaseId}-${check.pileNodeId}`} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td className="p-1.5">{check.pileNodeId}</td><td className="p-1.5">{fmt(check.maxMomentM)}</td><td className="p-1.5">{fmt(check.maxMomentDepthZ, 2)} m</td><td className="p-1.5">{fmt(check.maxShearForceS)}</td><td className="p-1.5">{fmt(actual, 2)} / {fmt(allowable, 2)}</td><td className={`p-1.5 font-black ${check.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{check.isPass ? 'OK' : 'NG'}</td></tr>; }))}
              </tbody></table></TableWrap>
            </ReportSection>

            <ReportSection id="report-summary" number={4} title="基礎杭計算結果一覧表">
              <TableWrap><table className="w-full min-w-[700px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th className="p-1.5">最大変位 / 許容</th><th className="p-1.5">最大圧縮 / 許容</th><th className="p-1.5">最大引抜き / 許容</th><th className="p-1.5">Mmax</th><th className="p-1.5">総合判定</th></tr></thead><tbody>
                {resultRows.map(({ result, governing }) => <tr key={result.loadCaseId} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td className="p-1.5">{fmt(result.maxDisplacementMm, 2)} / {fmt(result.allowableDisplacementMm, 1)} mm</td><td className="p-1.5">{fmt(result.maxAxialCompressionKn)} / {fmt(result.allowableBearingKn)} kN</td><td className="p-1.5">{fmt(Math.max(0, -result.maxAxialTensionKn))} / {fmt(result.allowablePulloutKn)} kN</td><td className="p-1.5">{fmt(governing?.maxMomentM)}</td><td className={`p-1.5 font-black ${result.isStable ? 'text-emerald-700' : 'text-red-700'}`}>{result.isStable ? '合格' : '不合格'}</td></tr>)}
              </tbody></table></TableWrap>
              <div className={`border-l-4 p-3 ${allCasesPass ? 'border-emerald-600 bg-emerald-50' : 'border-red-600 bg-red-50'}`}><div className="font-black">設計照査の結論</div><p className="mt-1">{results.length === 0 ? '計算結果がありません。' : allCasesPass ? '本アプリの自動照査対象は全荷重ケースで合格です。' : '不合格の荷重ケースがあります。入力条件と不合格項目を見直してください。'}</p></div>
            </ReportSection>

            <ReportSection id="report-preliminary" number={5} title="予備計算" subtitle="支持力、引抜き抵抗、地盤反力係数および杭軸方向バネの算定値">
              <div className="grid gap-3 sm:grid-cols-2"><div className="border border-slate-300 p-3"><h3 className="font-black">5.1 支持力算定式</h3><div className="mt-2 space-y-1 font-serif text-[11px]"><p>Qp = qd × Ap</p><p>Qs = U × Σ(fi × Li)</p><p>Ru = Qp + Qs</p><p>Ra = Ru / n</p><p>Rpa = Pu / n + W</p></div><p className="mt-2 text-[9px] text-slate-600">引抜き抵抗は地盤抵抗に安全率を適用後、杭自重を加算する。</p></div><TableWrap><table className="w-full border-collapse"><tbody><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">qd</th><td className="p-1.5">{fmt(normalCapacity?.qd)} kN/m²</td></tr><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">Ap</th><td className="p-1.5">{fmt(normalCapacity?.ap, 3)} m²</td></tr><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">Qp</th><td className="p-1.5">{fmt(normalCapacity?.qp)} kN</td></tr><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">Qs</th><td className="p-1.5">{fmt(normalCapacity?.qs)} kN</td></tr><tr><th className="bg-slate-100 p-1.5 text-left">杭自重 W</th><td className="p-1.5">{fmt(normalCapacity?.pileWeightWp)} kN</td></tr></tbody></table></TableWrap></div>
              <TableWrap><table className="w-full min-w-[620px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">区分</th><th className="p-1.5">Ru</th><th className="p-1.5">Ra</th><th className="p-1.5">Rpa</th><th className="p-1.5">Kv</th></tr></thead><tbody><tr className="border-t border-slate-200"><th className="p-1.5 text-left">常時</th><td>{fmt(normalCapacity?.ru)}</td><td>{fmt(normalCapacity?.raNormal)}</td><td>{fmt(normalCapacity?.rpaNormal)}</td><td>{fmt(normalCapacity?.kv, 0)}</td></tr><tr className="border-t border-slate-200"><th className="p-1.5 text-left">L1地震時</th><td>{fmt(seismicCapacity?.ru)}</td><td>{fmt(seismicCapacity?.raSeismic)}</td><td>{fmt(seismicCapacity?.rpaSeismic)}</td><td>{fmt(seismicCapacity?.kv, 0)}</td></tr></tbody></table></TableWrap>
              <h3 className="font-black">5.2 液状化による周面摩擦・支持力低減</h3>
              <TableWrap><table className="w-full min-w-[780px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">杭仕様</th><th>液状化無視 Qs / Ru</th><th>L2 Type I Qs / Ru</th><th>L2 Type II Qs / Ru</th><th>Type II Ru比</th></tr></thead><tbody>{liquefactionCapacityRows.map(({ pileSpec, unreduced, type1, type2 }) => <tr key={`liq-cap-${pileSpec.id}`} className="border-t border-slate-200"><td className="p-1.5 text-left font-mono font-bold">{pileSpec.id}</td><td>{fmt(unreduced.qs)} / {fmt(unreduced.ru)}</td><td>{fmt(type1.qs)} / {fmt(type1.ru)}</td><td>{fmt(type2.qs)} / {fmt(type2.ru)}</td><td>{fmt(type2.ru / Math.max(1, unreduced.ru), 3)}</td></tr>)}</tbody></table></TableWrap>
              <p className="text-[9px] text-slate-600">参考計算例と同様に、液状化考慮時は周面摩擦項を UΣ(Li・fi・DEi) として比較する。先端支持力は本比較では低減しない。</p>
            </ReportSection>

            <ReportSection id="report-joint" number={6} title="杭頭結合計算" subtitle="結合方法A・B、支圧・押抜き、仮想RC断面、定着・溶接の詳細照査">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="border border-slate-300 p-3"><h3 className="font-black">6.1 支圧・押抜き照査式</h3><div className="mt-2 space-y-1 font-serif text-[10px]"><p>σcv = PNmax / ((π/4)D²)</p><p>τv = PNmax / (π(D+h)h)</p><p>σch = PHmax/(D・L) ［方法Aは + 6M/(D・L²)］</p><p>τh = PH / (h&apos;(2L+D+2h&apos;))</p></div></div>
                <div className="border border-slate-300 p-3"><h3 className="font-black">6.2 仮想RC・定着照査式</h3><div className="mt-2 space-y-1 font-serif text-[10px]"><p>方法B：コンクリート引張を無視した平面保持断面解析</p><p>Lo = σsa・Ast / (τoa・u)</p><p>Lreq = Lo + 10d</p><p>Ls = σsa・Ast / (2・0.7・λ・τsa)</p></div></div>
              </div>
              <h3 className="font-black">6.3 杭別照査結果</h3>
              <TableWrap><table className="w-full min-w-[1050px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th>杭</th><th>方法</th><th>鉛直支圧比</th><th>鉛直押抜比</th><th>引抜比</th><th>水平支圧比</th><th>水平押抜比</th><th>仮想RC比</th><th>定着比</th><th>溶接比</th><th>支配項目</th><th>判定</th></tr></thead><tbody>{results.flatMap((result) => result.jointChecks.map((check) => <tr key={`${result.loadCaseId}-${check.pileNodeId}`} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td>{check.pileNodeId}</td><td>{check.connectionMethod}</td><td>{fmt(check.verticalBearingUtilization, 3)}</td><td>{fmt(check.verticalPunchingUtilization, 3)}</td><td>{check.connectionMethod === 'A' ? fmt(check.pulloutPunchingUtilization, 3) : '-'}</td><td>{fmt(check.horizontalBearingUtilization, 3)}</td><td>{fmt(check.horizontalPunchingUtilization, 3)}</td><td>{check.connectionMethod === 'B' ? fmt(check.virtualRcStressRatio, 3) : '-'}</td><td>{check.connectionMethod === 'B' ? fmt(check.anchorageUtilization, 3) : '-'}</td><td>{check.weldUtilization > 0 ? fmt(check.weldUtilization, 3) : '-'}</td><td>{check.governingCheck} {fmt(check.governingUtilization, 3)}</td><td className={`font-black ${check.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{check.isPass ? 'OK' : 'NG'}</td></tr>))}</tbody></table></TableWrap>
              <h3 className="font-black">6.4 仮想RC断面・補強鉄筋</h3>
              <TableWrap><table className="w-full min-w-[980px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">ケース</th><th>杭</th><th>Do</th><th>σc / σca</th><th>σs / σsa</th><th>As / Asr</th><th>鉄筋段</th><th>Lo</th><th>必要L / 確保L</th><th>必要溶接 / 実溶接</th><th>判定</th></tr></thead><tbody>{results.flatMap((result) => result.jointChecks.filter((check) => check.connectionMethod === 'B').flatMap((check) => check.rebarLayerChecks.map((layer) => <tr key={`${result.loadCaseId}-${check.pileNodeId}-${layer.id}`} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td>{check.pileNodeId}</td><td>{fmt(check.virtualSectionDiameter, 0)}</td><td>{fmt(check.virtualRcConcreteStress, 2)} / {fmt(check.allowableVirtualRcConcreteStress, 2)}</td><td>{fmt(layer.rebarStress, 2)} / {fmt(layer.allowableRebarStress, 2)}</td><td>{fmt(check.providedRebarArea, 0)} / {fmt(check.requiredRebarArea, 0)}</td><td>{layer.id}: D{layer.diameter}-{layer.count}</td><td>{fmt(layer.developmentLength, 0)}</td><td>{fmt(layer.requiredAnchorageLength, 0)} / {fmt(layer.availableAnchorageLength, 0)}</td><td>{layer.requiredWeldLength === undefined ? '-' : `${fmt(layer.requiredWeldLength, 0)} / ${fmt(layer.providedWeldLength, 0)}`}</td><td className={`font-black ${layer.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{layer.isPass ? 'OK' : 'NG'}</td></tr>)))}</tbody></table></TableWrap>
              <p className="text-[9px] leading-4 text-slate-600">水平押抜き有効厚h&apos;の未指定時はX方向端距離から算定する。方法Aの埋込み部支圧、方法Bの仮想RC断面および鉄筋定着は個別に照査し、最大照査比を総合判定に用いる。</p>
            </ReportSection>

            <ReportSection id="report-l2" number={7} title="レベル2地震時の照査" subtitle="M-φ骨格・初降伏判定・荷重増分解析">
              <div className="border-l-4 border-amber-500 bg-amber-50 p-3 text-amber-950"><div className="font-black">適用範囲</div><p className="mt-1">{hasIncrementalAnalysis ? '対応する鉛直杭は20梁要素に分割し、荷重増分ごとに断面区分別M-φ割線EI、杭軸力および層別p-yばねを更新する。地盤反力はp=min(kHE・y, pHU)の弾性完全塑性骨格とし、kHE=ηk・αk・DE・kH、pHU=ηp・αp・DE・pEpを用いる。砂質地盤の後列杭は既定で最前列pHUの1/2とする。SC＋PHC複合杭は深度ごとに断面を切り替える。' : '対応外の杭種・斜杭は、杭ごとの死荷重時軸力と応答点割線EIを用いた杭単体Chang解へフォールバックする。地盤ばね塑性化と各増分での軸力再配分を含む厳密な全体系増分解析ではない。'}</p></div>
              {hasIncrementalAnalysis ? <div className="grid gap-3 sm:grid-cols-2"><div className="border border-slate-300 p-3"><h3 className="font-black">層別p-y骨格</h3><div className="mt-2 space-y-1 font-serif text-[10px]"><p>p = min(kHE・y, pHU)</p><p>kHE = ηk・αk・DE・kH</p><p>pHU = ηp・αp・DE・pEp</p></div></div><div className="border border-slate-300 p-3"><h3 className="font-black">受働土圧</h3><div className="mt-2 space-y-1 font-serif text-[10px]"><p>pEp = KEp・σ&apos;v + 2c√KEp</p><p>δE = -φ/6、平坦地盤、q = 0</p><p>砂質：αp=3.0、粘性：αp=1.5（N≤2は1.0）</p></div></div></div> : null}
              {l2Results.map((result) => (
                <div key={result.loadCaseId} className="space-y-2">
                  <h3 className="font-black">7.{l2Results.indexOf(result) + 1}.1 {result.loadCaseName} M-φ照査</h3>
                  <TableWrap><table className="w-full min-w-[900px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">杭No.</th><th className="p-1.5">モデル</th><th className="p-1.5">解析時N</th><th className="p-1.5">支配断面</th><th className="p-1.5">Mc</th><th className="p-1.5">My</th><th className="p-1.5">Mu / Mp</th><th className="p-1.5">応答M</th><th className="p-1.5">応答φ</th><th className="p-1.5">μφ</th><th className="p-1.5">EIeff/EI0</th><th className="p-1.5">状態</th></tr></thead><tbody>{result.momentCurvatureChecks.map((check) => { const cracking = check.points.find((point) => point.label === 'C'); const yielding = check.points.find((point) => point.label === 'Y'); const ultimate = check.points[check.points.length - 1]; return <tr key={check.pileNodeId} className="border-t border-slate-200"><td className="p-1.5 font-bold">{check.pileNodeId}</td><td>{check.modelType === 'trilinear' ? 'C-Y-U' : 'My-Mp'}</td><td>{fmt(check.axialForceForCurve)}</td><td>{check.governingDepth !== undefined ? `z=${fmt(check.governingDepth, 2)}${check.governingSectionId ? ` / ${check.governingSectionId}` : ''}` : '-'}</td><td>{fmt(cracking?.moment)}</td><td>{fmt(yielding?.moment)}</td><td>{fmt(ultimate.moment)}</td><td>{fmt(check.demandMoment)}</td><td>{check.demandCurvature.toExponential(3)}</td><td>{fmt(check.ductilityRatio, 3)}</td><td>{fmt(check.effectiveStiffnessRatio, 3)}</td><td className={`font-black ${check.isWithinUltimate && check.converged ? 'text-emerald-700' : 'text-red-700'}`}>{momentStateLabel[check.state]}</td></tr>; })}</tbody></table></TableWrap>
                  {result.loadDisplacementCurve ? <>
                    <h3 className="pt-2 font-black">7.{l2Results.indexOf(result) + 1}.2 荷重変位・初降伏判定</h3>
                    <TableWrap><table className="w-full min-w-[720px] border-collapse text-center"><tbody><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">支配杭</th><td>{result.loadDisplacementCurve.yieldCheck.governingPileNodeId}</td><th className="bg-slate-100 p-1.5 text-left">設計M / My</th><td>{fmt(result.loadDisplacementCurve.yieldCheck.designMoment)} / {fmt(result.loadDisplacementCurve.yieldCheck.yieldMoment)}</td></tr><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">初降伏荷重倍率 λy</th><td>{fmt(result.loadDisplacementCurve.yieldCheck.yieldLoadFactor, 3)}</td><th className="bg-slate-100 p-1.5 text-left">初降伏 H / δ</th><td>{fmt(result.loadDisplacementCurve.yieldCheck.yieldHorizontalLoad)} kN / {fmt(result.loadDisplacementCurve.yieldCheck.yieldDisplacement, 2)} mm</td></tr><tr><th className="bg-slate-100 p-1.5 text-left">{result.loadDisplacementCurve.yieldCheck.limitState === 'fully_plastic' ? '全塑性荷重倍率 λp' : '終局荷重倍率 λu'}</th><td>{fmt(result.loadDisplacementCurve.yieldCheck.ultimateLoadFactor, 3)}</td><th className="bg-slate-100 p-1.5 text-left">設計荷重時判定</th><td className={`font-black ${result.loadDisplacementCurve.yieldCheck.isWithinUltimateAtDesignLoad ? 'text-emerald-700' : 'text-red-700'}`}>{result.loadDisplacementCurve.yieldCheck.hasYieldedAtDesignLoad ? '降伏到達' : '初降伏前'} / {result.loadDisplacementCurve.yieldCheck.isWithinUltimateAtDesignLoad ? `${result.loadDisplacementCurve.yieldCheck.limitState === 'fully_plastic' ? '全塑性' : '終局'}未到達` : `${result.loadDisplacementCurve.yieldCheck.limitState === 'fully_plastic' ? '全塑性' : '終局'}到達・超過`}</td></tr></tbody></table></TableWrap>
                    <TableWrap><table className="w-full min-w-[820px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">荷重倍率</th><th>H (kN)</th><th>M (kN·m)</th><th>δ (mm)</th><th>最大杭体M</th><th>深度</th><th>最大p/pHU</th><th>反復</th><th>状態</th></tr></thead><tbody>{result.loadDisplacementCurve.points.map((point) => <tr key={point.loadFactor} className="border-t border-slate-200"><td>{fmt(point.loadFactor, 2)}</td><td>{fmt(point.horizontalLoad)}</td><td>{fmt(point.overturningMoment)}</td><td>{fmt(point.displacement, 3)}</td><td>{fmt(point.maxMoment)}</td><td>{fmt(point.maxMomentDepth, 2)}</td><td>{fmt(point.soilYieldRatio, 3)}</td><td>{point.iterations ?? '-'}</td><td>{momentStateLabel[point.state]}</td></tr>)}</tbody></table></TableWrap>
                    {(() => { const summary = summarizeLayerwiseSoil(result); return <><h3 className="pt-2 font-black">7.{l2Results.indexOf(result) + 1}.3 層別p-y・pHU（支配杭 {summary.governingPileId}）</h3><TableWrap><table className="w-full min-w-[760px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">土層</th><th>GL深度</th><th>DE</th><th>kHE 範囲 (kN/m³)</th><th>pHU 範囲 (kN/m²)</th><th>最大p/pHU</th></tr></thead><tbody>{summary.rows.map((row) => <tr key={row.id} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{row.name}</td><td>{fmt(row.minDepth, 2)}～{fmt(row.maxDepth, 2)}</td><td>{fmt(row.de, 3)}</td><td>{fmt(row.minKh, 0)}～{fmt(row.maxKh, 0)}</td><td>{fmt(row.minPHu, 2)}～{fmt(row.maxPHu, 2)}</td><td>{fmt(row.maxRatio, 3)}</td></tr>)}</tbody></table></TableWrap></>; })()}
                  </> : null}
                </div>
              ))}
              <TableWrap><table className="w-full min-w-[620px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">ケース</th><th className="p-1.5">弾性β</th><th className="p-1.5">kH</th><th className="p-1.5">最大変位</th><th className="p-1.5">最大圧縮</th><th className="p-1.5">総合判定</th></tr></thead><tbody>{l2Results.map((result) => <tr key={result.loadCaseId} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td>{fmt(result.springMatrix.beta, 4)}</td><td>{fmt(result.springMatrix.kh, 0)}</td><td>{fmt(result.maxDisplacementMm, 2)} mm</td><td>{fmt(result.maxAxialCompressionKn)} kN</td><td className={`font-black ${result.isStable ? 'text-emerald-700' : 'text-red-700'}`}>{result.isStable ? 'OK' : 'NG'}</td></tr>)}</tbody></table></TableWrap>
            </ReportSection>

            <ReportSection id="report-footing" number={8} title="底版詳細照査" subtitle="張出部・柱間曲げ、一方向せん断、柱別押抜きせん断">
              <TableWrap><table className="w-full min-w-[720px] border-collapse text-center"><tbody><tr className="border-b border-slate-200"><th className="bg-slate-100 p-1.5 text-left">柱寸法 X × Y</th><td>{fmt(footing.columnLengthX ?? 2, 2)} × {fmt(footing.columnLengthY ?? 2, 2)} m</td><th className="bg-slate-100 p-1.5 text-left">鉄筋降伏強度</th><td>{fmt(footing.rebarYieldStrength ?? 295, 0)} N/mm²</td></tr><tr><th className="bg-slate-100 p-1.5 text-left">上側 / 下側かぶり</th><td>{fmt(footing.topRebarCover ?? 110, 0)} / {fmt(footing.bottomRebarCover ?? 150, 0)} mm</td><th className="bg-slate-100 p-1.5 text-left">斜引張鉄筋</th><td>D{fmt(footing.shearRebarDiameter ?? 16, 0)} @ {fmt(footing.shearRebarSpacing ?? 250, 0)} mm</td></tr></tbody></table></TableWrap>
              {results.map((result, index) => <div key={result.loadCaseId} className="space-y-2"><h3 className="font-black">8.{index + 1} {result.loadCaseName}</h3><TableWrap><table className="w-full min-w-[940px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">方向</th><th>正曲げ / My+</th><th>負曲げ / My-</th><th>必要As下 / 配筋As</th><th>必要As上 / 配筋As</th><th>曲げ比</th><th>せん断 / 耐力</th><th>せん断比</th><th>判定</th></tr></thead><tbody>{result.footingCheck.directions.map((direction) => <tr key={direction.direction} className="border-t border-slate-200"><td className="font-black">{direction.direction}</td><td>{fmt(direction.positiveMoment)} / {fmt(direction.positiveMomentCapacity)}</td><td>{fmt(direction.negativeMoment)} / {fmt(direction.negativeMomentCapacity)}</td><td>{fmt(direction.requiredBottomRebarArea, 0)} / {fmt(direction.bottomRebarArea, 0)}</td><td>{fmt(direction.requiredTopRebarArea, 0)} / {fmt(direction.topRebarArea, 0)}</td><td>{fmt(direction.flexureUtilization, 3)}</td><td>{fmt(direction.designShear)} / {fmt(direction.shearCapacity)}</td><td>{fmt(direction.shearUtilization, 3)}</td><td className={`font-black ${direction.isFlexurePass && direction.isShearPass ? 'text-emerald-700' : 'text-red-700'}`}>{direction.isFlexurePass && direction.isShearPass ? 'OK' : 'NG'}</td></tr>)}</tbody></table></TableWrap><TableWrap><table className="w-full min-w-[620px] border-collapse text-center"><tbody><tr><th className="bg-slate-100 p-1.5 text-left">押抜き設計せん断</th><td>{fmt(result.footingCheck.punching.designShear)} kN</td><th className="bg-slate-100 p-1.5 text-left">押抜き耐力</th><td>{fmt(result.footingCheck.punching.capacity)} kN</td><th className="bg-slate-100 p-1.5 text-left">照査比</th><td>{fmt(result.footingCheck.punching.utilization, 3)}</td><td className={`font-black ${result.footingCheck.punching.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{result.footingCheck.punching.isPass ? 'OK' : 'NG'}</td></tr></tbody></table></TableWrap></div>)}
              {results.filter((result) => result.footingCheck.interColumnChecks.length > 0).map((result) => <div key={`inter-${result.loadCaseId}`} className="space-y-1"><h3 className="font-black">{result.loadCaseName} 柱間断面</h3><TableWrap><table className="w-full min-w-[760px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">柱間</th><th>純間隔</th><th>正曲げ / My+</th><th>負曲げ / My-</th><th>曲げ比</th><th>h/2点せん断 / 耐力</th><th>判定</th></tr></thead><tbody>{result.footingCheck.interColumnChecks.map((check) => <tr key={check.pairLabel} className="border-t border-slate-200"><td className="font-black">{check.pairLabel}</td><td>{fmt(check.clearSpan, 2)}m</td><td>{fmt(check.positiveMoment)} / {fmt(check.positiveMomentCapacity)}</td><td>{fmt(check.negativeMoment)} / {fmt(check.negativeMomentCapacity)}</td><td>{fmt(check.flexureUtilization, 3)}</td><td>{fmt(check.designShear)} / {fmt(check.shearCapacity)}</td><td className={`font-black ${check.isFlexurePass && check.isShearPass ? 'text-emerald-700' : 'text-red-700'}`}>{check.isFlexurePass && check.isShearPass ? 'OK' : 'NG'}</td></tr>)}</tbody></table></TableWrap></div>)}
              {results.filter((result) => result.footingCheck.punchingChecks.length > 1).map((result) => <div key={`punch-${result.loadCaseId}`} className="space-y-1"><h3 className="font-black">{result.loadCaseName} 柱別押抜き</h3><TableWrap><table className="w-full min-w-[620px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5">柱</th><th>中心座標</th><th>設計せん断</th><th>耐力</th><th>照査比</th><th>判定</th></tr></thead><tbody>{result.footingCheck.punchingChecks.map((check) => <tr key={check.columnId} className="border-t border-slate-200"><td className="font-black">{check.columnId}</td><td>({fmt(check.columnX, 2)}, {fmt(check.columnY, 2)})</td><td>{fmt(check.designShear)}</td><td>{fmt(check.capacity)}</td><td>{fmt(check.utilization, 3)}</td><td className={`font-black ${check.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{check.isPass ? 'OK' : 'NG'}</td></tr>)}</tbody></table></TableWrap></div>)}
              <div className="border-l-4 border-amber-500 bg-amber-50 p-3 text-amber-950"><div className="font-black">適用範囲</div><p className="mt-1">矩形底版の反力包絡による簡易詳細照査である。テーパー部は端部から外側柱前面まで線形に厚さを補間し、柱間は杭反力と柱鉛直作用の簡易梁モデルで照査する。浮力は基礎全体の鉛直作用と杭反力へ反映するが、底版断面に対する底版自重・上載土・浮力の直接分解、有効幅換算および局部荷重分散は別途確認する。</p></div>
            </ReportSection>

            <ReportSection id="report-springs" number={9} title="基礎バネ計算">
              <TableWrap><table className="w-full min-w-[820px] border-collapse text-center"><thead className="bg-slate-100"><tr><th className="p-1.5 text-left">荷重ケース</th><th>杭仕様</th><th className="p-1.5">kH</th><th className="p-1.5">β</th><th className="p-1.5">K1</th><th className="p-1.5">K2</th><th className="p-1.5">K3</th><th className="p-1.5">K4</th><th className="p-1.5">Kv</th></tr></thead><tbody>{results.flatMap((result) => Object.entries(result.springMatricesBySpec).map(([specId, spring]) => <tr key={`${result.loadCaseId}-${specId}`} className="border-t border-slate-200"><td className="p-1.5 text-left font-bold">{result.loadCaseName}</td><td className="font-mono">{specId}</td><td>{fmt(spring.kh, 0)}</td><td>{fmt(spring.beta, 4)}</td><td>{fmt(spring.k1, 0)}</td><td>{fmt(spring.k2, 0)}</td><td>{fmt(spring.k3, 0)}</td><td>{fmt(spring.k4, 0)}</td><td>{fmt(spring.kv, 0)}</td></tr>))}</tbody></table></TableWrap>
              <footer className="border-t border-slate-400 pt-4 text-center text-[9px] text-slate-500">以上 — 本計算書は簡易照査システムによる出力です。入力条件、適用条項および計算モデルを設計者が確認してください。</footer>
            </ReportSection>
          </article>
        </main>

        <aside className="no-print space-y-3 lg:sticky lg:top-28">
          <section className="border border-slate-300 bg-white p-3 shadow-sm"><h2 className="text-xs font-black">総合判定</h2><div className={`mt-3 border p-4 text-center ${allCasesPass ? 'border-emerald-300 bg-emerald-50' : 'border-red-300 bg-red-50'}`}>{allCasesPass ? <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" /> : <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />}<div className={`mt-1 text-lg font-black ${allCasesPass ? 'text-emerald-800' : 'text-red-800'}`}>{allCasesPass ? '照査OK' : 'NGあり'}</div><p className="mt-1 text-[10px] text-slate-600">{results.length === 0 ? '計算結果なし' : `${results.filter((result) => result.isStable).length} / ${results.length} ケース合格`}</p></div></section>
          <section className="border border-slate-300 bg-white p-3 shadow-sm"><h2 className="text-xs font-black">荷重ケース別判定</h2><div className="mt-2 divide-y divide-slate-200 border border-slate-200">{results.map((result) => <div key={result.loadCaseId} className="flex items-center gap-2 px-2 py-2 text-[10px]">{result.isStable ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <AlertTriangle className="h-3.5 w-3.5 text-red-600" />}<span className="min-w-0 flex-1 truncate" title={result.loadCaseName}>{result.loadCaseName}</span><span className={`font-black ${result.isStable ? 'text-emerald-700' : 'text-red-700'}`}>{result.isStable ? 'OK' : 'NG'}</span></div>)}</div></section>
          <section className="border border-slate-300 bg-white p-3 shadow-sm"><div className="flex items-center justify-between"><h2 className="text-xs font-black">章構成カバー</h2><span className="text-lg font-black text-blue-700">{coverage}%</span></div><div className="mt-2 h-2 bg-slate-200"><div className="h-full bg-blue-700" style={{ width: `${coverage}%` }} /></div><p className="mt-2 text-[9px] leading-4 text-slate-500">7章は各対応杭種の深度方向増分解析、8章は矩形等厚・テーパー底版の張出部、柱間断面、柱別押抜き照査まで実装しています。</p></section>
          <section className="border border-slate-300 bg-white p-3 shadow-sm"><h2 className="text-xs font-black">出力・エクスポート</h2><div className="mt-3 grid gap-2"><button onClick={handlePrint} className="flex items-center justify-between border border-slate-300 px-3 py-2 text-xs font-bold hover:bg-slate-50"><span className="inline-flex items-center gap-2"><Printer className="h-4 w-4" /> 印刷プレビュー</span><ChevronRight className="h-4 w-4" /></button><button onClick={handlePrint} className="flex items-center justify-between bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-600"><span className="inline-flex items-center gap-2"><Download className="h-4 w-4" /> PDF出力</span><ChevronRight className="h-4 w-4" /></button><button onClick={handleExportJSON} className="flex items-center justify-between border border-slate-300 px-3 py-2 text-xs font-bold hover:bg-slate-50"><span className="inline-flex items-center gap-2"><FileJson className="h-4 w-4" /> JSON出力</span><ChevronRight className="h-4 w-4" /></button></div></section>
          <section className="border border-red-200 bg-red-50 p-3 text-red-900 shadow-sm"><div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" /><div><h2 className="text-xs font-black">注意事項</h2><p className="mt-1 text-[10px] leading-4">対応する鉛直杭は層別弾性完全塑性p-yばねを用いた荷重増分解析、その他の杭種・斜杭は等価割線推定です。pEpは平坦地盤・上載荷重q=0として算定するため、斜面、前面掘削、地表載荷、地盤面の変更は別途反映してください。岩盤は自動係数の適用外であり、αpなどを手入力して照合してください。浮力は底版・脚柱の静水圧排水体積を基礎全体の鉛直作用へ反映しますが、上載土の有効重量、排水条件および底版断面への直接荷重分解は含みません。正式設計では基準版、材料構成則、有効幅および局部荷重分散を確認してください。</p></div></div></section>
        </aside>
      </div>
    </div>
  );
};
