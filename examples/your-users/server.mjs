// Your own users in the BIMy editor, with no BIMy login.
//
//   BIMY_TOKEN=bky_… node examples/your-users/server.mjs [project id]
//
// then open http://localhost:8080. A page on localhost needs no entry in the
// list of sites. Needs Node 22 or later, and nothing installed.
import { createServer } from 'node:http';

const TOKEN = process.env.BIMY_TOKEN;
const BIMY = process.env.BIMY_ORIGIN || 'https://bimy.app';
const project = /^[\w-]+$/.test(process.argv[2] || '') ? process.argv[2] : '';
if (!TOKEN) {
  console.error('Set BIMY_TOKEN to an API token from BIMy, Settings → API tokens.');
  process.exit(1);
}

// Stands in for YOUR login. In a real app: read your session, and refuse here
// when there is none.
const whoIsAsking = (_request) => ({ id: 'customer-42', name: 'Ada Example' });

const page = `<!doctype html>
<meta charset="utf-8">
<title>My product</title>
<style>body { margin: 0; font: 16px system-ui } bimy-editor { height: 100vh }</style>
<script type="module" src="${BIMY}/sdk.js"></script>
<bimy-editor origin="${BIMY}" session-url="/bimy-session"${project ? ` project="${project}"` : ''}></bimy-editor>`;

createServer(async (request, response) => {
  if (request.url === '/') {
    response.writeHead(200, { 'content-type': 'text/html' }).end(page);
    return;
  }
  if (request.url === '/bimy-session' && request.method === 'POST') {
    const user = whoIsAsking(request);
    try {
      const answer = await fetch(`${BIMY}/api/embed/sessions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ userId: user.id, name: user.name }),
      });
      response.writeHead(answer.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(await answer.text());
    } catch (e) {
      response.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: String(e?.message || e) }));
    }
    return;
  }
  response.writeHead(404).end();
}).listen(8080, () => console.log('http://localhost:8080'));
