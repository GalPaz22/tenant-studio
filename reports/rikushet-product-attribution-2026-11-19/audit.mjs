import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile} from 'node:fs/promises';
import {attribute,time} from './attribution.mjs';
const to=new Date(process.argv[2]||Date.now()),readFrom=new Date('2026-11-11T22:00:00Z');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
const folder=new URL('./',import.meta.url);
try{
 await c.connect();const db=c.db('rikushet');
 const user=await c.db('users').collection('users').findOne({username:'rikushet'},{projection:{_id:0,'credentials.siteConfig.abTests':1}});
 const cfg=user.credentials.siteConfig.abTests.semantix_takeover;
 if(cfg.sticky!==false||cfg.variants[0].id!=='semantix')throw Error('Assignment algorithm needs review');
 const data={},sources={};
 const projection={_id:0,query:1,search_query:1,session_id:1,sessionId:1,search_id:1,visit_id:1,search_link:1,click_id:1,event_id:1,product_id:1,catalog_product_id:1,product_name:1,product_url:1,card_path:1,items:1,received_at:1,user_agent:1,timestamp:1,created_at:1,search_started_at:1,event_type:1,ab_tests:1,order_id:1,total_price:1,currency:1,financial_status:1,status:1,searchMode:1,searchEngine:1,searchRevision:1};
 const date={$convert:{input:{$ifNull:['$received_at',{$ifNull:['$created_at','$timestamp']}]},to:'date',onError:null,onNull:null}};
 const filter={$expr:{$and:[{$gte:[date,readFrom]},{$lt:[date,to]}]}};
 await Promise.all([['queries','queries',{}],['product_clicks','clicks',{}],['tracking_events','confirmed',{event_type:'add_to_cart_confirmed'}],['checkout_events','orders',{event_type:'checkout_completed'}],['tracking_events','exposures',{event_type:'ab_exposure'}],['cart','carts',{event_type:'add_to_cart'}]].map(async([name,kind,extra])=>{
  const rows=await db.collection(name).aggregate([{$match:{...filter,...extra}},{$limit:100001},{$project:projection}],{maxTimeMS:30000,batchSize:2000}).toArray();if(rows.length>100000)throw Error('Source truncated: '+kind);data[kind]=rows;sources[kind]={collection:name,rows:rows.length,truncated:false};console.error('Read '+kind+': '+rows.length);
 }));
 data.products=await db.collection('products').find({},{projection:{_id:0,id:1,ItemID:1,sku:1,SKU:1,name:1,url:1,link:1,permalink:1}}).limit(10001).toArray();if(data.products.length>10000)throw Error('Catalog truncated');
 const percent=100*cfg.variants[0].weight/cfg.variants.reduce((n,v)=>n+v.weight,0);
 const config={enabled:cfg.enabled,sticky:cfg.sticky,updatedAt:cfg.updatedAt,variants:cfg.variants,pinnedBrowsers:Object.keys(cfg.pins||{}).length};
 const afterSplit=attribute(data,{from:cfg.updatedAt,to,pins:cfg.pins,percent});
 const week=attribute(data,{from:readFrom,to,pins:cfg.pins,percent});
 const previous=attribute(data,{from:cfg.updatedAt,to:new Date('2026-11-18T09:34:12.518Z'),pins:cfg.pins,percent});
 const report={generatedAt:to.toISOString(),sources,config,afterSplit,week,previousMorningSameDefinition:previous,methodology:{unit:'Distinct visitor + visit_id + search_id. Query log retries/pagination with the same context count once.',attribution:'Exact SKU of a clicked search result or proven confirmed add is present in completed-order items; same browser, same visit and same recorded group; click/add precedes purchase; maximum 24 hours from search. Last eligible product touch wins. Mere shared browser or last search_id on an order gives no credit.',sku:'Exact case-normalized SKU/path or unambiguous catalog id mapping; no names, model prefixes, color-family or fuzzy matching.',maturity:'Only searches at least 24 hours old enter mature denominators and numerators. Their attributed purchase must occur within 24h of that specific search.',lanes:'Full results, typed results and autocomplete reported separately. Autocomplete without a logged query may prove product origin but cannot enter the logged-search denominator.',value:'Only matched order lines, quantity × recorded line price, separated by recorded currency; not the full basket, net revenue or refund-adjusted sales. Prices are as recorded and may exclude VAT.',privacy:'No raw session, visitor, search, click or order identifiers are persisted; order is a report-local ordinal. No customer contact fields are read.'}};
 await writeFile(new URL('audit.json',folder),JSON.stringify(report,null,2));
 console.log(JSON.stringify({generatedAt:report.generatedAt,sources,config,current:afterSplit.current,mature24h:afterSplit.mature24h,fullResultsMature24h:afterSplit.fullResultsMature24h,buckets:afterSplit.buckets,orders:afterSplit.orders,diagnostics:afterSplit.diagnostics,queries:afterSplit.queries.filter(q=>q.convertingSearches>0),lineEvidence:afterSplit.lineEvidence,previous:previous.current},null,2));
}finally{await c.close();}
