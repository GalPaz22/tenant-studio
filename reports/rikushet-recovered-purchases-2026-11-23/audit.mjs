import { MongoClient } from 'mongodb';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { TAKEOVER_STORES } from '../../tmp/semantix-real-analytics/lib/takeover-measurement.js';
import { allocateMerchandiseCents, compareProductMoney } from '../../tmp/semantix-real-analytics/lib/search-product-money.js';
const folder=new URL('./',import.meta.url), reference=JSON.parse(await readFile(new URL('dashboard.json',folder)));
const from=new Date(reference.purchases.window.from),to=new Date(reference.generatedAt),cutoff=+to-86400000;
const text=v=>v==null?'':String(v).trim(),browser=r=>text(r.session_id||r.sessionId),arm=r=>r.ab_tests?.semantix_takeover;
const at=r=>+new Date(r.received_at||r.created_at||r.timestamp),norm=v=>text(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const key=r=>JSON.stringify([browser(r),text(r.visit_id),text(r.search_id)]);
const identifier=v=>typeof v==='string'||typeof v==='number'?String(v).trim():typeof v?.toHexString==='function'?v.toHexString():'';
const source=await readFile(new URL('../../tmp/semantix-real-analytics/lib/takeover-analytics.js',import.meta.url),'utf8');
const identitySource=source.slice(source.indexOf('function identityRules(store)'),source.indexOf('\nconst recordedAt'));
assert.ok(identitySource.includes('orderSkus'));
const identity=new Function('identifier',`${identitySource}\nreturn identityRules;`)(identifier)(TAKEOVER_STORES.rikushet);
const attribution=await readFile(new URL('../../tmp/semantix-real-analytics/lib/search-product-purchases.js',import.meta.url),'utf8');
const marker="return { version: 'exact-product-same-visit-24h-v1', complete: measurable,";
assert.equal(attribution.split(marker).length,2);
const instrumented=attribution.replace(/^import[^\n]+\n/,'').replace('export function summarizePurchasedSearches','function summarizePurchasedSearches').replace(marker,"return { __audit:{contexts,lines,evidence}, version:'exact-product-same-visit-24h-v1', complete:measurable,");
const summarize=new Function('allocateMerchandiseCents','compareProductMoney',`${instrumented}\nreturn summarizePurchasedSearches;`)(allocateMerchandiseCents,compareProductMoney);
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:5,retryWrites:false});
try{
 await client.connect();const db=client.db('rikushet');
 const account=await client.db('users').collection('users').findOne({username:'rikushet'},{projection:{_id:0,'credentials.siteConfig.abTests':1},maxTimeMS:10000});
 const config=account.credentials.siteConfig.abTests.semantix_takeover;
 const head=await db.collection('semantix_module').findOne({_id:'rikushet:head'},{projection:{_id:0,revision:1,digest:1,publishedAt:1}});
 const date={$convert:{input:{$ifNull:['$received_at',{$ifNull:['$created_at','$timestamp']}]},to:'date',onError:null,onNull:null}};
 const filter={$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]}};
 const projection={_id:1,timestamp:1,received_at:1,created_at:1,search_started_at:1,session_id:1,sessionId:1,visit_id:1,search_id:1,event_id:1,click_id:1,order_id:1,ab_tests:1,event_type:1,interaction_type:1,query:1,search_query:1,query_source:1,product_id:1,product_name:1,product_url:1,card_path:1,source:1,is_ai:1,query_mode:1,search_link:1,searchMode:1,searchEngine:1,searchRevision:1,searchStatus:1,zero_results:1,deliveredIds:1,deliveredProducts:1,search_results:1,searchMetadata:1,page_url:1,page_path:1,referrer:1,referer:1,user_agent:1,items:1,total_price:1,currency:1,financial_status:1,status:1};
 const data={},sources={};
 await Promise.all([['queries','queries',{}],['product_clicks','clicks',{}],['tracking_events','carts',{event_type:'add_to_cart_confirmed'}],['checkout_events','orders',{event_type:'checkout_completed'}]].map(async([collection,name,extra])=>{
  data[name]=await db.collection(collection).find({$and:[filter,extra]},{projection,maxTimeMS:45000}).limit(200001).batchSize(3000).toArray();
  assert.ok(data[name].length<200001);sources[name]={collection,rows:data[name].length,truncated:false};console.error(`Read ${name}: ${data[name].length}`);
 }));
 const products=await db.collection('products').find({},{projection:{_id:0,id:1,sku:1,name:1,title:1,'siteCard.sku':1,'siteCard.productId':1},maxTimeMS:30000}).limit(10001).toArray();assert.ok(products.length<10001);
 const aliases=identity.productAliases(products),orderedSkus=new Set(data.orders.flatMap(o=>(o.items||[]).map(i=>text(i.id).toLowerCase())).filter(s=>TAKEOVER_STORES.rikushet.skuPattern.test(s)));
 const resolveProduct=r=>{const p=identity.productIdentity(r,aliases,orderedSkus);return p.startsWith('sku:')?p:'';};
 const report=summarize(data,{from,to,resolveProduct,pins:config.pins,complete:true,ordersAvailable:true});
 for(const a of ['semantix','native'])for(const f of ['searches','purchasedSearches','orders','value'])assert.deepEqual(report.groups[a][f],reference.purchases.groups[a][f],`Current reader agreement ${a}.${f}`);
 const trace=report.__audit, contexts=new Map(trace.contexts.map(c=>[c.key,c]));
 const matureLines=trace.lines.filter(l=>l.search.at<=cutoff&&contexts.has(l.search.key));
 const orderOrdinals=new Map();for(const l of matureLines)if(!orderOrdinals.has(l.order))orderOrdinals.set(l.order,orderOrdinals.size+1);
 const productId=r=>text(r?.id??r?.product_id??r?.sku??r);
 function deliveredIdentity(id){const raw=productId(id),resolved=resolveProduct({product_id:raw});return resolved|| (orderedSkus.has(raw.toLowerCase())?'sku:'+raw.toLowerCase():'');}
 const shapeQuery=q=>({loggedAt:new Date(at(q)).toISOString(),requestStartedAt:q.search_started_at||null,query:q.query,arm:arm(q),mode:q.searchMode||null,engine:q.searchEngine||null,revision:q.searchRevision??null,status:q.searchStatus??null,zeroResults:q.zero_results??null,
  deliveredIds:Array.isArray(q.deliveredIds)?q.deliveredIds:null,deliveredProductNames:Array.isArray(q.deliveredProducts)?q.deliveredProducts:null});
 const lines=[];
 for(const l of matureLines){
  const order=data.orders.find(o=>text(o.order_id)===l.order),orderTime=at(order);
  const clicks=trace.evidence.filter(e=>!e.confirmed&&e.search.key===l.search.key&&e.product===l.product&&e.lane===l.lane&&e.at<=orderTime).sort((a,b)=>b.at-a.at);
  const carts=trace.evidence.filter(e=>e.confirmed&&e.search.key===l.search.key&&e.product===l.product&&e.lane===l.lane&&e.at<=orderTime);
  const click=clicks[0]?.row||null,clickTime=click?at(click):null;
  const queries=data.queries.filter(q=>key(q)===l.search.key&&norm(q.query)===l.search.query&&arm(q)===l.search.arm&&(!click||at(q)<=clickTime+60000));
  const idLogs=queries.filter(q=>Array.isArray(q.deliveredIds));
  const delivered=idLogs.flatMap(q=>q.deliveredIds).map(deliveredIdentity).filter(Boolean);
  const queryResultProof=idLogs.length?delivered.includes(l.product)?'exact-sku-in-delivered-ids':'sku-not-found-in-logged-delivered-ids':'no-delivered-id-log';
  const sourceAgrees=click?l.search.arm==='semantix'?['inject','ai','rerank','zero-results','autocomplete'].includes(click.source):click.source==='native':null;
  const linkedCart=carts.find(c=>c.row.search_link==='clicked_result'&&clicks.some(e=>text(e.row.event_id||e.row._id)===text(c.row.click_id)));
  lines.push({order:orderOrdinals.get(l.order),arm:l.search.arm,lane:l.lane,query:l.search.query,sku:l.product.slice(4),product:l.name,value:l.value,currency:l.currency,
   searchAt:new Date(l.search.at).toISOString(),orderAt:new Date(orderTime).toISOString(),hasActualClick:!!click,
   click:click?{at:new Date(clickTime).toISOString(),clientAt:click.timestamp||null,productId:click.product_id,productUrl:click.product_url||click.card_path||null,source:click.source||null,searchLink:click.search_link,querySource:click.query_source||null,query:click.search_query,interaction:click.interaction_type||'click',sameBrowser:browser(click)===browser(order),sameVisit:click.visit_id===order.visit_id,sameArm:arm(click)===arm(order),sameSearch:click.search_id===l.search.id,beforeOrder:clickTime<=orderTime,
    pageUrl:click.page_url||click.page_path||null,referrer:click.referrer||click.referer||null}:null,
   cart:linkedCart?{at:new Date(linkedCart.at).toISOString(),searchLink:linkedCart.row.search_link,pointsToActualClick:true,skuMatches:true}:carts.length?{at:new Date(carts[0].at).toISOString(),searchLink:carts[0].row.search_link,pointsToActualClick:false,skuMatches:true}:null,
   sourceAgreesWithArm:sourceAgrees,resultProof:queryResultProof,queryLogs:queries.map(shapeQuery)});
 }
 const aggregate={};
 for(const a of ['semantix','native'])for(const lane of ['results','typed','autocomplete']){
  const ls=lines.filter(l=>l.arm===a&&l.lane===lane),orders=new Set(ls.map(l=>l.order)),withClick=new Set(ls.filter(l=>l.hasActualClick).map(l=>l.order));
  aggregate[a]||={};aggregate[a][lane]={orders:orders.size,lines:ls.length,ordersWithActualClick:withClick.size,ordersWithoutAnyClick:[...orders].filter(o=>!withClick.has(o)).length,linesWithoutClick:ls.filter(l=>!l.hasActualClick).length,
   linesWithLinkedConfirmedCart:ls.filter(l=>l.cart?.pointsToActualClick).length,clickSources:ls.reduce((m,l)=>{const k=l.click?.source||'no-click';m[k]=(m[k]||0)+1;return m;},{}),
   sourceArmMismatchLines:ls.filter(l=>l.hasActualClick&&!l.sourceAgreesWithArm).length,
   deliveredIdProof:ls.reduce((m,l)=>{m[l.resultProof]=(m[l.resultProof]||0)+1;return m;},{}),
   lineValue:Math.round(ls.reduce((n,l)=>n+(l.value||0),0)*100)/100};
 }
 const gasQueries=data.queries.filter(q=>/כירת\s+גז|כיר[יה]\s+גז/.test(q.query||'')).map(shapeQuery);
 const purchasedQueries=new Set(lines.filter(l=>l.arm==='semantix').map(l=>l.query));
 const nativeHistorical=[...purchasedQueries].map(query=>{const qs=data.queries.filter(q=>norm(q.query)===query&&arm(q)==='native'&&q.searchMode!=='typed');return {query,events:qs.length,zeroFlagEvents:qs.filter(q=>q.zero_results===true).length,nonzeroFlagEvents:qs.filter(q=>q.zero_results===false).length,samples:qs.filter(q=>q.zero_results===true).slice(0,5).map(shapeQuery)};});
 const out={nativeHistorical,at:new Date().toISOString(),scope:{observedUntil:to.toISOString(),matureCutoff:new Date(cutoff).toISOString(),from:from.toISOString()},head,sources,aggregate,lines,gasQueries,
  limitations:['A client click event and same-visit/order SKU chain are evidence of an actual tracked click, not a saved browser video or HTML snapshot.','Native query logs can contain auxiliary Semantix results and do not inventory all Magento native cards. Their absence from deliveredIds is not proof the native store showed zero results.','Delivered product names are not used as SKU identity evidence. Exact result-list membership is separately reported only when deliveredIds exist.']};
 const forbidden=new Set(['session_id','sessionId','visit_id','search_id','click_id','event_id','order_id','__audit']);
 function privacy(o){if(!o||typeof o!=='object')return;for(const[k,v]of Object.entries(o)){assert.ok(!forbidden.has(k),k);privacy(v);}}privacy(out);
 await writeFile(new URL('audit.json',folder),JSON.stringify(out,null,2),{mode:0o600});
 console.log(JSON.stringify({scope:out.scope,head,aggregate,gas:lines.filter(l=>/כירת גז/.test(l.query)),exceptions:lines.filter(l=>!l.hasActualClick||!l.sourceAgreesWithArm||l.resultProof==='sku-not-found-in-logged-delivered-ids')},null,2));
}finally{await client.close();}
