import { ShieldCheck } from 'lucide-react';
import { PileHeadJointCheckResult } from '../../types/calculation';

interface PileHeadJointResultPanelProps {
  checks: PileHeadJointCheckResult[];
}

function fmt(value: number | undefined, digits = 3): string {
  return value === undefined || !Number.isFinite(value) ? '-' : value.toFixed(digits);
}

function RatioCell({ value }: { value: number }) {
  return <span className={`font-mono font-bold ${value <= 1 ? 'text-emerald-700' : 'text-red-700'}`}>{fmt(value)}</span>;
}

export function PileHeadJointResultPanel({ checks }: PileHeadJointResultPanelProps) {
  if (checks.length === 0) return null;
  const governing = checks.reduce((current, check) => (
    check.governingUtilization > current.governingUtilization ? check : current
  ));

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-blue-600" />
            杭頭結合部 詳細照査
          </h3>
          <p className="mt-1 text-[11px] leading-5 text-slate-500">鉛直・水平支圧、押抜きせん断、仮想RC断面、補強鉄筋定着を個別に判定</p>
        </div>
        <div className={`rounded border px-3 py-2 text-right ${governing.isPass ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
          <div className="text-[10px] font-bold text-slate-500">支配杭 / 支配項目</div>
          <div className={`text-sm font-black ${governing.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{governing.pileNodeId} / {governing.governingCheck} {fmt(governing.governingUtilization)}</div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-center text-xs">
          <thead className="bg-slate-50 font-bold text-slate-700">
            <tr><th className="p-2 text-left">杭</th><th>方法</th><th>鉛直支圧</th><th>鉛直押抜き</th><th>引抜き</th><th>水平支圧</th><th>水平押抜き</th><th>仮想RC</th><th>定着</th><th>溶接</th><th>判定</th></tr>
          </thead>
          <tbody>
            {checks.map((check) => (
              <tr key={check.pileNodeId} className="border-t border-slate-200 hover:bg-slate-50">
                <td className="p-2 text-left font-black text-blue-700">{check.pileNodeId}</td>
                <td className="font-black">{check.connectionMethod}</td>
                <td><RatioCell value={check.verticalBearingUtilization} /></td>
                <td><RatioCell value={check.verticalPunchingUtilization} /></td>
                <td>{check.connectionMethod === 'A' ? <RatioCell value={check.pulloutPunchingUtilization} /> : '-'}</td>
                <td><RatioCell value={check.horizontalBearingUtilization} /></td>
                <td><RatioCell value={check.horizontalPunchingUtilization} /></td>
                <td>{check.connectionMethod === 'B' ? <RatioCell value={check.virtualRcStressRatio} /> : '-'}</td>
                <td>{check.connectionMethod === 'B' ? <RatioCell value={check.anchorageUtilization} /> : '-'}</td>
                <td>{check.weldUtilization > 0 ? <RatioCell value={check.weldUtilization} /> : '-'}</td>
                <td><span className={`rounded border px-2 py-0.5 font-black ${check.isPass ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>{check.isPass ? 'OK' : 'NG'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded border border-slate-200 bg-slate-50 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black text-slate-700">支配杭 {governing.pileNodeId} の応力度・形状</h4>
          <span className="text-[10px] font-bold text-slate-500">D={fmt(governing.pileDiameter, 0)} / L={fmt(governing.embedmentLength, 0)} / h={fmt(governing.verticalEffectiveDepth, 0)} / h&apos;={fmt(governing.horizontalEffectiveDepth, 0)} mm</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded border border-slate-200 bg-white p-2"><div className="text-[10px] font-bold text-slate-500">鉛直支圧 σcv / σcva</div><div className="mt-1 font-mono text-xs font-black">{fmt(governing.verticalBearingStress)} / {fmt(governing.allowableVerticalBearingStress)}</div></div>
          <div className="rounded border border-slate-200 bg-white p-2"><div className="text-[10px] font-bold text-slate-500">鉛直押抜き τv / τa</div><div className="mt-1 font-mono text-xs font-black">{fmt(governing.punchingShearStress)} / {fmt(governing.allowablePunchingShear)}</div></div>
          <div className="rounded border border-slate-200 bg-white p-2"><div className="text-[10px] font-bold text-slate-500">水平支圧 σch / σcha</div><div className="mt-1 font-mono text-xs font-black">{fmt(governing.horizontalBearingStress)} / {fmt(governing.allowableHorizontalBearingStress)}</div></div>
          <div className="rounded border border-slate-200 bg-white p-2"><div className="text-[10px] font-bold text-slate-500">水平押抜き τh / τa</div><div className="mt-1 font-mono text-xs font-black">{fmt(governing.horizontalPunchingStress)} / {fmt(governing.allowableHorizontalPunchingStress)}</div></div>
          <div className="rounded border border-slate-200 bg-white p-2"><div className="text-[10px] font-bold text-slate-500">仮想RC σc / σca</div><div className="mt-1 font-mono text-xs font-black">{fmt(governing.virtualRcConcreteStress, 2)} / {fmt(governing.allowableVirtualRcConcreteStress, 2)}</div></div>
        </div>
      </div>

      {governing.rebarLayerChecks.length > 0 ? (
        <div className="overflow-x-auto rounded border border-slate-200">
          <table className="w-full min-w-[820px] border-collapse text-center text-xs">
            <thead className="bg-slate-50 text-slate-700"><tr><th className="p-2">段</th><th>配筋</th><th>As</th><th>σs / σsa</th><th>Lo</th><th>必要L / 確保L</th><th>定着比</th><th>必要溶接 / 実溶接</th><th>判定</th></tr></thead>
            <tbody>{governing.rebarLayerChecks.map((layer) => <tr key={layer.id} className="border-t border-slate-200 font-mono"><td className="p-2 font-sans font-black">{layer.id}</td><td>D{layer.diameter}-{layer.count}</td><td>{fmt(layer.providedArea, 1)}</td><td>{fmt(layer.rebarStress, 2)} / {fmt(layer.allowableRebarStress, 2)}</td><td>{fmt(layer.developmentLength, 0)}</td><td>{fmt(layer.requiredAnchorageLength, 0)} / {fmt(layer.availableAnchorageLength, 0)}</td><td><RatioCell value={layer.anchorageUtilization} /></td><td>{layer.requiredWeldLength === undefined ? '-' : `${fmt(layer.requiredWeldLength, 0)} / ${fmt(layer.providedWeldLength, 0)}`}</td><td className={`font-sans font-black ${layer.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{layer.isPass ? 'OK' : 'NG'}</td></tr>)}</tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
