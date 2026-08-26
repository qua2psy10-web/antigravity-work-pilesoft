import { Link2, Plus, Trash2 } from 'lucide-react';
import { resolvePileHeadJointSpecification } from '../../engine/pileHeadCheck';
import {
  FootingDimension,
  PileHeadJointSpecification,
  PileHeadRebarLayer,
  PileSpecification,
} from '../../types/pile';

interface PileHeadJointInputPanelProps {
  spec: PileSpecification;
  footing: FootingDimension;
  onChange: (spec: PileSpecification) => void;
}

const fieldClass = 'w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none';

export function PileHeadJointInputPanel({ spec, footing, onChange }: PileHeadJointInputPanelProps) {
  const joint = resolvePileHeadJointSpecification(spec, footing);
  const layers = joint.rebarLayers ?? [];

  const updateJoint = (updates: Partial<PileHeadJointSpecification>) => {
    onChange({ ...spec, pileHeadJoint: { ...joint, ...updates } });
  };

  const updateLayer = (index: number, updates: Partial<PileHeadRebarLayer>) => {
    const nextLayers = layers.map((layer, layerIndex) => (
      layerIndex === index ? { ...layer, ...updates } : layer
    ));
    updateJoint({ rebarLayers: nextLayers });
  };

  const addLayer = () => {
    const index = layers.length + 1;
    const steelLike = spec.pileType !== 'cast_in_place_rc' && spec.pileType !== 'phc';
    updateJoint({
      rebarLayers: [...layers, {
        id: `J${index}`,
        type: steelLike ? 'welded' : 'anchor',
        diameter: steelLike ? 29 : 25,
        count: 16,
        cover: 200,
        allowableTensileStress: spec.rebarType === 'SD295' ? 180 : 200,
        bondStress: footing.concreteStrengthFck >= 24 ? 1.6 : 1.4,
        availableAnchorageLength: Math.max(100, footing.thickness * 1000 - 500),
        weldLegSize: steelLike ? 6 : undefined,
        allowableWeldShearStress: steelLike ? 0.3 * (spec.steelYieldStrength ?? 235) : undefined,
        providedWeldLength: steelLike ? 200 : undefined,
      }],
    });
  };

  const removeLayer = (index: number) => {
    updateJoint({ rebarLayers: layers.filter((_, layerIndex) => layerIndex !== index) });
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <Link2 className="h-4 w-4 text-indigo-600" />
            杭頭結合部詳細条件
          </h3>
          <p className="mt-1 text-[11px] leading-5 text-slate-500">方法Aは埋込み部の支圧、方法Bは仮想RC断面と補強鉄筋で杭頭モーメントを伝達します。</p>
        </div>
        <div className="rounded border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-800">
          結合方法{joint.method}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <label className="space-y-1 font-bold text-slate-600">
          <span>結合方法</span>
          <select aria-label="杭頭結合方法" value={joint.method} onChange={(event) => updateJoint({ method: event.target.value as 'A' | 'B' })} className={fieldClass}>
            <option value="A">方法A（深い埋込み）</option>
            <option value="B">方法B（仮想RC）</option>
          </select>
        </label>
        <label className="space-y-1 font-bold text-slate-600">
          <span>埋込み長 L (mm)</span>
          <input aria-label="杭頭埋込み長" type="number" min="1" value={joint.embedmentLength} onChange={(event) => updateJoint({ embedmentLength: Math.max(1, Number(event.target.value)) })} className={fieldClass} />
        </label>
        <label className="space-y-1 font-bold text-slate-600">
          <span>鉛直押抜き h (mm)</span>
          <input aria-label="鉛直押抜き有効厚" type="number" min="1" value={joint.verticalEffectiveDepth} onChange={(event) => updateJoint({ verticalEffectiveDepth: Math.max(1, Number(event.target.value)) })} className={fieldClass} />
        </label>
        <label className="space-y-1 font-bold text-slate-600">
          <span>水平押抜き h&apos; (mm)</span>
          <input aria-label="水平押抜き有効厚" type="number" min="1" value={joint.horizontalEffectiveDepth ?? ''} placeholder="端距離から自動" onChange={(event) => updateJoint({ horizontalEffectiveDepth: event.target.value === '' ? undefined : Math.max(1, Number(event.target.value)) })} className={fieldClass} />
        </label>
        {joint.method === 'A' ? (
          <label className="space-y-1 font-bold text-slate-600">
            <span>引抜き抵抗厚 ht (mm)</span>
            <input aria-label="引抜き抵抗厚" type="number" min="1" value={joint.pulloutEffectiveDepth} onChange={(event) => updateJoint({ pulloutEffectiveDepth: Math.max(1, Number(event.target.value)) })} className={fieldClass} />
          </label>
        ) : (
          <label className="space-y-1 font-bold text-slate-600">
            <span>仮想RC断面径 Do (mm)</span>
            <input aria-label="仮想RC断面径" type="number" min={spec.diameter * 1000 + 1} value={joint.virtualSectionDiameter ?? spec.diameter * 1000 + 200} onChange={(event) => updateJoint({ virtualSectionDiameter: Math.max(spec.diameter * 1000 + 1, Number(event.target.value)) })} className={fieldClass} />
          </label>
        )}
      </div>

      {joint.method === 'B' ? (
        <div className="mt-4 rounded border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-black text-slate-700">杭頭補強鉄筋</div>
              <p className="mt-1 text-[10px] text-slate-500">定着長 L=Lo+10d。溶接鉄筋は1本当たりの必要溶接長も照査します。</p>
            </div>
            <button type="button" onClick={addLayer} className="flex items-center gap-1 rounded border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50">
              <Plus className="h-3.5 w-3.5" /> 鉄筋段を追加
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[1060px] border-collapse text-center text-xs">
              <thead className="bg-slate-100 text-slate-600">
                <tr><th className="p-2">段</th><th>形式</th><th>径</th><th>本数</th><th>かぶり</th><th>σsa</th><th>τoa</th><th>確保定着長</th><th>脚長</th><th>τsa</th><th>実溶接長</th><th>操作</th></tr>
              </thead>
              <tbody>
                {layers.map((layer, index) => (
                  <tr key={layer.id} className="border-t border-slate-200">
                    <td className="p-1.5"><input aria-label={`鉄筋段${index + 1}名称`} value={layer.id} onChange={(event) => updateLayer(index, { id: event.target.value })} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                    <td><select aria-label={`${layer.id}形式`} value={layer.type} onChange={(event) => updateLayer(index, { type: event.target.value as 'anchor' | 'welded' })} className="rounded border border-slate-300 bg-white px-2 py-1"><option value="anchor">定着</option><option value="welded">溶接</option></select></td>
                    <td><input aria-label={`${layer.id}鉄筋径`} type="number" min="1" value={layer.diameter} onChange={(event) => updateLayer(index, { diameter: Math.max(1, Number(event.target.value)) })} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                    <td><input aria-label={`${layer.id}本数`} type="number" min="1" value={layer.count} onChange={(event) => updateLayer(index, { count: Math.max(1, Math.round(Number(event.target.value))) })} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                    <td><input aria-label={`${layer.id}かぶり`} type="number" min="1" value={layer.cover} onChange={(event) => updateLayer(index, { cover: Math.max(1, Number(event.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                    <td><input aria-label={`${layer.id}許容引張`} type="number" min="1" value={layer.allowableTensileStress} onChange={(event) => updateLayer(index, { allowableTensileStress: Math.max(1, Number(event.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                    <td><input aria-label={`${layer.id}許容付着`} type="number" min="0.1" step="0.1" value={layer.bondStress} onChange={(event) => updateLayer(index, { bondStress: Math.max(0.1, Number(event.target.value)) })} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                    <td><input aria-label={`${layer.id}確保定着長`} type="number" min="1" value={layer.availableAnchorageLength} onChange={(event) => updateLayer(index, { availableAnchorageLength: Math.max(1, Number(event.target.value)) })} className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                    <td>{layer.type === 'welded' ? <input aria-label={`${layer.id}溶接脚長`} type="number" min="1" value={layer.weldLegSize ?? 6} onChange={(event) => updateLayer(index, { weldLegSize: Math.max(1, Number(event.target.value)) })} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /> : '-'}</td>
                    <td>{layer.type === 'welded' ? <input aria-label={`${layer.id}許容溶接せん断`} type="number" min="0.1" step="0.5" value={layer.allowableWeldShearStress ?? 0.3 * (spec.steelYieldStrength ?? 235)} onChange={(event) => updateLayer(index, { allowableWeldShearStress: Math.max(0.1, Number(event.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /> : '-'}</td>
                    <td>{layer.type === 'welded' ? <input aria-label={`${layer.id}実溶接長`} type="number" min="1" value={layer.providedWeldLength ?? 200} onChange={(event) => updateLayer(index, { providedWeldLength: Math.max(1, Number(event.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /> : '-'}</td>
                    <td><button aria-label={`${layer.id}を削除`} type="button" onClick={() => removeLayer(index)} className="rounded p-1.5 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {layers.length === 0 ? <p className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs font-bold text-amber-800">方法Bでは補強鉄筋を1段以上設定してください。</p> : null}
        </div>
      ) : null}
    </section>
  );
}
