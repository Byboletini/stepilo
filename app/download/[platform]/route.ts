import {desktopRelease} from '@/lib/app-releases';

export async function GET(_request: Request, {params}: {params: Promise<{platform: string}>}) {
  const release = desktopRelease((await params).platform);
  const object = release && await release.bucket.get(release.key);
  if (!release || !object?.size) return new Response('Download unavailable', {status: 404, headers: {'Cache-Control': 'no-store'}});

  return new Response(object.body, {headers: {
    'Content-Type': release.type,
    'Content-Disposition': `attachment; filename="${release.file}"`,
    'Content-Length': String(object.size),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }});
}
