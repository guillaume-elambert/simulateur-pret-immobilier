// Control server for the CORS wildcard test: answers like sqld (allow-headers: *) and logs every request.
// mode "wild"  -> access-control-allow-headers: *
// mode "list"  -> access-control-allow-headers: authorization, content-type
import { createServer } from 'node:http';
const mode = process.argv[2] ?? 'wild';
const port = Number(process.argv[3] ?? 8099);
createServer((req, res) => {
  console.log(new Date().toISOString(), req.method, req.url, 'origin=' + req.headers.origin, 'acrh=' + (req.headers['access-control-request-headers'] ?? '-'), 'auth=' + (req.headers.authorization ? 'yes' : 'no'));
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', '*');
  res.setHeader('access-control-allow-headers', mode === 'wild' ? '*' : 'authorization, content-type');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ ok: true, mode }));
}).listen(port, '127.0.0.1', () => console.log('control server', mode, 'on', port));
