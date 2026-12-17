// Uses the merchant's public search-only storefront key in memory. Preview suppresses shopper analytics.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
const folder='reports/beautics-search-2026-11-18',API='https://api.semantix-ai.com';
const followup=process.argv.includes('--followup');
const activity=JSON.parse(await readFile(folder+'/activity.json','utf8'));
const catalog=JSON.parse(await readFile(folder+'/catalog.json','utf8'));
const publishedProfile=JSON.parse(await readFile(folder+'/published-profile.json','utf8'));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
let key,control;
try{await c.connect();const u=await c.db('users').collection('users').findOne({dbName:'woo-beautics-shop-co-il',apiKey:{$type:'string',$ne:''}},{projection:{_id:0,apiKey:1,semantix:1,collections:1}});if(!u)throw Error('Merchant missing');key=u.apiKey;control=u.semantix;}finally{await c.close();}
// Verify the credential and destination against the merchant's actual public storefront before any API request.
const html=await(await fetch('https://www.beautics-shop.co.il/')).text();
const configMatch=html.match(/var SemantixAC\s*=\s*(\{[^\n]+?\});/);
if(!configMatch)throw Error('Public storefront config not found');
const publicConfig=JSON.parse(configMatch[1]);
if(publicConfig.apiBase!==API||publicConfig.apiKey!==key)throw Error('API destination or key differs from public storefront');
const headers={'content-type':'application/json','x-api-key':key,'x-semantix-preview':'dashboard'};
const report={at:new Date().toISOString(),preview:true,publicStorefrontVerified:{url:'https://www.beautics-shop.co.il/',config:'SemantixAC',apiBase:publicConfig.apiBase,keyMatches:true},control,head:activity.heads[0],searches:[],autocomplete:[],pagination:[],legacy:[]};
const brief=p=>({id:p.id,title:p.title||p.name||p.suggestion,price:p.price,stockStatus:p.stockStatus,hidden:p.hidden,matchQuality:p.matchQuality,url:p.url});
const save=()=>writeFile(folder+(followup?'/live-followup.json':'/live-verification.json'),JSON.stringify(report,null,2));
async function request(path,body){const start=Date.now();try{const r=await fetch(API+path,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(45000)}),t=await r.text();let b,error;try{b=JSON.parse(t);}catch{error='Non-JSON response';}return {http:r.status,tenant:r.headers.get('x-semantix-tenant'),engine:r.headers.get('x-search-engine'),decision:r.headers.get('x-semantix-decision'),ms:Date.now()-start,body:b,...(error?{error}:{} )};}catch(e){return {error:e.name+': '+e.message,ms:Date.now()-start};}}
const popular=activity.queries.slice(0,25).map(x=>x.query),zeros=activity.queries.filter(x=>x.zero).map(x=>x.query);
const probes=['לק סגול','לק אדום מנצנץ','מכונת שיוף עד 500','טופ מתפשט','טופ ללא נטרול','כפפות שחורות','לק ג׳ל לאלרגיות','CP-10','cp10','NE-10-8','ne108','zxqv999999','טיפסים סילקון','ראש הסרה קרבייט'];
const queries=followup?['פיקסר','טופ','טופ מתפשט','ראש הסרה קרבייט','9219','מק״ט 9219','מקט 9219','567','פרו 32','build up pro 28','290']:[...new Set([...popular,...zeros,...probes])];
let next=0;
async function worker(){for(;;){const i=next++;if(i>=queries.length)return;const query=queries[i],r=await request('/search',{query,modern:true,limit:24});const b=r.body||{},ps=b.products||b.matches||(Array.isArray(b)?b:[]),{body,...meta}=r;
 const row={query,...meta,total:b.total??b.pagination?.totalAvailable,returned:ps.length,status:b.status,message:b.message,metadata:b.metadata,top:ps.map(brief),nextToken:b.pagination?.nextToken};report.searches.push(row);console.log(JSON.stringify({...row,top:row.top.slice(0,3),metadata:{phase:b.metadata?.phase,llmUsed:b.metadata?.llmUsed,failureReason:b.metadata?.failureReason}}));await save();}}
await Promise.all([worker(),worker()]);
for(const query of (followup?['מק״ט 9219','9219']:['טופ','build up pro','כפפות','שואב','לק סגול','טופ מתפשט','567','פרו 32','build up pro 28','CP-10','cp10','NE-10-8','ne108','zxqv999999'])){const r=await request('/autocomplete?'+new URLSearchParams({query,limit:'8'}));const {body,...meta}=r;report.autocomplete.push({query,...meta,top:Array.isArray(body)?body.map(brief):[],bodyError:Array.isArray(body)?undefined:body});await save();}
for(const query of (followup?[]:['טופ','לק סגול','build up pro'])){const first=report.searches.find(x=>x.query===query);if(!first||first.error)continue;const ids=first.top.map(x=>x.id);let token=first.nextToken,pages=1,error=null;
 while(token&&pages<30){const r=await request('/search/load-more?'+new URLSearchParams({token,limit:'24'}));if(r.http!==200){error=r;break;}const b=r.body,ps=b.products||b.matches||[];ids.push(...ps.map(p=>p.id));token=b.pagination?.nextToken;pages++;}
 report.pagination.push({query,total:first.total,pages,returned:ids.length,unique:new Set(ids).size,complete:!token,duplicates:ids.length-new Set(ids).size,error});await save();}
for(const query of (followup?[]:['טופ','לק סגול'])){const r=await request('/search',{query,limit:12}),{body,...meta}=r;report.legacy.push({query,...meta,isArray:Array.isArray(body),returned:Array.isArray(body)?body.length:0});await save();}
const byId=new Map(catalog.map(p=>[String(p.id),p]));
report.outOfStockPolicy=publishedProfile.pipeline?.outOfStock;
report.availabilityObservations=[];
report.issues=report.searches.flatMap(r=>{const out=[];if(r.error||r.http!==200)out.push({query:r.query,kind:'http',http:r.http,error:r.error});if(!r.error&&r.tenant!=='tenant-b553bbf7@'+report.head.revision)out.push({query:r.query,kind:'wrong-engine',tenant:r.tenant});if(r.metadata?.functionErrors?.length)out.push({query:r.query,kind:'function-error',errors:r.metadata.functionErrors});for(const p of r.top){const source=byId.get(String(p.id))||byId.get(String(p.id).split(':').pop());if(p.hidden||source?.hidden)out.push({query:r.query,kind:'hidden-product',product:p});if(p.stockStatus==='outofstock'||source?.stockStatus==='outofstock'){const observation={query:r.query,kind:'out-of-stock',product:p,sourceStock:source?.stockStatus};report.availabilityObservations.push(observation);if(report.outOfStockPolicy==='exclude')out.push(observation);}}return out;});
report.completedAt=new Date().toISOString();await save();console.log(JSON.stringify({finished:true,searches:report.searches.length,autocomplete:report.autocomplete.length,pagination:report.pagination,issues:report.issues}));
