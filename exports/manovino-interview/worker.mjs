// Mano Vino's recording page. /r/<LINK_TOKEN>/ is for the store's staff, /admin/<ADMIN_TOKEN>/ is ours. Sound is kept
// in KV, everything else in D1, and Whisper writes a transcript after each upload. Both tokens are Worker secrets.
import { SECTIONS, QUESTIONS, RETIRED } from './questions.mjs';
import page from './page.html';
import admin from './admin.html';

const MAX_BYTES = 24 * 1024 * 1024; // a KV value holds 25 MB
const MAX_ANSWERS = 1000;
const HEADERS = { 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
const json = (value, status = 200) => Response.json(value, { status, headers: HEADERS });
const html = (source, data) => new Response(source.replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\\u003c')),
  { headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8' } });
const same = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const header = (request, name, max) => {
  try { return decodeURIComponent(request.headers.get(name) || '').trim().slice(0, max); } catch { return ''; }
};
const ID = /^[0-9a-f-]{36}$/;

async function transcribe(env, id) {
  try {
    const sound = await env.SOUND.get(id, 'arrayBuffer');
    if (!sound) throw new Error('sound not found');
    const out = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
      audio: Buffer.from(sound).toString('base64'), language: 'he', vad_filter: true,
      initial_prompt: 'שיחה על מכירת יין בחנות מנו וינו: בורדו, רוקט קאז, לינץ׳ באז׳, שרדונה, קברנה סובניון, פרימיטיבו, סנסר, שאבלי, ריוחה.',
    });
    const text = String(out?.text || '').trim();
    await env.DB.prepare('UPDATE answers SET transcript = ?, transcript_error = ? WHERE id = ?').bind(text, text ? null : 'empty', id).run();
  } catch (error) {
    console.error('transcribe', id, error?.message);
    await env.DB.prepare('UPDATE answers SET transcript_error = ? WHERE id = ?').bind(String(error?.message || error).slice(0, 300), id).run();
  }
}

// iPhones only play sound that is served in ranges.
async function sound(request, env, id, download) {
  const row = await env.DB.prepare('SELECT mime, q FROM answers WHERE id = ? AND kind = ?').bind(id, 'audio').first();
  const bytes = row && await env.SOUND.get(id, 'arrayBuffer');
  if (!bytes) return json({ error: 'not found' }, 404);
  const headers = { ...HEADERS, 'content-type': row.mime, 'accept-ranges': 'bytes' };
  if (download) headers['content-disposition'] = `attachment; filename="${row.q}-${id.slice(0, 8)}.${/webm/.test(row.mime) ? 'webm' : /ogg/.test(row.mime) ? 'ogg' : /mpeg/.test(row.mime) ? 'mp3' : 'm4a'}"`;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range || (!range[1] && !range[2])) return new Response(bytes, { headers });
  const size = bytes.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(size - Number(range[2]), 0);
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}` } });
}

async function save(request, env, ctx) {
  const id = request.headers.get('x-id') || '', q = request.headers.get('x-question') || '', device = header(request, 'x-device', 64);
  if (!ID.test(id) || !device || ![...QUESTIONS, ...RETIRED.questions].some(x => x.id === q)) return json({ error: 'bad request' }, 400);
  // A phone that lost the reply sends the same answer again: it is already here.
  if (await env.DB.prepare('SELECT id FROM answers WHERE id = ?').bind(id).first()) return json({ id });
  if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM answers').first()).n >= MAX_ANSWERS) return json({ error: 'full' }, 507);
  const name = header(request, 'x-name', 60), title = header(request, 'x-title', 120), at = new Date().toISOString();
  const mime = (request.headers.get('content-type') || '').toLowerCase();
  if (mime.startsWith('text/plain')) {
    const body = (await request.text()).trim().slice(0, 8000);
    if (!body) return json({ error: 'empty' }, 400);
    await env.DB.prepare('INSERT INTO answers (id,q,kind,name,title,body,device,created_at) VALUES (?,?,?,?,?,?,?,?)').bind(id, q, 'text', name, title, body, device, at).run();
    return json({ id });
  }
  const type = /^(audio\/[\w.+-]+|video\/(?:mp4|webm|quicktime))/.exec(mime)?.[1];
  if (!type) return json({ error: 'not sound' }, 415);
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return json({ error: 'too large' }, 413);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength) return json({ error: 'empty' }, 400);
  if (bytes.byteLength > MAX_BYTES) return json({ error: 'too large' }, 413);
  await env.SOUND.put(id, bytes);
  const seconds = Math.min(Math.max(Math.round(Number(request.headers.get('x-seconds')) || 0), 0), 7200);
  await env.DB.prepare('INSERT INTO answers (id,q,kind,name,title,mime,seconds,bytes,device,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(id, q, 'audio', name, title, type, seconds, bytes.byteLength, device, at).run();
  ctx.waitUntil(transcribe(env, id));
  return json({ id });
}

async function remove(env, id, device) {
  const row = await env.DB.prepare('SELECT device FROM answers WHERE id = ?').bind(id).first();
  if (!row) return json({ ok: true });
  if (device !== null && row.device !== device) return json({ error: 'not yours' }, 403);
  await env.SOUND.delete(id);
  await env.DB.prepare('DELETE FROM answers WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

const rows = async env => (await env.DB.prepare('SELECT * FROM answers ORDER BY created_at').all()).results;

function markdown(list) {
  const out = ['# מנו וינו: תשובות הצוות לסומלייה', ''];
  for (const s of [...SECTIONS, RETIRED]) for (const q of s.questions) {
    const own = list.filter(a => a.q === q.id);
    if (!own.length) continue;
    out.push(`## ${s.title}: ${q.q}`, '');
    for (const a of own) out.push(`**${[a.name || 'ללא שם', a.title, a.created_at.slice(0, 10), a.kind === 'text' ? 'נכתב' : 'תמלול אוטומטי'].filter(Boolean).join(' · ')}**`, '', a.body || a.transcript || '(אין תמלול)', '');
  }
  return out.join('\n');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), method = request.method;
    const [, area, token, ...rest] = url.pathname.split('/');
    const path = rest.join('/');
    const staff = area === 'r' && same(token, env.LINK_TOKEN), ours = area === 'admin' && same(token, env.ADMIN_TOKEN);
    if (!staff && !ours) return new Response('הקישור לא נמצא', { status: 404, headers: { ...HEADERS, 'content-type': 'text/plain; charset=utf-8' } });
    if (!url.pathname.endsWith('/') && !path) return Response.redirect(`${url.origin}/${area}/${token}/`, 302);
    try {
      if (method === 'GET' && !path) return staff ? html(page, SECTIONS) : html(admin, [...SECTIONS, RETIRED]);
      const audio = /^api\/sound\/([0-9a-f-]{36})$/.exec(path)?.[1];
      if (method === 'GET' && audio) return await sound(request, env, audio, ours && url.searchParams.has('download'));
      const one = /^api\/answers\/([0-9a-f-]{36})$/.exec(path)?.[1];
      if (method === 'DELETE' && one) return await remove(env, one, staff ? header(request, 'x-device', 64) : null);
      if (staff) {
        if (method === 'GET' && path === 'api/answers') {
          const device = header(request, 'x-device', 64);
          return json((await rows(env)).map(a => ({ id: a.id, q: a.q, kind: a.kind, name: a.name, title: a.title, seconds: a.seconds, body: a.body, at: a.created_at, mine: a.device === device })));
        }
        if (method === 'POST' && path === 'api/answers') return await save(request, env, ctx);
      } else {
        if (method === 'GET' && path === 'api/answers') return json((await rows(env)).map(({ device, ...a }) => a));
        if (method === 'GET' && path === 'answers.md') return new Response(markdown(await rows(env)), { headers: { ...HEADERS, 'content-type': 'text/markdown; charset=utf-8' } });
        const again = /^api\/transcribe\/([0-9a-f-]{36})$/.exec(path)?.[1];
        if (method === 'POST' && again) { await transcribe(env, again); return json({ ok: true }); }
      }
      return json({ error: 'not found' }, 404);
    } catch (error) {
      console.error(method, path, error?.stack || error);
      return json({ error: 'server' }, 500);
    }
  },
};
