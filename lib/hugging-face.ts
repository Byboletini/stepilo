const router = 'https://router.huggingface.co/hf-inference/models';
const embeddingModel = 'BAAI/bge-m3';
const rankingModel = 'Qwen/Qwen3-Reranker-0.6B';

type Check = {model: string; status: 'passed' | 'unexpected_result' | 'error'; httpStatus?: number; failure?: 'invalid_json' | 'timeout' | 'connection'};
export type HuggingFacePilot = {configured: false} | {configured: true; embeddings: Check; ranking: Check};

class ProviderResponseError extends Error {
  constructor(readonly status: number) {
    super('Hugging Face request failed');
  }
}

async function infer(token: string, path: string, inputs: unknown): Promise<unknown> {
  const response = await fetch(`${router}/${path}`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({inputs}),
    redirect: 'manual',
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new ProviderResponseError(response.status);
  return response.json();
}

function isVector(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === 1024 && value.every(Number.isFinite);
}

function cosine(a: number[], b: number[]) {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] ** 2;
    normB += b[i] ** 2;
  }
  return dot / Math.sqrt(normA * normB);
}

function isRankingItem(value: unknown): value is {index: number; score: number} {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.index === 'number' && Number.isInteger(item.index) &&
    typeof item.score === 'number' && Number.isFinite(item.score);
}

async function check(model: string, test: () => Promise<boolean>): Promise<Check> {
  try {
    return {model, status: await test() ? 'passed' : 'unexpected_result'};
  } catch (error) {
    if (error instanceof ProviderResponseError) {
      return {model, status: 'error', httpStatus: error.status};
    }
    const failure = error instanceof SyntaxError ? 'invalid_json'
      : error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'connection';
    // Log only the failure category and static model ID. Never log provider payloads or credentials.
    console.warn('Hugging Face pilot failure', model, failure);
    return {model, status: 'error', failure};
  }
}

async function similarities(token: string, query: string, texts: string[]) {
  const vectors = await infer(token, `${embeddingModel}/pipeline/feature-extraction`, [query, ...texts]);
  if (!Array.isArray(vectors) || vectors.length !== texts.length + 1 || !vectors.every(isVector)) return null;
  const [queryVector, ...documents] = vectors;
  const scores = documents.map(vector => cosine(queryVector, vector));
  return scores.every(Number.isFinite) ? scores : null;
}

async function rerank(token: string, query: string, texts: string[]) {
  const results = await infer(token, rankingModel, {query, texts});
  if (!Array.isArray(results) || results.length !== texts.length || !results.every(isRankingItem)) return null;
  if (results.some(item => item.index < 0 || item.index >= texts.length) ||
    new Set(results.map(item => item.index)).size !== texts.length) return null;
  return results.sort((a, b) => b.score - a.score || a.index - b.index).map(item => item.index);
}

// The connectivity test accepts no CV, profile or query input.
export async function runHuggingFacePilot(token: string | undefined): Promise<HuggingFacePilot> {
  if (!token?.trim()) return {configured: false};

  const query = 'Jeg søker en stilling innen finansiell analyse med budsjettering og rapportering.';
  const texts = [
    'Electrician to install and maintain high-voltage equipment.',
    'Financial analyst responsible for budgeting, variance analysis and monthly reporting.',
  ];

  const [embeddings, ranking] = await Promise.all([
    check(embeddingModel, async () => {
      const scores = await similarities(token, query, texts);
      return !!scores && scores[1] > scores[0];
    }),
    check(rankingModel, async () => (await rerank(token, query, texts))?.[0] === 1),
  ]);

  return {configured: true, embeddings, ranking};
}

export function publicJobModelText(text: string) {
  return text.replace(/https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\d ().-]{6,}\d)/gi, ' ')
    .replace(/\s+/g, ' ').slice(0, 1000).trim();
}

export const benchmarkDocumentLimit = 24;
const rerankLimit = 8;

export async function rankPublicJobSample(token: string, query: string, texts: string[]) {
  if (!texts.length || texts.length > benchmarkDocumentLimit) throw new RangeError('Invalid benchmark size');
  const started = Date.now();
  let calls = 1;
  let inputCharacters = query.length + texts.reduce((total, text) => total + text.length, 0);
  let shortlist: number[] = [];
  let similaritiesByIndex: number[] = [];
  let ranked: number[] = [];
  const embeddings = await check(embeddingModel, async () => {
    const scores = await similarities(token, query, texts);
    if (!scores) return false;
    similaritiesByIndex = scores;
    shortlist = scores.map((_, index) => index)
      .sort((a, b) => scores[b] - scores[a] || a - b)
      .slice(0, rerankLimit);
    return true;
  });
  const ranking = embeddings.status === 'passed' ? await check(rankingModel, async () => {
    const candidates = shortlist.map(index => texts[index]);
    calls++;
    inputCharacters += query.length + candidates.reduce((total, text) => total + text.length, 0);
    const order = await rerank(token, query, candidates);
    if (!order) return false;
    ranked = order.map(index => shortlist[index]);
    return true;
  }) : null;

  return {ranked, shortlist, similarities: similaritiesByIndex, embeddings, ranking, calls, inputCharacters, durationMs: Date.now() - started};
}
