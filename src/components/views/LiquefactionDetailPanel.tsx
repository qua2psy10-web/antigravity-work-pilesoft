import React from 'react';
import { calculateLiquefaction } from '../../engine/liquefaction';
import { calculateBearingCapacity } from '../../engine/bearingCapacity';
import { GroundCondition, SoilLayer } from '../../types/soil';
import { FootingDimension, PileSpecification } from '../../types/pile';

interface LiquefactionDetailPanelProps {
  ground: GroundCondition;
  pileSpecs: { [id: string]: PileSpecification };
  footing: FootingDimension;
  onUpdateLayer: (index: number, updated: Partial<SoilLayer>) => void;
}

const fmt = (value: number, digits = 2) =>
  value.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const fmtFl = (value: number | undefined) => value === undefined || value >= 90 ? '-' : fmt(value);

const minCandidateFl = (values: ReturnType<typeof calculateLiquefaction>) => {
  const candidates = values.filter((result) => result.applicability === 'candidate');
  return candidates.length > 0 ? Math.min(...candidates.map((result) => result.flLevel2)) : undefined;
};

export const LiquefactionDetailPanel: React.FC<LiquefactionDetailPanelProps> = ({
  ground,
  pileSpecs,
  footing,
  onUpdateLayer,
}) => {
  const type1Results = calculateLiquefaction(
    ground.layers,
    ground.groundWaterLevel,
    ground.seismicIntensityL1,
    ground.seismicIntensityL2Type1,
  );
  const type2Results = calculateLiquefaction(
    ground.layers,
    ground.groundWaterLevel,
    ground.seismicIntensityL1,
    ground.seismicIntensityL2Type2,
  );
  const type2ByLayer = new Map(type2Results.map((result) => [result.layerId, result]));
  const candidateCount = type1Results.filter((result) => result.applicability === 'candidate').length;
  const type1Liquefied = type1Results.filter((result) => result.applicability === 'candidate' && result.isLiquefied).length;
  const type2Liquefied = type2Results.filter((result) => result.applicability === 'candidate' && result.isLiquefied).length;
  const effectiveLayersType1 = ground.layers.map((layer, index) => ({ ...layer, deLevel2: type1Results[index].deLevel2 }));
  const effectiveLayersType2 = ground.layers.map((layer, index) => ({ ...layer, deLevel2: type2Results[index].deLevel2 }));
  const capacityRows = Object.values(pileSpecs).map((pileSpec) => ({
    pileSpec,
    unreduced: calculateBearingCapacity(pileSpec, ground.layers, footing, 'none'),
    type1: calculateBearingCapacity(pileSpec, effectiveLayersType1, footing, 'l2'),
    type2: calculateBearingCapacity(pileSpec, effectiveLayersType2, footing, 'l2'),
  }));

  const updateOptionalNumber = (
    layerIndex: number,
    key: 'fc' | 'd50' | 'plasticityIndex' | 'deLevel1' | 'deLevel2',
    rawValue: string,
  ) => {
    if (rawValue === '') {
      onUpdateLayer(layerIndex, { [key]: undefined });
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const value = key === 'deLevel1' || key === 'deLevel2'
      ? Math.min(1, Math.max(0, parsed))
      : Math.max(0, parsed);
    onUpdateLayer(layerIndex, { [key]: value });
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-800">液状化詳細照査（FL法・簡易）</h3>
          <p className="mt-1 text-[11px] leading-5 text-slate-600">
            層中央のσv・σv&apos;、換算N値N1、動的せん断強度比R、せん断応力比L、FL、土質定数低減係数DEをType I／II別に表示します。
          </p>
        </div>
        <span className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800">
          判定対象 {candidateCount}層
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="font-bold text-slate-600">L1</div>
          <div className="mt-1 text-lg font-black text-slate-900">{type1Results.filter((result) => result.flLevel1 < 1).length}層</div>
          <div className="text-[10px] text-slate-500">FL&lt;1.0</div>
        </div>
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs">
          <div className="font-bold text-amber-800">L2 Type I</div>
          <div className="mt-1 text-lg font-black text-amber-950">{type1Liquefied}層 / FLmin {fmtFl(minCandidateFl(type1Results))}</div>
          <div className="text-[10px] text-amber-700">khgL={ground.seismicIntensityL2Type1}</div>
        </div>
        <div className="rounded border border-red-200 bg-red-50 p-3 text-xs">
          <div className="font-bold text-red-800">L2 Type II</div>
          <div className="mt-1 text-lg font-black text-red-950">{type2Liquefied}層 / FLmin {fmtFl(minCandidateFl(type2Results))}</div>
          <div className="text-[10px] text-red-700">khgL={ground.seismicIntensityL2Type2}</div>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto border border-slate-200">
        <table className="w-full min-w-[1480px] border-collapse text-center text-[10px]">
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              <th className="p-2">No.</th><th>層名</th><th>z</th><th>Fc</th><th>D50</th><th>Ip</th>
              <th>σv</th><th>σv&apos;</th><th>N1</th><th>R</th><th>rd</th>
              <th>L1</th><th>FL1</th><th>DE1</th><th>L2-I</th><th>FL2-I</th><th>DE2-I</th>
              <th>L2-II</th><th>FL2-II</th><th>DE2-II</th><th>適用判定</th><th>DE手動 L1/L2</th>
            </tr>
          </thead>
          <tbody>
            {ground.layers.map((layer, index) => {
              const type1 = type1Results[index];
              const type2 = type2ByLayer.get(layer.id) ?? type1;
              const candidate = type1.applicability === 'candidate';
              return (
                <tr key={layer.id} className="border-t border-slate-200">
                  <td className="p-2 font-bold">{index + 1}</td>
                  <td className="max-w-40 truncate px-2 text-left font-bold" title={layer.name}>{layer.name}</td>
                  <td>{fmt(type1.midDepth, 1)}</td>
                  {(['fc', 'd50', 'plasticityIndex'] as const).map((key) => (
                    <td key={key} className="px-1">
                      <input
                        aria-label={`${layer.name} ${key}`}
                        type="number"
                        step={key === 'd50' ? '0.01' : '1'}
                        value={layer[key] ?? ''}
                        placeholder="-"
                        onChange={(event) => updateOptionalNumber(index, key, event.target.value)}
                        className="w-14 rounded border border-slate-300 bg-white px-1 py-1 font-mono"
                      />
                    </td>
                  ))}
                  <td>{fmt(type1.totalOverburden)}</td><td>{fmt(type1.effectiveOverburden)}</td>
                  <td>{candidate ? fmt(type1.normalizedNValue) : '-'}</td><td>{candidate ? fmt(type1.resistanceRatioR, 3) : '-'}</td><td>{fmt(type1.depthReductionRd, 3)}</td>
                  <td>{candidate ? fmt(type1.stressRatioL1, 3) : '-'}</td><td className={type1.flLevel1 < 1 ? 'font-black text-red-700' : ''}>{candidate ? fmt(type1.flLevel1) : '-'}</td><td>{candidate ? fmt(type1.deLevel1, 3) : '-'}</td>
                  <td>{candidate ? fmt(type1.stressRatioL2, 3) : '-'}</td><td className={type1.flLevel2 < 1 ? 'font-black text-red-700' : ''}>{candidate ? fmt(type1.flLevel2) : '-'}</td><td>{candidate ? fmt(type1.deLevel2, 3) : '-'}</td>
                  <td>{candidate ? fmt(type2.stressRatioL2, 3) : '-'}</td><td className={type2.flLevel2 < 1 ? 'font-black text-red-700' : ''}>{candidate ? fmt(type2.flLevel2) : '-'}</td><td>{candidate ? fmt(type2.deLevel2, 3) : '-'}</td>
                  <td><span className={`rounded px-1.5 py-0.5 font-bold ${candidate ? 'bg-blue-50 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>{type1.applicabilityReason}</span></td>
                  <td className="px-1">
                    <div className="flex gap-1">
                      {(['deLevel1', 'deLevel2'] as const).map((key) => <input key={key} aria-label={`${layer.name} ${key}`} type="number" min="0" max="1" step="0.333" value={layer[key] ?? ''} placeholder="自動" onChange={(event) => updateOptionalNumber(index, key, event.target.value)} className="w-14 rounded border border-slate-300 bg-white px-1 py-1 font-mono" />)}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h4 className="mt-4 text-xs font-black text-slate-800">液状化無視／考慮時の単杭支持力比較</h4>
      <div className="mt-2 overflow-x-auto border border-slate-200">
        <table className="w-full min-w-[760px] border-collapse text-center text-[11px]">
          <thead className="bg-slate-100"><tr><th className="p-2 text-left">杭仕様</th><th>液状化無視 Qs / Ru</th><th>L2 Type I Qs / Ru</th><th>L2 Type II Qs / Ru</th><th>Type II Ru比</th></tr></thead>
          <tbody>{capacityRows.map(({ pileSpec, unreduced, type1, type2 }) => <tr key={pileSpec.id} className="border-t border-slate-200"><td className="p-2 text-left font-mono font-bold">{pileSpec.id}</td><td>{fmt(unreduced.qs, 1)} / {fmt(unreduced.ru, 1)}</td><td>{fmt(type1.qs, 1)} / {fmt(type1.ru, 1)}</td><td>{fmt(type2.qs, 1)} / {fmt(type2.ru, 1)}</td><td>{fmt(type2.ru / Math.max(1, unreduced.ru), 3)}</td></tr>)}</tbody>
        </table>
      </div>

      <div className="mt-3 rounded border-l-4 border-amber-500 bg-amber-50 p-3 text-[11px] leading-5 text-amber-950">
        N1=170N/(σv&apos;+70)、RはN1とFcによる簡易式、L=kh・(σv/σv&apos;)・rdで算定します。D50は入力・帳票項目として保持しますが、本簡易R式には未使用です。正式設計では適用基準の粒度条件、補正N値、R-L曲線およびDE区分を確認してください。
      </div>
    </section>
  );
};
