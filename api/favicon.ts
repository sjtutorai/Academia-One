import type { IncomingMessage, ServerResponse } from 'node:http';
import { getSjFaviconPayload } from '../server/favicon.js';

type VercelReq = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
};

export default async function handler(req: VercelReq, res: ServerResponse) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: { status: 'METHOD_NOT_ALLOWED', message: 'Only GET/HEAD supported.' } }));
    return;
  }

  try {
    const rawUrl = req.url || '';
    const formatQuery = Array.isArray(req.query?.format) ? req.query?.format[0] : req.query?.format;
    const isIco =
      formatQuery === 'ico' ||
      /\.ico(\?|$)/i.test(rawUrl) ||
      /[?&]format=ico(&|$)/i.test(rawUrl);

    const payload = await getSjFaviconPayload(isIco ? 'ico' : 'png');

    res.statusCode = 200;
    res.setHeader('Content-Type', payload.contentType);
    res.setHeader('Content-Length', String(payload.body.length));
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, must-revalidate');
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(payload.body);
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Unable to load SJ Academia One logo.');
  }
}
