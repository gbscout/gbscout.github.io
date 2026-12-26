import { useMemo, useState } from 'preact/hooks';
import { isoDate, parseDate, today } from '../lib/calc.ts';
import type { Db } from '../lib/db.ts';
import { FILTER_PARAMS, parseFilters, strengthKey, type FilterKey, type Filters } from '../lib/filters.ts';
import { date } from '../lib/format.ts';
import { GUARANTEES } from '../lib/guarantees.ts';
import { EVENT_STATUSES, FEE_LABELS, FEE_STRUCTURES, TESTING_STATUSES } from '../lib/model.ts';
import { nameKey } from '../lib/text.ts';
import { setParams } from '../router.ts';
import { DebouncedInput, orgShort, useDismiss } from './base.tsx';

export type Option = [value: string, label: string, alt?: string];

export function MultiSelect({ label, options, value, onChange, unknown, single }: { label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; unknown?: string; single?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const key = nameKey(q);
  const shown = options.filter(([, l, alt]) => !key || nameKey(`${l} ${alt ?? ''}`).includes(key));
  const summary = value.length === 0 ? (unknown ?? 'Any') : value.length === 1 ? (options.find((o) => o[0] === value[0])?.[1] ?? value[0]) : `${value.length} selected`;
  return (
    <div class="field multi" ref={ref}>
      <span class="label">{label}</span>
      <button type="button" class={value.length ? 'select on' : 'select'} aria-expanded={open} aria-label={`${label}: ${summary}`} onClick={() => setOpen(!open)}>
        <span>{summary}</span>
      </button>
      {open && (
        <div class="popover">
          {options.length > 8 && <input type="search" placeholder={`Find ${label.toLowerCase()}`} aria-label={`Find ${label.toLowerCase()}`} value={q} onInput={(e) => setQ(e.currentTarget.value)} autoFocus />}
          <div class="options">
            {shown.slice(0, 200).map(([v, l]) => (
              <label key={v}>
                <input
                  type="checkbox"
                  checked={value.includes(v)}
                  onChange={() => {
                    if (!single) return onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
                    onChange([v]);
                    setOpen(false);
                  }}
                />
                <span>{l}</span>
              </label>
            ))}
            {!shown.length && <p class="empty">No matches.</p>}
            {shown.length > 200 && <p class="empty">Type to narrow {shown.length} choices.</p>}
          </div>
          {value.length > 0 && (
            <button type="button" class="link" onClick={() => onChange([])}>
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const RANGE_LABELS = { price: 'Listed price', ppm: 'Price per mg', shipping: 'Shipping fee', admin: 'Admin fee', testing: 'Testing fee' } as const;
type RangeKey = keyof typeof RANGE_LABELS;

const RangeField = ({ k, f }: { k: RangeKey; f: Filters }) => (
  <div class="field range">
    <span class="label">{RANGE_LABELS[k]}</span>
    <div>
      {(['min', 'max'] as const).map((end) => (
        <DebouncedInput
          key={end}
          type="number"
          min="0"
          step="any"
          placeholder={end === 'min' ? 'Min' : 'Max'}
          aria-label={`${RANGE_LABELS[k]}, ${end === 'min' ? 'minimum' : 'maximum'}`}
          value={f[k][end]?.toString() ?? ''}
          onValue={(v) => setParams({ [`${k}${end === 'min' ? 'Min' : 'Max'}`]: v })}
        />
      ))}
    </div>
  </div>
);

const PRESETS: [string, number][] = [
  ['Last 90 days', 90],
  ['Last 12 months', 365],
  ['Last 24 months', 730],
];

/**
 * `main` filters are always visible and `more` filters open on request. All of them
 * read from and write to the page address.
 */
export function FilterBar({ db, f, main, more = [], dateLabel = 'Date' }: { db: Db; f: Filters; main: FilterKey[]; more?: FilterKey[]; dateLabel?: string }) {
  const shown = [...main, ...more];
  const events = useMemo(
    () => [...db.events.values()].filter((e) => !f.org.length || f.org.includes(e.org.id)).sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')),
    [db, f.org.join()],
  );
  const strengths = useMemo(() => {
    const rows = f.peptide.length ? f.peptide.flatMap((p) => db.pricesByPeptide.get(p) ?? []) : db.prices;
    const seen = new Map(rows.map((p) => [strengthKey(p.rec), p.rec]));
    return [...seen].sort((a, b) => a[1].strengthUnit.localeCompare(b[1].strengthUnit) || a[1].strength - b[1].strength).map(([k]) => [k, k] as Option);
  }, [db, f.peptide.join()]);
  const currencies = useMemo(() => [...new Set(db.prices.map((p) => p.rec.currency))].sort(), [db]);
  const chips = activeChips(db, f, shown);
  const [open, setOpen] = useState(() => activeChips(db, f, more).length > 0);

  const lists: Partial<Record<FilterKey, [string, Option[]]>> = {
    org: ['Group buy', db.ds.groupBuys.map((g) => [g.id, g.name, g.aliases.join(' ')])],
    event: ['Event', events.map((e) => [e.rec.id, `${orgShort(e.org)} ${e.rec.name}`, e.org.name])],
    peptide: ['Peptide', db.ds.peptides.map((p) => [p.id, p.name, [...p.abbreviations, ...p.alternativeNames].join(' ')])],
    strength: ['Strength', strengths],
    vendor: ['Vendor', db.ds.vendors.map((v) => [v.id, v.name, v.aliases.join(' ')])],
    guarantee: ['Vendor guarantees (all selected)', GUARANTEES.map((g) => [g.key, g.label])],
    lab: ['Laboratory', db.ds.laboratories.map((l) => [l.id, l.name, l.abbreviations.join(' ')])],
    status: ['Event status', EVENT_STATUSES.map((s) => [s, s])],
    testStatus: ['Testing status', TESTING_STATUSES.map((s) => [s, s])],
  };
  const control = (k: FilterKey) => {
    const list = lists[k];
    if (list) return <MultiSelect key={k} label={list[0]} options={list[1]} value={f[k] as string[]} onChange={(v) => setParams({ [k]: v })} />;
    if (k === 'type')
      return (
        <div class="joined" key={k}>
          <MultiSelect label="Testing type" options={db.ds.testingTypes.map((t) => [t.id, t.name, t.abbreviation ?? ''])} value={f.type} onChange={(v) => setParams({ type: v })} />
          {f.type.length > 1 && (
            <label class="field">
              <span class="label">Match</span>
              <select value={f.typeMode} onChange={(e) => setParams({ typeMode: e.currentTarget.value === 'all' ? 'all' : null })}>
                <option value="any">Any selected type</option>
                <option value="all">All selected types</option>
              </select>
            </label>
          )}
        </div>
      );
    if (k === 'from')
      return (
        <div class="field dates" key={k}>
          <span class="label">{dateLabel}</span>
          <div>
            <select
              aria-label={`${dateLabel} preset`}
              value={!f.from && !f.to ? '' : 'custom'}
              onChange={(e) => {
                const n = +e.currentTarget.value;
                setParams({ from: n ? isoDate(parseDate(today())! - n * 86_400_000) : null, to: null });
              }}
            >
              <option value="">Any time</option>
              {PRESETS.map(([l, n]) => (
                <option key={n} value={n}>
                  {l}
                </option>
              ))}
              <option value="custom" disabled>
                Custom
              </option>
            </select>
            <input type="date" aria-label={`${dateLabel} from`} value={f.from ?? ''} onChange={(e) => setParams({ from: e.currentTarget.value })} />
            <input type="date" aria-label={`${dateLabel} to`} value={f.to ?? ''} onChange={(e) => setParams({ to: e.currentTarget.value })} />
          </div>
        </div>
      );
    if (k === 'price' || k === 'ppm') return <RangeField key={k} k={k} f={f} />;
    if (k === 'shipping' || k === 'admin' || k === 'testing')
      return (
        <div class="joined" key={k}>
          <RangeField k={k} f={f} />
          <label class="field">
            <span class="label">{RANGE_LABELS[k]} structure</span>
            <select value={f[`${k}By`] ?? ''} onChange={(e) => setParams({ [`${k}By`]: e.currentTarget.value })}>
              <option value="">Any</option>
              {FEE_STRUCTURES.map((s) => (
                <option key={s} value={s}>
                  {FEE_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
      );
    if (k === 'currency')
      return currencies.length < 2 ? null : (
        <label class="field" key={k}>
          <span class="label">Currency</span>
          <select value={f.currency ?? ''} onChange={(e) => setParams({ currency: e.currentTarget.value })}>
            <option value="">Any</option>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      );
    if (k === 'q')
      return (
        <label class="field" key={k}>
          <span class="label">Text</span>
          <DebouncedInput type="search" value={f.q} onValue={(q) => setParams({ q })} />
        </label>
      );
    return null;
  };
  return (
    <div class="filters">
      <div class="filter-row">
        {main.map(control)}
        {more.length > 0 && (
          <button type="button" class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Fewer filters' : 'More filters'}
          </button>
        )}
      </div>
      {open && more.length > 0 && <div class="filter-row more">{more.map(control)}</div>}
      {chips.length > 0 && (
        <div class="chips">
          {chips.map((c) => (
            <button key={c.text} type="button" class="chip" onClick={() => setParams(c.clear)} aria-label={`Remove filter ${c.text}`}>
              {c.text}
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <button type="button" class="link" onClick={() => setParams(Object.fromEntries(FILTER_PARAMS.map((p) => [p, null])))}>
            Reset all filters
          </button>
        </div>
      )}
      {(['shipping', 'admin', 'testing'] as const).some((k) => f[k].min !== null || f[k].max !== null) && (
        <p class="note">Fee ranges leave out unknown fees. Percentage fees are included only when you choose that structure.</p>
      )}
    </div>
  );
}

function activeChips(db: Db, f: Filters, keys: FilterKey[]) {
  const out: { text: string; clear: Record<string, null | string[]> }[] = [];
  const names: Partial<Record<FilterKey, (id: string) => string | undefined>> = {
    org: (id) => db.orgs.get(id)?.name,
    event: (id) => {
      const e = db.events.get(id);
      return e && `${orgShort(e.org)} ${e.rec.name}`;
    },
    peptide: (id) => db.peptides.get(id)?.name,
    vendor: (id) => db.vendors.get(id)?.name,
    guarantee: (k) => `Guaranteed: ${GUARANTEES.find((g) => g.key === k)?.label ?? k}`,
    lab: (id) => db.labs.get(id)?.name,
    type: (id) => db.types.get(id)?.name,
    strength: (s) => s,
    status: (s) => s,
    testStatus: (s) => `Testing: ${s}`,
  };
  for (const k of keys) {
    const name = names[k];
    if (name) for (const v of f[k] as string[]) out.push({ text: name(v) ?? v, clear: { [k]: (f[k] as string[]).filter((x) => x !== v) } });
    else if (k === 'q' && f.q) out.push({ text: `"${f.q}"`, clear: { q: null } });
    else if (k === 'currency' && f.currency) out.push({ text: f.currency, clear: { currency: null } });
    else if (k === 'from') {
      if (f.from) out.push({ text: `From ${date(f.from)}`, clear: { from: null } });
      if (f.to) out.push({ text: `To ${date(f.to)}`, clear: { to: null } });
    } else if (k in RANGE_LABELS) {
      const r = f[k as RangeKey];
      const label = RANGE_LABELS[k as RangeKey];
      if (r.min !== null) out.push({ text: `${label} at least ${r.min}`, clear: { [`${k}Min`]: null } });
      if (r.max !== null) out.push({ text: `${label} at most ${r.max}`, clear: { [`${k}Max`]: null } });
      const by = (f as unknown as Record<string, string | null>)[`${k}By`];
      if (by) out.push({ text: `${label}: ${FEE_LABELS[by] ?? by}`, clear: { [`${k}By`]: null } });
    }
  }
  return out;
}

export const useFilters = (params: URLSearchParams) => useMemo(() => parseFilters(params), [params]);
