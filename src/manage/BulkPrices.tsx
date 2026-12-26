import { useMemo, useState } from 'preact/hooks';
import { priceMetrics, today } from '../lib/calc.ts';
import { applyChanges, makeId, mergeEdits } from '../lib/changes.ts';
import { makeResolver, parseDelimited } from '../lib/csv.ts';
import { count, money, perMg } from '../lib/format.ts';
import { GUARANTEE_FIELDS, clearLimits, keepGuarantees, recordedGuarantees } from '../lib/guarantees.ts';
import { UNITS, newRecord } from '../lib/model.ts';
import { nameKey } from '../lib/text.ts';
import type { AnyRecord, PriceRecord } from '../lib/types.ts';
import { priceSeriesKey, validateDataset } from '../lib/validate.ts';
import { draftDataset, edit, useStore } from '../store.ts';
import { Panel } from '../ui/base.tsx';
import { MultiSelect } from '../ui/filters.tsx';
import { FieldInput } from './RecordForm.tsx';
import { refOptions } from './shared.tsx';

const COLS = ['peptide', 'strength', 'unit', 'vials', 'basis', 'price', 'vendor', 'notes'] as const;
type Col = (typeof COLS)[number];
type Row = Record<Col, string> & { key: number };
const LABELS: Record<Col, string> = { peptide: 'Peptide', strength: 'Strength', unit: 'Unit', vials: 'Vials per kit', basis: 'Price is', price: 'Listed price', vendor: 'Vendor', notes: 'Notes' };

let serial = 0;
const blank = (): Row => ({ key: serial++, peptide: '', strength: '', unit: '', vials: '10', basis: 'per_kit', price: '', vendor: '', notes: '' });
const isBlank = (r: Row) => !r.peptide.trim() && !r.strength.trim() && !r.price.trim();
const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(/^[$€£]/, '').replace(/,(?=\d{3}(\D|$))/g, '')));

export function BulkPrices() {
  const s = useStore();
  const ds = draftDataset(s);
  const [event, setEvent] = useState<string | null>(null);
  const [recorded, setRecorded] = useState(today());
  const [currency, setCurrency] = useState('USD');
  const [source, setSource] = useState('');
  const [verified, setVerified] = useState(false);
  const [kitSource, setKitSource] = useState('');
  const [existing, setExisting] = useState<'price_change' | 'correction'>('price_change');
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: 8 }, blank));
  const [promises, setPromises] = useState<Record<string, unknown>>({});
  const [round, setRound] = useState(0);
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const resolve = useMemo(() => makeResolver(ds), [ds]);
  const events = useMemo(() => refOptions(ds, 'events'), [ds]);
  const peptide = (text: string) => (text.trim() ? ds.peptides.find((p) => p.id === resolve('peptides', text)) : undefined);

  const vendor = (text: string) => (text.trim() ? ds.vendors.find((v) => v.id === resolve('vendors', text)) : undefined);

  const update = (i: number, patch: Partial<Row>) => {
    setMessage(null);
    setRows((old) => old.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };
  /** Pasting cells from a spreadsheet fills the grid from the current cell. */
  const paste = (e: ClipboardEvent, i: number, col: number) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    setMessage(null);
    const cells = parseDelimited(text, '\t');
    setRows((old) => {
      const next = [...old];
      while (next.length < i + cells.length) next.push(blank());
      cells.forEach((line, y) => {
        const r = { ...next[i + y] };
        line.forEach((v, x) => {
          const c = COLS[col + x];
          if (!c) return;
          const t = v.trim();
          if (c === 'unit') r.unit = UNITS.find((u) => u.toLowerCase() === t.toLowerCase()) ?? t;
          else if (c === 'basis') r.basis = /vial/i.test(t) ? 'per_vial' : /kit/i.test(t) ? 'per_kit' : /gram|^(\/|per )?g$/i.test(t) ? 'per_gram' : t;
          else r[c] = t;
        });
        next[i + y] = r;
      });
      return next;
    });
  };

  const plan = useMemo(() => {
    const filled = rows.filter((r) => !isBlank(r));
    const problems = new Map<number, { errors: string[]; warnings: string[] }>(filled.map((r) => [r.key, { errors: [], warnings: [] }]));
    const taken = new Set(ds.pricing.map((p) => p.id));
    const revised = new Set(ds.pricing.map((p) => p.revisionOf).filter(Boolean));
    const current = new Map(ds.pricing.filter((p) => p.eventId === event && !revised.has(p.id)).map((p) => [priceSeriesKey(p), p]));
    const records: { row: Row; rec: PriceRecord }[] = [];
    for (const row of filled) {
      const p = problems.get(row.key)!;
      const pep = peptide(row.peptide);
      if (!pep) p.errors.push(row.peptide.trim() ? `"${row.peptide}" is not in the peptide directory. Check the spelling, or add it under Records.` : 'Peptide is required.');
      const ven = vendor(row.vendor);
      if (row.vendor.trim() && !ven) p.errors.push(`"${row.vendor}" is not in the vendor directory. Check the spelling, or add it under Records.`);
      for (const c of ['strength', 'vials', 'price'] as const) if (Number.isNaN(num(row[c]))) p.errors.push(`${LABELS[c]}: "${row[c]}" is not a number.`);
      if (p.errors.length || !event) continue;
      let rec = {
        ...newRecord('pricing'),
        ...promises,
        eventId: event,
        peptideId: pep!.id,
        vendorId: ven?.id ?? null,
        strength: num(row.strength),
        strengthUnit: row.unit || pep!.measurementUnit,
        vialsPerKit: num(row.vials),
        kitSizeSource: (num(row.vials) !== null && kitSource) || null,
        pricingBasis: row.basis,
        price: num(row.price),
        currency: currency.trim().toUpperCase(),
        recordedDate: recorded || null,
        sourceReference: source.trim() || null,
        verification: verified ? 'Documented' : 'Unverified',
        notes: row.notes.trim() || null,
        lastUpdated: today(),
      } as unknown as PriceRecord;
      const prior = current.get(priceSeriesKey(rec));
      if (prior) {
        if (prior.price === rec.price && existing === 'price_change') p.errors.push(`Already recorded at this price (${prior.id}).`);
        const said = recordedGuarantees(rec).length;
        rec = keepGuarantees(rec, prior);
        rec.revisionOf = prior.id;
        rec.revisionType = existing;
        p.warnings.push(`Already listed at ${money(prior.price, prior.currency)}. This will be saved as a ${existing === 'price_change' ? 'price change' : 'correction'}.${recordedGuarantees(rec).length > said ? ' Its earlier guarantees are kept.' : ''}`);
      }
      rec.id = makeId('pricing', rec as unknown as AnyRecord, (id) => taken.has(id));
      taken.add(rec.id);
      records.push({ row, rec });
    }
    if (records.length) {
      const next = applyChanges(ds, mergeEdits(ds, {}, [{ table: 'pricing', upserts: records.map((r) => r.rec as unknown as AnyRecord) }]));
      const by = new Map(records.map((r) => [r.rec.id, r.row.key]));
      for (const i of validateDataset(next)) {
        const key = i.table === 'pricing' ? by.get(i.id) : undefined;
        if (key !== undefined) problems.get(key)![i.level === 'error' ? 'errors' : 'warnings'].push(i.message);
      }
    }
    return { problems, records, filled: filled.length, bad: [...problems.values()].filter((p) => p.errors.length).length };
  }, [rows, ds, event, recorded, currency, source, verified, kitSource, existing, promises]);

  const save = () => {
    setChecked(true);
    if (!event || !plan.filled || plan.bad) return;
    edit([{ table: 'pricing', upserts: plan.records.map((r) => r.rec as unknown as AnyRecord) }]);
    setMessage(`Added ${count(plan.records.length, 'price')} to your draft.`);
    setRows(Array.from({ length: 8 }, blank));
    // The next batch may come from another vendor.
    setPromises({});
    setRound(round + 1);
    setChecked(false);
  };

  return (
    <Panel title="Enter prices in bulk" note="Type into the grid, or copy cells from a spreadsheet and paste them into the first cell. Columns are in the order shown.">
      <div class="filter-row">
        <MultiSelect single label="Event" unknown="Choose an event" options={events} value={event ? [event] : []} onChange={(v) => setEvent(v[0] ?? null)} />
        <label class="field">
          <span class="label">Price recorded date</span>
          <input type="date" value={recorded} onInput={(e) => setRecorded(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="label">Currency</span>
          <input value={currency} size={4} maxLength={3} onInput={(e) => setCurrency(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="label">Source reference (optional)</span>
          <input value={source} onInput={(e) => setSource(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="label">Kit size is</span>
          <select value={kitSource} onChange={(e) => setKitSource(e.currentTarget.value)}>
            <option value="">Not recorded</option>
            <option value="stated">Stated by the source</option>
            <option value="assumed">Assumed (the usual size)</option>
          </select>
        </label>
        <label class="field">
          <span class="label">If a product is already listed</span>
          <select value={existing} onChange={(e) => setExisting(e.currentTarget.value as typeof existing)}>
            <option value="price_change">Record a price change</option>
            <option value="correction">Correct a mistake</option>
          </select>
        </label>
        <label class="check-field">
          <input type="checkbox" checked={verified} onChange={() => setVerified(!verified)} /> Supported by the source
        </label>
      </div>
      <details class="promises">
        <summary>Vendor guarantees{Object.values(promises).some((v) => v != null) ? ' (set for every row)' : ' (optional)'}</summary>
        <p class="note">These apply to every row in the grid. Save products with different guarantees separately.</p>
        <div class="form" key={round}>
          {GUARANTEE_FIELDS.filter((f) => !f.needs || promises[f.needs] === 'guaranteed').map((f) => (
            <div key={f.name} class={`field ${f.kind === 'text' ? 'wide' : ''}`}>
              <FieldInput
                f={f}
                value={promises[f.name] ?? null}
                ds={ds}
                onChange={(v) => {
                  setMessage(null);
                  setPromises((old) => clearLimits({ ...old, [f.name]: v }));
                }}
              />
              {f.help && <span class="hint">{f.help}</span>}
            </div>
          ))}
        </div>
      </details>
      <datalist id="peptide-names">
        {ds.peptides.map((p) => (
          <option key={p.id} value={p.name}>
            {p.abbreviations.join(', ')}
          </option>
        ))}
      </datalist>
      <datalist id="vendor-names">
        {ds.vendors.map((v) => (
          <option key={v.id} value={v.name}>
            {v.aliases.join(', ')}
          </option>
        ))}
      </datalist>
      <div class="table-scroll">
        <table class="bulk">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c}>{LABELS[c]}</th>
              ))}
              <th class="num">Per vial</th>
              <th class="num">Per mg</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.flatMap((r, i) => {
              const pep = peptide(r.peptide);
              const [strength, price] = [num(r.strength), num(r.price)];
              const unit = r.unit || pep?.measurementUnit || '';
              const m = strength && price !== null && unit ? priceMetrics({ strength, strengthUnit: unit, vialsPerKit: num(r.vials), pricingBasis: r.basis as PriceRecord['pricingBasis'], price }) : null;
              const ok = (v: number | null | undefined) => v !== null && v !== undefined && Number.isFinite(v);
              const p = plan.problems.get(r.key);
              const lines = p ? [...(checked ? p.errors.map((t) => ['error', t]) : []), ...p.warnings.map((t) => ['warning', t])] : [];
              return [
                <tr key={r.key}>
                  {COLS.map((c, x) => (
                    <td key={c} class={c === 'peptide' ? 'pep' : c === 'vendor' ? 'ven' : ''} onPaste={(e) => paste(e as unknown as ClipboardEvent, i, x)}>
                      {c === 'unit' ? (
                        <select aria-label={`Unit, row ${i + 1}`} value={unit} onChange={(e) => update(i, { unit: e.currentTarget.value })}>
                          <option value="" />
                          {UNITS.map((u) => (
                            <option key={u}>{u}</option>
                          ))}
                          {unit && !UNITS.includes(unit as never) && <option>{unit}</option>}
                        </select>
                      ) : c === 'basis' ? (
                        <select aria-label={`Pricing basis, row ${i + 1}`} value={r.basis} onChange={(e) => update(i, e.currentTarget.value === 'per_gram' ? { basis: 'per_gram', strength: '1', unit: 'g', vials: '' } : { basis: e.currentTarget.value })}>
                          <option value="per_kit">Per kit</option>
                          <option value="per_vial">Per vial</option>
                          <option value="per_gram">Per gram (raw powder)</option>
                          {!/^per_(kit|vial|gram)$/.test(r.basis) && <option>{r.basis}</option>}
                        </select>
                      ) : (
                        <input
                          aria-label={`${LABELS[c]}, row ${i + 1}`}
                          list={c === 'peptide' ? 'peptide-names' : c === 'vendor' ? 'vendor-names' : undefined}
                          inputMode={c === 'peptide' || c === 'vendor' || c === 'notes' ? undefined : 'decimal'}
                          value={r[c]}
                          onInput={(e) => update(i, { [c]: e.currentTarget.value })}
                          onBlur={() => c === 'peptide' && pep && nameKey(pep.name) !== nameKey(r.peptide) && update(i, { peptide: pep.name })}
                        />
                      )}
                    </td>
                  ))}
                  <td class="calc">{ok(m?.vialPrice) ? money(m!.vialPrice!, currency) : ''}</td>
                  <td class="calc">{ok(m?.perMg) ? perMg(m!.perMg!, currency) : ''}</td>
                  <td>
                    <button type="button" class="btn small" aria-label={`Duplicate row ${i + 1}`} disabled={isBlank(r)} onClick={() => setRows([...rows.slice(0, i + 1), { ...r, key: serial++ }, ...rows.slice(i + 1)])}>
                      Copy
                    </button>{' '}
                    <button type="button" class="btn small" aria-label={`Clear row ${i + 1}`} onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blank()])}>
                      Remove
                    </button>
                  </td>
                </tr>,
                lines.length > 0 && (
                  <tr key={`${r.key}p`} class="row-problems">
                    <td colSpan={COLS.length + 3}>
                      {lines.map(([level, t]) => (
                        <div key={t} class={`problem ${level}`}>
                          {t}
                        </div>
                      ))}
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      <div role="status">
        {message && (
          <p class="callout ok">
            <span>
              {message} <a href="#/manage/publish">Review and publish</a>
            </span>
          </p>
        )}
        {checked && (!event || !plan.filled || plan.bad > 0) && (
          <p class="callout error">{!event ? 'Choose an event first.' : !plan.filled ? 'Fill in at least one row.' : `Not saved. ${count(plan.bad, 'row')} ${plan.bad === 1 ? 'needs' : 'need'} fixing.`}</p>
        )}
      </div>
      <div class="actions">
        <button type="button" class="btn primary" onClick={save}>
          Save {plan.filled ? count(plan.filled, 'price') : 'prices'} to draft
        </button>
        <button type="button" class="btn" onClick={() => setRows([...rows, ...Array.from({ length: 10 }, blank)])}>
          Add 10 rows
        </button>
      </div>
    </Panel>
  );
}
