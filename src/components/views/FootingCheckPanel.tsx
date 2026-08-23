import React from 'react';
import { CheckCircle2, Layers3, XCircle } from 'lucide-react';
import { FootingCheckResult } from '../../types/calculation';

const fmt = (value: number, digits = 2) => value.toLocaleString('ja-JP', { maximumFractionDigits: digits, minimumFractionDigits: digits });

export const FootingCheckPanel: React.FC<{ check: FootingCheckResult }> = ({ check }) => (
  <section className="space-y-4 rounded-lg border border-cyan-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-base font-black text-slate-800"><Layers3 className="h-4 w-4 text-cyan-700" /> 底版詳細照査</h3>
        <p className="mt-1 text-xs text-slate-500">張出部・柱間曲げ、一方向せん断、柱別押抜きせん断</p>
      </div>
      <span className={`inline-flex items-center gap-1 rounded border px-3 py-1.5 text-xs font-black ${check.isPass ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-300 bg-red-50 text-red-800'}`}>
        {check.isPass ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}{check.isPass ? '底版 OK' : '底版 NG'}
      </span>
    </div>

    <div className="overflow-x-auto border border-slate-200">
      <table className="w-full min-w-[1050px] border-collapse text-center text-xs">
        <thead className="bg-slate-50 text-slate-700"><tr><th className="p-2">方向</th><th>正曲げ / My+</th><th>負曲げ / My-</th><th>必要As下 / 配筋As</th><th>必要As上 / 配筋As</th><th>曲げ比</th><th>せん断 S / Ps</th><th>せん断比</th><th>判定</th></tr></thead>
        <tbody>{check.directions.map((direction) => <tr key={direction.direction} className="border-t border-slate-200 font-mono"><td className="p-2 font-sans font-black">{direction.direction}方向</td><td>{fmt(direction.positiveMoment)} / {fmt(direction.positiveMomentCapacity)}</td><td>{fmt(direction.negativeMoment)} / {fmt(direction.negativeMomentCapacity)}</td><td>{fmt(direction.requiredBottomRebarArea, 0)} / {fmt(direction.bottomRebarArea, 0)}</td><td>{fmt(direction.requiredTopRebarArea, 0)} / {fmt(direction.topRebarArea, 0)}</td><td className={direction.flexureUtilization > 1 ? 'font-black text-red-700' : 'font-black text-emerald-700'}>{fmt(direction.flexureUtilization, 3)}</td><td>{fmt(direction.designShear)} / {fmt(direction.shearCapacity)}</td><td className={direction.shearUtilization > 1 ? 'font-black text-red-700' : 'font-black text-emerald-700'}>{fmt(direction.shearUtilization, 3)}</td><td className={`font-sans font-black ${direction.isFlexurePass && direction.isShearPass ? 'text-emerald-700' : 'text-red-700'}`}>{direction.isFlexurePass && direction.isShearPass ? 'OK' : 'NG'}</td></tr>)}</tbody>
      </table>
    </div>

    {check.interColumnChecks.length > 0 ? (
      <div className="overflow-x-auto border border-slate-200">
        <div className="border-b border-slate-200 bg-cyan-50 px-3 py-2 text-xs font-black text-cyan-900">柱間断面照査</div>
        <table className="w-full min-w-[900px] border-collapse text-center text-xs">
          <thead className="bg-slate-50 text-slate-700"><tr><th className="p-2">柱間</th><th>純間隔</th><th>正曲げ / My+</th><th>負曲げ / My-</th><th>曲げ比</th><th>h/2点せん断 / 耐力</th><th>せん断比</th><th>判定</th></tr></thead>
          <tbody>{check.interColumnChecks.map((item) => <tr key={item.pairLabel} className="border-t border-slate-200 font-mono"><td className="p-2 font-sans font-black">{item.pairLabel}</td><td>{fmt(item.clearSpan, 2)} m</td><td>{fmt(item.positiveMoment)} / {fmt(item.positiveMomentCapacity)}</td><td>{fmt(item.negativeMoment)} / {fmt(item.negativeMomentCapacity)}</td><td className={item.flexureUtilization > 1 ? 'font-black text-red-700' : 'font-black text-emerald-700'}>{fmt(item.flexureUtilization, 3)}</td><td>{fmt(item.designShear)} / {fmt(item.shearCapacity)}</td><td className={item.shearUtilization > 1 ? 'font-black text-red-700' : 'font-black text-emerald-700'}>{fmt(item.shearUtilization, 3)}</td><td className={`font-sans font-black ${item.isFlexurePass && item.isShearPass ? 'text-emerald-700' : 'text-red-700'}`}>{item.isFlexurePass && item.isShearPass ? 'OK' : 'NG'}</td></tr>)}</tbody>
        </table>
      </div>
    ) : null}

    {check.punchingChecks.length > 1 ? (
      <div className="overflow-x-auto border border-slate-200">
        <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black text-slate-800">柱別押抜きせん断</div>
        <table className="w-full min-w-[620px] border-collapse text-center text-xs"><thead className="bg-slate-50 text-slate-700"><tr><th className="p-2">柱</th><th>中心座標</th><th>設計せん断</th><th>耐力</th><th>照査比</th><th>判定</th></tr></thead><tbody>{check.punchingChecks.map((item) => <tr key={item.columnId} className="border-t border-slate-200 font-mono"><td className="p-2 font-sans font-black">{item.columnId}</td><td>({fmt(item.columnX ?? 0, 2)}, {fmt(item.columnY ?? 0, 2)})</td><td>{fmt(item.designShear)} kN</td><td>{fmt(item.capacity)} kN</td><td>{fmt(item.utilization, 3)}</td><td className={`font-sans font-black ${item.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{item.isPass ? 'OK' : 'NG'}</td></tr>)}</tbody></table>
      </div>
    ) : null}

    <div className="grid gap-3 sm:grid-cols-4">
      <div className="rounded border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] font-bold text-slate-500">支配柱 / 押抜きせん断</div><div className="mt-1 font-mono text-lg font-black">{check.punching.columnId ?? 'C1'} / {fmt(check.punching.designShear, 1)} <span className="text-xs">kN</span></div></div>
      <div className="rounded border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] font-bold text-slate-500">押抜き耐力</div><div className="mt-1 font-mono text-lg font-black">{fmt(check.punching.capacity, 1)} <span className="text-xs">kN</span></div></div>
      <div className="rounded border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] font-bold text-slate-500">危険周長 / 有効高</div><div className="mt-1 font-mono text-sm font-black">{fmt(check.punching.criticalPerimeter, 3)} m / {fmt(check.punching.effectiveDepth, 0)} mm</div></div>
      <div className={`rounded border p-3 ${check.punching.isPass ? 'border-emerald-300 bg-emerald-50' : 'border-red-300 bg-red-50'}`}><div className="text-[11px] font-bold text-slate-500">押抜き照査比</div><div className={`mt-1 font-mono text-lg font-black ${check.punching.isPass ? 'text-emerald-700' : 'text-red-700'}`}>{fmt(check.punching.utilization, 3)}</div></div>
    </div>

    <p className="border-l-4 border-amber-400 bg-amber-50 p-3 text-xs leading-5 text-amber-950">{check.notes.join('。')}。</p>
  </section>
);
