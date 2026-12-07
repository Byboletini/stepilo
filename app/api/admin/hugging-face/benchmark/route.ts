import {env} from 'cloudflare:workers';
import {requireAdmin} from '@/lib/admin';
import {benchmarkDocumentLimit} from '@/lib/hugging-face';
import {benchmarkProfileId, benchmarkProfiles, comparePublicJobMatches} from '@/lib/job-match-benchmark';
import {failure, HttpError, json, sameOrigin} from '@/lib/server';
import {worldCatalogJobSample} from '@/lib/world-catalog';

export async function POST(request: Request) {
  try {
    await requireAdmin();
    sameOrigin(request);
    const profile = benchmarkProfileId(new URL(request.url).searchParams.get('profile'));
    if (!profile) throw new HttpError(400, 'Velg en av de fiktive testprofilene.');
    const jobs = await worldCatalogJobSample(benchmarkProfiles[profile].countries, benchmarkDocumentLimit);
    return json(await comparePublicJobMatches(profile, jobs, env.HF_TOKEN));
  } catch (error) {
    return failure(error);
  }
}
