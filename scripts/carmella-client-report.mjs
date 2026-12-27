// Carmella revision 25 — the client's staging report (07.12.2026, carmella-semantix-issues.docx). General rules only, no ids:
//  - the server's merchant boost (boost 3 on ~128 products) lifted text found only in descriptions above named products
//    ("מים" → hydroponic herbs, corn): a query no rule recognises keeps only products named with its words (title or
//    department), once there are at least three of them;
//  - product types read past a slash ("תפוח אדמה/ ארטישוק" is a potato, not an apple), a fresh cultivar is not a drink
//    and not a trailing flavour word ("מנטה תפוח"); wine is a type ("חומץ בן יין אדום" is vinegar);
//  - a bare type word ("חלב") still shows other products named with it, but not another type carrying it as a flavour
//    or coating ("שוקולד חלב", "מצופה בשוקולד חלב", "מחלב בקר");
//  - features "ללא לקטוז"/"נטול לקטוז" and "ללא סוכר"/"ללא תוספת סוכר" are tags; feature and group words are searched by
//    their tags (negation words no longer send the search to the model; "ללא סוכר" 10 → 50+);
//  - defining groups: gift boxes ("מתנה"), snacks ("חטיפים"), white soft cheeses ("קוטג'", "גבינה לבנה"), kids ("לילדים");
//  - English grocery words and misspellings ("milk", "שוקלד") and the store's own query spellings are read before rules.
//   node scripts/carmella-client-report.mjs                 validate; --edition <dir> writes profile.json + snapshot.json
//   node scripts/carmella-client-report.mjs --apply         save revision + publish to carmella.semantix_module (backup)
import 'dotenv/config';
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
import {validateHooks} from '../core/tenant-hooks.mjs';
import {createHookRunner} from '../core/tenant-hooks.mjs';
import {publishModule,readPublished,moduleEdition} from '../core/module-publish.mjs';
import applyData from './carmella-r25/data.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
// Built on revision 24's profile (the report's starting point); rev 25 timed out the rerank on production (100 ms),
// rev 26 reads word lists stored at build time instead.
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.find(r=>r.number===24),last=p.revisions.at(-1),profile=structuredClone(base.profile);
// The profile is capped at 40,000 characters and each hook carries its own copy of the policy, so each copy keeps only
// the parts its hook calls (top-level statements of carmellaPolicy, comments dropped).
const policySource=await readFile(new URL('./carmella-r25/policy.js',import.meta.url),'utf8');
export function policyFor(src,keep,api){
 const lines=src.trim().split('\n'),blocks=[];
 for(const line of lines.slice(1,-1)){if(/^\s*\/\//.test(line))continue;const m=line.match(/^ (?:function (\w+)|const (\w+)|return )/);
  if(m)blocks.push({name:m[1]||m[2]||'return',lines:[line.trim()]});else blocks.at(-1).lines.push(line.trim());}
 const names=blocks.map(b=>b.name);for(const k of keep)assert(names.includes(k),'policy has no '+k);
 return [lines[0],...blocks.filter(b=>keep.includes(b.name)).map(b=>b.lines.join('\n')),'return {'+api+'};','}'].join('\n');
}
// Names used only inside the policy are written short in the published copies (none of them is a key of the store's data).
const short=Object.fromEntries(['canonical','vocabulary','natural','required','forbidden','consumed','identity','matches','primaryWords','titleWords','mainWords','evidence','otherKind','skipDish','flavoured','accept','stands','opens','cached','lemma','attrs','forms','words','uniq','names','bare','head','english','derive','prepared','wide','near','base','named','kept','exact','groupText','more','score','lasts','before','after','request','flat','main','order','transform','rerank','exclusiveX','first','rest','skip','feature','features','groupText','qualifier'].filter(k=>!['flat','transform','rerank','first','rest','skip','feature','features','exclusiveX','qualifier'].includes(k)).map((k,i)=>[k,'$'+i.toString(36)]));
const shorten=code=>code.replace(/(?<![\w$'])([A-Za-z]+)(?![\w$'])/g,(m,k)=>Object.hasOwn(short,k)?short[k]:m);
const core=['cfg','canonical','vocabulary','head','main','words','term'],parts={
 transformProduct:policyFor(policySource,[...core,'forms','derive','transform'],'transform'),
 rewriteQuery:policyFor(policySource,[...core,'requestAliases','english','request','bare','forms','lemma','rewrite'],'rewrite'),
 rerank:policyFor(policySource,[...core,'requestAliases','english','request','bare','forms','lemma','seen','names','attrs','accept','otherKind','skipDish','other','stands','opens','order','rerank'],'rerank')};
for(const k of Object.keys(parts)){const [,rest]=profile.hooks[k].code.split('\nconst policy=carmellaPolicy(ctx);');assert(rest,'hook layout changed: '+k);profile.hooks[k]={...profile.hooks[k],description:'זיהוי מוצר',code:shorten(parts[k])+'\nconst policy=carmellaPolicy(ctx);'+rest.replace(/\n\s+/g,'\n')};}
// The catalog is processed in one go when a server loads a revision, within 8 seconds of its (slow, busy) CPU; past that
// the engine silently serves the unprocessed catalog until the next build (22.12: one of two servers did, "חלב" without
// plant milks). Almost all of the time went to normalizing the same department and rule texts, so those are remembered.
{const h=profile.hooks.transformProduct,swap=(from,to)=>{assert.equal(h.code.split(from).length,2,'hook layout changed: '+from);h.code=h.code.replace(from,()=>to);};
 swap('const policy=carmellaPolicy(ctx);',"const N=new Map(),C={...ctx,normalize:s=>{let v=N.get(s);if(v===undefined){v=ctx.normalize(s);if(N.size<2e4)N.set(s,v);}return v;}},policy=carmellaPolicy(C);");
 swap('return transformProduct(product,ctx);};','return transformProduct(product,C);};');}
// The site hides about half of the catalog from shoppers (WooCommerce catalog visibility; 22.12: 98.5% as the product page's
// own answer) and the page drops those products, so a page of 24 kept one milk and no opener. Products shoppers can buy are
// ordered as if the hidden ones were not there. With one such product ("קלמנטינה") looser matches stay out: the store's boosts
// would lift party trays above it, and the engine adds labelled alternatives anyway. Hidden ones follow, so a product that came back is late, never missing.
// With nothing to buy, at most five hidden ones: the engine adds alternatives only under six results, and six sold-out
// dumplings left the shopper with an empty page (27.12). With one product to buy the hidden ones still fill the count: the
// server sorts the store's boosted products first, so alternatives (onion rings) would stand above the jachnun itself.
{const h=profile.hooks.rerank,from='{return policy.rerank(matches,query).map(p=>p.id);}';assert.equal(h.code.split(from).length,2,'hook layout changed: rerank');
 h.code=h.code.replace(from,()=>"{const H=p=>p.specifications?.catalog_visibility==='hidden',o=policy.rerank(matches,query),O=new Set(o),w=o.every(H)?[]:policy.rerank(matches.filter(p=>!H(p)),query),f=w.filter(p=>O.has(p)),v=f.length<2?f:w,h=o.filter(H);return [...new Set([...v,...v.length?h:h.slice(0,5)])].map(p=>p.id);}");}
applyData(profile);
console.log('size',JSON.stringify(profile).length);validateProfile(profile);validateHooks(profile.hooks,profile.hookData);
console.log(JSON.stringify({base:base.number,size:JSON.stringify(profile).length,groups:profile.hookData.catalogGrowthRules.length,rankingRules:profile.rankingRules.length}));
// Alternatives come from the found products' narrow departments (under 3% of the catalog), and fruit, vegetables and olive oil
// have none: "אפרסמון" was filled with pasta and "ראשון המסיק" (the top search of 22-26.12) with canola oil. These shelves are
// such departments. Products the site hides are the least popular ones, so alternatives are products shoppers can buy.
// Vegetables the store boosts stay off the shelf: the server sorts them above the vegetable that was asked for.
// The engine prefers the smaller department among the found products': one hidden clementine jam filled "קלמנטינה" with jams.
// Fresh fruit stands on several shelves, so together they outweigh the jams.
const FRUIT=k=>k.categories.includes('פירות')&&!/קפוא|סמוזי|אסאי|אבקת|מארז (ירקות|פירות|בוסטר)|מגש|שייק|כדורי|סורבה|Candy|קערת|תערובת|To Go|עשב/.test(k.title);
const SHELVES=[...['פירות טריים','פירות טריים 2','פירות טריים 3','פירות טריים 4'].map(name=>[name,FRUIT]),
 ['ירקות טריים',(k,boost)=>!(boost>1)&&k.specifications?.catalog_visibility!=='hidden'&&k.categories.includes('ירקות גינה')&&!/מארז (מרק|ירקות|בוסטר)|מגש|To Go|קפוא|לקט/.test(k.title)],
 ['שמני זית',k=>/^(תרסיס )?שמן זית/.test(k.title)]];
const shelve=(k,boost)=>{const names=SHELVES.map(x=>x[0]),categories=[...(k.categories||[]).filter(c=>!names.includes(c)),...SHELVES.filter(([,is])=>is({...k,categories:k.categories||[]},boost)).map(x=>x[0])];
 return {...k,categories,...(k.specifications?.catalog_visibility==='hidden'&&k.popularity>=1&&{popularity:k.popularity/1e6})};};
// The published cards carry this revision's own derived fields: a server that fails to process the catalog in time serves
// the cards as they are, and they used to hold the fields of an older revision.
{const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});await c.connect();
 try{const rows=await c.db('carmella').collection('products').find({},{projection:{_id:0,id:1,catalog_visibility:1,boost:1}}).toArray(),by=new Map(rows.map(r=>[String(r.id),r]));let hidden=0;
  p.productCards=p.productCards.map(k=>{const row=by.get(String(k.id).split(':').pop()),v=row?.catalog_visibility;if(v==='hidden')hidden++;return shelve(v?{...k,specifications:{...k.specifications,catalog_visibility:v}}:k,row?.boost);});console.log('hidden on the site',hidden,'of',p.productCards.length);}
 finally{await c.close();}}
{const runner=createHookRunner(profile.hooks,profile.hookData,{tenant:p.id,batchTimeoutMs:60000}),cards=await runner.transformProducts(p.productCards),again=await runner.transformProducts(cards);
 assert.equal(JSON.stringify(again),JSON.stringify(cards),'processing twice changes the cards');assert.equal(cards.length,p.productCards.length);p.productCards=cards;runner.close();console.log('cards processed',cards.length);}
const arg=k=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:null;};
const at=process.argv.indexOf('--edition');
if(at>0){const dir=process.argv[at+1],e=moduleEdition({...p,revisions:[...p.revisions,{number:last.number+1,profile}]});
 await writeFile(resolve(dir,'profile.json'),JSON.stringify(e.profile));await writeFile(resolve(dir,'snapshot.json'),JSON.stringify(e.snapshot));console.log(JSON.stringify({edition:dir,revision:e.revision}));}
if(process.argv.includes('--apply')){
 const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
 try{
  const live=await readPublished(p,'carmella',{client:c});assert.equal(live.revision,last.number,'live revision differs from local');
  assert.equal(await readFile(file,'utf8'),source,'Project changed');
  const backup=resolve(root,'data/backups',id+'.before-client-report-r'+last.number+'-'+Date.now()+'.json');await copyFile(file,backup);
  const now=new Date().toISOString(),number=last.number+1;
  Object.assign(p,{productCardsProfileHash:hash(profile),updatedAt:now});
  p.revisions.push({number,profile,createdAt:now,note:arg('--note')||'דוח הלקוח 07.12: מילים בשם המוצר, סוגי מוצר, ללא לקטוז/סוכר, מתנות/חטיפים/גבינות לבנות, אנגלית ושגיאות כתיב',changes:['hooks','hookData','queryAliases','rankingRules']});
  p.events??=[];p.events.push({at:now,text:(arg('--note')?'תיקוני חיפושים מהלייב':'תיקוני דוח הלקוח')+' (rev '+number+')'});
  await createStore(resolve(root,'data')).save(p);
  const pub=await publishModule(p,'carmella',{client:c});
  console.log(JSON.stringify({saved:number,backup,published:{revision:pub.revision,digest:pub.digest,previous:pub.previous}}));
 }finally{await c.close();}
}
process.exit(0);
