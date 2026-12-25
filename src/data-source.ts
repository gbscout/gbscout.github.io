import { TABLES, TABLE_NAMES, emptyDataset, normalizeRecord } from './lib/model.ts';
import type { ChangeSet } from './lib/changes.ts';
import type { Dataset, TableName } from './lib/types.ts';

export interface SiteInfo {
  repositoryUrl: string | null;
  branch: string;
}

/**
 * Where data comes from. The site reads static JSON files today. To add an authenticated
 * backend, implement this interface with `save` and pass it to the store; pages do not change.
 */
export interface DataSource {
  load(): Promise<{ dataset: Dataset; site: SiteInfo }>;
  save?(changes: ChangeSet): Promise<void>;
}

async function getJson(path: string): Promise<unknown> {
  // `no-cache` revalidates, so a new deployment shows up without a hard refresh.
  const res = await fetch(new URL(path, document.baseURI), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} could not be loaded (${res.status}).`);
  try {
    return await res.json();
  } catch {
    throw new Error(`${path} is not valid JSON.`);
  }
}

export const staticSource: DataSource = {
  async load() {
    const out = emptyDataset() as unknown as Record<TableName, unknown[]>;
    const [site] = await Promise.all([
      getJson('data/site.json').catch(() => ({})),
      ...TABLE_NAMES.map(async (t) => {
        const rows = await getJson(`data/${TABLES[t].file}`);
        if (!Array.isArray(rows)) throw new Error(`data/${TABLES[t].file} must contain a list.`);
        out[t] = rows.map((r) => normalizeRecord(t, r));
      }),
    ]);
    const s = site as Partial<SiteInfo>;
    return { dataset: out as unknown as Dataset, site: { repositoryUrl: s.repositoryUrl ?? null, branch: s.branch ?? 'main' } };
  },
};
