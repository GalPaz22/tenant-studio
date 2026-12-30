// Mano Vino's practice talks. /r/<LINK_TOKEN>/ is for the store's staff, /admin/<ADMIN_TOKEN>/ is ours. A talk has
// three parts: sale (the page is a customer), why (the sommelier asks about the sale), rules (what it learned, which
// the seller corrects). Sound is kept in KV, the rest in D1; Workers AI writes the transcripts and the other side.
import { SCENES, MIN_SALE, MAX_SALE, WHY, MAX_FIXES, customerPrompt, whyPrompt, rulesPrompt, fixRules, agrees, script } from './scenes.mjs';
import page from './page.html';
import admin from './admin.html';

const MAX_BYTES = 12 * 1024 * 1024, MAX_TALKS = 500;
const MODEL = '@cf/google/gemma-4-26b-a4b-it', SPARE = '@cf/meta/llama-4-scout-17b-16e-instruct';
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
const now = () => new Date().toISOString();
const sceneOf = talk => SCENES.find(s => s.id === talk.scene);

const turnsOf = async (env, talk) => (await env.DB.prepare('SELECT * FROM turns WHERE talk = ? ORDER BY n').bind(talk).all()).results;
const view = (talk, turns) => ({ id: talk.id, scene: talk.scene, name: talk.name, part: talk.part, at: talk.created_at,
  turns: turns.map(t => ({ id: t.id, part: t.part, who: t.who, text: t.text, seconds: t.seconds, sound: !!t.mime })) });
const full = async (env, id) => view(await env.DB.prepare('SELECT * FROM talks WHERE id = ?').bind(id).first(), await turnsOf(env, id));
// n is unique in a talk: when two requests race, the second line is dropped and both read the same talk back.
const add = (env, talk, n, part, who, text, more = {}) => env.DB.prepare('INSERT OR IGNORE INTO turns (id,talk,n,part,who,text,mime,seconds,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
  .bind(more.id || crypto.randomUUID(), talk, n, part, who, text, more.mime || null, more.seconds || null, now()).run();
const setPart = (env, talk, part) => env.DB.prepare('UPDATE talks SET part = ? WHERE id = ?').bind(part, talk).run();

async function say(env, system, user, temperature) {
  for (const model of [MODEL, SPARE]) {
    try {
      const run = env.AI.run(model, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 700, temperature,
        ...(model === MODEL && { chat_template_kwargs: { enable_thinking: false } }) });
      const out = await Promise.race([run, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 14000))]);
      const text = String(out?.response ?? out?.choices?.[0]?.message?.content ?? '').replace(/\*+/g, '').trim();
      if (/[א-ת]/.test(text)) return text;
      console.error('say', model, 'no Hebrew');
    } catch (error) { console.error('say', model, error?.message); }
  }
  throw new Error('no reply');
}
const line = text => text.replace(/^(?:הלקוחה|הלקוח|לקוחה|לקוח|הסומלייה)\s*:\s*/, '').trim();

async function hear(env, bytes) {
  const out = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: Buffer.from(bytes).toString('base64'), language: 'he', vad_filter: true,
    initial_prompt: 'מוכר בחנות היין מנו וינו מדבר עם לקוח על בורדו, רוקט קאז, לינץ׳ באז׳, פלם, קסטל, שרדונה, קברנה סובניון, פרימיטיבו, ריוחה.' });
  return String(out?.text || '').trim();
}

// The seller's line. The sound is saved only once it has words, and the page keeps its copy until this answers.
async function speak(request, env, talk) {
  const id = request.headers.get('x-id') || '';
  if (!ID.test(id)) return json({ error: 'bad request' }, 400);
  const turns = await turnsOf(env, talk.id), last = turns.at(-1);
  if (turns.some(t => t.id === id)) return json(view(talk, turns));
  if (talk.part === 'done' || last?.who === 'staff') return json({ error: 'not your turn', talk: view(talk, turns) }, 409);
  const type = (request.headers.get('content-type') || '').toLowerCase();
  if (type.startsWith('text/plain')) {
    const text = (await request.text()).trim().slice(0, 4000);
    if (!text) return json({ error: 'empty' }, 400);
    await add(env, talk.id, last.n + 1, talk.part, 'staff', text, { id });
    return json(await full(env, talk.id));
  }
  const mime = /^(audio\/[\w.+-]+|video\/(?:mp4|webm))/.exec(type)?.[1];
  if (!mime) return json({ error: 'not sound' }, 415);
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return json({ error: 'too large' }, 413);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX_BYTES) return json({ error: 'size' }, 413);
  const text = await hear(env, bytes);
  if (!/[\p{L}\p{N}]/u.test(text)) return json({ error: 'silent' }, 422);
  await env.SOUND.put(id, bytes);
  const seconds = Math.min(Math.max(Math.round(Number(request.headers.get('x-seconds')) || 0), 0), 3600);
  await add(env, talk.id, last.n + 1, talk.part, 'staff', text, { id, mime, seconds });
  return json(await full(env, talk.id));
}

// The other side's line. Safe to ask again: it answers only when an answer is missing.
async function reply(env, talk) {
  const scene = sceneOf(talk);
  let turns = await turnsOf(env, talk.id), part = talk.part;
  const n = () => turns.at(-1).n + 1, said = p => turns.filter(t => t.part === p && t.who === 'staff').length;
  const told = () => `השיחה עד עכשיו:\n${script(scene, turns)}`;
  if (part === 'sale' && turns.at(-1).who === 'staff') {
    const count = said('sale'), out = line(await say(env, customerPrompt(scene, count), `${told()}\n\nענה עכשיו בתור ה${scene.customer}.`, 0.7));
    const ends = count >= MAX_SALE || (count >= MIN_SALE && /\[?סוף\]/.test(out));
    await add(env, talk.id, n(), 'sale', 'customer', out.replace(/\[?סוף\]?\s*$/, '').replace(/\[סוף\]/g, '').trim() || 'טוב, תודה.');
    if (ends) await setPart(env, talk.id, part = 'why');
    turns = await turnsOf(env, talk.id);
  }
  if (part === 'why' && turns.at(-1).who !== 'sommelier') {
    const asked = said('why');
    if (asked < WHY) await add(env, talk.id, n(), 'why', 'sommelier', line(await say(env, whyPrompt(scene, asked), `${told()}\n\nשאל את השאלה שלך.`, 0.5)));
    else { part = 'rules'; }
  }
  if (part === 'rules' && said('rules') && turns.at(-1).who === 'staff' && agrees(turns.at(-1).text)) await setPart(env, talk.id, 'done');
  else if (part === 'rules' && turns.at(-1).who === 'staff') {
    const rules = (await say(env, rulesPrompt(scene), said('rules') ? fixRules(told(), turns) : `${told()}\n\nכתוב את הכללים.`, 0.3)).split('\n').map(l => l.replace(/^\s*(?:[-•–]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 6);
    await add(env, talk.id, n(), 'rules', 'rules', rules.join('\n'));
    await setPart(env, talk.id, said('rules') >= MAX_FIXES ? 'done' : 'rules');
  }
  return json(await full(env, talk.id));
}

async function sound(env, id, device) {
  const row = await env.DB.prepare('SELECT turns.mime, talks.device FROM turns JOIN talks ON talks.id = turns.talk WHERE turns.id = ?').bind(id).first();
  if (!row?.mime || (device !== null && row.device !== device)) return json({ error: 'not found' }, 404);
  const bytes = await env.SOUND.get(id, 'arrayBuffer');
  return bytes ? new Response(bytes, { headers: { ...HEADERS, 'content-type': row.mime } }) : json({ error: 'not found' }, 404);
}

async function remove(env, id) {
  for (const t of await turnsOf(env, id)) if (t.mime) await env.SOUND.delete(t.id);
  await env.DB.batch([env.DB.prepare('DELETE FROM turns WHERE talk = ?').bind(id), env.DB.prepare('DELETE FROM talks WHERE id = ?').bind(id)]);
  return json({ ok: true });
}

async function list(env, device) {
  const talks = (await (device === null ? env.DB.prepare('SELECT * FROM talks ORDER BY created_at DESC') : env.DB.prepare('SELECT * FROM talks WHERE device = ? ORDER BY created_at').bind(device)).all()).results;
  const turns = (await (device === null ? env.DB.prepare('SELECT * FROM turns ORDER BY n') : env.DB.prepare('SELECT turns.* FROM turns JOIN talks ON talks.id = turns.talk WHERE talks.device = ? ORDER BY n').bind(device)).all()).results;
  return talks.map(t => view(t, turns.filter(x => x.talk === t.id)));
}

function markdown(talks) {
  const out = ['# מנו וינו: מה הסומלייה למד מהצוות', ''];
  for (const scene of SCENES) {
    const own = talks.filter(t => t.scene === scene.id && t.turns.some(x => x.who === 'staff'));
    if (!own.length) continue;
    out.push(`## ${scene.title}`, '');
    for (const t of own) {
      const rules = t.turns.findLast(x => x.who === 'rules');
      out.push(`### ${t.name || 'ללא שם'}, ${t.at.slice(0, 10)}${t.part === 'done' ? ' (הכללים אושרו)' : ''}`, '');
      if (rules) out.push(...rules.text.split('\n').map(r => `- ${r}`), '');
      for (const x of t.turns) if (x.who !== 'rules') out.push(`**${x.who === 'staff' ? 'המוכר' : x.who === 'customer' ? scene.customer : 'הסומלייה'}:** ${x.text}`, '');
    }
  }
  return out.join('\n');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), method = request.method;
    const [, area, token, ...rest] = url.pathname.split('/');
    const path = rest.join('/');
    const staff = area === 'r' && same(token, env.LINK_TOKEN), ours = area === 'admin' && same(token, env.ADMIN_TOKEN);
    if (!staff && !ours) return new Response('הקישור לא נמצא', { status: 404, headers: { ...HEADERS, 'content-type': 'text/plain; charset=utf-8' } });
    if (!url.pathname.endsWith('/') && !path) return Response.redirect(`${url.origin}/${area}/${token}/`, 302);
    try {
      if (method === 'GET' && !path) return html(staff ? page : admin, SCENES.map(({ id, title, customer, opening }) => ({ id, title, customer, opening })));
      const device = staff ? header(request, 'x-device', 64) : null;
      if (staff && !device) return json({ error: 'bad request' }, 400);
      const [, kind, id, act] = /^api\/(talks|sound)(?:\/([0-9a-f-]{36})(?:\/(turns|reply|done))?)?$/.exec(path) || [];
      if (method === 'GET' && kind === 'sound' && id) return await sound(env, id, device);
      if (method === 'GET' && kind === 'talks' && !id) return json(await list(env, device));
      if (ours && method === 'GET' && path === 'talks.md') return new Response(markdown(await list(env, null)), { headers: { ...HEADERS, 'content-type': 'text/markdown; charset=utf-8' } });
      if (staff && method === 'POST' && kind === 'talks' && !id) {
        const { id: talk, scene: key, name } = await request.json(), scene = SCENES.find(s => s.id === key);
        if (!ID.test(talk || '') || !scene) return json({ error: 'bad request' }, 400);
        if (!await env.DB.prepare('SELECT id FROM talks WHERE id = ?').bind(talk).first()) {
          if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM talks').first()).n >= MAX_TALKS) return json({ error: 'full' }, 507);
          await env.DB.prepare('INSERT INTO talks (id,scene,name,device,created_at) VALUES (?,?,?,?,?)').bind(talk, key, String(name || '').trim().slice(0, 60), device, now()).run();
          await add(env, talk, 1, 'sale', 'customer', scene.opening);
        }
        return json(await full(env, talk));
      }
      if (kind === 'talks' && id) {
        const talk = await env.DB.prepare('SELECT * FROM talks WHERE id = ?').bind(id).first();
        if (!talk || (staff && talk.device !== device)) return json({ error: 'not found' }, 404);
        if (method === 'DELETE' && !act) return await remove(env, id);
        if (staff && method === 'POST' && act === 'turns') return await speak(request, env, talk);
        if (staff && method === 'POST' && act === 'reply') return await reply(env, talk);
        if (staff && method === 'POST' && act === 'done') { if (talk.part === 'rules') await setPart(env, id, 'done'); return json(await full(env, id)); }
      }
      return json({ error: 'not found' }, 404);
    } catch (error) {
      console.error(method, path, error?.stack || error);
      return json({ error: 'server' }, 503);
    }
  },
};
