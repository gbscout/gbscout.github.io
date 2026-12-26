import type { Db } from './db.ts';
import { nameKey } from './text.ts';

export interface SearchHit {
  kind: 'Group buy' | 'Event' | 'Peptide' | 'Vendor' | 'Laboratory' | 'Testing category';
  label: string;
  detail: string;
  href: string;
  id: string;
}

interface Entry extends SearchHit {
  keys: string[];
}

export function buildSearchIndex(db: Db): Entry[] {
  const out: Entry[] = [];
  const add = (hit: SearchHit, names: string[]) => out.push({ ...hit, keys: names.map(nameKey).filter(Boolean) });
  for (const p of db.ds.peptides)
    add(
      { kind: 'Peptide', id: p.id, label: p.name, detail: [...p.abbreviations, ...p.alternativeNames].join(', '), href: `#/peptides/${p.id}` },
      [p.name, ...p.abbreviations, ...p.alternativeNames],
    );
  for (const g of db.ds.groupBuys)
    add({ kind: 'Group buy', id: g.id, label: g.name, detail: g.aliases.join(', '), href: `#/group-buys/${g.id}` }, [g.name, ...g.aliases, g.organizer ?? '']);
  for (const e of db.events.values())
    add({ kind: 'Event', id: e.rec.id, label: e.rec.name, detail: e.org.name, href: `#/events/${e.rec.id}` }, [
      e.rec.name,
      `${e.org.name} ${e.rec.name}`,
      ...e.org.aliases.map((a) => `${a} ${e.rec.name}`),
    ]);
  for (const v of db.ds.vendors)
    add({ kind: 'Vendor', id: v.id, label: v.name, detail: v.aliases.join(', '), href: `#/prices?vendor=${v.id}` }, [v.name, ...v.aliases]);
  for (const l of db.ds.laboratories)
    add({ kind: 'Laboratory', id: l.id, label: l.name, detail: l.abbreviations.join(', '), href: `#/testing?lab=${l.id}` }, [l.name, ...l.abbreviations]);
  for (const t of db.ds.testingTypes)
    add({ kind: 'Testing category', id: t.id, label: t.name, detail: t.abbreviation ?? '', href: `#/testing?type=${t.id}` }, [t.name, t.abbreviation ?? '']);
  return out;
}

/** Exact names first, then names that start with the query, then names that contain it. */
export function search(index: Entry[], query: string): SearchHit[] {
  const q = nameKey(query);
  if (!q) return [];
  const scored: [number, Entry][] = [];
  for (const e of index) {
    let best = 9;
    for (const k of e.keys) best = Math.min(best, k === q ? 0 : k.startsWith(q) ? 1 : k.includes(q) ? 2 : 9);
    if (best < 9) scored.push([best, e]);
  }
  return scored.sort((a, b) => a[0] - b[0]).map(([, e]) => e);
}
