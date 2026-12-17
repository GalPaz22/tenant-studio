// Local receiver for the in-browser catalog crawl. The crawl page parks its result in window.name and navigates
// to /recv, which posts it back here as raw.json.
import http from 'node:http'; import fs from 'node:fs';
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/recv') { res.setHeader('Content-Type', 'text/html'); return res.end('<pre id=o>reading…</pre><script>fetch("/save",{method:"POST",body:window.name}).then(r=>r.text()).then(t=>{o.textContent=t;window.name=""})</script>'); }
  if (u.pathname === '/save') { let b = ''; req.on('data', d => b += d); req.on('end', () => { try { const a = JSON.parse(b); fs.writeFileSync(new URL('./raw.json', import.meta.url), JSON.stringify(a)); res.end('saved ' + a.length); } catch (e) { res.end('bad ' + e.message + ' len=' + b.length); } }); return; }
  res.end('ok');
}).listen(4397, () => console.log('receiver :4397'));
