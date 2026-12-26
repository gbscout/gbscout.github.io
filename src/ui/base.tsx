import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Coverage, EventRow } from '../lib/db.ts';
import { date } from '../lib/format.ts';
import { safeUrl } from '../lib/text.ts';
import type { GroupBuy, Verification } from '../lib/types.ts';

export const Unknown = ({ children = 'Unknown', title }: { children?: ComponentChildren; title?: string }) => (
  <span class="unknown" title={title}>
    {children}
  </span>
);
export const DateText = ({ value }: { value: string | null }) => (value ? <time dateTime={value}>{date(value)}</time> : <Unknown />);

/** Completion date, or why there is not one yet. */
export const Completion = ({ e }: { e: EventRow }) =>
  e.rec.completionDate ? <DateText value={e.rec.completionDate} /> : e.rec.status === 'Cancelled' ? <span class="muted">Cancelled</span> : ['Completed', 'Unknown'].includes(e.rec.status) ? <Unknown /> : <span class="muted">Not yet</span>;

export const Icon = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

type Tone = 'good' | 'info' | 'bad' | 'muted' | 'warn';
const GLYPH: Record<string, string> = {
  check: 'M3.500 8.500 6.500 11.500 12.500 4.500',
  dot: 'M8 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
  half: 'M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3M8 3v10M6.500 4v8',
  ring: 'M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3',
  cross: 'M4.500 4.500l7 7M11.500 4.500l-7 7',
  dash: 'M4 8h8',
  question: 'M5.800 6a2.300 2.300 0 1 1 3.300 2.100c-.7.35-1.100.8-1.100 1.600M8 12.200v.1',
};
export const Badge = ({ tone, glyph, children, title }: { tone: Tone; glyph: string; children: ComponentChildren; title?: string }) => (
  <span class={`badge ${tone}`} title={title}>
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={GLYPH[glyph]} />
    </svg>
    {children}
  </span>
);

const EVENT_TONE: Record<string, [Tone, string]> = {
  Announced: ['info', 'ring'],
  Open: ['info', 'dot'],
  Closed: ['info', 'half'],
  'Awaiting Shipment': ['info', 'half'],
  'Testing in Progress': ['info', 'half'],
  'Awaiting Distribution': ['info', 'half'],
  Completed: ['good', 'check'],
  Cancelled: ['bad', 'cross'],
};
export const EventStatus = ({ status }: { status: string }) => {
  const [tone, glyph] = EVENT_TONE[status] ?? ['muted', 'question'];
  return (
    <Badge tone={tone} glyph={glyph}>
      {status}
    </Badge>
  );
};
export const OrgStatus = ({ org }: { org: GroupBuy }) => (
  <>
    <Badge
      tone={org.status === 'Active' ? 'info' : 'muted'}
      glyph={org.status === 'Active' ? 'dot' : org.status === 'Inactive' ? 'dash' : 'question'}
      title={`Whether the organization is running group buys. Not an endorsement.${org.verification === 'Unverified' ? ' This record is unverified.' : ''}`}
    >
      {org.status}
    </Badge>
    {org.archived && <Badge tone="muted" glyph="dash">Archived</Badge>}
  </>
);

export const COVERAGE: Record<Coverage, { label: string; tone: Tone; glyph: string; about: string }> = {
  documented: { label: 'Documented', tone: 'good', glyph: 'check', about: 'Results published with a report link for at least one product.' },
  reported: { label: 'Reported', tone: 'warn', glyph: 'check', about: 'Results marked as published, but no report link is recorded.' },
  submitted: { label: 'Submitted', tone: 'info', glyph: 'half', about: 'Samples submitted. No published results recorded.' },
  announced: { label: 'Announced', tone: 'info', glyph: 'ring', about: 'Promised by the organizer. No submission or results recorded.' },
  cancelled: { label: 'Cancelled', tone: 'bad', glyph: 'cross', about: 'Testing was cancelled.' },
  'not-included': { label: 'Not included', tone: 'muted', glyph: 'dash', about: 'Not part of the announced testing.' },
  unknown: { label: 'Unknown', tone: 'muted', glyph: 'question', about: 'No information recorded.' },
};
export const CoverageBadge = ({ state, extra }: { state: Coverage; extra?: string }) => {
  const c = COVERAGE[state];
  return (
    <Badge tone={c.tone} glyph={c.glyph} title={c.about}>
      {c.label}
      {extra}
    </Badge>
  );
};

export const SourceText = ({ source, verification }: { source: string | null; verification?: Verification }) => {
  const url = safeUrl(source);
  return (
    <span class="source">
      {url ? <ExternalLink href={url}>{new URL(url).hostname}</ExternalLink> : source ? source : <Unknown>No source</Unknown>}
      {verification && <span class="muted"> ({verification.toLowerCase()})</span>}
    </span>
  );
};
export const ExternalLink = ({ href, children }: { href: string | null; children: ComponentChildren }) => {
  const url = safeUrl(href);
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  ) : (
    <Unknown>No link</Unknown>
  );
};

/** A recorded link, shown as its address. A missing one is unknown, not absent. */
export const LinkText = ({ href }: { href: string | null }) => (safeUrl(href) ? <ExternalLink href={href}>{href!.replace(/^https?:\/\/(www\.)?|\/$/gi, '')}</ExternalLink> : <Unknown />);

export const orgShort = (g: GroupBuy) => g.aliases[0] ?? g.name;
export const eventLabel = (e: EventRow) => `${orgShort(e.org)} ${e.rec.name}`;
export const EventLink = ({ e, org = true }: { e: EventRow; org?: boolean }) => (
  <a href={`#/events/${e.rec.id}`} title={`${e.org.name}, ${e.rec.name}`}>
    {org ? eventLabel(e) : e.rec.name}
  </a>
);

export const PageHead = ({ title, children, actions, back }: { title: string; children?: ComponentChildren; actions?: ComponentChildren; back?: [string, string] }) => {
  useEffect(() => {
    document.title = title === 'Dashboard' ? 'GBScout' : `${title} | GBScout`;
  }, [title]);
  return (
    <header class="page-head">
      <div>
        {back && (
          <a class="back" href={back[0]}>
            {back[1]}
          </a>
        )}
        <h1>{title}</h1>
        {children && <div class="lede">{children}</div>}
      </div>
      {actions && <div class="actions">{actions}</div>}
    </header>
  );
};

export const Panel = ({ title, note, actions, children, id }: { title?: string; note?: ComponentChildren; actions?: ComponentChildren; children: ComponentChildren; id?: string }) => (
  <section class="panel" id={id}>
    {(title || actions) && (
      <div class="panel-head">
        <div>
          {title && <h2>{title}</h2>}
          {note && <p class="note">{note}</p>}
        </div>
        {actions && <div class="actions">{actions}</div>}
      </div>
    )}
    {children}
  </section>
);

export const Facts = ({ items }: { items: [string, ComponentChildren, string?][] }) => (
  <dl class="facts">
    {items.map(([label, value, hint]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>
          {value}
          {hint && <small>{hint}</small>}
        </dd>
      </div>
    ))}
  </dl>
);

export const Empty = ({ children }: { children: ComponentChildren }) => <p class="empty">{children}</p>;

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div class="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Calls `close` on Escape or on a press outside the element. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      ref.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return ref;
}

/** A text box that reports its value shortly after typing stops. */
export function DebouncedInput({ value, onValue, ...rest }: { value: string; onValue: (v: string) => void; [k: string]: unknown }) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setText(value), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <input
      {...rest}
      value={text}
      onInput={(e) => {
        const v = e.currentTarget.value;
        setText(v);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => onValue(v), 250);
      }}
    />
  );
}

export function download(name: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
