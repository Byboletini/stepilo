import {env} from 'cloudflare:workers';
import {countryCode} from '@/lib/europe';
import {semanticRole} from '@/lib/semantic-job-results';
import {searchSemanticWorld} from '@/lib/semantic-world-search';
import {failure, HttpError, json, owner, sameOrigin} from '@/lib/server';

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await owner();
    const query = new URL(request.url).searchParams;
    const country = countryCode(query.get('country') || '');
    const role = semanticRole(query.get('role'));
    if (!country || !role) throw new HttpError(400, 'Velg land og yrkestittel.');
    return json(await searchSemanticWorld(country, role, env.HF_TOKEN));
  } catch (error) {
    return failure(error);
  }
}
