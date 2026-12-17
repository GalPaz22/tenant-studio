// Turns the crawled Shopify catalog (full.json + dept.json) into the compact catalog the demo embeds, inlines it
// into src/foryou.js -> dist/foryou.js, and packs the demo Chrome extension.
import fs from 'node:fs';
const HERE = new URL('.', import.meta.url).pathname;
const full = JSON.parse(fs.readFileSync(HERE + 'full.json', 'utf8'));
const dept = fs.existsSync(HERE + 'dept.json') ? JSON.parse(fs.readFileSync(HERE + 'dept.json', 'utf8')) : {};

// First Hebrew word of the title is the item noun; fold construct forms onto one key (חולצת -> חולצה).
const NOUN = {
  'חולצת': 'חולצה', 'מכנסי': 'מכנסיים', 'נעלי': 'נעליים', 'שמלת': 'שמלה', 'חגורת': 'חגורה', 'גופיית': 'גופייה',
  'חזיית': 'חזייה', 'כפכפי': 'כפכפים', 'סנדלי': 'סנדלים', 'מגפי': 'מגפיים', 'תחתוני': 'תחתונים', 'טי': 'טישירט',
  'טי-שירט': 'טישירט', "ז'קט": "ג'קט", 'משקפי': 'משקפיים', 'הודי': "קפוצ'ון", 'תיקי': 'תיק', 'כובעי': 'כובע',
};
function noun(title) {
  const ws = String(title || '').trim().split(/\s+/);
  const w = ws[0] === 'מכנסי' && ws[1] === "ג'ינס" ? "ג'ינס" : ws[0] || '';
  if (!/^[֐-׿'׳-]+$/.test(w)) return '';
  return NOUN[w] || w;
}
const TYPE = { 'ביגוד': 'בגדים', CLOTHING: 'בגדים', BRAS: 'הלבשה תחתונה', UNDERWEAR: 'הלבשה תחתונה', SHAPEWEAR: 'הלבשה תחתונה',
  'הלבשה תחתונה+גרביים': 'הלבשה תחתונה', SWIM: 'בגדים', MENS: 'בגדים', 'גברים': 'בגדים', 'אקססוריז': 'אביזרים' };

// The site shows English names on its cards (a field the public feed lacks); the handle carries them:
// vendor-english-name-color-sku. Strip the vendor prefix and the trailing color / code tokens.
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function english(p) {
  let t = p.handle.split('-');
  const v = slug(p.vendor).split('-').filter(Boolean);
  if (v.length && v.every((w, i) => t[i] === w)) t = t.slice(v.length);
  const col = new Set();
  (p.options.find(o => /colou?r/i.test(o.name)) || { values: [] }).values.forEach(c => slug(c).split('-').forEach(w => col.add(w)));
  // cut at the style code (mw0mw36347, ah9904, 50565503) and drop what follows it
  const code = t.findIndex((w, i) => i > 0 && ((/\d/.test(w) && /[a-z]/.test(w) && w.length >= 6) || /^\d{5,}$/.test(w)));
  if (code > 0) t = t.slice(0, code);
  // "...-jeans-blue-501-w2193-ind": a colour word followed only by codes ends the name
  const codeLike = w => /\d/.test(w) || w.length <= 3;
  for (let i = 2; i < t.length; i++) {
    if (col.has(t[i]) && t.slice(i + 1).every(w => col.has(w) || codeLike(w))) { t = t.slice(0, i); break; }
  }
  while (t.length > 1 && (/\d/.test(t[t.length - 1]) || col.has(t[t.length - 1]))) t.pop();
  if (!t.length || /[^a-z0-9]/.test(t.join(''))) return '';
  return t.map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}
// Department fallback when the collection crawl missed a product.
function guessDept(p) {
  if (/ביוטי/.test(p.product_type)) return 'beauty';
  if (/לייף/.test(p.product_type)) return 'lifestyle';
  const t = p.tags.join(' | ');
  if (/KIDS|ילדים/i.test(t)) return 'kids';
  const w = /WOMEN|נשים/i.test(t), m = /(^|[^O])MEN\b|גברים|חתן/i.test(t.replace(/WOMEN/gi, ''));
  return w && !m ? 'women' : m && !w ? 'men' : '';
}

// ---- attributes: color, material, cut, style ---------------------------------------------------------------
// Material and cut are read from the product's own name (English from the handle, Hebrew title) and the FIRST
// sentence of the description only: the rest of the description is styling advice ("שלבו עם ג'ינס ישר") and
// would tag sneakers as denim.
const he = w => new RegExp('(?<![\\u05d0-\\u05ea])(?:[מבוהל]|מה|וב|ומ)?' + w + '(?![\\u05d0-\\u05ea])');
const MATERIAL = {
  leather: [/\bleather\b/, he('עור')], suede: [/\bsuede\b/, he('זמש')], wool: [/\bwool\b|\bmerino\b/, he('צמר')],
  cashmere: [/\bcashmere\b/, he('קשמיר')], silk: [/\bsilk\b/, he('משי')], linen: [/\blinen\b/, he('פשתן')],
  cotton: [/\bcotton\b/, he('כותנה')], denim: [/\bdenim\b|\bjeans?\b/, he("ג'ינס"), he('דנים')],
  knit: [/\bknit(ted)?\b/, he('סריג'), he('סרוג')], satin: [/\bsatin\b/, he('סאטן')], velvet: [/\bvelvet\b/, he('קטיפה')],
  lace: [/\blace\b/, he('תחרה')], shearling: [/\bshearling\b|\bfur\b/, he('פרווה'), he('שירלינג')],
  corduroy: [/\bcorduroy\b/, he('קורדרוי')], tweed: [/\btweed\b|\bboucle\b/, he('טוויד'), he('בוקלה')],
  sequin: [/\bsequin(ed|s)?\b/, he('פאייטים')], nylon: [/\bnylon\b/, he('ניילון')], mesh: [/\bmesh\b/, he('רשת')],
};
const FIT = {
  slim: [/\bslim\b/, he('סלים')], skinny: [/\bskinny\b/, he('סקיני')], relaxed: [/\brelaxed\b|\bloose\b/, he('רלקסד'), he('רפויה')],
  oversized: [/\boversized?\b/, he('אוברסייז')], straight: [/\bstraight\b/, he('ישרה'), he('ישר')],
  wide: [/\bwide\b|\bpalazzo\b/, he('רחבה'), he('רחב')], cropped: [/\bcrop(ped)?\b/, he('קרופ')],
  tapered: [/\btapered\b/], flare: [/\bflared?\b|\bbootcut\b/, he('מתרחב'), he('מתרחבת')],
  highwaist: [/\bhigh[- ](waist(ed)?|rise)\b/, /מותן גבוה/], mini: [/\bmini\b/, he('מיני')], midi: [/\bmidi\b/, he('מידי')],
  maxi: [/\bmaxi\b/, he('מקסי')],
};
const STYLE = {
  evening: /^(ערב|EVENTS|אירועים|חתונת ערב|FESTIVE EVENING.*)$/i, wedding: /^(חתונות|חתונת צהריים|חתן)$/,
  work: /^(עבודה|קריירה|BACK TO OFFICE)$/i, street: /^(סטריט)$/, sport: /^(ספורט|GAME ON)$/i,
  ski: /^(SKI|חופשת סקי)$/i, vacation: /^(חופשת קיץ)$/, essentials: /^(פריטי מפתח)$/,
};
const COLOR = [
  ['multi', /multi|pattern|print|stripe/], ['black', /black|onyx|jet|noir/], ['cream', /off ?white|ivory|cream|ecru|bone/], ['white', /white/], ['navy', /navy/],
  ['blue', /blue|turq|denim|indigo|aqua/], ['brown', /brown|chocolate|cognac|tan\b|coffee|camel|mocha/],
  ['beige', /beige|nude|sand|stone|taupe/], ['grey', /gr[ae]y|charcoal|anthracite/], ['green', /green|khaki|olive/],
  ['burgundy', /burgundy|bordeaux|wine/], ['pink', /pink|rose|fuchsia|blush/], ['red', /\bred\b/], ['purple', /purple|lilac|lavender/],
  ['yellow', /yellow|mustard/], ['orange', /orange|rust/], ['metal', /gold|silver|metallic|bronze/],
];
function hits(map, text) { return Object.keys(map).filter(k => [].concat(map[k]).some(r => r.test(text))); }
function attributes(p, eng, type) {
  // the description's first clause only when the name says nothing about the material
  const first = String(p.body_html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(/[.!,]\s/)[0] || '';
  const name = (eng + ' ' + p.handle.replace(/-/g, ' ')).toLowerCase() + ' ' + p.title;
  const fromName = hits(MATERIAL, name);
  const opt = p.options.find(o => /colou?r|צבע/i.test(o.name));
  const cv = String(opt && opt.values[0] || '').toLowerCase();
  const c = (COLOR.find(([, r]) => r.test(cv)) || [''])[0];
  // cut only means something for clothes (a "wide" beanie or a "mini" bag is not a cut)
  const clothes = /^(בגדים|הלבשה תחתונה)$/.test(type);
  return { c, m: fromName.length ? fromName : hits(MATERIAL, first.toLowerCase()), f: clothes ? hits(FIT, name) : [], y: Object.keys(STYLE).filter(k => p.tags.some(t => STYLE[k].test(t.trim()))) };
}

const cat = [];
for (const p of full) {
  const live = p.variants.filter(v => v.available);
  if (!live.length || !p.images.length || p.product_type === 'Giftcard') continue;
  const v = live.reduce((a, b) => (+b.price < +a.price ? b : a));
  const price = Math.round(+v.price), was = Math.round(+v.compare_at_price || 0);
  const d = dept[p.id] || guessDept(p);
  const type = TYPE[p.product_type] || p.product_type || '';
  const n = noun(p.title);
  const k = [d + '/' + type];
  if (n) k.push(d + '/' + type + '/' + n);
  const isNew = p.tags.some(t => /^NEW[_ ]|NEW SEASON|NEW IN|BACK IN STOCK/i.test(t));
  const e = english(p);
  const row = {
    id: String(p.id), t: p.title, e, u: p.handle, i: p.images[0].src.replace(/^https:\/\/cdn\.shopify\.com\/s\/files\//, ''),
    b: p.vendor, p: price, r: was > price ? was : 0, d, k, s: isNew ? 1 : 0,
    h: p.tags.some(t => /^BEST SELLERS/i.test(t)) ? 1 : 0,
  };
  if (d !== 'beauty' && type !== 'ביוטי') {
    const a = attributes(p, e, type);
    if (a.c) row.c = a.c;
    if (a.m.length) row.m = a.m;
    if (a.f.length) row.f = a.f;
    if (a.y.length) row.y = a.y;
  }
  cat.push(row);
}
const js = fs.readFileSync(HERE + 'src/foryou.js', 'utf8').replace('__CATALOG__', () => JSON.stringify(cat));
fs.mkdirSync(HERE + 'dist', { recursive: true });
fs.writeFileSync(HERE + 'dist/foryou.js', js);
fs.mkdirSync(HERE + 'extension', { recursive: true });
fs.writeFileSync(HERE + 'extension/foryou.js', js);
fs.writeFileSync(HERE + 'extension/manifest.json', JSON.stringify({
  manifest_version: 3, name: 'Factory54 For You (demo)', version: '0.1.0',
  description: 'Demo: personal For you page for factory54.co.il, learned from this browser only.',
  content_scripts: [{ matches: ['https://factory54.co.il/*', 'https://www.factory54.co.il/*'], js: ['foryou.js'], run_at: 'document_start', world: 'MAIN' }]
}, null, 2));
const depts = {}; cat.forEach(p => { depts[p.d || '?'] = (depts[p.d || '?'] || 0) + 1; });
console.log('catalog', cat.length, 'bytes', js.length, depts);
const fashion = cat.filter(p => p.d !== 'beauty');
const tally = key => { const o = {}; fashion.forEach(p => [].concat(p[key] || []).forEach(v => { o[v] = (o[v] || 0) + 1; })); return o; };
console.log('fashion', fashion.length, 'with color', fashion.filter(p => p.c).length, 'material', fashion.filter(p => p.m).length,
  'fit', fashion.filter(p => p.f).length, 'style', fashion.filter(p => p.y).length);
console.log('materials', tally('m')); console.log('fits', tally('f')); console.log('styles', tally('y')); console.log('colors', tally('c'));
