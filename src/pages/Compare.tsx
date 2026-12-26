import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { stats, toMilligrams } from '../lib/calc.ts';
import { eventCoverage, eventLabs, type Db, type EventRow, type PriceRow } from '../lib/db.ts';
import { BASIS_UNIT, announcedVials, count, date, days, delay, fee, kitSize, money, perMg } from '../lib/format.ts';
import { recordedGuarantees } from '../lib/guarantees.ts';
import { setParams } from '../router.ts';
import { useDb } from '../store.ts';
import { Badge, Completion, CoverageBadge, DateText, Empty, EventStatus, OrgStatus, PageHead, Panel, Segmented, Unknown, eventLabel, orgShort } from '../ui/base.tsx';
import { MultiSelect } from '../ui/filters.tsx';
import { Days, orgTimes } from './GroupBuys.tsx';

const MAX = 5;
const NotListed = () => (
  <Badge tone="muted" glyph="dash">
    Not listed
  </Badge>
);

interface Item {
  id: string;
  title: string;
  sub: string;
  href: string;
  events: EventRow[];
}

const productKey = (p: PriceRow) => {
  const mg = toMilligrams(p.rec.strength, p.rec.strengthUnit);
  if (p.rec.pricingBasis === 'per_gram') return `${p.peptide.id}|1 g raw powder`;
  return `${p.peptide.id}|${mg === null ? `${p.rec.strength} ${p.rec.strengthUnit}` : `${mg} mg`}`;
};

export function ComparePage({ params }: { params: URLSearchParams }) {
  const db = useDb();
  const mode = params.get('mode') === 'orgs' ? 'orgs' : 'events';
  const ids = params.getAll('id').slice(0, MAX);
  const all = params.get('products') === 'all';
  const options = useMemo(
    () =>
      mode === 'orgs'
        ? db.ds.groupBuys.map((g) => [g.id, g.name, g.aliases.join(' ')] as [string, string, string])
        : [...db.events.values()].sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')).map((e) => [e.rec.id, eventLabel(e), e.org.name] as [string, string, string]),
    [db, mode],
  );
  const items: Item[] = ids.flatMap((id): Item[] => {
    if (mode === 'orgs') {
      const g = db.orgs.get(id);
      return g ? [{ id, title: g.name, sub: g.status, href: `#/group-buys/${id}`, events: db.eventsByOrg.get(id) ?? [] }] : [];
    }
    const e = db.events.get(id);
    return e ? [{ id, title: e.rec.name, sub: orgShort(e.org), href: `#/events/${id}`, events: [e] }] : [];
  });
  return (
    <>
      <PageHead title="Compare">Put up to {MAX} events or organizations side by side. GBScout does not score or rank them.</PageHead>
      <div class="filters">
        <div class="filter-row">
          <Segmented label="Compare" value={mode} options={[['events', 'Events'], ['orgs', 'Organizations']]} onChange={(m) => setParams({ mode: m, id: null })} />
          <MultiSelect label={mode === 'orgs' ? 'Organizations' : 'Events'} unknown="Choose" options={options} value={ids} onChange={(v) => setParams({ id: v.slice(-MAX) })} />
          {items.length > 1 && (
            <label class="check-field">
              <input type="checkbox" checked={all} onChange={() => setParams({ products: all ? null : 'all' })} /> Include products that only one lists
            </label>
          )}
        </div>
      </div>
      {items.length < 2 ? <Empty>Choose at least two {mode === 'orgs' ? 'organizations' : 'events'} to compare{items.length ? `. ${items[0].title} is selected.` : '.'}</Empty> : <Comparison db={db} items={items} mode={mode} all={all} />}
    </>
  );
}

function Comparison({ db, items, mode, all }: { db: Db; items: Item[]; mode: 'orgs' | 'events'; all: boolean }) {
  const products = useMemo(() => {
    const m = new Map<string, { name: string; strength: string; mg: number; cells: Map<string, PriceRow[]> }>();
    for (const it of items)
      for (const p of it.events.flatMap((e) => e.prices)) {
        if (p.corrected || (mode === 'events' && !p.current)) continue;
        const k = productKey(p);
        if (!m.has(k)) m.set(k, { name: p.peptide.name, strength: k.split('|')[1], mg: parseFloat(k.split('|')[1]), cells: new Map() });
        const { cells } = m.get(k)!;
        cells.set(it.id, [...(cells.get(it.id) ?? []), p]);
      }
    return [...m.values()].filter((p) => all || p.cells.size > 1).sort((a, b) => a.name.localeCompare(b.name) || a.mg - b.mg);
  }, [items, mode, all]);

  const row = (label: string, cell: (it: Item) => ComponentChildren) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      {items.map((it) => (
        <td key={it.id}>{cell(it)}</td>
      ))}
    </tr>
  );
  const group = (label: string, note?: string) => (
    <tr class="group">
      <th scope="colgroup" colSpan={items.length + 1}>
        {label}
        {note && <small>{note}</small>}
      </th>
    </tr>
  );
  const fees = (it: Item, k: 'shipping' | 'admin' | 'testing') => {
    const seen = [...new Set(it.events.map((e) => fee(e.rec[`${k}FeeStructure`], e.rec[`${k}FeeAmount`], e.rec.feeCurrency) ?? ''))];
    if (!seen.some(Boolean)) return <Unknown />;
    return seen.map((s) => <div key={s}>{s || <Unknown />}</div>);
  };
  const labs = (it: Item) => {
    const ids = new Set(it.events.flatMap((e) => [...eventLabs(e)]));
    if (ids.size) return [...ids].map((l) => <div key={l}>{db.labs.get(l)?.name}</div>);
    return it.events.length && it.events.every((e) => e.rec.laboratoryIds !== null) ? 'None' : <Unknown />;
  };
  const time = (label: string, key: keyof EventRow['timeline']) =>
    row(label, (it) => {
      const m = it.events[0].timeline[key];
      return m.days === null ? <Unknown title={`Missing: ${m.missing.join(', ')}`} /> : key.endsWith('Delay') ? delay(m.days) : days(m.days);
    });
  const priceCell = (rows: PriceRow[] | undefined) => {
    if (!rows) return <NotListed />;
    // One line per vendor and currency, because neither is ever mixed.
    const lines = new Map<string, PriceRow[]>();
    for (const p of rows) {
      const k = `${p.vendor?.id ?? ''}|${p.rec.currency}`;
      lines.set(k, [...(lines.get(k) ?? []), p]);
    }
    return [...lines].map(([k, own]) => {
      const c = own[0].rec.currency;
      const mg = stats(own.map((p) => p.m.perMg));
      const latest = own.reduce((a, b) => (b.rec.recordedDate > a.rec.recordedDate ? b : a));
      return (
        <div key={k} class="price-cell">
          <strong>{latest.m.perMg !== null ? `${perMg(latest.m.perMg, c)} per mg` : latest.m.vialPrice !== null ? `${money(latest.m.vialPrice, c)} per vial` : <Unknown />}</strong>
          <small>
            {money(latest.rec.price, c)} per {BASIS_UNIT[latest.rec.pricingBasis]}
            {latest.rec.pricingBasis === 'per_gram' ? ', raw powder' : latest.rec.vialsPerKit === null ? ', kit size unknown' : `, ${kitSize(latest.rec)}`}
          </small>
          <small>{own[0].vendor ? `Vendor: ${own[0].vendor.name}` : 'Vendor unknown'}</small>
          {recordedGuarantees(latest.rec).length > 0 && (
            <small title="Promised by the vendor, not test results. Anything not listed is unknown.">
              Guarantees: {recordedGuarantees(latest.rec).map((g) => g.text).join('; ')}
            </small>
          )}
          {mode === 'orgs' && (
            <small>
              Latest {date(latest.rec.recordedDate)}
              {own.length > 1 && mg.min !== null && `. Range ${perMg(mg.min, c)} to ${perMg(mg.max!, c)} over ${own.length} prices`}
            </small>
          )}
        </div>
      );
    });
  };
  const legend = (
    <p class="note legend-row">
      <CoverageBadge state="documented" /> <CoverageBadge state="not-included" /> <CoverageBadge state="unknown" /> Unknown always means nobody recorded it, not that it is absent.
    </p>
  );
  return (
    <Panel title="Side by side">
      {legend}
      <div class="table-scroll" tabIndex={0} role="region" aria-label="Comparison">
        <table class="compare">
          <thead>
            <tr>
              <th />
              {items.map((it) => (
                <th key={it.id} scope="col">
                  <a href={it.href}>{it.title}</a>
                  <small>{it.sub}</small>
                  <button type="button" class="link" onClick={() => setParams({ id: items.filter((x) => x !== it).map((x) => x.id) })} aria-label={`Remove ${it.title}`}>
                    Remove
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {mode === 'events' ? (
              <>
                {group('Dates')}
                {row('Status', (it) => <EventStatus status={it.events[0].rec.status} />)}
                {(
                  [
                    ['Scheduled start', 'scheduledStart'],
                    ['Actual start', 'actualStart'],
                    ['Scheduled end', 'scheduledEnd'],
                    ['Actual end', 'actualEnd'],
                  ] as const
                ).map(([l, k]) => row(l, (it) => <DateText value={it.events[0].rec[k]} />))}
                {row('Completed', (it) => (
                  <Completion e={it.events[0]} />
                ))}
                {group('Completion time')}
                {time('Opening delay', 'openingDelay')}
                {time('Closing delay', 'closingDelay')}
                {time('Closure to completion', 'closeToCompletion')}
                {time('Opening to completion', 'totalTime')}
              </>
            ) : (
              <>
                {group('Events')}
                {row('Status', (it) => (
                  <OrgStatus org={db.orgs.get(it.id)!} />
                ))}
                {row('Events recorded', (it) => it.events.length)}
                {row('Events completed', (it) => it.events.filter((e) => e.rec.status === 'Completed').length)}
                {row('First and latest start', (it) => {
                  const s = it.events.map((e) => e.start).filter((x) => x !== null).sort();
                  return s.length ? `${date(s[0])} to ${date(s[s.length - 1])}` : <Unknown />;
                })}
                {group('Completion time', 'Calendar days, for events with both dates recorded')}
                {row('Average, closure to completion', (it) => <Days v={orgTimes(it.events).close.mean} />)}
                {row('Median, closure to completion', (it) => <Days v={orgTimes(it.events).close.median} />)}
                {row('Median, opening to completion', (it) => <Days v={orgTimes(it.events).total.median} />)}
              </>
            )}
            {group('Fees', mode === 'orgs' ? 'Every fee recorded across events' : undefined)}
            {row('Shipping', (it) => fees(it, 'shipping'))}
            {row('Administration', (it) => fees(it, 'admin'))}
            {row('Testing', (it) => fees(it, 'testing'))}
            {group('Testing', mode === 'orgs' ? 'Events announced and documented' : 'Furthest stage recorded for at least one product')}
            {row('Laboratories', labs)}
            {db.ds.testingTypes.map((t) =>
              row(t.name, (it) => {
                const c = it.events.map((e) => eventCoverage(e, t.id));
                if (mode === 'events') {
                  const e = it.events[0].rec;
                  const vials = e.announcedVarianceVials?.[t.id];
                  return (
                    <>
                      <CoverageBadge state={c[0].state} extra={c[0].documented ? ` (${c[0].documented})` : undefined} />
                      {e.testingCovered?.includes(t.id) && <small>{announcedVials(vials)}</small>}
                    </>
                  );
                }
                if (c.every((x) => x.state === 'unknown')) return <CoverageBadge state="unknown" />;
                const n = c.filter((x) => !['unknown', 'not-included', 'cancelled'].includes(x.state)).length;
                const unknown = c.filter((x) => x.state === 'unknown').length;
                if (!n) return <CoverageBadge state="not-included" />;
                return (
                  <>
                    {n} announced, {c.filter((x) => x.state === 'documented').length} documented
                    {unknown > 0 && <small class="tag">{unknown} unknown</small>}
                  </>
                );
              }),
            )}
            {group('Prices', all ? 'Every product' : 'Products that at least two of these list at the same strength')}
            {products.map((p) => row(`${p.name} ${p.strength}`, (it) => priceCell(p.cells.get(it.id))))}
          </tbody>
        </table>
      </div>
      {!products.length && <Empty>These do not list any product at the same strength.</Empty>}
      <p class="note">
        {count(products.length, 'product')} shown. Prices exclude fees unless a fee is marked as included.
      </p>
    </Panel>
  );
}
