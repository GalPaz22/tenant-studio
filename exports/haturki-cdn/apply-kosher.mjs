// Haturki kosher knowledge: the store's own public facet file (metadata.kosher) says, per product, כשר / לא כשר / כשר לפסח /
// ללא מדבקת כשרות. This adds it to the catalog (specifications.kosher, tag "כשר" / "כשר לפסח") and to the studio project, and
// adds a rerank function so a search that asks for kosher shows only kosher products. Title, image, id, url, price and stock
// are never touched. Read-only against the store; writes catalog.json and the local project file (backup first).
//   node exports/haturki-cdn/apply-kosher.mjs
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';

const ROOT='/Users/galpaz/Desktop/tenant-studio',HERE=ROOT+'/exports/haturki-cdn';
const PROJECT=ROOT+'/data/5d6b22bb-881d-4fdd-b23e-7771ab46f9f3.json';
const FACETS='https://youleap-haturki.s3.eu-west-1.amazonaws.com/public/saf/saf_01KWRWQVJNFM52JN7HGQ8EWR33/global-facets.json';

const buf=Buffer.from(await (await fetch(FACETS)).arrayBuffer());
let text;try{text=gunzipSync(buf).toString('utf8');}catch{text=buf.toString('utf8');}
const index=JSON.parse(text).inverted_index?.['metadata.kosher'];
if(!index)throw Error('metadata.kosher not found in the facet file');
const kosher=new Map();
for(const [value,ids] of Object.entries(index))for(const id of ids){const s=kosher.get(id)||new Set();s.add(value);kosher.set(id,s);}

function stamp(p){
 const v=kosher.get(p.id);if(!v)return false;
 const pass=v.has('כשר לפסח'),yes=v.has('כשר')||pass;
 p.specifications={...(p.specifications||{}),kosher:pass?'כשר לפסח':yes?'כשר':v.has('לא כשר')?'לא כשר':'ללא מדבקת כשרות'};
 const tags=new Set((p.tags||[]).filter(t=>t!=='כשר'&&t!=='כשר לפסח'));
 if(yes)tags.add('כשר');if(pass)tags.add('כשר לפסח');
 p.tags=[...tags];
 // The selection model reads title + description: put the kosher status there too (the site's cards never show our description).
 p.description='כשרות: '+p.specifications.kosher+'. '+String(p.description||'').replace(/^כשרות: [^.]*\. /,'');
 return true;
}

export const RERANK=`function rerank(matches, query, ctx) {
  var words = ctx.words(query);
  var asks = words.some(function (w) { return w === 'כשר' || w === 'כשרה' || w === 'כשרים' || w === 'כשרות'; });
  var negated = /לא\\s+כשר/.test(query);
  if (!asks || negated) return matches.map(function (m) { return m.id; });
  var passover = words.some(function (w) { return w === 'לפסח'; });
  var ok = matches.filter(function (m) {
    var k = (m.specifications && m.specifications.kosher) || '';
    return passover ? k === 'כשר לפסח' : k === 'כשר' || k === 'כשר לפסח';
  });
  return (ok.length ? ok : matches).map(function (m) { return m.id; });
}`;

const catalog=JSON.parse(await readFile(HERE+'/catalog.json','utf8')),list=Array.isArray(catalog)?catalog:catalog.products;
const nCatalog=list.filter(stamp).length;
await writeFile(HERE+'/catalog.json',JSON.stringify(catalog));

await copyFile(PROJECT,ROOT+'/data/backups/5d6b22bb-before-kosher-hook-2026-11-22.json');
const project=JSON.parse(await readFile(PROJECT,'utf8'));
const nProject=project.catalog.products.filter(stamp).length;
// The search runtime reads the project's product cards, not the raw catalog: same fields, same stamp (title/image/price untouched).
const stampCard=c=>{const v=kosher.get(c.id);if(!v)return false;const t={id:c.id,tags:c.tags||[],specifications:c.specifications||{},description:c.description||''};stamp(t);c.tags=t.tags;c.specifications=t.specifications;c.description=t.description;return true;};
const nCards=(project.productCards||[]).filter(stampCard).length;
const last=project.revisions.at(-1),profile=structuredClone(last.profile);
profile.hooks={...(profile.hooks||{}),rerank:{code:RERANK}};
project.revisions.push({number:last.number+1,profile,note:'חיפוש כשר: שדה הכשרות של האתר נוסף למוצרים, וחיפוש שמבקש "כשר" מציג רק מוצרים כשרים',changes:[`נוסף שדה כשרות ל־${nProject} מוצרים (מקור: קובץ הפילטרים של האתר)`,'פונקציית rerank: "כשר" בשאילתה מסנן למוצרים כשרים; "כשר לפסח" ל״כשר לפסח״; "לא כשר" לא מסנן'],createdAt:new Date().toISOString()});
project.updatedAt=new Date().toISOString();
await writeFile(PROJECT,JSON.stringify(project));
console.log({catalogStamped:nCatalog,projectStamped:nProject,cardsStamped:nCards,revision:last.number+1});
