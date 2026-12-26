import { useEffect, useState } from 'preact/hooks';
import { staticSource, type DataSource, type SiteInfo } from './data-source.ts';
import { applyChanges, countChanges, mergeEdits, pruneChanges, upgradeChanges, type ChangeSet, type Edit } from './lib/changes.ts';
import { buildDb, type Db } from './lib/db.ts';
import { emptyDataset } from './lib/model.ts';
import { buildSearchIndex } from './lib/search.ts';
import type { Dataset } from './lib/types.ts';

interface State {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  site: SiteInfo;
  published: Dataset;
  changes: ChangeSet;
  /** Show local edits across the whole site, in this browser only. */
  preview: boolean;
  /** False when the browser refused to store the draft. */
  draftStored: boolean;
}

let state: State = {
  status: 'loading',
  error: null,
  site: { repositoryUrl: null, branch: 'main' },
  published: emptyDataset(),
  changes: {},
  preview: false,
  draftStored: true,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};

export function useStore(): State {
  const [, tick] = useState(0);
  const rendered = state;
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    // Effects run after paint, so the data may have arrived before this started listening.
    if (state !== rendered) l();
    return () => void listeners.delete(l);
  }, []);
  return state;
}

/** Caches one result per input object, so indexes are rebuilt only when the data changes. */
function memo<A extends object, R>(fn: (a: A) => R): (a: A) => R {
  const cache = new WeakMap<A, R>();
  return (a) => {
    if (!cache.has(a)) cache.set(a, fn(a));
    return cache.get(a)!;
  };
}
const dbOf = memo(buildDb);
export const searchIndexOf = memo(buildSearchIndex);
let draftFor: [Dataset, ChangeSet, Dataset] | null = null;

/** Published data with local edits applied. */
export function draftDataset(s: State = state): Dataset {
  if (!countChanges(s.changes)) return s.published;
  if (draftFor?.[0] !== s.published || draftFor[1] !== s.changes) draftFor = [s.published, s.changes, applyChanges(s.published, s.changes)];
  return draftFor[2];
}

/** The data every public page shows. */
export const useDb = (): Db => {
  const s = useStore();
  return dbOf(s.preview ? draftDataset(s) : s.published);
};
export const useDraftDb = (): Db => dbOf(draftDataset(useStore()));

/* ---------- Draft storage (IndexedDB, because imports can exceed localStorage limits) ---------- */

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('gbscout', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
async function kv<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const req = run(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
// Drafts are separate for each site address, since github.io project sites share one origin.
const DRAFT_KEY = `draft:${location.pathname}`;
const channel = 'BroadcastChannel' in window ? new BroadcastChannel(DRAFT_KEY) : null;

async function persist(changes: ChangeSet) {
  try {
    await kv('readwrite', (s) => s.put(changes, DRAFT_KEY));
    channel?.postMessage('changed');
    if (!state.draftStored) set({ draftStored: true });
  } catch {
    set({ draftStored: false });
  }
}

export function edit(edits: Edit[]) {
  const changes = mergeEdits(state.published, state.changes, edits);
  set({ changes });
  void persist(changes);
}
export function discardDraft() {
  set({ changes: {}, preview: false });
  void persist({});
}
export const setPreview = (preview: boolean) => set({ preview });

export async function start(source: DataSource = staticSource) {
  try {
    const { dataset, site } = await source.load();
    const saved = await kv('readonly', (s) => s.get(DRAFT_KEY)).catch(() => undefined);
    const changes = pruneChanges(dataset, upgradeChanges((saved as ChangeSet) ?? {}));
    set({ status: 'ready', published: dataset, site, changes });
  } catch (e) {
    set({ status: 'error', error: (e as Error).message });
  }
  channel?.addEventListener('message', async () => {
    const saved = await kv('readonly', (s) => s.get(DRAFT_KEY)).catch(() => undefined);
    if (saved) set({ changes: pruneChanges(state.published, upgradeChanges(saved as ChangeSet)) });
  });
}
