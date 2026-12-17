// Steimatzky A/B monitor: Semantix (20%) vs native search, read only.
//   node exports/steimatzky-cdn/monitor.mjs [--from 2026-11-21T19:10:00Z] [--to ISO] [--percent 20]
// Defaults: from the restore (21.11.2026 19:10 UTC) until now. Writes reports/steimatzky/<date>.md and appends one line
// to reports/steimatzky/history.jsonl, so the month-end report is the same run over the whole window.
import {MongoClient} from 'mongodb';
import dotenv from 'dotenv';
import fs from 'node:fs';
import {summarizeRollout} from '../../core/rollout-report.mjs';
dotenv.config({path:new URL('../../.env',import.meta.url).pathname});
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:d;};
const from=new Date(arg('from','2026-11-21T19:10:00Z')),to=new Date(arg('to',new Date().toISOString())),percent=Number(arg('percent',20));
const days=Math.max(1,Math.ceil((to-from)/864e5));
const client=new MongoClient(process.env.MONGODB_URI);await client.connect();const db=client.db('steimatzky');
const date={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
const proj={_id:0,session_id:1,sessionId:1,search_id:1,visit_id:1,search_link:1,click_id:1,event_id:1,query:1,searchMode:1,product_id:1,product_name:1,product_url:1,card_path:1,items:1,received_at:1,user_agent:1,timestamp:1,created_at:1,event_type:1,ab_tests:1,order_id:1,total_price:1,currency:1,financial_status:1,status:1,'shopify_data.financial_status':1};
const read=(name,extra={})=>db.collection(name).aggregate([{$match:{$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]},...extra}},{$project:proj}],{maxTimeMS:60000,allowDiskUse:true}).toArray();
const [exposures,confirmed,queries,clicks,carts,checkouts,conv]=await Promise.all([read('tracking_events',{event_type:'ab_exposure'}),read('tracking_events',{event_type:'add_to_cart_confirmed'}),read('queries'),read('product_clicks'),read('cart',{event_type:'add_to_cart'}),read('checkout_events'),db.collection('concierge_conversations').countDocuments({created_at:{$gte:from,$lt:to}}).catch(()=>null)]);
await client.close();
const r=summarizeRollout({exposures,queries,clicks,carts,confirmed,checkouts},{from:from.toISOString(),to:to.toISOString(),days,expectedShare:percent/100,assignment:{percent,pins:{}}});
const pct=x=>x==null?'–':(x*100).toFixed(1)+'%',n=x=>x==null?'–':Number(x).toLocaleString('en');
const z=c=>c?`${c.lift==null?'–':(c.lift>=0?'+':'')+(c.lift*100).toFixed(1)+'%'} (z ${c.z==null?'–':c.z.toFixed(2)}${c.significant?', significant':''})`:'–';
const S=r.semantix,N=r.native,L=r.lift,q=r.quality;
const row=(label,f)=>`| ${label} | ${f(S)} | ${f(N)} |`;
const md=`# Steimatzky: Semantix vs native search
Window ${r.from.slice(0,16)} → ${r.to.slice(0,16)} UTC (${days} d). Split ${percent}% Semantix, bots excluded.

**Data quality:** ${q.attributable?'attributable':'NOT attributable yet: '+q.reasons.join(', ')} · split ${pct(q.split.share)} vs expected ${pct(q.split.expectedShare)} (z ${q.split.z?.toFixed(2)??'–'}) · delivery: ${q.delivery?`${q.delivery.gotNative} of ${q.delivery.semantixVisitors} Semantix visitors got native`:'–'}

| | Semantix | Native |
|---|---|---|
${row('Visitors',s=>n(s.visitors))}
${row('Searchers',s=>n(s.searchers))}
${row('Searches',s=>n(s.searches))}
${row('Searchers who clicked',s=>pct(s.searchClickRate))}
${row('Searchers who added to cart (confirmed)',s=>pct(s.searchConfirmedCartRate))}
${row('Searchers who bought',s=>pct(s.searchConversion))}
${row('Orders / revenue ₪',s=>`${n(s.orders)} / ${n(s.revenue)}`)}
${row('Revenue per visitor ₪',s=>s.revenuePerVisitor==null?'–':s.revenuePerVisitor.toFixed(2))}
${row('Proven orders (search → click → add → order)',s=>`${n(s.provenOrders)} / ₪${n(s.provenOrderRevenue)}`)}
${row('Search visits with a proven click',s=>pct(s.searchVisitClickRate))}
${row('Search visits with a proven add',s=>pct(s.searchVisitCartRate))}

**Semantix vs native (relative):** searcher click ${z(L.searchClickRate)} · searcher confirmed add ${z(L.searchConfirmedCartRate)} · searcher purchase ${z(L.searchConversion)} · visit proven add ${z(L.searchVisitCartRate)}

Concierge conversations in window: ${conv==null?'–':n(conv)}. Store's own chatbot is not measured here.
`;
fs.mkdirSync(new URL('../../reports/steimatzky/',import.meta.url),{recursive:true});
const dir=new URL('../../reports/steimatzky/',import.meta.url).pathname;
fs.writeFileSync(dir+new Date().toISOString().slice(0,10)+'.md',md);
fs.appendFileSync(dir+'history.jsonl',JSON.stringify({at:new Date().toISOString(),from:r.from,to:r.to,quality:q,semantix:S,native:N,lift:L,conciergeConversations:conv})+'\n');
console.log(md);
