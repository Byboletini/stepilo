import {countryLabel} from './europe';
import {geographyReason} from './geography';
import {benchmarkDocumentLimit, publicJobModelText, rankPublicJobSample} from './hugging-face';
import {plainText} from './job-match';
import {compareMatches, scoredJob} from './match-score';
import {emptyProfile, type Job, type Profile} from './model';
import type {WorldCatalogJob} from './world-catalog-types';

export const benchmarkProfiles = {
  finance: {
    label: 'Finans og analyse',
    query: 'Jeg søker en stilling med analyse av finansielle data, risiko, budsjetter, rapportering, fondsdrift eller kapitalforvaltning.',
    roles: 'Analytiker, Controller, Økonomirådgiver, Finansrådgiver',
    skills: 'budsjett, Excel, SQL, rapportering, risikoanalyse, financial reporting, risk analysis',
    experience: 'Finansiell analyse, rapportering, budsjettering, kapitalforvaltning og risikovurdering.',
    title: 'Financial Analyst',
    countries: ['CH', 'GB', 'LU', 'DE', 'IE', 'FR'],
  },
  retail: {
    label: 'Butikkledelse',
    query: 'Jeg søker jobb som butikksjef eller assisterende butikksjef. Jeg vil lede et team, drive salgsoppfølging og ha ansvar for den daglige butikkdriften.',
    roles: 'Butikksjef',
    skills: 'salgsoppfølging, butikkdrift, personalledelse, kundeservice, retail operations, team management',
    experience: 'Ledererfaring fra detaljhandel, salgsoppfølging, bemanning og butikkdrift.',
    title: 'Store Manager',
    countries: ['NO', 'SE', 'DK', 'DE', 'NL', 'BE'],
  },
} as const;

export type BenchmarkProfileId = keyof typeof benchmarkProfiles;

export function benchmarkProfileId(value: string | null): BenchmarkProfileId | null {
  return value === 'finance' || value === 'retail' ? value : null;
}

function sampleProfile(id: BenchmarkProfileId): Profile {
  const setup = benchmarkProfiles[id];
  return {
    ...emptyProfile,
    skills: setup.skills,
    languages: 'Norsk, Engelsk',
    experience: [{
      id: 'fixture', title: setup.title, organization: '', period: '2020–2025', description: setup.experience,
    }],
    preferences: {
      ...emptyProfile.preferences,
      roles: setup.roles,
      geography: {...emptyProfile.preferences.geography, countries: [...setup.countries]},
    },
  };
}

function asJob(ad: WorldCatalogJob): Job {
  return {
    id: ad.id, title: ad.title, company: ad.company, location: ad.city || countryLabel(ad.country),
    workLocations: [{country: ad.country, city: ad.city}],
    url: ad.url, content: [ad.title, plainText(ad.excerpt), ad.employmentType].filter(Boolean).join('\n'),
    createdAt: ad.publishedAt || ad.checkedAt, source: 'employer',
  };
}

export async function comparePublicJobMatches(
  id: BenchmarkProfileId,
  ads: WorldCatalogJob[],
  token: string | undefined,
) {
  const setup = benchmarkProfiles[id];
  const profile = sampleProfile(id);
  const candidates = [...new Map(ads.map(ad => [ad.id, asJob(ad)])).values()]
    .filter(job => !!geographyReason(profile, job))
    .slice(0, benchmarkDocumentLimit)
    .map(job => scoredJob(profile, job));

  const view = (job: Job) => ({
    id: job.id, title: job.title, company: job.company, location: job.location, url: job.url,
    score: job.match?.score ?? 0, selected: !!job.match?.selected,
  });
  const baseline = candidates.filter(job => job.match?.selected).sort(compareMatches);
  const comparison = {
    profile: setup.label,
    query: setup.query,
    countries: setup.countries.map(countryLabel),
    checked: candidates.length,
    baselineTotal: baseline.length,
    baseline: baseline.slice(0, 5).map(view),
  };

  if (!candidates.length) return {...comparison, status: 'no_jobs' as const};
  if (!token?.trim()) return {...comparison, status: 'missing_token' as const};

  const {ranked, shortlist, embeddings, ranking, calls, inputCharacters, durationMs} = await rankPublicJobSample(
    token, setup.query, candidates.map(job => publicJobModelText(job.content)),
  );
  const usage = {embeddings, ranking, calls, inputCharacters, durationMs};
  if (!ranked.length) return {...comparison, status: 'fallback' as const, usage};

  const semantic = ranked.slice(0, 5).map(index => view(candidates[index]));
  return {
    ...comparison, status: 'compared' as const, usage, semantic,
    shortlisted: shortlist.length,
    newInTopFive: semantic.filter(job => !job.selected).length,
  };
}

export type JobMatchBenchmark = Awaited<ReturnType<typeof comparePublicJobMatches>>;
