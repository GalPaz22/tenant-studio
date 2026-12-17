import 'dotenv/config';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {createHookRunner} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {applyRanking} from '../core/ranking.mjs';
import {hash} from '../core/hash.mjs';
import {processProduct,normalize} from '../core/core.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {migrateProfile,policies} from './catalog-growth-policy.mjs';

const ids={shipi:'a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',carmella:'f9100ae3-1498-4d25-b3fe-68c6ea8a1767'};
const neighbours={
 shipi:['כיסוי אייפון 17','מגן מסך','רמקול jbl','מטען סמסונג','מעמד למחשב','כבל לאייפון','טלפון סלולרי'],
 carmella:['עגבניות','עגבניה','תפוח','אורז','שוקולד','המבורגר','סלאמי','רוטב עגבניות','מסחטת מיץ תפוזים','עוגת דבש','פסטה ללא גלוטן','מרק ירקות'],
};
const future={
 shipi:[
  ['רינג תאורה','רינג לייט מקצועי חדש',[], 'טבעת אחיזה מגנטית לטלפון'],
  ['מעמד לטאבלט','מעמד מתכוונן לטאבלט חדש',[], 'מעמד ותחנת עגינה למחשב נייד'],
  ['כבל סמסונג','כבל סמסונג מקורי חדש USB-C',[], 'מטען סמסונג מקורי הכולל כבל'],
 ],
 carmella:[
  ['עוגיות דבש','עוגיות דבש חדשות',[], 'עוגה בטעם דבש'],
  ['קמח ללא גלוטן','קמח אורז חדש',['ללא גלוטן'], 'פסטה מקמח אורז ללא גלוטן'],
  ['עוגיות ללא גלוטן','עוגיות שוקולד חדשות',['ללא גלוטן'], 'דגני בוקר בטעם עוגיות ללא גלוטן'],
  ['תבלינים','כמון שלם חדש',['תבלינים'], 'מטחנת תבלינים חדשה'],
  ['סלרי','שורש סלרי חדש',['ירקות'], 'מלח סלרי חדש'],
  ['מיץ תפוזים','מיץ תפוזים חדש',[], 'מסחטת מיץ תפוזים חדשה'],
  ['ירקות למרק','לקט ירקות למרק חדש',['ירקות מוקפאים'], 'ציר למרק ירקות חדש'],
 ],
};
const brief=p=>({id:p.id,title:p.title});
async function prepared(p,profile,cards=p.productCards){
 const hook=createHookRunner(profile.hooks,profile.hookData,{tenant:p.id});
 const products=hook?.has('transformProduct')?await hook.transformProducts(cards):cards;
 const index=buildSearchIndex(products,'catalog-growth-audit'),get=createIndexRetriever(products,{...profile,tenantId:p.id},index);
 return {products,index,hook,async search(query){
  const q=hook?.has('rewriteQuery')?await hook.rewriteQuery(query):query;
  const r=get(q),rank=applyRanking(r.matches,profile.rankingRules,q);
  const matches=hook?.has('rerank')?await hook.rerank(rank.matches,q):rank.matches;
  return {...r,matches,total:matches.length};
 }};
}

export async function auditMigration(p,slug){
 const original=p.revisions.at(-1).profile,{profile,removed,rules}=migrateProfile(original,slug);
 const before=await prepared(p,original),after=await prepared(p,profile);
 const queries=[...new Set([...policies[slug].flatMap(r=>r.aliases),...removed.map(r=>r.term),...(p.learning?.examples||[]).filter(e=>e.status==='confirmed').map(e=>e.query),...neighbours[slug]])];
 const results=[];
 for(const query of queries){
  const [b,a]=[await before.search(query),await after.search(query)],bs=new Set(b.matches.map(p=>p.id)),as=new Set(a.matches.map(p=>p.id));
  const examples=(p.learning?.examples||[]).filter(e=>e.status==='confirmed'&&e.query===query);
  for(const e of examples){
   for(const id of e.includeIds||[])if(bs.has(id))assert.ok(as.has(id),`Lost confirmed product ${id} for ${query}`);
   for(const id of e.excludeIds||[])if(!bs.has(id))assert.ok(!as.has(id),`Added excluded product ${id} for ${query}`);
  }
  const lost=b.matches.filter(c=>!as.has(c.id)),added=a.matches.filter(c=>!bs.has(c.id));
  if(neighbours[slug].includes(query))assert.equal(lost.length,0,`Neighbour lost products: ${query}`);
  // Only the inspected false positives may disappear from the old ID selections.
  for(const c of lost){
   const t=normalize(c.title),allowed=slug==='carmella'&&(
    /^קמח (ללג|ללא גלוטן)$/.test(query)&&/^(ביסקוויט|דפי לזניה|לזניה|ספגטי|תחליף פתיתים|לחם|גבטה|בגט|פסטה)/.test(t)||
    /^עוגיות (ללג|ללא גלוטן)$/.test(query)&&/^(טבעות חלבון|פריכיות)/.test(t)||
    query==='ירקות למרק'&&/^ציר /.test(t));
   assert.ok(allowed,`Unreviewed product loss: ${query} / ${c.id} / ${c.title}`);
  }
  results.push({query,before:b.total,after:a.total,lost:lost.map(brief),added:added.map(brief),top:a.matches.slice(0,10).map(brief)});
 }
 const futureTests=[];
 for(const [i,[query,name,categories,wrong]] of future[slug].entries()){
  const client={...profile,tenantId:p.id,version:'future-test',publishedStatuses:['ACTIVE','publish']};
  const make=(suffix,title,extra={})=>processProduct({id:`future-${slug}-${i}-${suffix}`,name:title,categories,tags:[],status:'ACTIVE',stockStatus:'instock',price:10,...extra},client);
  const positive=make('positive',name),negative=make('negative',wrong),hidden=make('hidden',name,{hidden:true}),sold=make('sold',name,{stockStatus:'outofstock'});
  const grown=await prepared(p,profile,[...p.productCards,positive,negative,hidden,sold]);
  const r=await grown.search(query),found=new Set(r.matches.map(p=>p.id));
  assert.ok(found.has(positive.id),`Future match missing: ${query}`);
  for(const c of [negative,hidden,sold])assert.ok(!found.has(c.id),`Future non-match leaked: ${query} / ${c.id}`);
  assert.ok(!(await grown.search(query+' עד 5')).matches.some(p=>p.id===positive.id),'Price constraints must survive');
  futureTests.push({query,passed:true,positive:name,excluded:[wrong,'hidden','outofstock']});
 }
 // Each positive tag must have source evidence: a plain flour/cookie without a gluten-free declaration is excluded.
 if(slug==='carmella'){
  const client={...profile,tenantId:p.id,version:'future-test',publishedStatuses:['ACTIVE','publish']};
  for(const [query,name]of[['קמח ללא גלוטן','קמח רגיל חדש'],['עוגיות ללא גלוטן','עוגיות חדשות']]){
   const card=processProduct({id:'no-gluten-declaration',name,categories:[],tags:[],status:'ACTIVE',stockStatus:'instock',price:10},client);
   const grown=await prepared(p,profile,[card]);assert.equal((await grown.search(query)).total,0);
  }
 }
 const repeated=await after.hook.transformProducts(after.products);
 assert.equal(hash(repeated),hash(after.products),'Transform must be idempotent');
 assert.equal(profile.scopedAliases.length,0,'All tenant closed lists must be migrated');
 return {profile,cards:after.products,index:after.index,report:{slug,baseRevision:p.revisions.at(-1).number,removed,rules,queries:results,futureTests,passed:true}};
}

async function main(){
 const root=fileURLToPath(new URL('../',import.meta.url)),store=createStore(resolve(root,'data'));
 const apply=process.argv.includes('--apply'),slugs=process.argv.filter(x=>Object.hasOwn(ids,x));
 const out=resolve(root,'reports/catalog-growth-2026-10-31');await mkdir(out,{recursive:true});
 for(const slug of slugs.length?slugs:Object.keys(ids)){
  const file=resolve(root,'data',ids[slug]+'.json'),source=await readFile(file,'utf8'),p=JSON.parse(source);
  const {profile,cards,index,report}=await auditMigration(p,slug);
  if(hash(profile)===hash(p.revisions.at(-1).profile)){
   console.log(JSON.stringify({slug,unchanged:true,revision:p.revisions.at(-1).number,passed:report.passed}));continue;
  }
  await writeFile(resolve(out,slug+'-audit.json'),JSON.stringify(report,null,2));
  if(apply){
   if(hash(await readFile(file,'utf8'))!==hash(source))throw Error('Project changed during verification; rerun');
   const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:8000});
   try{await c.connect();const head=await readPublished(p,slug,{client:c});
    assert.equal(head.revision,p.revisions.at(-1).number,'Published module differs from the local project');
    const backup=resolve(root,'data/backups',`${ids[slug]}.before-catalog-growth-r${p.revisions.length}-${Date.now()}.json`);await mkdir(resolve(root,'data/backups'),{recursive:true});await copyFile(file,backup);
    const at=new Date().toISOString(),number=p.revisions.at(-1).number+1;
    p.revisions.push({number,profile,createdAt:at,note:'המרת רשימות סגורות לכללים לפי מאפייני המוצר, כולל מוצרים עתידיים',changes:['scopedAliases','tagDefinitions','hooks','hookData']});
    p.productCards=cards;p.productCardsProfileHash=hash(profile);p.searchIndex=index;p.mongoPolicyDirty=true;p.updatedAt=at;
    if(p.storeContext)p.storeContext={...p.storeContext,tagDefinitions:profile.tagDefinitions,policyRevision:number};
    p.events??=[];p.events.push({at,text:`הומרו ${report.removed.length} רשימות סגורות ל־${report.rules} כללי קבוצות מתמשכים; בדיקות חיפוש, דוגמאות מאושרות ומוצרים עתידיים עברו`});
    p.catalogGrowthMigration={at,report:resolve(out,slug+'-audit.json'),backup,revision:number};
    // A second optimistic check avoids overwriting another Studio turn completed while Mongo was connecting.
    assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed before save');
    await store.save(p);
    report.publication=await publishModule(p,slug,{client:c});
    assert.equal((await readPublished(p,slug,{client:c})).digest,report.publication.digest);
    report.savedRevision=number;report.backup=backup;
    await writeFile(resolve(out,slug+'-audit.json'),JSON.stringify(report,null,2));
   }finally{await c.close();}
  }
  console.log(JSON.stringify({slug,passed:true,removed:report.removed.length,rules:report.rules,queries:report.queries.length,futureTests:report.futureTests.length,savedRevision:report.savedRevision,published:report.publication?.revision,report:resolve(out,slug+'-audit.json')}));
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
