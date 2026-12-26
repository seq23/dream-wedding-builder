// The sharing server for the two-simulator walk (walk.ts): the REAL lib/plan-share.ts over a real SQLite
// database with every migration applied, on this machine only. The purchase provider is the tests' stand-in.
// TEST data only; it never talks to the live site. It logs method, path and status, never a key or a plan.
import { createServer } from 'node:http';
import { shareServer } from '../../test/shareServer';

export const PORT = 8787;

const s = shareServer();
s.dated();
let last = Date.now();

createServer(async (req, res) => {
  const now = Date.now();
  s.later(now - last);
  last = now;
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);

  if (url.pathname === '/__test/outage') {
    s.outage(url.searchParams.get('on') === '1');
    res.writeHead(200).end('ok');
    return;
  }
  if (url.pathname === '/__test/rows') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(s.rows().map(row => ({ revision: row.revision }))));
    return;
  }

  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (name !== 'host' && name !== 'connection' && typeof value === 'string') headers.set(name, value);
    }
    const body = chunks.length ? Buffer.concat(chunks).toString('utf8') : undefined;
    const answer = url.pathname.startsWith('/api/plan-share')
      ? await s.transport(url.href, { method: req.method, headers, body })
      : Response.json({}, { status: 404 });
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    res.end(Buffer.from(await answer.arrayBuffer()));
    console.log(`${req.method} ${url.pathname} ${answer.status}`);
  } catch (error) {
    console.log(`${req.method} ${url.pathname} 500 ${error instanceof Error ? error.name : 'error'}`);
    res.writeHead(500).end('{}');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`two-phones server on http://127.0.0.1:${PORT}`));
