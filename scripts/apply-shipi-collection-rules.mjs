import 'dotenv/config';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {withShipiCollectionRules} from './shipi-collection-rules.mjs';
import {sellable} from '../core/core.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc';
const file=resolve(root,'data',id+'.json'),out=resolve(root,'reports/shipi-collection-search-2026-11-01');
const engine=resolve(process.env.SHIPI_TENANT_ROOT||resolve(root,'../dashboard-server/tenants/shipi'))+'/';
const {mergeLive,loadEdition}=await import(engine+'search.mjs');
const {createDraftRuntime}=await import(engine+'engine/runtime.mjs');
const {createHookRunner,validateHooks}=await import(engine+'engine/core/tenant-hooks.mjs');
const {buildSearchIndex,createIndexRetriever}=await import(engine+'engine/core/search-index.mjs');
const {applyRanking}=await import(engine+'engine/core/ranking.mjs');
const {createSearchService}=await import(engine+'engine/core/semantic.mjs');
const {generate}=await import(engine+'engine/core/gemini.mjs');
const {hash}=await import(engine+'engine/core/hash.mjs');
const brief=p=>({id:p.id,title:p.title,price:p.price,stockStatus:p.stockStatus});
async function prepared(cards,profile,p){
 const runtime=createDraftRuntime({id,url:p.url,platform:p.platform,productCards:cards,productCardsProfileHash:hash(profile),catalog:{products:[]},storeContext:p.storeContext},{number:p.revisions.at(-1).number,profile});
 const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});const started=Date.now();
 const products=await hooks.transformProducts(runtime.products),transformMs=Date.now()-started;
 for(const p of products)assert.ok((p.specifications?.shipiSearch?.tags||[]).every(t=>p.tags.includes(t)),'A search guard was truncated: '+p.id);
 const fullProfile={...runtime.profile},index=buildSearchIndex(products,'shipi-guards'),retrieve=createIndexRetriever(products,fullProfile,index);
 const search=async query=>{const q=await hooks.rewriteQuery(query),r=await retrieve(q),rank=applyRanking(r.matches,fullProfile.rankingRules,q);return {...r,query,rewritten:q,matches:await hooks.rerank(rank.matches,q)};};
 return {products,profile:fullProfile,index,hooks,search,retrieve,transformMs};
}

async function main(){
 await mkdir(out,{recursive:true});const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);let profile;
 const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
 let head,edition,rows;
 try{await client.connect();const db=client.db('shipi');head=await db.collection('semantix_module').findOne({_id:'shipi:head'});edition=await loadEdition(db.collection('semantix_module'),head);assert.equal(hash(edition.profile),hash(base.profile),'Local and published profiles differ');
  rows=await db.collection('products').find({},{projection:{id:1,name:1,title:1,sku:1,url:1,permalink:1,image:1,price:1,regularPrice:1,regular_price:1,stockStatus:1,stock_status:1,status:1,hidden:1,notInStore:1,catalog_visibility:1,lastSeenAt:1,pageCheck:1,isWooPopular:1,total_sales:1,categories:1,category:1,tags:1,specifications:1,description:1},maxTimeMS:60000}).limit(60001).toArray();assert.ok(rows.length<60001);
 }finally{await client.close();}
 const cards=mergeLive(edition.snapshot.productCards,rows,base.profile,id);profile=withShipiCollectionRules(base.profile,[...p.productCards,...cards]);validateHooks(profile.hooks,profile.hookData);
 console.log(JSON.stringify({baseRevision:base.number,cards:cards.length,stage:'prepare'}));
 const before=await prepared(cards,base.profile,p),after=await prepared(cards,profile,p);
 console.log(JSON.stringify({stage:'prepared',beforeMs:before.transformMs,afterMs:after.transformMs}));
 const activity=JSON.parse(await readFile(resolve(root,'reports/shipi-search-audit-2026-11-01/activity.json'),'utf8'));
 const comparisons=[];
 for(const q of activity.queries){const b=await before.search(q.query),a=await after.search(q.query);comparisons.push({query:q.query,searches:q.searches,before:b.matches.length,after:a.matches.length,rewritten:a.rewritten,beforeTop:b.matches.slice(0,5).map(brief),afterTop:a.matches.slice(0,8).map(brief),lostAll:b.matches.length>0&&!a.matches.length,plan:a.plan});}
 const regressions=[];
 for(const query of ['כבל סמסונג','מעמד לטאבלט','רינג תאורה','מקל סלפי','רמקול jbl','כיסוי לגלקסי s25 אולטרה']){
  const b=await before.search(query),a=await after.search(query);const lost=b.matches.filter(p=>!a.matches.some(c=>c.id===p.id));regressions.push({query,before:b.matches.length,after:a.matches.length,lost:lost.map(brief)});
 }
 const approved=[];for(const e of p.learning?.examples||[]){if(e.status!=='confirmed')continue;const a=await after.search(e.query),ids=new Set(a.matches.map(p=>p.id));for(const wanted of e.includeIds||[])assert.ok(ids.has(wanted),'Approved target missing: '+e.query+' / '+wanted);for(const unwanted of e.excludeIds||[])assert.ok(!ids.has(unwanted),'Approved exclusion leaked: '+unwanted);approved.push(e.query);}
 const expected=[['כיסוי אייפון 17',p=>p.specifications.shipiSearch.families.includes('iphone17')],['כיסוי אייפון 18',p=>p.specifications.shipiSearch.families.includes('iphone18')],['כיסוי אייפון 18 פרו',p=>p.specifications.shipiSearch.models.includes('iphone18pro')],['כיסוי אייפון 18 פרו מקס',p=>p.specifications.shipiSearch.models.includes('iphone18promax')],['כיסוי שקוף 17 פרו',p=>p.specifications.shipiSearch.models.includes('iphone17pro')],['כיסוי כתום לאייפון 15',p=>p.specifications.shipiSearch.families.includes('iphone15')],['ארנק אייפון 17',p=>p.specifications.shipiSearch.features.includes('wallet')],['כיסוי מקלדת לאייפד a16',p=>p.specifications.shipiSearch.features.includes('keyboard')],['כבל 5 מטר',p=>p.specifications.shipiSearch.numeric.includes('sxguard0length5000')],['רצועת אפל',p=>p.specifications.shipiSearch.features.includes('watchstrap')],['פוקו',p=>p.specifications.shipiSearch.brands.includes('poco')],['xiaomi',p=>p.specifications.shipiSearch.tags.includes('sxguard0brandxiaomi')],['כיסוי מקורי לאייפון 15 פרו מקס',p=>p.specifications.shipiSearch.makers.includes('apple')]];
 const checks=[];for(const [query,predicate]of expected){const a=await after.search(query);checks.push({query,total:a.matches.length,top:a.matches.slice(0,4).map(brief),passed:a.matches.length>0&&a.matches.every(predicate)});}
 const collections=[];for(const [query,collectionId]of Object.entries(profile.hookData.shipiSearchRules.vocabulary.queries)){const expected=after.products.filter(p=>sellable(p,after.profile)&&(p.tags||[]).includes('sxguard0collection'+collectionId)),r=await after.search(query);collections.push({query,expected:expected.length,returned:r.matches.length,rewritten:r.rewritten,passed:r.matches.length===expected.length&&r.matches.every(p=>(p.tags||[]).includes('sxguard0collection'+collectionId))});}
 const report={at:new Date().toISOString(),collections,baseRevision:base.number,sourceHash:hash(source),publishedDigest:head.digest,profileHash:hash(profile),stage:'index-screening',profile,liveRows:rows.length,transformMs:after.transformMs,compared:comparisons.length,comparisons,regressions,approved,checks};
 await writeFile(resolve(out,'verification.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({stage:report.stage,lostAll:comparisons.filter(q=>q.lostAll).map(q=>({q:q.query,before:q.before,plan:q.plan,rewritten:q.rewritten})),regressions,checks}));
 assert.ok(collections.every(q=>q.passed),'Collection coverage failed: '+JSON.stringify(collections.filter(q=>!q.passed).slice(0,8)));
 assert.ok(checks.every(q=>q.passed),'A guard removed all valid targets; inspect verification.json');
 for(const q of regressions.filter(q=>!q.query.includes('s25')))assert.equal(q.lost.length,0,'Unrelated regression: '+q.query);
 for(const query of ['a16 מקלדת','מקלדת a16','glaxy tab a9+'])assert.ok((await after.search(query)).matches.length,'Ambiguous model context lost: '+query);
 if(process.argv.includes('--screen-only')){before.hooks.close();after.hooks.close();return;}
 const fullQueries=[...new Set([...JSON.parse(await readFile(resolve(root,'reports/shipi-search-audit-2026-11-01/full-replay.json'),'utf8')).results.map(q=>q.query),'כיסוי אייפון 18','כיסוי אייפון 18 רגיל','כיסוי אייפון 18 פרו','כיסוי אייפון 18 פרו מקס','סוני אוזניות קשת','כיסוי אייפון 99 פרו','zxqv999999','פילים מעופפים','מיקרופון קריוקי','מיקרופון לקריוקי','מיקרופונים לקריוקי','מיקרפון karaoke','מסכי מחשב','מסך מחשב','כיסויים','מיקרופונים','אוזניות ומיקרופונים','גלאקסי ווטש','galaxy watch','גלקסי וואטש','galaxy watch 9','גלקסי ווטש 9','אפל ווטש','Apple Watch Series 11'])];
 const service=createSearchService(after.products,after.profile,generate,{...profile.pipeline,maxEntries:4,retrieve:after.retrieve,hooks:after.hooks});
 const full=[];for(const query of fullQueries){const start=Date.now(),r=await service({query,limit:24});assert.ok(!r.metadata?.functionErrors?.length,'Hook error: '+query);assert.ok(r.matches.length,'Always-results returned empty: '+query);if(['אפל ווטש','גלאקסי ווטש'].includes(query))assert.ok(profile.hookData.shipiSearchRules.deviceTypes.includes(r.matches[0].productType),'Watch devices first: '+query);if(r.metadata.closestFallback){assert.equal(r.metadata.fullMatch,false);assert.ok(r.matches.every(p=>p.matchQuality==='alternative'));}full.push({query,total:r.total,phase:r.metadata?.phase,ms:Date.now()-start,metadata:r.metadata,top:r.matches.map(brief)});console.log(JSON.stringify({stage:'full-replay',query,total:r.total,phase:r.metadata?.phase,ms:Date.now()-start}));}
 // The real runtime's autocomplete shares the same transform, rewrite and final guards.
 const suggestions=createDraftRuntime({id,url:p.url,platform:p.platform,productCards:after.products,productCardsProfileHash:hash(profile),catalog:{products:[]},storeContext:p.storeContext},{number:base.number+1,profile});
 report.autocomplete=[];for(const query of ['כיסוי אייפון 17','כיסוי אייפון 18','כיסוי שקוף 17 פרו','כבל 5 מטר','כיסוי מקלדת לאייפד a16','כיסוי ארנק אייפון 17','פוקו','zxqv999999','מיקרופון לקריוקי','מסכי מחשב','כיסויים','גלאקסי ווטש']){const r=await suggestions.suggest(query,{limit:8});assert.ok(!suggestions.functionError,suggestions.functionError);assert.ok(r.matches.length,'Empty autocomplete: '+query);const q=await after.hooks.rewriteQuery(query);assert.equal((await after.hooks.rerank(r.matches,q)).length,r.matches.length);report.autocomplete.push({query,total:r.total,top:r.matches.map(brief)});}
 report.full=full;report.stage='verified';report.passed=true;
 await writeFile(resolve(out,'verification.json'),JSON.stringify(report,null,2));
 if(process.argv.includes('--apply')){
  assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed during verification');
  const all=await prepared(p.productCards,profile,p);console.log(JSON.stringify({stage:'full-catalog',products:all.products.length,transformMs:all.transformMs}));
  // All saved cards, including source-crawl products, retain the same source identity/commercial fields.
  assert.equal(all.products.length,p.productCards.length);all.hooks.close();
  const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
  try{await c.connect();const published=await readPublished(p,'shipi',{client:c});assert.equal(published.digest,head.digest,'Published head changed during verification');assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed before save');
   const backup=resolve(root,'data/backups',id+'.before-search-rules-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
   const at=new Date().toISOString(),number=base.number+1;p.revisions.push({number,profile,createdAt:at,note:'חיפוש קולקציות לפי שיוך מקור, יחיד/רבים, תחיליות שימוש וכתיבי משפחות שעונים; ללא רשימות מוצרים',changes:['hooks','hookData']});
   p.productCards=all.products;p.productCardsProfileHash=hash(profile);p.searchIndex=all.index;p.mongoPolicyDirty=true;p.updatedAt=at;
   p.events??=[];p.events.push({at,text:'נוספו כללי קולקציות וכתיב כלליים, לרבות מיקרופונים לקריוקי, מסכי מחשב ומשפחות שעונים'});
   p.shipiSearchRules={revision:number,version:profile.hookData.shipiSearchRules.version,at,backup,report:resolve(out,'verification.json')};
   await createStore(resolve(root,'data')).save(p);report.publication=await publishModule(p,'shipi',{client:c});assert.equal((await readPublished(p,'shipi',{client:c})).digest,report.publication.digest);report.backup=backup;report.savedRevision=number;
   await writeFile(resolve(out,'verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({published:report.publication,backup}));
  }finally{await c.close();}
 }
 before.hooks.close();after.hooks.close();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
