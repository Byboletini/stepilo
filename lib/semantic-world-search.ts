import {database} from './server';
import {semanticPublicResults, semanticRole, standardPublicResults, type SemanticJobResult} from './semantic-job-results';
import {worldCatalogJobSample} from './world-catalog';

const cacheLifetime = 6 * 60 * 60 * 1000;
const maxUncachedSearchesPerDay = 30;

type CachedSearch = {
  fingerprint: string;
  until: number;
  mode?: SemanticJobResult['mode'];
  ids?: string[];
};

async function reserveDailySearch() {
  const day = new Date().toISOString().slice(0, 10);
  const row = await database().prepare(`
    INSERT INTO sync_state (id, data) VALUES ('semantic-world:daily', json_object('day', ?, 'searches', 1))
    ON CONFLICT(id) DO UPDATE SET data = json_object('day', excluded.data ->> '$.day',
      'searches', CASE WHEN sync_state.data ->> '$.day' = excluded.data ->> '$.day'
        THEN (sync_state.data ->> '$.searches') + 1 ELSE 1 END)
    WHERE sync_state.data ->> '$.day' <> excluded.data ->> '$.day'
      OR (sync_state.data ->> '$.searches') < ?
    RETURNING id
  `).bind(day, maxUncachedSearchesPerDay).first();
  return !!row;
}

export async function searchSemanticWorld(country: string, role: NonNullable<ReturnType<typeof semanticRole>>, token?: string) {
  const ads = await worldCatalogJobSample([country], 12);
  const fallback = standardPublicResults(role, ads);
  if (!token?.trim() || !ads.length) return fallback;

  const db = database();
  const key = `semantic-world:v1:${country}:${role[0]}`;
  const fingerprint = JSON.stringify(ads.map(ad => [ad.id, ad.checkedAt]));
  const now = Date.now();
  const existing = await db.prepare('SELECT data FROM sync_state WHERE id = ?').bind(key).first<{data: string}>();
  const cached = existing ? JSON.parse(existing.data) as CachedSearch : null;
  if (cached?.fingerprint === fingerprint && cached.until > now) {
    if (cached.mode !== 'semantic' || !cached.ids) return fallback;
    const byId = new Map(ads.map(ad => [ad.id, ad]));
    return {mode: 'semantic' as const, jobs: cached.ids.flatMap(id => byId.get(id) ?? [])};
  }

  const lock = JSON.stringify({fingerprint, until: now + 90000} satisfies CachedSearch);
  const reserved = await db.prepare(`
    INSERT INTO sync_state (id, data) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data
    WHERE (sync_state.data ->> '$.until') <= ?
      OR ((sync_state.data ->> '$.fingerprint') <> (excluded.data ->> '$.fingerprint')
        AND (sync_state.data ->> '$.mode') IS NOT NULL)
    RETURNING id
  `).bind(key, lock, now).first();
  if (!reserved) return fallback;

  const result = await reserveDailySearch() ? await semanticPublicResults(token, role, ads, fallback) : fallback;
  const entry: CachedSearch = {
    fingerprint, until: Date.now() + (result.mode === 'semantic' ? cacheLifetime : 300000),
    mode: result.mode, ids: result.jobs.map(job => job.id),
  };
  await db.prepare('UPDATE sync_state SET data = ? WHERE id = ? AND data = ?').bind(JSON.stringify(entry), key, lock).run();
  return result;
}
