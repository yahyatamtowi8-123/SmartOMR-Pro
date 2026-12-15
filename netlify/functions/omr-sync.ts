import type { Context } from '@netlify/functions';
import { handleOmrSyncHttpRequest } from './_lib/omrSyncService.ts';

export default async function handler(req: Request, _context: Context): Promise<Response> {
  const bodyText =
    req.method !== 'GET' && req.method !== 'HEAD' ? await req.text() : undefined;

  const result = await handleOmrSyncHttpRequest({
    method: req.method,
    url: req.url,
    authorizationHeader: req.headers.get('authorization'),
    bodyText,
  });

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}
