// Local test harness: proxies www.emanuel.co.il on http://localhost:4399 and injects dist/foryou.js at the top of
// every HTML page, so the demo can be tried without installing the extension. Cookies pass through (cart works).
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import zlib from 'node:zlib';

const PORT = +process.env.PORT || 4399;
const ORIGIN = 'www.emanuel.co.il';
const HERE = new URL('.', import.meta.url).pathname;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';

http.createServer((req, res) => {
  if (req.url.startsWith('/__emfy.js')) {
    res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(HERE + 'dist/foryou.js'));
  }
  const headers = { ...req.headers, host: ORIGIN, 'user-agent': UA, 'accept-encoding': 'gzip' };
  delete headers.origin; delete headers.referer;
  const up = https.request({ host: ORIGIN, path: req.url, method: req.method, headers }, r => {
    const h = { ...r.headers };
    delete h['content-security-policy']; delete h['strict-transport-security']; delete h['content-length'];
    if (h.location) h.location = h.location.replace(/^https:\/\/(www\.)?emanuel\.co\.il/, '');
    if (h['set-cookie']) h['set-cookie'] = h['set-cookie'].map(c => c.replace(/;\s*domain=[^;]*/i, '').replace(/;\s*secure/i, '').replace(/;\s*samesite=none/i, ''));
    const html = /text\/html/.test(h['content-type'] || '');
    let body = r;
    if (r.headers['content-encoding'] === 'gzip') { body = r.pipe(zlib.createGunzip({ finishFlush: zlib.constants.Z_SYNC_FLUSH })); body.on('error', () => { try { res.end(); } catch {} }); delete h['content-encoding']; }
    if (!html) { res.writeHead(r.statusCode, h); return body.pipe(res); }
    const chunks = [];
    body.on('data', c => chunks.push(c)).on('end', () => {
      let s = Buffer.concat(chunks).toString('utf8');
      s = s.replace(/https:\/\/(www\.)?emanuel\.co\.il\//g, '/').replace(/https:\\\/\\\/(www\.)?emanuel\.co\.il\\\//g, '\\/').replace(/<head([^>]*)>/i, '<head$1><script src="/__emfy.js"></script>');
      res.writeHead(r.statusCode, h); res.end(s);
    });
  });
  up.on('error', e => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(PORT, () => console.log('emanuel harness http://localhost:' + PORT));
