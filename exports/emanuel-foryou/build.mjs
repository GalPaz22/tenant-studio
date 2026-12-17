// Builds the demo: catalog.json (fresh, from crawl-list.mjs) + attributes -> src/foryou.js -> dist/foryou.js and
// the demo Chrome extension. Falls back to the old raw.json (22.11) when catalog.json is missing.
import fs from 'node:fs';
const HERE = new URL('.', import.meta.url).pathname;
const src = fs.existsSync(HERE + 'catalog.json') ? 'catalog.json' : 'raw.json';
const all = JSON.parse(fs.readFileSync(HERE + src, 'utf8')).filter(p => p.id && p.u && p.t);

// ---- attributes: colour, material, cut, style ----------------------------------------------------------------
// Emanuel's names are Hebrew and descriptive ("מגפוני זמש עם בטנה פרוותית", "מכנסי ג'ינס בגזרת בלון"), so material,
// cut and style come from the name; the colour comes from the store's own variant ("צבע: קאמל").
const he = w => new RegExp('(?<![\\u05d0-\\u05ea])(?:[מבוהל]|מה|וב|ומ)?' + w + '(?![\\u05d0-\\u05ea])');
const MATERIAL = {
  leather: [he('עור'), /\bleather\b/i], suede: [he('זמש'), /\bsuede\b/i], wool: [he('צמר'), /\bwool\b/i],
  cashmere: [he('קשמיר'), /\bcashmere\b/i], silk: [he('משי'), /\bsilk\b/i], linen: [he('פשתן'), /\blinen\b/i],
  cotton: [he('כותנה'), /\bcotton\b/i], denim: [he('ג.?ינס'), he('ג.?ינסים'), he('דנים'), /\bdenim\b/i],
  knit: [he('סריג'), he('סרוג'), he('סרוגה'), he('ריב')], satin: [he('סאטן'), /\bsatin\b/i], velvet: [he('קטיפה')],
  lace: [he('תחרה'), /\blace\b/i], shearling: [he('פרווה'), he('פרוותי'), he('פרוותית'), he('שירלינג'), /\bfur\b/i],
  corduroy: [he('קורדרוי')], tweed: [he('טוויד'), he('בוקלה')], sequin: [he('פאייטים')], nylon: [he('ניילון')],
  mesh: [he('רשת'), /\bnet\b|\bmesh\b/i], patent: [he('לק')], crochet: [he('קרושה')],
};
const FIT = {
  slim: [he('סלים'), /\bslim\b/i, he('צרה'), he('צמודה'), he('צמוד')], skinny: [he('סקיני')],
  relaxed: [he('רפויה'), he('רלקסד'), he('ריבלקס')], oversized: [he('אוברסייז'), /\boversized?\b/i],
  straight: [he('ישרה'), he('ישר'), /\bstraight\b/i], wide: [he('רחבה'), he('רחב'), /\bwide\b/i],
  cropped: [he('קרופ'), /\bcrop(ped)?\b/i], flare: [he('מתרחב'), he('מתרחבת'), /\bflared?\b/i],
  balloon: [he('בלון')], tailored: [he('מחויט'), he('מחויטת'), he('מחויטים')],
  highwaist: [/מותן גבוה|גזרה גבוהה/], mini: [he('מיני'), /\bmini\b/i], midi: [he('מידי'), /\bmidi\b/i],
  maxi: [he('מקסי'), /\bmaxi\b/i],
};
const STYLE = {
  evening: [he('ערב'), he('סטרפלס'), he('מחשוף')], sport: [he('טרנינג'), he('ספורט'), he('סניקרס')],
  basic: [he('בייסיק')], classic: [he('קלאסי'), he('קלאסית'), he('בלייזר'), he('מכופתרת')],
  boho: [he('בוהו'), he('קרושה'), he('פרינג')], logo: [he('לוגו'), /\bgraphic\b/i],
};
// Hebrew colour names as the store writes them -> colour family
const COLOR = [
  ['metal', /רוז גולד/], ['multi', /צבעוני|מולטי|הדפס|פסים|משבצות|מנומר|נמר|פרחוני|זברה/], ['black', /שחור/], ['cream', /שמנת|קרם|אופוויט|אוף ?וו?ייט|שנהב|אקרו/],
  ['white', /לבן/], ['navy', /נייבי|כחול כהה|נייוי/], ['blue', /כחול|תכלת|ג.?י?נס|טורקיז|אינדיגו/],
  ['brown', /חום|אדמה|קאמל|קוניאק|שוקולד|מוקה|טבק|קפה|ברונזה/], ['beige', /בז|ניוד|חול|טאופ|סטון|אבן/],
  ['grey', /אפור|פחם|אנטרציט/], ['green', /ירוק|זית|חאקי|מנטה|מיליטרי/], ['burgundy', /בורדו|יין/],
  ['pink', /ורוד|פודרה|פוקסיה|רוז|סלמון|אפרסק/], ['red', /אדום/], ['purple', /סגול|לילך|לבנדר/],
  ['yellow', /צהוב|חרדל|לימון/], ['orange', /כתום|חלודה|טרקוטה/], ['metal', /זהב|כסף|מטאלי|רוז גולד|ברונזה/],
];
function hits(map, text) { return Object.keys(map).filter(k => [].concat(map[k]).some(r => r.test(text))); }
const unknownColour = {};
function attributes(p) {
  const name = p.t;
  const top = (p.k || [])[0] || '';
  const v = String(p.v || '');
  const c = v ? (COLOR.find(([, r]) => r.test(v)) || [''])[0] : '';
  if (v && !c) unknownColour[v] = (unknownColour[v] || 0) + 1;
  const clothes = top === '/clothes' || /^בגדים/.test(p.cat || '');
  return { c, m: hits(MATERIAL, name), f: clothes ? hits(FIT, name) : [], y: hits(STYLE, name) };
}

const cat = all.map(p => {
  const sub = String(p.cat || '').split('/').map(s => s.trim()).filter(Boolean)[1] || '';
  const a = attributes(p);
  const row = { id: p.id, sku: p.sku, t: p.t, u: p.u, i: p.i, b: p.b, p: p.p, r: p.r, o: p.o, s: p.s, k: sub ? [p.k[0], sub] : p.k };
  if (a.c) row.c = a.c;
  if (a.m.length) row.m = a.m;
  if (a.f.length) row.f = a.f;
  if (a.y.length) row.y = a.y;
  return row;
}).filter(p => !p.o && p.p > 0 && p.i);

const cov = k => cat.filter(p => p[k]).length;
console.log('source', src, 'products', cat.length, '| colour', cov('c'), 'material', cov('m'), 'cut', cov('f'), 'style', cov('y'));
const unk = Object.entries(unknownColour).sort((a, b) => b[1] - a[1]).slice(0, 25);
if (unk.length) console.log('unmapped colours', unk);

const js = fs.readFileSync(HERE + 'src/foryou.js', 'utf8').replace('__CATALOG__', () => JSON.stringify(cat));
fs.mkdirSync(HERE + 'dist', { recursive: true });
fs.writeFileSync(HERE + 'dist/foryou.js', js);
fs.mkdirSync(HERE + 'extension', { recursive: true });
fs.writeFileSync(HERE + 'extension/foryou.js', js);
fs.writeFileSync(HERE + 'extension/manifest.json', JSON.stringify({
  manifest_version: 3, name: 'Emanuel For You (demo)', version: '0.2.0',
  description: 'Demo: personal For you page for emanuel.co.il, learned from this browser only.',
  content_scripts: [{ matches: ['https://www.emanuel.co.il/*', 'https://emanuel.co.il/*'], js: ['foryou.js'], run_at: 'document_start', world: 'MAIN' }]
}, null, 2));
console.log('bytes', js.length);
