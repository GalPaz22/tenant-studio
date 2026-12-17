// Exhaust the public "all products" listing at the merchant's robots.txt pace.
// Durable page checkpoints; preserve the existing demo/profile and production stores.
import 'dotenv/config';
import {mkdir,readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createStore} from '../store.mjs';
import {fetchOrigin,isChallenge} from '../core/site-mirror.mjs';
import {robotsRules,robotsAllows} from '../core/site-crawler.mjs';
import {hash} from '../core/catalog.mjs';
import {createDraftRuntime} from '../runtime.mjs';
import {parseToylandListing,TOYLAND_ORIGIN as origin} from '../core/tenants/toyland-catalog.mjs';

const report=resolve('reports/toyland-demo/full-catalog'),dataDir=resolve(process.env.STUDIO_DATA_DIR||'data');
await mkdir(resolve(report,'pages'),{recursive:true});
const statePath=resolve(report,'status.json'),lockPath=resolve(report,'worker.pid');
let lock;
try{lock=await open(lockPath,'wx');}catch(e){
 if(e.code!=='EEXIST')throw e;
 const pid=Number(await readFile(lockPath,'utf8'));let alive=false;try{process.kill(pid,0);alive=true;}catch{}
 if(alive)throw Error('Toyland catalog import is already running');
 await unlink(lockPath);lock=await open(lockPath,'wx');
}
await lock.writeFile(String(process.pid));await lock.close();
const atomic=async(path,value)=>{await writeFile(path+'.tmp',JSON.stringify(value));await rename(path+'.tmp',path);};
const store=createStore(dataDir),all=new Map();
let state;
try{state=JSON.parse(await readFile(statePath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
state??={projectId:JSON.parse(await readFile('reports/toyland-demo/project.json','utf8')).id,status:'pending',pages:[],nextUrl:origin+'/search?items=all',expectedTotal:null,startedAt:new Date().toISOString(),lastFetchAt:0,errors:[],warnings:[]};
let stop=false;process.on('SIGTERM',()=>{stop=true;});process.on('SIGINT',()=>{stop=true;});
let rules={rules:[],delay:10};
async function get(url){
 if(!robotsAllows(rules,url))throw Error('robots.txt disallows '+new URL(url).pathname);
 const delay=Math.max(10000,(rules.delay||0)*1000),wait=state.lastFetchAt+delay-Date.now();
 if(wait>0)await new Promise(r=>setTimeout(r,wait));
 state.lastFetchAt=Date.now();await atomic(statePath,state);
 const r=await fetchOrigin(url,{accept:'text/html,application/xml;q=0.9,*/*;q=0.8'});
 if(isChallenge(r)||[403,429,503].includes(r.status))throw Error('The store requested a pause (HTTP '+r.status+')');
 if(r.status!==200)throw Error('Catalog source HTTP '+r.status);
 const text=r.body.toString();if(/id=["']page_no_referer|class=["']limit_no_referer/.test(text))throw Error('The storefront did not return the catalog page');
 return text;
}
async function updateDemo(final=false){
 const project=await store.read(state.projectId);
 const prior=project.fullCatalogImport?.startedAt;
 if(!prior)await writeFile(resolve(report,'original-project.json'),JSON.stringify(project),{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
 const merged=new Map((project.catalog?.products||[]).map(p=>[p.id,p]));
 for(const [id,row] of all){const old=merged.get(id);merged.set(id,{...row,categories:row.categories.length?row.categories:old?.categories||[],sku:row.sku||old?.sku||''});}
 // Only an exhausted, verified listing may remove previous sample products.
 const rows=final?[...all.values()].map(row=>merged.get(row.id)):[...merged.values()];
 const revision=project.revisions.at(-1);
 project.catalog={products:rows,count:rows.length,complete:final,source:'toyland-public-all-products',fetchedAt:new Date().toISOString()};
 project.productCards=null;project.searchIndex=null;project.productCardsProfileHash=null;
 const runtime=createDraftRuntime(project,revision);
 project.productCards=runtime.products;project.searchIndex=runtime.index;project.productCardsProfileHash=hash(revision.profile);
 project.fullCatalogImport={startedAt:state.startedAt,status:state.status,products:all.size,expectedTotal:state.expectedTotal,pagesRead:state.pages.length,updatedAt:new Date().toISOString(),estimatedRemainingMinutes:state.expectedTotal?Math.ceil((Math.ceil(state.expectedTotal/12)-state.pages.length)*Math.max(10,rules.delay||10)/60):null,errors:state.errors};
 project.demoSample={...project.demoSample,complete:final,count:rows.length,source:'public-all-products-listing',scopeNote:final?'הקטלוג הציבורי המלא לפי מיצוי עמודי כל המוצרים':'ייבוא הקטלוג המלא מתבצע; המוצרים שנקראו כבר זמינים בחיפוש'};
 project.storeContext={...project.storeContext,summary:final?`דמו חיפוש על ${rows.length} מוצרים מהקטלוג הציבורי של טוילנד. זמינות המלאי לא אומתה; המחירים נצפו בזמן הייבוא.`:`דמו חיפוש טוילנד. הייבוא המלא מתבצע: ${all.size} מתוך ${state.expectedTotal??'מספר לא ידוע'} מוצרים נקראו. זמינות המלאי לא אומתה.`};
 if(!prior||final)project.messages.push({role:'assistant',text:final?`הייבוא המלא הסתיים: ${all.size.toLocaleString('he-IL')} מוצרים נקראו מכל עמודי הקטלוג הציבורי. הדמו עודכן ונבנה אינדקס חדש. זמינות המלאי לא אומתה.`:`החל ייבוא מלא של הקטלוג הציבורי (${state.expectedTotal?.toLocaleString('he-IL')} מוצרים). ההתקדמות נשמרת, והדמו מתעדכן תוך כדי הייבוא. הקצב מכבד את robots.txt של האתר.`});
 project.updatedAt=new Date().toISOString();await store.save(project);
}
try{
 for(const page of state.pages){const saved=JSON.parse(await readFile(resolve(report,'pages',page.file),'utf8'));for(const row of saved.rows){if(all.has(row.id))throw Error('Repeated product in saved pages: '+row.id);all.set(row.id,row);}}
 if(state.status==='complete'){console.log('Catalog import already completed:',all.size);process.exitCode=0;}
 else{
  rules=robotsRules(await get(origin+'/robots.txt'));state.crawlDelaySeconds=Math.max(10,rules.delay||10);state.status='running';state.errors=[];await atomic(statePath,state);
  const seenUrls=new Set(state.pages.map(p=>p.url)),seenHashes=new Set(state.pages.map(p=>p.idsHash));
  while(state.nextUrl&&!stop){
   const url=state.nextUrl;if(seenUrls.has(url))throw Error('Pagination returned an already-read page');
   const html=await get(url),parsed=parseToylandListing(html,url);
   if(!parsed.cardCount||!parsed.total||parsed.errors.length)throw Error('Incomplete catalog page: '+JSON.stringify({page:state.pages.length+1,cards:parsed.cardCount,total:parsed.total,errors:parsed.errors}));
   if(state.expectedTotal===null)state.expectedTotal=parsed.total;
   if(parsed.total!==state.expectedTotal)throw Error('Catalog membership changed during import; refusing to mark it complete');
   const idsHash=hash(parsed.rows.map(p=>p.id));if(seenHashes.has(idsHash))throw Error('The source repeated a page');
   const overlap=parsed.rows.filter(p=>all.has(p.id));if(overlap.length)throw Error('Products moved between source pages: '+overlap.map(p=>p.id).join(','));
   const file=String(state.pages.length+1).padStart(5,'0')+'.json',saved={url,observedAt:new Date().toISOString(),total:parsed.total,rows:parsed.rows,contentHash:hash(html)};
   await atomic(resolve(report,'pages',file),saved);
   for(const row of parsed.rows)all.set(row.id,row);
   state.pages.push({file,url,idsHash,count:parsed.rows.length});state.nextUrl=parsed.next;state.products=all.size;state.updatedAt=new Date().toISOString();seenUrls.add(url);seenHashes.add(idsHash);
   await atomic(statePath,state);
   if(state.pages.length===1||state.pages.length%50===0)await updateDemo();
   console.log(JSON.stringify({pages:state.pages.length,products:all.size,total:state.expectedTotal,next:!!state.nextUrl}));
  }
  if(stop){state.status='paused';await atomic(statePath,state);await updateDemo();}
  else{
   if(all.size!==state.expectedTotal)throw Error(`Listing exhausted with ${all.size}/${state.expectedTotal} unique products`);
   // Recheck the public count after exhaustive pagination; retain source timing limits.
   const verify=parseToylandListing(await get(origin+'/search?items=all'),origin+'/search?items=all');
   if(verify.total!==state.expectedTotal||verify.rows.some(r=>!all.has(r.id)))throw Error('The catalog changed at final verification');
   state.status='complete';state.finishedAt=new Date().toISOString();await atomic(statePath,state);await updateDemo(true);
  }
 }
}catch(e){state.status='needs_attention';state.errors.push({at:new Date().toISOString(),message:e.message});await atomic(statePath,state);if(all.size)await updateDemo();console.error(e.message);process.exitCode=1;}
finally{await unlink(lockPath).catch(()=>{});}
