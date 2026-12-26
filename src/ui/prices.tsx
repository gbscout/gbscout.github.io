import { useMemo } from 'preact/hooks';
import { feeInclusive, parseDate, stats } from '../lib/calc.ts';
import type { PriceRow } from '../lib/db.ts';
import { strengthKey } from '../lib/filters.ts';
import { BASIS_UNIT, count, date, kitSize, money, percent, perMg } from '../lib/format.ts';
import { recordedGuarantees } from '../lib/guarantees.ts';
import type { PriceRecord } from '../lib/types.ts';
import { setParams } from '../router.ts';
import { DateText, Empty, EventLink, Facts, Panel, Segmented, SourceText, Unknown, eventLabel } from './base.tsx';
import { OTHER, SERIES, TimeScatter, type Series } from './charts.tsx';
import { DataTable, useDetailed, type Column } from './table.tsx';

export type Metric = 'perMg' | 'vial' | 'listed' | 'feeKit' | 'feeMg';
const METRICS: [Metric, string][] = [
  ['perMg', 'Per mg'],
  ['vial', 'Per vial'],
  ['listed', 'Listed price'],
  ['feeMg', 'Per mg with fees'],
  ['feeKit', 'Kit with fees'],
];

export const kitsOf = (params: URLSearchParams) => {
  const n = Math.floor(+(params.get('kits') ?? 1));
  return n >= 1 && n <= 1000 ? n : 1;
};
export const KitsInput = ({ kits }: { kits: number }) => (
  <label class="inline-field">
    Kits per order
    <input type="number" min="1" max="1000" value={kits} onChange={(e) => setParams({ kits: +e.currentTarget.value > 1 ? e.currentTarget.value : null })} />
  </label>
);

function metricValue(p: PriceRow, metric: Metric, kits: number): number | null {
  if (metric === 'perMg') return p.m.perMg;
  if (metric === 'vial') return p.m.vialPrice;
  if (metric === 'listed') return p.rec.price;
  const f = feeInclusive(p.rec, p.event.rec, kits);
  return metric === 'feeMg' ? f.perMg : f.kitTotal;
}

/** Whether the figure would change if the assumed kit size were wrong. */
const usesAssumedKit = (p: PriceRow, metric: Metric) => p.rec.kitSizeSource === 'assumed' && metric !== 'listed' && (p.rec.pricingBasis === 'per_kit' || metric.startsWith('fee'));

/** Price chart and statistics for whatever rows it is given. */
export function PriceExplorer({ rows, params, title = 'Price history' }: { rows: PriceRow[]; params: URLSearchParams; title?: string }) {
  const kits = kitsOf(params);
  const valid = useMemo(() => rows.filter((r) => !r.corrected), [rows]);
  const perCurrency = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of valid) m.set(r.rec.currency, (m.get(r.rec.currency) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [valid]);
  const wanted = params.get('currency') ?? params.get('show');
  const currency = perCurrency.some(([c]) => c === wanted) ? wanted! : (perCurrency[0]?.[0] ?? 'USD');
  const inCurrency = useMemo(() => valid.filter((r) => r.rec.currency === currency), [valid, currency]);
  const massless = inCurrency.length > 0 && inCurrency.every((r) => r.m.perMg === null);
  const chosen = params.get('metric') as Metric | null;
  const metric: Metric = METRICS.some(([m]) => m === chosen) ? chosen! : massless ? 'vial' : 'perMg';
  const normalized = metric === 'perMg' || metric === 'feeMg';

  const { series, medians, s, missing, peptides, strengths } = useMemo(() => {
    const known = inCurrency.map((r) => ({ r, v: metricValue(r, metric, kits) })).filter((x): x is { r: PriceRow; v: number } => x.v !== null);
    const peptides = new Set(inCurrency.map((r) => r.peptide.id));
    const strengths = new Set(inCurrency.map((r) => strengthKey(r.rec)));
    const byPeptide = peptides.size > 1;
    const groups = new Map<string, { name: string; points: Series['points'] }>();
    for (const { r, v } of known) {
      const [id, name] = byPeptide ? [r.peptide.id, r.peptide.name] : [r.event.org.id, r.event.org.name];
      if (!groups.has(id)) groups.set(id, { name, points: [] });
      groups.get(id)!.points.push({
        t: parseDate(r.rec.recordedDate)!,
        y: v,
        title: `${r.peptide.name} ${r.rec.strength} ${r.rec.strengthUnit}`,
        detail: `${eventLabel(r.event)}, ${r.vendor ? `${r.vendor.name}, ` : ''}${date(r.rec.recordedDate)}${usesAssumedKit(r, metric) ? `, ${kitSize(r.rec)}` : ''}`,
        href: `#/events/${r.event.rec.id}`,
      });
    }
    const sorted = [...groups.values()].sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name));
    const series: Series[] = sorted.slice(0, 3).map((g, i) => ({ ...g, color: SERIES[i] }));
    const rest = sorted.slice(3);
    if (rest.length) series.push({ name: rest.length === 1 ? rest[0].name : `${rest.length} other ${byPeptide ? 'peptides' : 'organizations'}`, color: OTHER, points: rest.flatMap((g) => g.points) });
    const months = new Map<string, number[]>();
    for (const { r, v } of known) {
      const m = r.rec.recordedDate.slice(0, 7);
      if (!months.has(m)) months.set(m, []);
      months.get(m)!.push(v);
    }
    return {
      series,
      medians: [...months].map(([month, vs]) => ({ month, value: stats(vs).median!, n: vs.length })),
      s: stats(known.map((k) => k.v)),
      missing: inCurrency.length - known.length,
      peptides,
      strengths,
    };
  }, [inCurrency, metric, kits]);

  const fmt = (v: number) => (normalized ? perMg(v, currency) : money(v, currency));
  const onePeptide = peptides.size === 1;
  // Raw powder is far cheaper by weight than filled vials, so one average would describe neither.
  const mixedForm = onePeptide && new Set(inCurrency.filter((r) => metricValue(r, metric, kits) !== null).map(isRaw)).size > 1;
  const comparable = onePeptide && !mixedForm && (normalized || strengths.size === 1);
  const others = perCurrency.filter(([c]) => c !== currency);
  const fees = metric === 'feeKit' || metric === 'feeMg';
  const assumed = inCurrency.filter((r) => usesAssumedKit(r, metric) && metricValue(r, metric, kits) !== null).length;
  return (
    <Panel
      title={title}
      note="Each dot is a recorded price. Months without a price are left empty."
      actions={
        <>
          <Segmented label="Price measure" value={metric} options={METRICS} onChange={(m) => setParams({ metric: m })} />
          {fees && <KitsInput kits={kits} />}
          {perCurrency.length > 1 && !params.get('currency') && <Segmented label="Currency" value={currency} options={perCurrency.map(([c]) => [c, c])} onChange={(show) => setParams({ show })} />}
        </>
      }
    >
      {s.count === 0 ? (
        <Empty>
          {inCurrency.length === 0
            ? 'No prices match.'
            : massless && normalized
              ? 'These prices are for a strength measured in IU, which has no price per milligram. Choose another measure.'
              : 'This measure cannot be calculated here, because the fees or kit sizes are unknown.'}
        </Empty>
      ) : (
        <>
          <TimeScatter label={title} series={series} medians={comparable ? medians : undefined} format={fmt} />
          {comparable ? (
            <Facts
              items={[
                ['Average', fmt(s.mean!)],
                ['Median', fmt(s.median!)],
                ['Lowest', fmt(s.min!)],
                ['Highest', fmt(s.max!)],
                ['Recorded prices', s.count.toLocaleString('en-US')],
              ]}
            />
          ) : (
            <p class="note">
              {mixedForm ? 'Averages are hidden because raw powder and filled vials are mixed. Choose a strength to see them (raw powder is listed as 1 g).' : onePeptide ? 'Averages are hidden because different strengths are mixed. Choose one strength, or use price per mg.' : 'Averages are hidden because several peptides are mixed. Choose one peptide to see them.'}
            </p>
          )}
        </>
      )}
      <ul class="notes">
        {assumed > 0 && <li>{count(assumed, 'price')} here {assumed === 1 ? 'assumes' : 'assume'} the usual kit size, because the source does not print it.</li>}
        {missing > 0 && s.count > 0 && <li>{count(missing, 'price')} left out because this measure cannot be calculated for {missing === 1 ? 'it' : 'them'}.</li>}
        {others.length > 0 && <li>Prices in {others.map(([c, n]) => `${c} (${n})`).join(', ')} are not shown. Currencies are never converted.</li>}
        {fees && (
          <li>
            Assumes {count(kits, 'kit')} per order for per-order fees. Percentage fees apply to the product price. Events with an unknown fee are left out.
          </li>
        )}
      </ul>
    </Panel>
  );
}

const isRaw = (p: PriceRow) => p.rec.pricingBasis === 'per_gram';
export const VialPrice = ({ p }: { p: PriceRow }) => (isRaw(p) ? <Unknown title="Sold as raw powder, not in vials.">Not applicable</Unknown> : p.m.vialPrice === null ? <Unknown title="The kit size is unknown." /> : <>{money(p.m.vialPrice, p.rec.currency)}</>);
export const MgPrice = ({ p }: { p: PriceRow }) =>
  p.m.perMg !== null ? (
    <>{perMg(p.m.perMg, p.rec.currency)}</>
  ) : p.m.totalMg === null && !['mg', 'mcg', 'g'].includes(p.rec.strengthUnit) ? (
    <Unknown title={`${p.rec.strengthUnit} is not converted to milligrams.`}>Not applicable</Unknown>
  ) : (
    <Unknown title="The kit size is unknown." />
  );

/** Vendor promises for one listing. Only recorded ones are listed; the rest are unknown. */
export const GuaranteeList = ({ rec }: { rec: PriceRecord }) => {
  const list = recordedGuarantees(rec);
  if (!list.length && !rec.guaranteeTerms) return <Unknown title="No vendor guarantee is recorded." />;
  return (
    <>
      {list.map((g) => (
        <div key={g.key} class={g.offered ? '' : 'muted'}>
          {g.text}
        </div>
      ))}
      {rec.guaranteeTerms && <small class="guarantee-terms">{rec.guaranteeTerms}</small>}
    </>
  );
};

/** The kits-per-order box only affects the fee column, which is part of the detailed view. */
export const TableKitsInput = ({ kits }: { kits: number }) => (useDetailed()[0] ? <KitsInput kits={kits} /> : null);

export function PriceTable({ rows, label, hide = [], kits = 1, fees = false }: { rows: PriceRow[]; label: string; hide?: ('peptide' | 'event')[]; kits?: number; fees?: boolean }) {
  const columns = useMemo(() => {
    const revised = rows.some((p) => !p.current || p.rec.revisionType !== 'initial');
    const cols: (Column<PriceRow> | false)[] = [
      !hide.includes('peptide') && { key: 'peptide', label: 'Peptide', sort: (p) => p.peptide.name, cell: (p) => <a href={`#/peptides/${p.peptide.id}`}>{p.peptide.name}</a> },
      {
        key: 'strength',
        label: 'Strength',
        num: true,
        sort: (p) => p.rec.strength * ({ mcg: 0.001, g: 1000 }[p.rec.strengthUnit] ?? 1),
        cell: (p) => `${p.rec.strength.toLocaleString('en-US')} ${p.rec.strengthUnit}`,
      },
      { key: 'vendor', detail: !rows.some((p) => p.vendor), label: 'Vendor', sort: (p) => p.vendor?.name ?? null, cell: (p) => (p.vendor ? <a href={`#/prices?vendor=${p.vendor.id}`}>{p.vendor.name}</a> : <Unknown />) },
      !hide.includes('event') && { key: 'event', wide: true, label: 'Event', sort: (p) => eventLabel(p.event), cell: (p) => <EventLink e={p.event} /> },
      { key: 'kit', label: 'Kit size', num: true, sort: (p) => p.rec.vialsPerKit, cell: (p) => (isRaw(p) ? 'Raw powder' : p.rec.vialsPerKit === null ? <Unknown /> : <span title={p.rec.kitSizeSource === 'assumed' ? 'The source does not print the kit size. This is the usual one, and the per-vial and per-mg prices depend on it.' : undefined}>{kitSize(p.rec)}</span>) },
      {
        key: 'price',
        label: 'Listed price',
        num: true,
        sort: (p) => p.rec.price,
        cell: (p) => (
          <span class={p.corrected ? 'struck' : ''}>
            {money(p.rec.price, p.rec.currency)} <small>{BASIS_UNIT[p.rec.pricingBasis]}</small>
            {p.rec.verification === 'Unverified' && <small class="tag">Unverified</small>}
          </span>
        ),
      },
      { key: 'vial', label: 'Per vial', num: true, sort: (p) => p.m.vialPrice, cell: (p) => <VialPrice p={p} /> },
      { key: 'mg', label: 'Per mg', num: true, sort: (p) => p.m.perMg, cell: (p) => <MgPrice p={p} /> },
      fees && {
        key: 'fees',
        detail: true,
        label: 'Per mg with fees',
        num: true,
        sort: (p) => feeInclusive(p.rec, p.event.rec, kits).perMg,
        cell: (p) => {
          const f = feeInclusive(p.rec, p.event.rec, kits);
          return f.perMg === null ? <Unknown title={f.missing.length ? `Unknown: ${f.missing.join(', ')}` : 'No milligram strength.'} /> : <span title={f.assumptions.join('; ')}>{perMg(f.perMg, p.rec.currency)}</span>;
        },
      },
      { key: 'guarantees', detail: true, wide: true, label: 'Vendor guarantees', title: 'Promised by the vendor, not test results. Anything not listed is unknown.', cell: (p) => <GuaranteeList rec={p.rec} /> },
      {
        key: 'change',
        detail: true,
        label: 'Change',
        num: true,
        title: 'Change in price per vial since the previous price from the same organization for the same peptide, vendor, strength, kit size and currency.',
        sort: (p) => p.change?.pct ?? null,
        cell: (p) =>
          p.change ? (
            <span title={`From ${money(p.change.previous.m.vialPrice!, p.rec.currency)} per vial in ${eventLabel(p.change.previous.event)}`}>{percent(p.change.pct)}</span>
          ) : (
            <span class="muted" title="No earlier comparable price.">
              –
            </span>
          ),
      },
      {
        key: 'date',
        // On an event page every price usually has one date, so it matters only once a price was revised.
        detail: hide.includes('event') && !revised,
        label: 'Recorded',
        sort: (p) => p.rec.recordedDate,
        cell: (p) => (
          <>
            <DateText value={p.rec.recordedDate} />
            {p.corrected ? <small class="tag">Entry error, corrected</small> : !p.current ? <small class="tag">Later changed</small> : p.rec.revisionType === 'price_change' ? <small class="tag">Price change</small> : p.rec.revisionType === 'correction' ? <small class="tag">Correction</small> : null}
          </>
        ),
      },
      { key: 'source', detail: true, wide: true, label: 'Source', cell: (p) => <SourceText source={p.rec.sourceReference} verification={p.rec.verification} /> },
      { key: 'notes', detail: true, wide: true, label: 'Notes', cell: (p) => p.rec.notes && <div class="cell-notes">{p.rec.notes}</div> },
    ];
    return cols.filter((c): c is Column<PriceRow> => !!c);
  }, [rows, hide.join(), kits, fees]);
  return <DataTable label={label} rows={rows} columns={columns} rowKey={(p) => p.rec.id} initialSort={hide.includes('event') ? { key: 'peptide' } : { key: 'date', desc: true }} empty="No prices match." />;
}
