import {employerBoardFromUrl} from './employer-sources';
import {portalReason} from './portal-outcomes';
import {database} from './server';

type Outcome = 'submitted' | 'needsUser' | 'unknown' | 'draft' | 'skipped' | 'pending' | 'other';
type Counts = Record<Outcome | 'total' | 'attempted', number>;
type RunItemRow = {
  run_id: string;
  state: string | null;
  target: string | null;
  job_url: string | null;
  message: string | null;
  day: string;
  attempted: number;
};
const providers: Record<string, string> = {
  smartrecruiters: 'SmartRecruiters', lever: 'Lever', greenhouse: 'Greenhouse',
  ashby: 'Ashby', personio: 'Personio', teamtailor: 'Teamtailor', recruitee: 'Recruitee',
};
const outcomes: Record<string, Outcome> = {
  submitted: 'submitted', needs_info: 'needsUser', waiting: 'needsUser', blocked: 'needsUser',
  unknown: 'unknown', draft: 'draft', skipped: 'skipped', queued: 'pending', processing: 'pending',
};
const emptyCounts = (): Counts => ({
  total: 0, attempted: 0, submitted: 0, needsUser: 0, unknown: 0, draft: 0, skipped: 0, pending: 0, other: 0,
});
const maximumItems = 5000;

function portalName(target: string | null, jobUrl: string | null) {
  for (const url of [target, jobUrl]) {
    if (!url) continue;
    const provider = employerBoardFromUrl(url)?.provider;
    if (provider && providers[provider]) return providers[provider];
  }
  return 'Ukjent eller annen portal';
}

export function aggregatePortalAutomation(items: RunItemRow[]) {
  const rows = items.slice(0, maximumItems);
  const totals = emptyCounts();
  const runs = new Set<string>();
  const portals = new Map<string, {counts: Counts; lastSeen: string; reasons: Map<ReturnType<typeof portalReason>, number>}>();

  for (const item of rows) {
    runs.add(item.run_id);
    const portal = portalName(item.target, item.job_url);
    const entry = portals.get(portal) ?? {counts: emptyCounts(), lastSeen: '', reasons: new Map<ReturnType<typeof portalReason>, number>()};
    const state = item.state ?? '';
    const outcome = Object.hasOwn(outcomes, state) ? outcomes[state] : 'other';
    for (const count of [totals, entry.counts]) {
      count.total++;
      count[outcome]++;
      if (item.attempted || outcome === 'submitted') count.attempted++;
    }
    if (outcome === 'needsUser') {
      const reason = portalReason(item.message ?? '');
      entry.reasons.set(reason, (entry.reasons.get(reason) ?? 0) + 1);
    }
    if (item.day > entry.lastSeen) entry.lastSeen = item.day;
    portals.set(portal, entry);
  }

  return {
    totals, runs: runs.size, truncated: items.length > maximumItems,
    portals: Array.from(portals, ([portal, entry]) => ({
      portal, ...entry.counts, lastSeen: entry.lastSeen,
      reasons: Array.from(entry.reasons, ([code, count]) => ({code, count}))
        .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)).slice(0, 3),
    })).sort((a, b) => b.total - a.total || a.portal.localeCompare(b.portal)).slice(0, 20),
  };
}

export function portalAutomationWindow(value: string | null) {
  return value === '7' ? 7 : value === '90' ? 90 : 30;
}

export async function portalAutomation(days: number, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days + 1))
    .toISOString().slice(0, 10);
  const rows = await database().prepare(`
    WITH runs AS (
      SELECT id, substr(id, 11, length(id) - 21) AS owner_id,
        substr(id, -10) AS day, CASE WHEN json_valid(data) THEN data END AS run_data
      FROM sync_state
      WHERE id GLOB 'agent:run:*' AND substr(id, -10) BETWEEN ?1 AND ?2
      UNION ALL
      SELECT id, run_data ->> '$.ownerId' AS owner_id,
        substr(run_data ->> '$.runAt', 1, 10) AS day, run_data
      FROM (
        SELECT id, CASE WHEN json_valid(data) THEN data END AS run_data
        FROM sync_state WHERE id GLOB 'agent:approved-run:*'
      )
      WHERE run_data ->> '$.approvedAt' IS NOT NULL
        AND substr(run_data ->> '$.runAt', 1, 10) BETWEEN ?1 AND ?2
    ),
    items AS (
      SELECT runs.id AS run_id, runs.owner_id, runs.day, entry.key AS position,
        CASE WHEN entry.type = 'object' THEN entry.value ELSE '{}' END AS item
      FROM runs, json_each(runs.run_data, '$.items') AS entry
      WHERE entry.type = 'object'
    )
    SELECT items.run_id, items.day, COALESCE(items.item ->> '$.status', items.item ->> '$.state') AS state,
      COALESCE(items.item ->> '$.target', CASE WHEN json_valid(jobs.data)
        THEN jobs.data ->> '$.applicationUrl' END) AS target,
      CASE WHEN json_valid(jobs.data) THEN jobs.data ->> '$.url' END AS job_url,
      substr(items.item ->> '$.message', 1, 400) AS message,
      CASE WHEN items.item ->> '$.attemptedAt' IS NULL THEN 0 ELSE 1 END AS attempted
    FROM items
    LEFT JOIN jobs ON jobs.id = (items.item ->> '$.jobId') AND jobs.owner_id = items.owner_id
    ORDER BY items.day DESC, items.run_id, items.position
    LIMIT ?3
  `).bind(since, today, maximumItems + 1).all<RunItemRow>();
  return {days, since, through: today, ...aggregatePortalAutomation(rows.results)};
}

export type PortalAutomationReport = Awaited<ReturnType<typeof portalAutomation>>;
