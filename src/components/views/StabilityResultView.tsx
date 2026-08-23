import React, { useState } from 'react';
import { CalculationResult } from '../../types/calculation';
import { PileNode, PileSpecification } from '../../types/pile';
import { PileStressChartCanvas } from '../graphics/PileStressChartCanvas';
import { CheckCircle2, XCircle, TrendingUp, Waves } from 'lucide-react';

interface StabilityResultViewProps {
  results: CalculationResult[];
  pileSpecs: { [id: string]: PileSpecification };
  pileNodes: PileNode[];
}

const formatGl = (depth: number) => `GL${depth >= 0 ? '-' : '+'}${Math.abs(depth).toFixed(2)} m`;

export const StabilityResultView: React.FC<StabilityResultViewProps> = ({
  results,
  pileSpecs,
  pileNodes,
}) => {
  const [selectedCaseIndex, setSelectedCaseIndex] = useState<number>(0);
  const [selectedPileId, setSelectedPileId] = useState<string>('');

  if (!results || results.length === 0) {
    return (
      <div className="p-8 text-center text-slate-500">
        計算結果がありません。「計算実行」ボタンを押して解析を実行してください。
      </div>
    );
  }

  const currentResult = results[selectedCaseIndex] || results[0];
  const pileId = selectedPileId || currentResult.pileReactions[0]?.pileNodeId || 'p1';
  const pileNodeById = new Map(pileNodes.map((node) => [node.id, node]));
  const selectedPileNode = pileNodeById.get(pileId);
  const pileSpec = pileSpecs[selectedPileNode?.pileSpecId ?? ''] ?? Object.values(pileSpecs)[0];
  const selectedSpring = currentResult.springMatricesBySpec[selectedPileNode?.pileSpecId ?? ''] ?? currentResult.springMatrix;
  const currentProfile = currentResult.pileDepthProfiles[pileId] || [];
  const horizontalDisplacement = currentResult.loadDisplacementCurve?.designDisplacement ??
    Math.abs(currentResult.footingDisplacement.deltaX);

  return (
    <div className="p-4 space-y-6">
      {/* 荷重ケース選択タブ */}
      <div className="flex bg-white border border-slate-200 p-1.5 rounded-lg overflow-x-auto gap-2 shadow-sm">
        {results.map((res, idx) => (
          <button
            key={res.loadCaseId}
            onClick={() => {
              setSelectedCaseIndex(idx);
              setSelectedPileId('');
            }}
            className={`px-4 py-2 rounded-md text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              selectedCaseIndex === idx
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            {res.isStable ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <XCircle className="w-3.5 h-3.5 text-red-300" />
            )}
            {res.loadCaseName}
          </button>
        ))}
      </div>

      {currentResult.constructionStage ? (
        <section className="rounded-lg border border-violet-200 bg-violet-50 p-4 text-xs text-violet-950 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-black">施工段階荷重の重ね合わせ</h3>
              <p className="mt-1 text-violet-800">{currentResult.constructionStage.notes[0]}</p>
            </div>
            <span className="rounded border border-violet-300 bg-white px-2 py-1 font-black">
              {currentResult.constructionStage.mode === 'existing_only' ? '既設杭のみ' : '補強後・全杭で増分負担'}
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {currentResult.constructionStage.roleSummaries.map((summary) => (
              <div key={summary.role} className="rounded border border-violet-200 bg-white p-3">
                <div className="font-black">{summary.role === 'existing' ? '既設杭' : '増し杭'} {summary.pileCount}本</div>
                <div className="mt-1 font-mono">ΣP={summary.totalAxialForce.toLocaleString()} kN / Pmax={summary.maxCompression.toLocaleString()} kN</div>
              </div>
            ))}
            <div className="rounded border border-violet-200 bg-white p-3">
              <div className="font-black">基準ケースからの増分作用</div>
              <div className="mt-1 font-mono">ΔV={currentResult.constructionStage.incrementalVerticalForce.toLocaleString()} / ΔH={currentResult.constructionStage.incrementalHorizontalForce.toLocaleString()} kN</div>
            </div>
          </div>
        </section>
      ) : null}

      <section className={`rounded-lg border p-4 text-xs shadow-sm ${currentResult.buoyancy.mode === 'consider' ? 'border-cyan-300 bg-cyan-50 text-cyan-950' : 'border-slate-200 bg-white text-slate-800'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-black"><Waves className="h-4 w-4 text-cyan-600" />地下水位・浮力荷重</h3>
            <p className="mt-1 text-[11px] opacity-80">Vd = 入力V + 底版自重 - 適用浮力</p>
          </div>
          <span className={`rounded border px-2 py-1 font-black ${currentResult.buoyancy.mode === 'consider' ? 'border-cyan-400 bg-white text-cyan-800' : 'border-slate-300 bg-slate-50 text-slate-600'}`}>
            浮力{currentResult.buoyancy.mode === 'consider' ? '考慮' : '無視'}
          </span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <div className="rounded border border-current/15 bg-white p-3"><div className="font-bold opacity-70">ケース水位</div><div className="mt-1 font-mono font-black">{formatGl(currentResult.buoyancy.waterLevelGL)}</div><div className="text-[10px] opacity-70">底版下面から {currentResult.buoyancy.waterHeightAboveFootingBottom.toFixed(2)} m</div></div>
          <div className="rounded border border-current/15 bg-white p-3"><div className="font-bold opacity-70">底版自重</div><div className="mt-1 font-mono font-black">{currentResult.buoyancy.includedFootingWeight.toLocaleString()} kN</div><div className="text-[10px] opacity-70">総重量 {currentResult.buoyancy.footingGrossWeight.toLocaleString()} kN</div></div>
          <div className="rounded border border-current/15 bg-white p-3"><div className="font-bold opacity-70">底版浮力</div><div className="mt-1 font-mono font-black">{currentResult.buoyancy.footingBuoyantForce.toLocaleString()} kN</div><div className="text-[10px] opacity-70">浸水高 {currentResult.buoyancy.footingSubmergedHeight.toFixed(2)} m</div></div>
          <div className="rounded border border-current/15 bg-white p-3"><div className="font-bold opacity-70">脚柱浮力</div><div className="mt-1 font-mono font-black">{currentResult.buoyancy.columnBuoyantForce.toLocaleString()} kN</div><div className="text-[10px] opacity-70">浸水高 {currentResult.buoyancy.columnSubmergedHeight.toFixed(2)} m</div></div>
          <div className="rounded border border-current/15 bg-white p-3"><div className="font-bold opacity-70">解析鉛直力 Vd</div><div className="mt-1 font-mono font-black">{currentResult.buoyancy.designVerticalForce.toLocaleString()} kN</div><div className="text-[10px] opacity-70">適用浮力 {currentResult.buoyancy.appliedBuoyantForce.toLocaleString()} kN</div></div>
        </div>
        <p className="mt-2 text-[10px] opacity-75">{currentResult.buoyancy.mode === 'consider' ? currentResult.buoyancy.notes[2] : `潜在浮力 ${currentResult.buoyancy.totalPotentialBuoyantForce.toLocaleString()} kN は本ケースの解析鉛直力に適用していません。`}</p>
      </section>

      {/* サマリーカード：変位 & 支持力照査 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        {/* 水平変位 */}
        <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm">
          <div className="text-slate-600 font-bold mb-1">{currentResult.loadDisplacementCurve?.model === 'incremental_winkler' ? 'L2増分解析変位 δ' : currentResult.loadDisplacementCurve ? 'L2等価割線変位 δ' : '底版水平変位 δx'}</div>
          <div className="text-2xl font-bold font-mono text-blue-700">
            {horizontalDisplacement.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">mm</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            許容値: &le; {currentResult.allowableDisplacementMm.toFixed(1)} mm
            {currentResult.loadDisplacementCurve ? `（弾性値 ${Math.abs(currentResult.footingDisplacement.deltaX).toFixed(2)} mm）` : ''}
          </div>
        </div>

        {/* 鉛直変位 */}
        <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm">
          <div className="text-slate-600 font-bold mb-1">底版沈下量 δy</div>
          <div className="text-2xl font-bold font-mono text-emerald-700">
            {currentResult.footingDisplacement.deltaY.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">mm</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            回転角 α: {(currentResult.footingDisplacement.alpha * 1000).toFixed(3)} ×10⁻³ rad
          </div>
        </div>

        {/* 最大杭頭押込み力 */}
        <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm">
          <div className="text-slate-600 font-bold mb-1">最大押込み軸力 Pmax</div>
          <div className="text-2xl font-bold font-mono text-amber-700">
            {currentResult.maxAxialCompressionKn.toLocaleString()}{' '}
            <span className="text-xs font-normal text-slate-500">kN</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            許容 Ra: {currentResult.allowableBearingKn.toLocaleString()} kN
          </div>
        </div>

        {/* 安定判定 */}
        <div
          className={`p-4 rounded-lg border flex flex-col justify-center items-center shadow-sm ${
            currentResult.isStable
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          <div className="text-xs font-bold mb-1">安定計算 総合判定</div>
          <div className="text-xl font-black tracking-wider flex items-center gap-1.5">
            {currentResult.isStable ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                STABLE (合格)
              </>
            ) : (
              <>
                <XCircle className="w-5 h-5 text-red-600" />
                UNSTABLE (NG)
              </>
            )}
          </div>
        </div>
      </div>

      {/* メインエリア：杭頭反力テーブル & 断面力ダイアグラム */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 左側：各杭の杭頭反力一覧 (6 cols) */}
        <div className="min-w-0 space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              杭頭変位・反力算定結果一覧 (変位法)
            </h3>
            <span className="text-xs text-slate-500 font-medium">行選択でM/Sグラフ連動</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
                  <th className="py-2.5 px-3">杭番号</th>
                  <th className="py-2.5 px-2">区分</th>
                  <th className="py-2.5 px-2">X (m)</th>
                  <th className="py-2.5 px-2">軸力 P (kN)</th>
                  <th className="py-2.5 px-2">水平力 H (kN)</th>
                  <th className="py-2.5 px-2">曲げ M (kN·m)</th>
                  <th className="py-2.5 px-2">変位 (mm)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentResult.pileReactions.map((r) => {
                  const isSelected = (selectedPileId || currentResult.pileReactions[0].pileNodeId) === r.pileNodeId;
                  const role = pileNodeById.get(r.pileNodeId)?.constructionRole;
                  return (
                    <tr
                      key={r.pileNodeId}
                      onClick={() => setSelectedPileId(r.pileNodeId)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50 border-l-4 border-blue-600 font-bold'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{r.pileNodeId}</td>
                      <td className="py-2.5 px-2"><span className={`rounded px-1.5 py-0.5 font-bold ${role === 'added' ? 'bg-orange-100 text-orange-800' : 'bg-slate-200 text-slate-700'}`}>{role === 'added' ? '増し杭' : role === 'existing' ? '既設杭' : '一般'}</span></td>
                      <td className="py-2.5 px-2 font-mono text-slate-700">{r.x.toFixed(2)}</td>
                      <td className="py-2.5 px-2 font-mono text-amber-700 font-bold">
                        {r.axialForceP.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-red-600 font-bold">{r.shearForceH.toLocaleString()}</td>
                      <td className="py-2.5 px-2 font-mono text-slate-900">{r.bendingMomentM.toLocaleString()}</td>
                      <td className="py-2.5 px-2 font-mono text-blue-600 font-bold">{r.displacementDelta.toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 杭頭バネ定数カード */}
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <div className="font-bold text-slate-800 mb-1">【杭頭バネマトリックス (Chang解)】</div>
            <div className="grid grid-cols-2 gap-2 font-mono">
              <div>K1 = <span className="font-bold text-slate-900">{selectedSpring.k1.toLocaleString()}</span> kN/m</div>
              <div>K2 = <span className="font-bold text-slate-900">{selectedSpring.k2.toLocaleString()}</span> kN/rad</div>
              <div>K4 = <span className="font-bold text-slate-900">{selectedSpring.k4.toLocaleString()}</span> kN·m/rad</div>
              <div>Kv = <span className="font-bold text-slate-900">{selectedSpring.kv.toLocaleString()}</span> kN/m</div>
              <div>β = <span className="font-bold text-slate-900">{selectedSpring.beta.toFixed(4)}</span> m⁻¹</div>
              <div>kH = <span className="font-bold text-slate-900">{selectedSpring.kh.toLocaleString()}</span> kN/m³</div>
            </div>
          </div>
        </div>

        {/* 右側：深度方向断面力ダイアグラム (6 cols) */}
        <div className="flex min-w-0 justify-center overflow-x-auto lg:col-span-6">
          <PileStressChartCanvas
            profile={currentProfile}
            pileDiameter={pileSpec?.diameter || 1.2}
          />
        </div>
      </div>
    </div>
  );
};
