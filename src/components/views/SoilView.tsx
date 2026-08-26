import React from 'react';
import { GroundCondition, SoilLayer, SoilType } from '../../types/soil';
import { SoilBoringLogCanvas } from '../graphics/SoilBoringLogCanvas';
import { calculateLiquefaction } from '../../engine/liquefaction';
import { Plus, Trash2, ShieldAlert } from 'lucide-react';
import { LiquefactionDetailPanel } from './LiquefactionDetailPanel';
import { FootingDimension, PileSpecification } from '../../types/pile';

interface SoilViewProps {
  ground: GroundCondition;
  onChangeGround: (ground: GroundCondition) => void;
  pileTipDepth?: number;
  pileSpecs: { [id: string]: PileSpecification };
  footing: FootingDimension;
}

export const SoilView: React.FC<SoilViewProps> = ({
  ground,
  onChangeGround,
  pileTipDepth = 19.5,
  pileSpecs,
  footing,
}) => {
  const liqResults = calculateLiquefaction(
    ground.layers,
    ground.groundWaterLevel,
    ground.seismicIntensityL1,
    ground.seismicIntensityL2Type1
  );

  const handleUpdateLayer = (index: number, updated: Partial<SoilLayer>) => {
    const newLayers = [...ground.layers];
    newLayers[index] = { ...newLayers[index], ...updated };

    let currentDepth = 0;
    for (let i = 0; i < newLayers.length; i++) {
      newLayers[i].depthTop = currentDepth;
      newLayers[i].depthBottom = currentDepth + newLayers[i].thickness;
      currentDepth += newLayers[i].thickness;
    }

    onChangeGround({ ...ground, layers: newLayers });
  };

  const handleAddLayer = () => {
    const lastLayer = ground.layers[ground.layers.length - 1];
    const newTop = lastLayer ? lastLayer.depthBottom : 0;
    const newLayer: SoilLayer = {
      id: `layer-${Date.now()}`,
      name: `第${ground.layers.length + 1}層 (砂質土)`,
      depthTop: newTop,
      depthBottom: newTop + 5.0,
      thickness: 5.0,
      soilType: 'sand',
      nValue: 20,
      unitWeight: 18.0,
      unitWeightSat: 19.0,
      internalFrictionAngle: 30,
      isLiquefiable: false,
    };
    onChangeGround({ ...ground, layers: [...ground.layers, newLayer] });
  };

  const handleDeleteLayer = (index: number) => {
    if (ground.layers.length <= 1) return;
    const newLayers = ground.layers.filter((_, i) => i !== index);
    let currentDepth = 0;
    for (let i = 0; i < newLayers.length; i++) {
      newLayers[i].depthTop = currentDepth;
      newLayers[i].depthBottom = currentDepth + newLayers[i].thickness;
      currentDepth += newLayers[i].thickness;
    }
    onChangeGround({ ...ground, layers: newLayers });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-4">
      {/* 左側：土層・液状化パラメータ入力テーブル (7 cols) */}
      <div className="min-w-0 space-y-6 lg:col-span-7">
        {/* 地盤共通設定カード */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
          <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
            地盤基本条件 & 耐震設計パラメータ
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-sm">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">地下水位 (GL-m)</label>
              <input
                type="number"
                step="0.1"
                value={ground.groundWaterLevel}
                onChange={(e) => onChangeGround({ ...ground, groundWaterLevel: parseFloat(e.target.value) || 0 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">地盤種別</label>
              <select
                value={ground.groundType}
                onChange={(e) => onChangeGround({ ...ground, groundType: e.target.value as GroundCondition['groundType'] })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500"
              >
                <option value="I">I種地盤 (良質・岩盤)</option>
                <option value="II">II種地盤 (普通洪積/沖積)</option>
                <option value="III">III種地盤 (軟弱地盤)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">L1 水平震度 kh</label>
              <input
                type="number"
                step="0.05"
                value={ground.seismicIntensityL1}
                onChange={(e) => onChangeGround({ ...ground, seismicIntensityL1: parseFloat(e.target.value) || 0.2 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">L2 TypeI 震度 khgL</label>
              <input
                type="number"
                step="0.1"
                value={ground.seismicIntensityL2Type1}
                onChange={(e) => onChangeGround({ ...ground, seismicIntensityL2Type1: parseFloat(e.target.value) || 0.8 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">L2 TypeII 震度 khgL</label>
              <input
                type="number"
                step="0.1"
                value={ground.seismicIntensityL2Type2}
                onChange={(e) => onChangeGround({ ...ground, seismicIntensityL2Type2: parseFloat(e.target.value) || 1.6 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>
        </div>

        {/* 土層構成テーブル */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
              土層構成・N値・液状化設定 (道路橋示方書IV/V)
            </h3>
            <button
              onClick={handleAddLayer}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded text-xs font-bold shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              土層を追加
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
                  <th className="py-2.5 px-2">No</th>
                  <th className="py-2.5 px-2">層名</th>
                  <th className="py-2.5 px-2">土質</th>
                  <th className="py-2.5 px-2">層厚(m)</th>
                  <th className="py-2.5 px-2">深度(m)</th>
                  <th className="py-2.5 px-2">N値</th>
                  <th className="py-2.5 px-2">γ (kN/m³)</th>
                  <th className="py-2.5 px-2">γsat</th>
                  <th className="py-2.5 px-2">c (kN/m²)</th>
                  <th className="py-2.5 px-2">φ (°)</th>
                  <th className="py-2.5 px-2 text-center">液状化</th>
                  <th className="py-2.5 px-2 text-center">FL / De</th>
                  <th className="py-2.5 px-2 text-center">削除</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ground.layers.map((layer, index) => {
                  const liq = liqResults.find((r) => r.layerId === layer.id);
                  return (
                    <tr key={layer.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-2 text-slate-500 font-mono font-bold">{index + 1}</td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={layer.name}
                          onChange={(e) => handleUpdateLayer(index, { name: e.target.value })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-900 text-xs w-28 focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={layer.soilType}
                          onChange={(e) => handleUpdateLayer(index, { soilType: e.target.value as SoilType })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-900 text-xs focus:outline-none focus:border-blue-500"
                        >
                          <option value="sand">砂質土 (S)</option>
                          <option value="clay">粘性土 (C)</option>
                          <option value="gravel">礫質土 (G)</option>
                          <option value="rock">岩盤 (R)</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.5"
                          value={layer.thickness}
                          onChange={(e) => handleUpdateLayer(index, { thickness: Math.max(0.5, parseFloat(e.target.value) || 1) })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-900 text-xs w-16 font-mono focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="py-2 px-2 text-slate-600 font-mono">
                        {layer.depthTop.toFixed(1)} - {layer.depthBottom.toFixed(1)}
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          value={layer.nValue}
                          onChange={(e) => handleUpdateLayer(index, { nValue: Math.max(0, parseInt(e.target.value) || 0) })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-blue-700 font-bold text-xs w-14 font-mono focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.5"
                          value={layer.unitWeight}
                          onChange={(e) => handleUpdateLayer(index, { unitWeight: parseFloat(e.target.value) || 18 })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-900 text-xs w-14 font-mono focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`${layer.name} 飽和単位体積重量`}
                          type="number"
                          step="0.5"
                          value={layer.unitWeightSat}
                          onChange={(e) => handleUpdateLayer(index, { unitWeightSat: parseFloat(e.target.value) || 19 })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-900 text-xs w-14 font-mono focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`${layer.name} 粘着力`}
                          type="number"
                          step="1"
                          value={layer.cohesion ?? ''}
                          placeholder={layer.soilType === 'clay' ? `${6 * Math.max(1, layer.nValue)}` : '0'}
                          onChange={(e) => handleUpdateLayer(index, { cohesion: e.target.value === '' ? undefined : Math.max(0, parseFloat(e.target.value) || 0) })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-900 text-xs w-16 font-mono focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`${layer.name} 内部摩擦角`}
                          type="number"
                          step="1"
                          value={layer.internalFrictionAngle ?? ''}
                          placeholder={layer.soilType === 'clay' ? '0' : '自動'}
                          onChange={(e) => handleUpdateLayer(index, { internalFrictionAngle: e.target.value === '' ? undefined : Math.max(0, parseFloat(e.target.value) || 0) })}
                          className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-900 text-xs w-14 font-mono focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={layer.isLiquefiable}
                          onChange={(e) => handleUpdateLayer(index, { isLiquefiable: e.target.checked })}
                          className="rounded border-slate-300 text-blue-600 focus:ring-0 w-4 h-4 cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-2 text-center font-mono">
                        {layer.isLiquefiable && liq ? (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              liq.isLiquefied
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            FL={liq.flValue} (De={liq.deLevel2})
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button
                          onClick={() => handleDeleteLayer(index)}
                          disabled={ground.layers.length <= 1}
                          className="text-slate-400 hover:text-red-600 disabled:opacity-30 transition-colors p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-indigo-200 rounded-lg p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600"></span>
              層別 非線形p-y・pHU補正
            </h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              空欄は自動値です。kHE=ηk・αk・DE・kH、pHU=ηp・αp・DE・pEp。砂質地盤のηpは載荷直角方向の杭中心間隔/Dから自動算定し、後列杭は既定で1/2とします。
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-center text-xs">
              <thead className="bg-slate-50 text-slate-700">
                <tr><th className="p-2 text-left">層</th><th>αE0 常時<br />(kN/m²)</th><th>αk</th><th>ηk</th><th>αp</th><th>ηp</th><th>砂質後列係数</th></tr>
              </thead>
              <tbody>
                {ground.layers.map((layer, index) => {
                  const automaticAlphaP = layer.soilType === 'clay'
                    ? (layer.nValue <= 2 ? 1 : 1.5)
                    : layer.soilType === 'rock'
                      ? 1
                      : 3;
                  const optionalNumber = (key: keyof SoilLayer, value: string, minimum = 0) =>
                    handleUpdateLayer(index, { [key]: value === '' ? undefined : Math.max(minimum, parseFloat(value) || 0) });
                  const inputClass = 'w-24 rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-slate-900 focus:border-indigo-500 focus:outline-none';
                  return (
                    <tr key={layer.id} className="border-t border-slate-200">
                      <td className="p-2 text-left font-bold">{index + 1}. {layer.name}</td>
                      <td><input aria-label={`${layer.name} αE0`} type="number" value={layer.deformationModulusE0 ?? ''} placeholder={`${2800 * layer.nValue}`} onChange={(e) => optionalNumber('deformationModulusE0', e.target.value)} className={inputClass} /></td>
                      <td><input aria-label={`${layer.name} αk`} type="number" step="0.1" value={layer.pyAlphaK ?? ''} placeholder="1.5" onChange={(e) => optionalNumber('pyAlphaK', e.target.value)} className={inputClass} /></td>
                      <td><input aria-label={`${layer.name} ηk`} type="number" step="0.01" value={layer.pyEtaK ?? ''} placeholder="0.667" onChange={(e) => optionalNumber('pyEtaK', e.target.value)} className={inputClass} /></td>
                      <td><input aria-label={`${layer.name} αp`} type="number" step="0.1" value={layer.pyAlphaP ?? ''} placeholder={`${automaticAlphaP}`} onChange={(e) => optionalNumber('pyAlphaP', e.target.value)} className={inputClass} /></td>
                      <td><input aria-label={`${layer.name} ηp`} type="number" step="0.01" value={layer.pyEtaP ?? ''} placeholder="間隔から自動" onChange={(e) => optionalNumber('pyEtaP', e.target.value)} className={inputClass} /></td>
                      <td><input aria-label={`${layer.name} 後列係数`} type="number" step="0.1" value={layer.pyRearRowFactor ?? ''} placeholder="0.5" onChange={(e) => optionalNumber('pyRearRowFactor', e.target.value)} className={inputClass} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 border-l-4 border-amber-400 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
            pEpは平坦地盤、壁面摩擦角δE=-φ/6、上載荷重q=0の受働土圧式です。斜面・前面掘削・地表載荷がある場合は別途補正してください。岩盤は本自動係数の適用外としてαp=1.0を仮置きするため、設計値を手入力してください。
          </p>
        </div>

        {/* 液状化判定サマリーアラート */}
        {liqResults.some((r) => r.isLiquefied) && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 text-sm text-red-900 shadow-sm">
            <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-red-800">地震時 液状化判定警告 (FL &lt; 1.0)</div>
              <div className="text-xs text-red-700 mt-1">
                一部の砂層で液状化の可能性が判定されました。地震時解析において地盤反力低減係数 De（0〜2/3）が自動適用されます。
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 右側：地盤柱状図グラフィック (5 cols) */}
      <div className="flex min-w-0 justify-center overflow-x-auto lg:col-span-5">
        <SoilBoringLogCanvas
          layers={ground.layers}
          groundWaterLevel={ground.groundWaterLevel}
          pileTipDepth={pileTipDepth}
        />
      </div>

      <div className="min-w-0 lg:col-span-12">
        <LiquefactionDetailPanel ground={ground} pileSpecs={pileSpecs} footing={footing} onUpdateLayer={handleUpdateLayer} />
      </div>
    </div>
  );
};
