import {publicJobModelText, rankPublicJobSample} from './hugging-face';
import {norm, plainText} from './job-match';
import {roleQueries, roleSuggestions} from './roles';
import type {WorldCatalogJob} from './world-catalog-types';

export type SemanticJobResult = {mode: 'semantic' | 'standard'; jobs: WorldCatalogJob[]};

type SearchRole = typeof roleSuggestions[number];

export function semanticRole(value: string | null): SearchRole | undefined {
  if (!value || !/^\d{1,3}$/.test(value)) return undefined;
  return roleSuggestions[Number(value)];
}

function matchesTitle(job: WorldCatalogJob, aliases: string[]) {
  const title = ' ' + norm(job.title) + ' ';
  return aliases.some(alias => title.includes(' ' + alias + ' '));
}

export function standardPublicResults(role: SearchRole, jobs: WorldCatalogJob[]): SemanticJobResult {
  const aliases = [...new Set([role[0], role[2], role[3], ...roleQueries(role[0], 'en')].map(norm))].filter(Boolean);
  return {mode: 'standard', jobs: jobs.filter(job => matchesTitle(job, aliases))};
}

export async function semanticPublicResults(
  token: string, role: SearchRole, jobs: WorldCatalogJob[], fallback: SemanticJobResult,
): Promise<SemanticJobResult> {
  const query = `Find job advertisements for the occupation "${role[2]}" (Norwegian: "${role[0]}", Swedish: "${role[3]}"). Look for this role or a closely related job with similar day-to-day duties.`;
  const result = await rankPublicJobSample(token, query,
    jobs.map(job => publicJobModelText([job.title, plainText(job.excerpt), job.employmentType].join('\n'))));
  if (!result.ranked.length) return fallback;

  const standardIds = new Set(fallback.jobs.map(job => job.id));
  const ranked = result.ranked
    .filter(index => standardIds.has(jobs[index].id) || result.similarities[index] >= 0.55)
    .map(index => jobs[index]);
  const seen = new Set(ranked.map(job => job.id));
  return {mode: 'semantic', jobs: [...ranked, ...fallback.jobs.filter(job => !seen.has(job.id))].slice(0, 8)};
}
