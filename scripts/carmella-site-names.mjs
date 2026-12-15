// Carmella: search the names shoppers see. The storefront shows the ACF field `title_txt` (WooCommerce meta), not the
// WooCommerce product name; 6k+ products differ ("עוגיות עם שמנת Mulino Bianco" on Woo is "עוגיות חמאה ושמנת - 'Mulino
// Bianco'" on the site), so the site's own search found products ours could not. Cards and the project catalog take the
// site name (from the synced rows' meta_data); the store's transformProduct hook re-derives its tags from it at build.
// Also: a bare category word ("חמאה", "שמנת") answers like the site — the items themselves first, then every other product
// whose name carries the word (butter cookies, ghee, jachnun) — instead of the category items alone.
//   node scripts/carmella-site-names.mjs                       validate + counts; --edition <dir> writes profile.json + snapshot.json
//   node scripts/carmella-site-names.mjs --apply               save revision + publish to carmella.semantix_module (backup)
import 'dotenv/config';
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
import {validateHooks} from '../core/tenant-hooks.mjs';
import {publishModule,readPublished,moduleEdition} from '../core/module-publish.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1),profile=structuredClone(base.profile);

export const siteName=v=>String(v||'').replace(/<br\s*\/?>/gi,' ').replace(/<[^>]+>/g,' ')
 .replace(/&#0?39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();

// Hook change: same anchors in all three hooks (they share carmellaPolicy).
const HELPERS=`
 function bare(r){const v=r.kind&&vocabulary.find(v=>v.kind===r.kind&&(r.natural===v.alias||r.natural.startsWith(v.alias+' ')));return !!v&&r.required.every(t=>/^sxguard0(kind|raw|term)/.test(t))&&!r.forbidden.length;}
 function names(p,r){const tw=words(canonical(p.title||p.name)),forms=w=>/ה$/.test(w)?[w,w.slice(0,-1)+'ת']:[w];
  return words(r.natural).every(w=>forms(w).some(f=>tw.some(t=>t===f||t.endsWith(f)&&/^[והבכלמש]{1,3}$/.test(t.slice(0,t.length-f.length)))));}
`;
const A=' function rewrite(query){const r=request(query),',B='if(exact.length)return exact;';
const widen=code=>{assert(code.includes(A)&&code.includes(B),'hook anchors not found');
 return code.replace(A,HELPERS+' function rewrite(query){const r=request(query);if(bare(r))return r.q;const ')
  .replace(B,'if(exact.length){if(!bare(r))return exact;const s=new Set(exact);return [...exact,...matches.filter(p=>!s.has(p)&&names(p,r))];}');};
for(const k of ['transformProduct','rewriteQuery','rerank'])profile.hooks[k]={...profile.hooks[k],code:widen(profile.hooks[k].code)};
validateProfile(profile);validateHooks(profile.hooks,profile.hookData);

const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
try{
 const names=new Map();
 for await(const r of c.db('carmella').collection('products').find({},{projection:{id:1,meta_data:1}})){
  const t=siteName((r.meta_data||[]).find(m=>m.key==='title_txt')?.value);if(t)names.set(String(r.id),t);}
 const key=x=>String(x.id).split(':').pop();let catalogRenamed=0,cardsRenamed=0;const sample=[];
 const catalog={...p.catalog,products:p.catalog.products.map(x=>{const t=names.get(key(x));if(!t||t===x.name)return x;catalogRenamed++;return {...x,name:t};})};
 const cards=p.productCards.map(x=>{const t=names.get(key(x));if(!t||t===x.title)return x;cardsRenamed++;if(sample.length<6)sample.push(x.title+' → '+t);return {...x,title:t};});
 console.log(JSON.stringify({base:base.number,siteNames:names.size,catalogRenamed,cardsRenamed,cards:cards.length}));console.log(sample.join('\n'));
 const next={...p,catalog,productCards:cards,searchIndex:null,productCardsProfileHash:hash(profile)};
 const at=process.argv.indexOf('--edition');
 if(at>0){
  const dir=process.argv[at+1],e=moduleEdition({...next,revisions:[...p.revisions,{number:base.number+1,profile}]});
  await writeFile(resolve(dir,'profile.json'),JSON.stringify(e.profile));await writeFile(resolve(dir,'snapshot.json'),JSON.stringify(e.snapshot));
  console.log(JSON.stringify({edition:dir,revision:e.revision}));
 }
 if(process.argv.includes('--apply')){
  const live=await readPublished(p,'carmella',{client:c});assert.equal(live.revision,base.number,'live revision differs from local');
  assert.equal(await readFile(file,'utf8'),source,'Project changed');
  const backup=resolve(root,'data/backups',id+'.before-site-names-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
  const now=new Date().toISOString(),number=base.number+1;
  Object.assign(p,{catalog,productCards:cards,productCardsProfileHash:hash(profile),updatedAt:now});delete p.searchIndex;
  p.revisions.push({number,profile,createdAt:now,note:'שמות המוצרים כפי שהאתר מציג (title_txt); מילת קטגוריה לבדה מציגה גם כל מוצר שהמילה בשמו',changes:['catalog names','hooks']});
  p.events??=[];p.events.push({at:now,text:'שמות מהאתר + מילה בודדת כמו באתר'});
  await createStore(resolve(root,'data')).save(p);
  const pub=await publishModule(p,'carmella',{client:c});
  console.log(JSON.stringify({saved:number,backup,published:{revision:pub.revision,digest:pub.digest,previous:pub.previous}}));
 }
}finally{await c.close();}
process.exit(0);
