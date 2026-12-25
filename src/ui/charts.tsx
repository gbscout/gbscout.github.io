/** Small SVG charts. Every chart has a hover and keyboard readout, and a table elsewhere on the page. */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { isoDate, parseDate, today } from '../lib/calc.ts';
import { dateOf } from '../lib/format.ts';
import { go } from '../router.ts';

function useWidth() {
  // Kept in state because a chart with no data has no element until its rows change.
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, width] as const;
}

function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let i = 0; i === 0 || out[i - 1] < max; i++) out.push(+(i * step).toPrecision(12));
  return out;
}

const DAY = 86_400_000;
/** Ticks at month starts, thinned to fit. */
function timeTicks(from: number, to: number, width: number): { t: number; label: string }[] {
  const months = (to - from) / (30.4 * DAY);
  const fit = Math.max(2, Math.floor(width / 72));
  const step = [1, 2, 3, 6, 12, 24, 60].find((s) => months / s <= fit) ?? 120;
  const d = new Date(from);
  let y = d.getUTCFullYear();
  let m = Math.floor(d.getUTCMonth() / step) * step;
  const out: { t: number; label: string }[] = [];
  for (; ; m += step) {
    y += Math.floor(m / 12);
    m %= 12;
    const t = Date.UTC(y, m, 1);
    if (t > to) break;
    if (t >= from) out.push({ t, label: step >= 12 ? String(y) : new Date(t).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(' ', " '") });
  }
  return out;
}

const Tooltip = ({ x, y, width, children }: { x: number; y: number; width: number; children: ComponentChildren }) => (
  <div class="tooltip" role="status" style={{ left: `${Math.min(Math.max(x, 90), Math.max(90, width - 90))}px`, top: `${y}px` }}>
    {children}
  </div>
);

export const Legend = ({ items }: { items: { name: string; color: string; shape?: 'dot' | 'bar' | 'line' | 'thin' }[] }) => (
  <ul class="legend">
    {items.map((i) => (
      <li key={i.name}>
        <span class={`key ${i.shape ?? 'bar'}`} style={{ background: i.color }} />
        {i.name}
      </li>
    ))}
  </ul>
);

/** Three colors stay distinguishable in a scatter; the rest share one neutral "Other" color. */
export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];
export const OTHER = 'var(--series-other)';

export interface Point {
  t: number;
  y: number;
  title: string;
  detail: string;
  href?: string;
}
export interface Series {
  name: string;
  color: string;
  points: Point[];
}

export function TimeScatter({ label, series, medians, format, height = 280 }: { label: string; series: Series[]; medians?: { month: string; value: number; n: number }[]; format: (v: number) => string; height?: number }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const all = useMemo(() => series.flatMap((s) => s.points.map((p) => ({ ...p, s }))).sort((a, b) => a.t - b.t || a.y - b.y), [series]);
  useEffect(() => setHover(null), [all]);
  const pad = { l: 58, r: 14, t: 12, b: 28 };
  let body: ComponentChildren = null;
  if (width && all.length) {
    const lo = all[0].t;
    const hi = all[all.length - 1].t;
    const slack = Math.max((hi - lo) * 0.03, 10 * DAY);
    const [t0, t1] = [lo - slack, hi + slack];
    let max = 0;
    for (const p of all) max = Math.max(max, p.y);
    const ticks = niceTicks(max);
    const top = ticks[ticks.length - 1];
    const x = (t: number) => pad.l + ((t - t0) / (t1 - t0)) * (width - pad.l - pad.r);
    const y = (v: number) => height - pad.b - (v / top) * (height - pad.t - pad.b);
    const near = (e: PointerEvent) => {
      const box = (e.currentTarget as Element).getBoundingClientRect();
      const [px, py] = [e.clientX - box.left, e.clientY - box.top];
      let best = -1;
      let dist = 48 ** 2;
      all.forEach((p, i) => {
        const d = (x(p.t) - px) ** 2 + (y(p.y) - py) ** 2;
        if (d < dist) [best, dist] = [i, d];
      });
      setHover(best < 0 ? null : best);
    };
    const key = (e: KeyboardEvent) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step) {
        e.preventDefault();
        setHover((h) => (h === null ? (step > 0 ? 0 : all.length - 1) : Math.min(all.length - 1, Math.max(0, h + step))));
      } else if (e.key === 'Enter' && hover !== null && all[hover].href) go(all[hover].href!);
    };
    const r = all.length > 800 ? 2.5 : 4;
    // One path per series keeps thousands of points cheap to draw.
    const dots = (points: Point[]) => points.map((p) => `M${(x(p.t) - r).toFixed(1)} ${y(p.y).toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join('');
    const h = hover === null ? null : all[hover];
    body = (
      <>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${label}. ${all.length} recorded prices. Use the left and right arrow keys to read them.`}
          tabIndex={0}
          class={h?.href ? 'clickable' : ''}
          onPointerMove={near}
          onPointerLeave={() => setHover(null)}
          onKeyDown={key}
          onBlur={() => setHover(null)}
          onClick={() => h?.href && go(h.href)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} class={v ? 'grid' : 'axis'} />
              <text x={pad.l - 8} y={y(v) + 4} text-anchor="end">
                {format(v)}
              </text>
            </g>
          ))}
          {timeTicks(t0, t1, width - pad.l - pad.r).map((k) => (
            <text key={k.t} x={x(k.t)} y={height - 8} text-anchor="middle">
              {k.label}
            </text>
          ))}
          {[...series].reverse().map((s) => (
            <path key={s.name} d={dots(s.points)} fill={s.color} stroke="var(--surface)" stroke-width={r > 3 ? 1.5 : 0.5} />
          ))}
          {medians?.map((m) => {
            const from = parseDate(`${m.month}-01`)!;
            const next = new Date(from).setUTCMonth(new Date(from).getUTCMonth() + 1);
            return <line key={m.month} x1={x(Math.max(from, t0))} x2={x(Math.min(next, t1)) - 2} y1={y(m.value)} y2={y(m.value)} class="median" />;
          })}
          {h && <circle cx={x(h.t)} cy={y(h.y)} r={r + 3} fill={h.s.color} stroke="var(--text)" stroke-width="2" />}
        </svg>
        {h && (
          <Tooltip x={x(h.t)} y={y(h.y) - 12} width={width}>
            <strong>{format(h.y)}</strong>
            <span>{h.title}</span>
            <span class="muted">{h.detail}</span>
          </Tooltip>
        )}
      </>
    );
  }
  return (
    <div>
      {(series.length > 1 || medians) && (
        <Legend
          items={[
            ...series.map((s) => ({ name: s.name, color: s.color, shape: 'dot' as const })),
            ...(medians ? [{ name: 'Monthly median (a statistic, not a recorded price)', color: 'var(--text)', shape: 'line' as const }] : []),
          ]}
        />
      )}
      <div class="chart" ref={ref} style={{ minHeight: `${height}px` }}>
        {body}
      </div>
    </div>
  );
}

/** Stacked columns, one per period. */
export function Columns({ label, periods, stacks, values, height = 200, max }: { label: string; periods: string[]; stacks: { name: string; color: string }[]; values: number[][]; height?: number; max?: number }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 34, r: 8, t: 10, b: 26 };
  let body: ComponentChildren = null;
  if (width && periods.length) {
    const totals = values.map((v) => v.reduce((a, b) => a + b, 0));
    const ticks = niceTicks(max ?? Math.max(1, ...totals), 3).filter(Number.isInteger);
    const top = ticks[ticks.length - 1];
    const slot = (width - pad.l - pad.r) / periods.length;
    const bar = Math.min(24, slot * 0.7);
    const y = (v: number) => height - pad.b - (v / top) * (height - pad.t - pad.b);
    const every = Math.ceil(periods.length / Math.max(1, Math.floor((width - pad.l) / 58)));
    const key = (e: KeyboardEvent) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      setHover((h) => Math.min(periods.length - 1, Math.max(0, h === null ? 0 : h + step)));
    };
    body = (
      <>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${label}. ${periods.map((p, i) => `${p}: ${stacks.map((s, j) => (stacks.length > 1 ? `${s.name} ${values[i][j]}` : values[i][j])).join(', ')}`).join('; ')}`}
          tabIndex={0}
          onKeyDown={key}
          onBlur={() => setHover(null)}
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - pad.l) / slot);
            setHover(i >= 0 && i < periods.length ? i : null);
          }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} class={v ? 'grid' : 'axis'} />
              <text x={pad.l - 8} y={y(v) + 4} text-anchor="end">
                {v}
              </text>
            </g>
          ))}
          {periods.map((p, i) => {
            const cx = pad.l + slot * (i + 0.5);
            let sum = 0;
            const last = values[i].findLastIndex((v) => v > 0);
            return (
              <g key={p} opacity={hover === null || hover === i ? 1 : 0.55}>
                {values[i].map((v, j) => {
                  if (!v) return null;
                  const y1 = y(sum);
                  sum += v;
                  const y2 = y(sum);
                  const hgt = Math.max(1, y1 - y2 - (j < last ? 2 : 0));
                  const rr = j === last ? Math.min(4, hgt) : 0;
                  const l = cx - bar / 2;
                  return <path key={j} fill={stacks[j].color} d={`M${l} ${y1}v${-(hgt - rr)}q0 ${-rr} ${rr} ${-rr}h${bar - 2 * rr}q${rr} 0 ${rr} ${rr}v${hgt - rr}z`} />;
                })}
                {i % every === 0 && (
                  <text x={cx} y={height - 8} text-anchor="middle">
                    {p}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <Tooltip x={pad.l + slot * (hover + 0.5)} y={y(totals[hover]) - 6} width={width}>
            <span class="muted">{periods[hover]}</span>
            {stacks.map((s, j) => (
              <span key={s.name}>
                <strong>{values[hover][j]}</strong> {s.name}
              </span>
            ))}
          </Tooltip>
        )}
      </>
    );
  }
  return (
    <div class="chart" ref={ref} style={{ minHeight: `${height}px` }}>
      {body}
    </div>
  );
}

/** One horizontal bar per row, split into parts that share a total. */
export function SplitBars({ rows, parts }: { rows: { name: string; href?: string; values: number[] }[]; parts: { name: string; color: string }[] }) {
  return (
    <div>
      <Legend items={parts} />
      <div class="split-bars">
        {rows.map((r) => {
          const total = r.values.reduce((a, b) => a + b, 0);
          return (
            <div key={r.name} class="split-row">
              {r.href ? <a href={r.href}>{r.name}</a> : <span>{r.name}</span>}
              <div class="split-bar" role="img" aria-label={parts.map((p, i) => `${p.name}: ${r.values[i]} of ${total}`).join(', ')}>
                {parts.map((p, i) =>
                  r.values[i] ? (
                    <span key={p.name} style={{ flexGrow: r.values[i], background: p.color }} data-tip={`${p.name}: ${r.values[i]} of ${total} events`} tabIndex={0} />
                  ) : null,
                )}
              </div>
              <span class="split-value">{r.values[0]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface Span {
  id: string;
  label: string;
  href?: string;
  scheduled: [string | null, string | null];
  actual: [string | null, string | null];
  completion: string | null;
  note: string;
}

/** Scheduled and actual dates per event, and the time from closing to completion. */
export function Timeline({ label, rows }: { label: string; rows: Span[] }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const dates = rows.flatMap((r) => [...r.scheduled, ...r.actual, r.completion]).map(parseDate).filter((t): t is number => t !== null);
  if (!dates.length) return <p class="empty">No dates are recorded, so there is no timeline to draw.</p>;
  const rowH = 34;
  const height = rows.length * rowH + 34;
  const left = width < 560 ? 96 : 190;
  let body: ComponentChildren = null;
  if (width) {
    const lo = Math.min(...dates);
    const hi = Math.max(...dates);
    const slack = Math.max((hi - lo) * 0.03, 3 * DAY);
    const [t0, t1] = [lo - slack, hi + slack];
    const x = (t: number) => left + ((t - t0) / (t1 - t0)) * (width - left - 14);
    const now = parseDate(today())!;
    const bar = ([a, b]: [string | null, string | null], y: number, h: number, cls: string) => {
      const [s, e] = [parseDate(a), parseDate(b)];
      if (s !== null && e !== null) return <rect class={cls} x={x(s)} width={Math.max(3, x(e) - x(s))} y={y} height={h} rx={h / 2} />;
      const one = s ?? e;
      // One known date is drawn as a point, never as a guessed duration.
      return one === null ? null : <circle class={cls} cx={x(one)} cy={y + h / 2} r={h / 2 + 1} />;
    };
    const chars = Math.floor((left - 12) / 6.8);
    body = (
      <>
        <svg width={width} height={height} role="img" aria-label={`${label}. ${rows.map((r) => `${r.label}: ${r.note}`).join('; ')}`} onPointerLeave={() => setHover(null)}>
          {timeTicks(t0, t1, width - left).map((k) => (
            <g key={k.t}>
              <line x1={x(k.t)} x2={x(k.t)} y1={0} y2={height - 26} class="grid" />
              <text x={x(k.t)} y={height - 8} text-anchor="middle">
                {k.label}
              </text>
            </g>
          ))}
          {now > t0 && now < t1 && <line x1={x(now)} x2={x(now)} y1={0} y2={height - 26} class="today" />}
          {rows.map((r, i) => {
            const y = i * rowH;
            const [end, done] = [parseDate(r.actual[1]), parseDate(r.completion)];
            return (
              <g key={r.id} onPointerEnter={() => setHover(i)} class={r.href ? 'clickable' : ''} onClick={() => r.href && go(r.href)}>
                <rect x={0} y={y} width={width} height={rowH} fill={hover === i ? 'var(--hover)' : 'transparent'} />
                <text x={0} y={y + 21} class="row-label">
                  {r.label.length > chars ? `${r.label.slice(0, chars - 1)}…` : r.label}
                </text>
                {bar(r.scheduled, y + 7, 6, 'tl-scheduled')}
                {end !== null && done !== null && <line x1={x(end)} x2={x(done)} y1={y + 21} y2={y + 21} class="tl-fulfil" />}
                {bar(r.actual, y + 16, 10, 'tl-actual')}
                {done !== null && <path class="tl-done" d={`M${x(done)} ${y + 15}l6 6-6 6-6-6z`} />}
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <Tooltip x={width / 2} y={hover * rowH + 2} width={width}>
            <strong>{rows[hover].label}</strong>
            <span>{rows[hover].note}</span>
          </Tooltip>
        )}
      </>
    );
  }
  return (
    <div>
      <Legend
        items={[
          { name: 'Scheduled', color: 'var(--tl-scheduled)', shape: 'thin' },
          { name: 'Actual', color: 'var(--series-1)', shape: 'bar' },
          { name: 'Closing to completion', color: 'var(--tl-fulfil)', shape: 'line' },
          { name: 'Completed', color: 'var(--good)', shape: 'dot' },
        ]}
      />
      <div class="chart" ref={ref} style={{ minHeight: `${height}px` }}>
        {body}
      </div>
    </div>
  );
}

export function eventSpanNote(r: Pick<Span, 'scheduled' | 'actual' | 'completion'>): string {
  const f = (s: string | null) => (s ? dateOf(parseDate(s)!) : 'unknown');
  return `Scheduled ${f(r.scheduled[0])} to ${f(r.scheduled[1])}. Actual ${f(r.actual[0])} to ${f(r.actual[1])}. Completed: ${f(r.completion)}.`;
}

/** Every period between the first and last date, so empty periods show as gaps. */
export function periodsBetween(dates: (string | null)[], unit: 'month' | 'quarter'): { key: string; label: string }[] {
  const known = dates.filter((d): d is string => d !== null).sort();
  if (!known.length) return [];
  const out: { key: string; label: string }[] = [];
  const last = periodKey(known[known.length - 1], unit);
  let [y, m] = [+known[0].slice(0, 4), +known[0].slice(5, 7) - 1];
  for (;;) {
    const key = periodKey(isoDate(Date.UTC(y, m, 1)), unit);
    if (out[out.length - 1]?.key !== key)
      out.push({ key, label: unit === 'quarter' ? `${key.slice(5)} '${key.slice(2, 4)}` : new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(' ', " '") });
    if (key === last) return out;
    m++;
    if (m > 11) [y, m] = [y + 1, 0];
  }
}
export const periodKey = (d: string, unit: 'month' | 'quarter') => (unit === 'month' ? d.slice(0, 7) : `${d.slice(0, 4)}-Q${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}`);
