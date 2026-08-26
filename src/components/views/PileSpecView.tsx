import React, { useState } from 'react';
import { PileSpecification, PileType, PileMethod, PileBearingType, FootingDimension, PileSectionSegment } from '../../types/pile';
import { GroundCondition } from '../../types/soil';
import { calculateBearingCapacity } from '../../engine/bearingCapacity';
import { Layers, Activity, CheckCircle, Info } from 'lucide-react';
import { resolvePileSectionAtDepth } from '../../engine/pileSection';
import { PileHeadJointInputPanel } from './PileHeadJointInputPanel';

function calculateCircularSectionProperties(spec: PileSpecification): Pick<PileSpecification, 'crossSectionAreaA' | 'momentOfInertiaI'> {
  const D = spec.diameter;
  if (spec.pileType === 'cast_in_place_rc') {
    return {
      crossSectionAreaA: (Math.PI * D ** 2) / 4.0,
      momentOfInertiaI: (Math.PI * D ** 4) / 64.0,
    };
  }

  if (spec.pileType === 'phc') {
    const thickness = Math.min(D / 2 - 0.001, Math.max(0.001, (spec.phcWallThickness ?? spec.wallThickness ?? D * 150) / 1000));
    const innerDiameter = D - 2 * thickness;
    return {
      crossSectionAreaA: Math.PI * (D ** 2 - innerDiameter ** 2) / 4,
      momentOfInertiaI: Math.PI * (D ** 4 - innerDiameter ** 4) / 64,
    };
  }

  if (spec.pileType === 'steel_pipe' || spec.pileType === 'steel_soil_cement' || spec.pileType === 'rotary_steel' || spec.pileType === 'sc' || spec.pileType === 'sc_phc') {
    const resolved = resolvePileSectionAtDepth(spec, 0);
    return {
      crossSectionAreaA: resolved.area,
      momentOfInertiaI: resolved.inertia,
    };
  }

  return {
    crossSectionAreaA: spec.crossSectionAreaA,
    momentOfInertiaI: spec.momentOfInertiaI,
  };
}

interface PileSpecViewProps {
  pileSpecs: { [id: string]: PileSpecification };
  onChangeSpecs: (specs: { [id: string]: PileSpecification }) => void;
  ground: GroundCondition;
  footing: FootingDimension;
}

export const PileSpecView: React.FC<PileSpecViewProps> = ({
  pileSpecs,
  onChangeSpecs,
  ground,
  footing,
}) => {
  const specIds = Object.keys(pileSpecs);
  const [selectedSpecId, setSelectedSpecId] = useState(specIds[0] ?? '');
  const activeSpecId = pileSpecs[selectedSpecId] ? selectedSpecId : specIds[0];
  const spec = pileSpecs[activeSpecId];

  if (!spec) return null;

  const bearingNormal = calculateBearingCapacity(spec, ground.layers, footing, false);
  const bearingSeismic = calculateBearingCapacity(spec, ground.layers, footing, true);
  const isSteelCircular = spec.pileType === 'steel_pipe' ||
    spec.pileType === 'steel_soil_cement' || spec.pileType === 'rotary_steel';
  const normalBearingFactor = spec.bearingType === 'friction' ? 4.0 : 3.0;
  const seismicBearingFactor = spec.bearingType === 'friction' ? 3.0 : 2.0;

  const handleUpdate = (updated: Partial<PileSpecification>) => {
    const updatedSpec = {
      ...spec,
      ...updated,
    };
    const sectionProperties = calculateCircularSectionProperties(updatedSpec);
    const newSpec = { ...updatedSpec, ...sectionProperties };

    onChangeSpecs({
      ...pileSpecs,
      [activeSpecId]: newSpec,
    });
  };

  const updateSectionSegments = (sectionSegments: PileSectionSegment[]) => {
    handleUpdate({ sectionSegments });
  };

  const handleSectionUpdate = (index: number, updated: Partial<PileSectionSegment>) => {
    const sectionSegments = [...(spec.sectionSegments ?? [])];
    sectionSegments[index] = { ...sectionSegments[index], ...updated };
    updateSectionSegments(sectionSegments);
  };

  const handleAddSection = () => {
    const sections = [...(spec.sectionSegments ?? [])].sort((a, b) => a.depthTop - b.depthTop);
    if (sections.length === 0) {
      updateSectionSegments([{
        id: spec.pileType === 'phc' ? 'P1' : spec.pileType === 'sc' || spec.pileType === 'sc_phc' ? 'SC1' : 'S1',
        depthTop: 0,
        depthBottom: spec.length,
        wallThickness: spec.pileType === 'phc' ? (spec.phcWallThickness ?? 90) : (spec.wallThickness ?? 12),
        sectionPileType: spec.pileType === 'sc_phc' ? 'sc' : spec.pileType === 'sc' ? 'sc' : undefined,
        concreteWallThickness: spec.pileType === 'sc' || spec.pileType === 'sc_phc' ? (spec.scConcreteWallThickness ?? 90) : undefined,
        corrosionAllowance: spec.corrosionAllowance ?? 0,
        steelYieldStrength: spec.steelYieldStrength ?? 235,
        pcSteelArea: spec.pcSteelArea,
        pcSteelRadius: spec.pcSteelRadius,
        concreteInfilled: false,
      }]);
      return;
    }
    const last = sections[sections.length - 1];
    const midpoint = (last.depthTop + last.depthBottom) / 2;
    if (midpoint <= last.depthTop || midpoint >= last.depthBottom) return;
    sections[sections.length - 1] = { ...last, depthBottom: midpoint };
    sections.push({
      ...last,
      id: `${spec.pileType === 'phc' ? 'P' : 'S'}${sections.length + 1}`,
      depthTop: midpoint,
    });
    updateSectionSegments(sections);
  };

  const handleRemoveSection = (index: number) => {
    const sections = [...(spec.sectionSegments ?? [])].sort((a, b) => a.depthTop - b.depthTop);
    if (sections.length <= 1) {
      handleUpdate({ sectionSegments: undefined });
      return;
    }
    const removed = sections[index];
    sections.splice(index, 1);
    if (index > 0) sections[index - 1] = { ...sections[index - 1], depthBottom: removed.depthBottom };
    else sections[0] = { ...sections[0], depthTop: removed.depthTop };
    updateSectionSegments(sections);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-4">
      {/* 左側：杭基本諸元入力 (7 cols) */}
      <div className="lg:col-span-7 space-y-6">
        {specIds.length > 1 ? (
          <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 shadow-sm">
            <label className="block text-xs font-bold text-violet-900 mb-1">編集する杭仕様</label>
            <select
              aria-label="編集する杭仕様"
              value={activeSpecId}
              onChange={(event) => setSelectedSpecId(event.target.value)}
              className="w-full rounded border border-violet-300 bg-white px-3 py-2 font-mono text-sm font-bold text-violet-950"
            >
              {specIds.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </div>
        ) : null}
        {/* 杭基本仕様カード */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
          <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            杭種・施工法・幾何形状
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm mb-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">杭種別</label>
              <select
                value={spec.pileType}
                onChange={(e) => handleUpdate({ pileType: e.target.value as PileType })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500"
              >
                <option value="cast_in_place_rc">場所打ち杭 (RC)</option>
                <option value="steel_pipe">鋼管杭 (SKK)</option>
                <option value="phc">PHC杭 (既製コンクリート)</option>
                <option value="sc">SC杭 (外殻鋼管付き)</option>
                <option value="sc_phc">SC＋PHC複合杭</option>
                <option value="steel_soil_cement">鋼管ソイルセメント杭</option>
                <option value="rotary_steel">回転杭工法</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">施工工法</label>
              <select
                value={spec.method}
                onChange={(e) => handleUpdate({ method: e.target.value as PileMethod })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500"
              >
                <option value="cast_in_place">場所打ち杭工法</option>
                <option value="driven_hammer">打込み杭工法 (打撃)</option>
                <option value="pre_boring">プレボーリング杭工法</option>
                <option value="inner_excavation">中掘り杭工法</option>
                <option value="soil_cement">鋼管ソイルセメント杭工法</option>
                <option value="rotary">回転圧入工法</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">支持形式</label>
              <select
                value={spec.bearingType}
                onChange={(e) => handleUpdate({ bearingType: e.target.value as PileBearingType })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500"
              >
                <option value="end_bearing">支持杭 (先端支持)</option>
                <option value="friction">摩擦杭</option>
                <option value="semi_end_bearing">摩擦杭 (安全率同等)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{spec.pileType === 'steel_soil_cement' ? '固化体径 Dsc (m)' : '杭径 D (m)'}</label>
              <input
                type="number"
                step="0.1"
                value={spec.diameter}
                onChange={(e) => handleUpdate({ diameter: parseFloat(e.target.value) || 1.0 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-blue-700 font-bold font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
            {spec.pileType === 'steel_soil_cement' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">鋼管径 D (m)</label>
                <input
                  type="number"
                  step="0.1"
                  value={spec.steelPipeDiameter ?? spec.diameter}
                  onChange={(e) => handleUpdate({ steelPipeDiameter: parseFloat(e.target.value) || spec.diameter })}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-blue-700 font-bold font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
            ) : null}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">杭長 L (m)</label>
              <input
                type="number"
                step="0.5"
                value={spec.length}
                onChange={(e) => handleUpdate({ length: parseFloat(e.target.value) || 10.0 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-blue-700 font-bold font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">ヤング係数 E (kN/m²)</label>
              <input
                type="number"
                value={spec.modulusE}
                onChange={(e) => handleUpdate({ modulusE: parseFloat(e.target.value) || 2.5e7 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono text-xs focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">断面二次モーメント I (m⁴)</label>
              <input
                type="number"
                step="0.001"
                value={parseFloat(spec.momentOfInertiaI.toFixed(4))}
                onChange={(e) => handleUpdate({ momentOfInertiaI: parseFloat(e.target.value) || 0.01 })}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono text-xs focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Kv 指定値 (kN/m)</label>
              <input
                type="number"
                step="1"
                value={spec.axialSpringKvOverride ?? ''}
                placeholder="自動算定"
                onChange={(event) => {
                  const value = Number(event.target.value);
                  handleUpdate({ axialSpringKvOverride: event.target.value !== '' && value > 0 ? value : undefined });
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono text-xs focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* 断面・材料強度・配筋仕様カード */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
          <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-600" />
            材料強度・配筋条件 (断面計算用)
          </h3>

          {spec.pileType === 'cast_in_place_rc' ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">コンクリート σck (N/mm²)</label>
                <input
                  type="number"
                  value={spec.concreteStrengthFck || 24}
                  onChange={(e) => handleUpdate({ concreteStrengthFck: parseInt(e.target.value) || 24 })}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">主鉄筋種類</label>
                <select
                  value={spec.rebarType || 'SD345'}
                  onChange={(e) => handleUpdate({ rebarType: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-blue-500"
                >
                  <option value="SD345">SD345</option>
                  <option value="SD390">SD390</option>
                  <option value="SD490">SD490</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">主鉄筋径 / 本数</label>
                <div className="flex gap-1">
                  <input
                    type="number"
                    value={spec.rebarDiameter || 29}
                    onChange={(e) => handleUpdate({ rebarDiameter: parseInt(e.target.value) || 29 })}
                    className="w-1/2 bg-slate-50 border border-slate-300 rounded px-2 py-1.5 text-slate-900 font-mono text-xs focus:outline-none focus:border-blue-500"
                    placeholder="D29"
                  />
                  <input
                    type="number"
                    value={spec.rebarCount || 24}
                    onChange={(e) => handleUpdate({ rebarCount: parseInt(e.target.value) || 24 })}
                    className="w-1/2 bg-slate-50 border border-slate-300 rounded px-2 py-1.5 text-slate-900 font-mono text-xs focus:outline-none focus:border-blue-500"
                    placeholder="24本"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">かぶり厚 (mm)</label>
                <input
                  type="number"
                  value={spec.rebarCover || 120}
                  onChange={(e) => handleUpdate({ rebarCover: parseInt(e.target.value) || 120 })}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          ) : spec.pileType === 'phc' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">PHC種別</label>
                  <select value={spec.phcClass ?? 'B'} onChange={(e) => handleUpdate({ phcClass: e.target.value as 'A' | 'B' | 'C' })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5">
                    <option value="A">A種</option><option value="B">B種</option><option value="C">C種</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">杭厚 t (mm)</label>
                  <input type="number" value={spec.phcWallThickness ?? 90} onChange={(e) => handleUpdate({ phcWallThickness: Math.max(1, Number(e.target.value)), wallThickness: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">コンクリート σck</label>
                  <input type="number" value={spec.concreteStrengthFck ?? 80} onChange={(e) => handleUpdate({ concreteStrengthFck: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">有効プレストレス σce</label>
                  <input type="number" step="0.5" value={spec.effectivePrestress ?? 8} onChange={(e) => handleUpdate({ effectivePrestress: Math.max(0, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">PC鋼材量 Ap (cm²)</label>
                  <input type="number" step="0.01" value={spec.pcSteelArea ?? 16.54} onChange={(e) => handleUpdate({ pcSteelArea: Math.max(0.01, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">配置半径 rp (mm)</label>
                  <input type="number" value={spec.pcSteelRadius ?? 260} onChange={(e) => handleUpdate({ pcSteelRadius: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">PC鋼材 σpy</label>
                  <input type="number" value={spec.pcSteelYieldStrength ?? 1275} onChange={(e) => handleUpdate({ pcSteelYieldStrength: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">PC鋼材 σpu</label>
                  <input type="number" value={spec.pcSteelUltimateStrength ?? 1420} onChange={(e) => handleUpdate({ pcSteelUltimateStrength: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" />
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><div className="text-xs font-black text-slate-700">PHC断面区分</div><p className="mt-1 text-[10px] leading-4 text-slate-500">中詰め区間と一般区間を分け、深度ごとに終局曲率を更新します。</p></div>
                  <button type="button" onClick={handleAddSection} className="rounded border border-blue-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50">{spec.sectionSegments?.length ? '最下区間を分割' : '断面区分を設定'}</button>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[620px] border-collapse text-center text-xs">
                    <thead className="bg-slate-100 text-slate-600"><tr><th className="p-2">区間</th><th>上端 z</th><th>下端 z</th><th>t</th><th>Ap</th><th>rp</th><th>中詰め</th><th>操作</th></tr></thead>
                    <tbody>{(spec.sectionSegments ?? []).map((segment, index) => (
                      <tr key={segment.id} className="border-t border-slate-200">
                        <td className="p-1.5 font-bold">{segment.id}</td>
                        <td><input type="number" step="0.1" value={segment.depthTop} onChange={(e) => handleSectionUpdate(index, { depthTop: Math.max(0, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                        <td><input type="number" step="0.1" value={segment.depthBottom} onChange={(e) => handleSectionUpdate(index, { depthBottom: Math.min(spec.length, Math.max(0, Number(e.target.value))) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                        <td><input type="number" value={segment.wallThickness} onChange={(e) => handleSectionUpdate(index, { wallThickness: Math.max(1, Number(e.target.value)) })} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                        <td><input type="number" step="0.01" value={segment.pcSteelArea ?? spec.pcSteelArea ?? 16.54} onChange={(e) => handleSectionUpdate(index, { pcSteelArea: Math.max(0.01, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                        <td><input type="number" value={segment.pcSteelRadius ?? spec.pcSteelRadius ?? 260} onChange={(e) => handleSectionUpdate(index, { pcSteelRadius: Math.max(1, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                        <td><input type="checkbox" checked={segment.concreteInfilled ?? false} onChange={(e) => handleSectionUpdate(index, { concreteInfilled: e.target.checked })} aria-label={`${segment.id} 中詰めコンクリート`} /></td>
                        <td><button type="button" onClick={() => handleRemoveSection(index)} className="rounded px-2 py-1 font-bold text-red-600 hover:bg-red-50">削除</button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : spec.pileType === 'sc' || spec.pileType === 'sc_phc' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div><label className="block text-xs font-bold text-slate-600 mb-1">SC鋼管厚 t (mm)</label><input type="number" value={spec.wallThickness ?? 12} onChange={(e) => handleUpdate({ wallThickness: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">コンクリート厚 tc (mm)</label><input type="number" value={spec.scConcreteWallThickness ?? 90} onChange={(e) => handleUpdate({ scConcreteWallThickness: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">コンクリート σck</label><input type="number" value={spec.concreteStrengthFck ?? 80} onChange={(e) => handleUpdate({ concreteStrengthFck: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">換算係数 n=Es/Ec</label><input type="number" step="0.1" value={spec.steelModulusRatio ?? 6} onChange={(e) => handleUpdate({ steelModulusRatio: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">腐食代 (mm)</label><input type="number" step="0.5" value={spec.corrosionAllowance ?? 1} onChange={(e) => handleUpdate({ corrosionAllowance: Math.max(0, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">鋼管降伏強度 σy</label><input type="number" value={spec.steelYieldStrength ?? 235} onChange={(e) => handleUpdate({ steelYieldStrength: Math.max(1, Number(e.target.value)) })} className="w-full rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono" /></div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="text-xs font-black text-slate-700">{spec.pileType === 'sc_phc' ? 'SC・PHC複合断面区分' : 'SC断面区分'}</div><p className="mt-1 text-[10px] leading-4 text-slate-500">深度ごとに杭種、鋼管・コンクリート厚、材料強度を切り替えます。</p></div><button type="button" onClick={handleAddSection} className="rounded border border-blue-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50">{spec.sectionSegments?.length ? '最下区間を分割' : '断面区分を設定'}</button></div>
                {spec.sectionSegments?.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[820px] border-collapse text-center text-xs"><thead className="bg-slate-100 text-slate-600"><tr><th className="p-2">区間</th><th>杭種</th><th>上端 z</th><th>下端 z</th><th>鋼管/杭厚</th><th>コンクリート厚</th><th>σy / Ap</th><th>操作</th></tr></thead><tbody>{spec.sectionSegments.map((segment, index) => {
                  const segmentType = spec.pileType === 'sc' ? 'sc' : (segment.sectionPileType ?? 'sc');
                  return <tr key={segment.id} className="border-t border-slate-200"><td className="p-1.5"><input value={segment.id} onChange={(e) => handleSectionUpdate(index, { id: e.target.value })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td><td>{spec.pileType === 'sc_phc' ? <select value={segmentType} onChange={(e) => handleSectionUpdate(index, { sectionPileType: e.target.value as 'sc' | 'phc' })} className="rounded border border-slate-300 bg-white px-2 py-1"><option value="sc">SC</option><option value="phc">PHC</option></select> : 'SC'}</td><td><input type="number" step="0.1" value={segment.depthTop} onChange={(e) => handleSectionUpdate(index, { depthTop: Math.max(0, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td><td><input type="number" step="0.1" value={segment.depthBottom} onChange={(e) => handleSectionUpdate(index, { depthBottom: Math.min(spec.length, Math.max(0, Number(e.target.value))) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td><td><input type="number" value={segment.wallThickness} onChange={(e) => handleSectionUpdate(index, { wallThickness: Math.max(1, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td><td><input type="number" value={segment.concreteWallThickness ?? spec.scConcreteWallThickness ?? 90} onChange={(e) => handleSectionUpdate(index, { concreteWallThickness: Math.max(1, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td><td>{segmentType === 'sc' ? <input type="number" value={segment.steelYieldStrength ?? spec.steelYieldStrength ?? 235} onChange={(e) => handleSectionUpdate(index, { steelYieldStrength: Math.max(1, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /> : <input type="number" step="0.01" value={segment.pcSteelArea ?? spec.pcSteelArea ?? 14.08} onChange={(e) => handleSectionUpdate(index, { pcSteelArea: Math.max(0.01, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" />}</td><td><button type="button" onClick={() => handleRemoveSection(index)} className="rounded px-2 py-1 font-bold text-red-600 hover:bg-red-50">削除</button></td></tr>;
                })}</tbody></table></div> : null}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">鋼管肉厚 t (mm)</label>
                <input
                  type="number"
                  step="1"
                  value={spec.wallThickness ?? 12}
                  onChange={(e) => {
                    const value = parseFloat(e.target.value);
                    handleUpdate({ wallThickness: Number.isFinite(value) ? Math.max(0, value) : 12 });
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">腐食代 (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  value={spec.corrosionAllowance ?? 0}
                  onChange={(e) => {
                    const value = parseFloat(e.target.value);
                    handleUpdate({ corrosionAllowance: Number.isFinite(value) ? Math.max(0, value) : 0 });
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">許容圧縮応力度 (N/mm²)</label>
                <input
                  type="number"
                  value={spec.allowableCompressiveStress || 140}
                  onChange={(e) => handleUpdate({ allowableCompressiveStress: parseFloat(e.target.value) || 140 })}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">降伏強度 σy (N/mm²)</label>
                <input
                  type="number"
                  value={spec.steelYieldStrength ?? 235}
                  onChange={(e) => handleUpdate({ steelYieldStrength: parseFloat(e.target.value) || 235 })}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 text-slate-900 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
            {isSteelCircular ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-slate-700">深度方向の鋼管断面区分</div>
                    <div className="mt-1 text-[10px] text-slate-500">杭頭からの z 範囲ごとに板厚・腐食代・降伏強度を設定</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSection}
                    className="rounded border border-blue-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
                  >
                    {spec.sectionSegments?.length ? '最下区間を分割' : '断面区分を設定'}
                  </button>
                </div>
                {spec.sectionSegments?.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] border-collapse text-center text-xs">
                      <thead className="bg-slate-100 text-slate-600">
                        <tr><th className="p-2">区間</th><th>上端 z (m)</th><th>下端 z (m)</th><th>t (mm)</th><th>腐食代 (mm)</th><th>σy (N/mm²)</th><th>操作</th></tr>
                      </thead>
                      <tbody>
                        {spec.sectionSegments.map((segment, index) => (
                          <tr key={segment.id} className="border-t border-slate-200">
                            <td className="p-1.5"><input value={segment.id} onChange={(e) => handleSectionUpdate(index, { id: e.target.value })} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                            <td><input type="number" step="0.1" value={segment.depthTop} onChange={(e) => handleSectionUpdate(index, { depthTop: Math.max(0, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                            <td><input type="number" step="0.1" value={segment.depthBottom} onChange={(e) => handleSectionUpdate(index, { depthBottom: Math.min(spec.length, Math.max(0, Number(e.target.value))) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                            <td><input type="number" step="1" value={segment.wallThickness} onChange={(e) => handleSectionUpdate(index, { wallThickness: Math.max(1, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                            <td><input type="number" step="0.5" value={segment.corrosionAllowance ?? 0} onChange={(e) => handleSectionUpdate(index, { corrosionAllowance: Math.max(0, Number(e.target.value)) })} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                            <td><input type="number" step="5" value={segment.steelYieldStrength ?? spec.steelYieldStrength ?? 235} onChange={(e) => handleSectionUpdate(index, { steelYieldStrength: Math.max(1, Number(e.target.value)) })} className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono" /></td>
                            <td><button type="button" onClick={() => handleRemoveSection(index)} className="rounded px-2 py-1 font-bold text-red-600 hover:bg-red-50">削除</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[11px] leading-5 text-slate-600">未設定時は全長に共通の鋼管肉厚・腐食代・降伏強度を使用します。</p>
                )}
              </div>
            ) : null}
            </div>
          )}
        </div>
        <PileHeadJointInputPanel
          spec={spec}
          footing={footing}
          onChange={(updatedSpec) => onChangeSpecs({ ...pileSpecs, [activeSpecId]: updatedSpec })}
        />
      </div>

      {/* 右側：支持力・地盤バネ算定結果カード (5 cols) */}
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-blue-600" />
              単杭支持力 & バネ定数 (道示IV)
            </h3>
            <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-bold">
              {spec.axialSpringKvOverride ? '指定Kvを使用' : '自動算定'}
            </span>
          </div>

          <div className="space-y-4 text-xs">
            {/* 常時支持力 */}
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div className="text-slate-700 font-bold mb-2 flex items-center justify-between">
                <span>【常時】支持力照査値 (安全率 n={normalBearingFactor.toFixed(1)})</span>
                <span className="text-blue-700 font-bold">Normal Case</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-slate-700 font-mono">
                <div>先端極限力 Qp: <span className="font-bold text-slate-900">{bearingNormal.qp.toLocaleString()}</span> kN</div>
                <div>周面摩擦力 Qs: <span className="font-bold text-slate-900">{bearingNormal.qs.toLocaleString()}</span> kN</div>
                <div>極限押込み Ru: <span className="font-bold text-blue-700">{bearingNormal.ru.toLocaleString()}</span> kN</div>
                <div>杭自重 Wp: <span className="font-bold text-slate-900">{bearingNormal.pileWeightWp.toLocaleString()}</span> kN</div>
                <div className="col-span-2 pt-2 border-t border-slate-200 text-sm flex justify-between">
                  <span className="text-emerald-700 font-bold">許容押込み力 Ra:</span>
                  <span className="font-bold text-emerald-700 text-base">{bearingNormal.raNormal.toLocaleString()} kN</span>
                </div>
                <div className="col-span-2 text-xs flex justify-between text-slate-600">
                  <span>許容引抜き力 Rpa:</span>
                  <span className="font-bold text-slate-800">{bearingNormal.rpaNormal.toLocaleString()} kN</span>
                </div>
              </div>
            </div>

            {/* 地震時支持力 */}
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div className="text-slate-700 font-bold mb-2 flex items-center justify-between">
                <span>【暴風時・L1地震時】支持力照査値 (安全率 n={seismicBearingFactor.toFixed(1)})</span>
                <span className="text-amber-700 font-bold">Seismic Case</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-slate-700 font-mono">
                <div className="col-span-2 text-sm flex justify-between">
                  <span className="text-amber-700 font-bold">許容押込み力 Ra (地震):</span>
                  <span className="font-bold text-amber-700 text-base">{bearingSeismic.raSeismic.toLocaleString()} kN</span>
                </div>
                <div className="col-span-2 text-xs flex justify-between text-slate-600">
                  <span>許容引抜き力 Rpa (地震):</span>
                  <span className="font-bold text-slate-800">{bearingSeismic.rpaSeismic.toLocaleString()} kN</span>
                </div>
              </div>
            </div>

            {/* 軸方向地盤バネ Kv */}
            <div className="bg-blue-50/60 p-3.5 rounded-lg border border-blue-200 flex items-center justify-between">
              <div>
                <div className="font-bold text-blue-950 text-xs">軸方向地盤反力係数 Kv</div>
                <div className="text-[10px] text-blue-700">{spec.axialSpringKvOverride ? '入力指定値を使用' : 'Kv = a · (Ap · Ep / L)'}</div>
              </div>
              <div className="text-base font-bold font-mono text-blue-700">
                {bearingNormal.kv.toLocaleString()} <span className="text-xs font-normal text-slate-600">kN/m</span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 text-[11px] text-slate-600 bg-slate-50 p-3 rounded border border-slate-200">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              杭先端深度 (GL-{(footing.depthGL + spec.length).toFixed(1)}m) に基づき、支持層の土質およびN値から先端支持力度 qd を自動算定しています。
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
