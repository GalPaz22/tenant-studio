import {MongoClient} from 'mongodb';
import {ROLLOUT_TEST,readRollout} from './takeover-control.mjs';

// What the rollout did: the store's own event collections, split by the visitor's group in the Semantix / native test.
//   tracking_events  ab_exposure — one per visitor, group and day (every visitor, whether or not they searched)
//   queries          searches (Semantix /search, and the native group's searches registered in shadow mode)
//   product_clicks   clicks on result cards
//   cart             add_to_cart
//   checkout_events  checkout_initiated / checkout_completed (the Shopify web pixel, the WooCommerce order page)
// A visitor's group is their bucket: the engine's hash of the visitor id against the split's percentage (options.assignment),
// so every visitor of the window counts in both groups alike, whichever events happen to carry a group. Without a split to
// compute it from, it is the group of their exposures; cart and checkout events carry it too and fill in for visitors whose
// exposure fell outside the window. Bucket = intended group: a Semantix visitor can still have got the store's search
// (the "<variant>:fallback" first page), quality.delivery counts them, and they pull the gap towards zero. The comparison that matters is among searchers: of the visitors who searched, how many
// bought — the only step the two groups experience differently.
// Left out of both groups: bots (a crawler has a new visitor id on every visit), pinned visitors, and when groups come from
// exposures, visitors seen in both groups in the window (conflicts) and "<variant>:fallback" / ":pinned" events.
// quality says whether the numbers can carry a claim yet: verified orders exist, the split matches its weights, few
// conflicts. Until then a difference between the groups is not attributable to the takeover.

const session=r=>String(r.session_id||r.sessionId||'');
const time=r=>new Date(r.timestamp||r.created_at).getTime();
const group=r=>{const v=r.ab_tests?.[ROLLOUT_TEST];return v==='semantix'||v==='native'?v:null;};
const PAID_OUT=/refunded|voided|cancel/i;
const BOT=/bot\b|bot\/|crawl|spider|slurp|lighthouse|headless|facebookexternalhit|bingpreview|ahrefs|semrush/i;
const human=r=>!BOT.test(String(r.user_agent||''));

// The engine's bucket for a visitor in a sticky:false test (hashToUnit + pickVariant): FNV-1a of "<visitor id>:<test>".
export function bucketOf(visitor,percent){
 let h=0x811c9dc5;const id=visitor+':'+ROLLOUT_TEST;
 for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,0x01000193);}
 return (h>>>0)/4294967296*100<percent?'semantix':'native';
}

export function reportOptions(a={},now=Date.now()){
 const days=Number(a.days??14);if(!Number.isInteger(days)||days<1||days>90)throw Error('טווח הדוח: בין יום ל־90 ימים');
 return {from:new Date(now-days*864e5).toISOString(),to:new Date(now).toISOString(),days};
}

// Two-proportion z test; |z| ≥ 1.96 is the usual 95% line. With few purchases it says "not yet" for a long time — which is the truth.
export function compare(a,b){
 if(!a.n||!b.n)return null;
 const pa=a.x/a.n,pb=b.x/b.n,p=(a.x+b.x)/(a.n+b.n),se=Math.sqrt(p*(1-p)*(1/a.n+1/b.n));
 return {lift:pb>0?(pa-pb)/pb:null,z:se>0?(pa-pb)/se:null,significant:se>0&&Math.abs((pa-pb)/se)>=1.96};
}

// Sample-ratio check: with the split's real share, is this many visitors in Semantix a matter of chance? |z| ≥ 3.
export function splitCheck(semantix,native,expectedShare){
 const n=semantix+native;if(!n||expectedShare===null||expectedShare===undefined||expectedShare<=0||expectedShare>=1)return {semantix,native,share:n?semantix/n:null,expectedShare:expectedShare??null,z:null,mismatch:false};
 const z=(semantix-n*expectedShare)/Math.sqrt(n*expectedShare*(1-expectedShare));return {semantix,native,share:semantix/n,expectedShare,z,mismatch:Math.abs(z)>=3};
}

// The proof that a click or a confirmed add to cart came from a search, from the stored rows alone. The engine only claims
// the link (search_link, search_id, click_id); here each claim has to hold:
//   the search   a logged search with that id, of the same visitor, not after the event (a typed list shows cards while its
//                search is still running, hence the minute)
//   the click    results_page or autocomplete, on such a search
//   the add      results_page on such a search, or clicked_result: a proven click, same visitor, same visit, same search,
//                same product, before the add
//   the order    an item of it is a product of a proven add of the same visitor, before the order. An order names SKUs, an
//                add a store id, so they meet on the address: the last part of card_path or of the click's product_url. A
//                digital edition has an SKU of its own, so the name of the clicked product counts too
// typed_results is a pick from the list shown while typing. That pick logs its own search (searchMode 'typed'), so it proves
// the pick but no search before it. It counts apart from the rest: the store's own search has no such list to compare.
// autocomplete has no search row of its own (/autocomplete isn't logged per keystroke). Events without search_link, all of
// them before the engine sent it, prove nothing. Server clocks only: received_at, created_at, a search's timestamp.
const SEARCH_LOG_LAG_MS=60000;
const serverTime=r=>new Date(r.received_at||r.created_at||r.timestamp).getTime();
const pagePath=u=>{try{return new URL(u,'https://store.invalid').pathname;}catch{return '';}};
export function proveSearchLinks({queries=[],clicks=[],confirmed=[]}){
 const searches=new Map();
 for(const r of queries){if(!r.search_id)continue;const at=serverTime(r),s=searches.get(r.search_id);if(!s||at<s.at)searches.set(r.search_id,{at,session:session(r),query:r.query||null,typed:r.searchMode==='typed'});}
 const searchFailure=r=>{if(!r.search_id)return 'no-search-id';const s=searches.get(r.search_id);if(!s)return 'search-not-logged';if(s.session!==session(r))return 'search-of-another-visitor';return s.at-SEARCH_LOG_LAG_MS>serverTime(r)?'search-after-event':null;};
 const proofs=new Map(),byId=new Map();
 const claimed=r=>r.search_link&&r.search_link!=='none';
 for(const r of clicks){
  if(r.event_id)byId.set(r.event_id,r);if(!claimed(r))continue;
  proofs.set(r,{proven:r.search_link==='autocomplete'?!!r.search_id:!searchFailure(r),failure:r.search_link==='autocomplete'?(r.search_id?null:'no-search-id'):searchFailure(r),typed:r.search_link==='typed_results'});
 }
 for(const r of confirmed){
  if(!claimed(r))continue;
  let failure,typed=r.search_link==='typed_results';
  if(r.search_link==='results_page'||typed)failure=searchFailure(r);
  else{
   const k=byId.get(r.click_id);typed=!!proofs.get(k)?.typed;
   failure=!k?'click-not-found':!proofs.get(k)?.proven?'click-not-proven':session(k)!==session(r)?'click-of-another-visitor':!r.visit_id||k.visit_id!==r.visit_id?'click-in-another-visit':k.search_id!==r.search_id?'click-of-another-search':serverTime(k)>serverTime(r)?'click-after-add':k.product_id!==r.product_id&&pagePath(k.product_url)!==pagePath(r.product_url)?'click-on-another-product':null;
  }
  proofs.set(r,{proven:!failure,failure,typed});
 }
 return {proofs,searches};
}
const lastPart=u=>u?pagePath(u).split('/').filter(Boolean).pop()||'':'';
const nameKey=name=>name?'name:'+String(name).trim():'';
export function proveOrders({orders=[],clicks=[],confirmed=[],proofs}){
 const byId=new Map(clicks.filter(r=>r.event_id).map(r=>[r.event_id,r])),adds=new Map();
 for(const r of confirmed){const p=proofs.get(r);if(!p?.proven)continue;const s=session(r),click=byId.get(r.click_id),mine=adds.get(s)||adds.set(s,new Map()).get(s);for(const key of [lastPart(r.card_path)||lastPart(click?.product_url)||lastPart(r.product_url),nameKey(click?.product_name)])if(key)(mine.get(key)||mine.set(key,[]).get(key)).push({at:serverTime(r),typed:!!p.typed,search_id:r.search_id});}
 const result=new Map();
 for(const o of orders){
  const mine=adds.get(session(o));if(!mine)continue;
  const at=serverTime(o),items=[];
  for(const item of o.items||[]){const add=[...(mine.get(String(item.sku||item.id))||[]),...(mine.get(nameKey(item.name))||[])].filter(a=>a.at<=at).sort((a,b)=>a.typed-b.typed)[0];if(add)items.push({id:String(item.sku||item.id),name:item.name||null,value:(Number(item.price)||0)*(Number(item.quantity)||1),typed:add.typed,search_id:add.search_id});}
  if(items.length)result.set(o,{items,typed:items.every(i=>i.typed),value:Math.round(items.reduce((n,i)=>n+i.value,0)*100)/100});
 }
 return result;
}

export function summarizeRollout({exposures=[],queries=[],clicks=[],carts=[],confirmed=[],checkouts=[]},options){
 const inWindow=r=>time(r)>=Date.parse(options.from)&&time(r)<Date.parse(options.to);
 const of=new Map(),both=new Set();let bots=0;
 const assign=r=>{const s=session(r),g=group(r);if(!s||!g)return;if(of.has(s)&&of.get(s)!==g)both.add(s);of.set(s,g);};
 const seen=exposures.filter(inWindow),botIds=new Set(seen.filter(r=>!human(r)).map(session));bots=botIds.size;
 const purchases=checkouts.filter(inWindow).filter(human),activity=[...carts.filter(inWindow).filter(human),...purchases];
 const byBucket=options.assignment,delivery={semantixVisitors:0,gotNative:0};
 if(byBucket){
  const pins=byBucket.pins||{},served=new Map();
  for(const r of [...seen,...queries.filter(inWindow),...clicks.filter(inWindow),...activity,...confirmed.filter(inWindow).filter(human)]){const s=session(r);if(s&&!botIds.has(s)&&!Object.hasOwn(pins,s))of.set(s,bucketOf(s,byBucket.percent));}
  for(const r of seen){const v=String(r.ab_tests?.[ROLLOUT_TEST]||'');if(v.startsWith('native'))served.set(session(r),true);}
  for(const [s,g] of of)if(g==='semantix'){delivery.semantixVisitors++;if(served.has(s))delivery.gotNative++;}
 }else{
  // Exposures decide; cart and checkout events only fill in visitors that have none.
  seen.filter(human).forEach(assign);
  const exposed=new Set(of.keys());
  for(const r of activity)if(!exposed.has(session(r)))assign(r);
  for(const s of both)of.delete(s);
 }
 const make=()=>({visitors:new Set(),searchers:new Set(),searches:0,clickers:new Set(),clicks:0,carters:new Set(),carts:0,confirmedCarters:new Set(),confirmedCarts:0,searchIds:new Set(),searchVisits:new Set(),provenClicks:0,claimedClicks:0,provenClickVisits:new Set(),claimedCarts:0,provenCartVisits:new Set(),unproven:{},typedClicks:0,typedCarts:0,typedOrders:0,attributedCarts:0,attributedOrders:0,attributedRevenue:0,provenOrders:0,provenOrderRevenue:0,checkoutStarters:new Set(),buyers:new Set(),orders:0,revenue:0});
 const groups={semantix:make(),native:make()},unknown={searches:0,clicks:0,carts:0,orders:0,revenue:0,noSession:0};
 for(const [s,g] of of)groups[g].visitors.add(s);
 const bucket=r=>{const s=session(r);return s&&of.has(s)?groups[of.get(s)]:null;};
 for(const r of queries.filter(inWindow)){const g=bucket(r);if(!g){unknown.searches++;if(!session(r))unknown.noSession++;continue;}if(r.searchMode==='typed'){if(r.search_id)g.searchIds.add(r.search_id);continue;}g.searches++;g.searchers.add(session(r));if(r.search_id)g.searchIds.add(r.search_id);if(r.visit_id)g.searchVisits.add(r.visit_id);}
 const {proofs}=proveSearchLinks({queries,clicks,confirmed:confirmed.filter(human)});
 const tally=(g,r,claim,visits)=>{const p=proofs.get(r);if(!p)return false;if(p.typed&&p.proven){g[claim==='claimedClicks'?'typedClicks':'typedCarts']++;return false;}g[claim]++;if(p.proven){if(r.visit_id)g[visits].add(r.visit_id);}else g.unproven[p.failure]=(g.unproven[p.failure]||0)+1;return p.proven;};
 for(const r of clicks.filter(inWindow)){const g=bucket(r);if(!g){unknown.clicks++;continue;}g.clicks++;g.clickers.add(session(r));if(tally(g,r,'claimedClicks','provenClickVisits'))g.provenClicks++;}
 for(const r of carts.filter(inWindow)){if(r.event_type&&r.event_type!=='add_to_cart')continue;const g=bucket(r);if(!g){unknown.carts++;continue;}g.carts++;g.carters.add(session(r));}
 for(const r of confirmed.filter(inWindow).filter(human)){const g=bucket(r);if(!g)continue;g.confirmedCarts++;g.confirmedCarters.add(session(r));if(tally(g,r,'claimedCarts','provenCartVisits'))g.attributedCarts++;}
 const provenOrders=proveOrders({orders:purchases,clicks,confirmed:confirmed.filter(human),proofs});
 const orders=new Set();let currency=null;
 for(const r of purchases){
  const g=bucket(r);
  if(r.event_type==='checkout_initiated'){if(g)g.checkoutStarters.add(session(r));continue;}
  if(r.event_type&&r.event_type!=='checkout_completed')continue;
  if(PAID_OUT.test(String(r.financial_status||r.shopify_data?.financial_status||r.status||'')))continue;
  const key=r.order_id?String(r.order_id):null;if(key){if(orders.has(key))continue;orders.add(key);}
  const amount=Number(r.total_price);currency??=r.currency||null;
  if(!g){unknown.orders++;unknown.revenue+=Number.isFinite(amount)?amount:0;continue;}
  g.orders++;g.revenue+=Number.isFinite(amount)?amount:0;g.buyers.add(session(r));
  if(r.search_id&&g.searchIds.has(r.search_id)){g.attributedOrders++;g.attributedRevenue+=Number.isFinite(amount)?amount:0;}
  const proof=provenOrders.get(r);if(proof?.typed)g.typedOrders++;else if(proof){g.provenOrders++;g.provenOrderRevenue+=proof.value;}
 }
 const rate=(x,n)=>n?x/n:null,overlap=(a,b)=>{let n=0;for(const s of a)if(b.has(s))n++;return n;};
 const view=g=>{const searchBuyers=overlap(g.buyers,g.searchers);return {
  visitors:g.visitors.size,searchers:g.searchers.size,searches:g.searches,clickers:g.clickers.size,clicks:g.clicks,carters:g.carters.size,carts:g.carts,
  checkoutStarters:g.checkoutStarters.size,buyers:g.buyers.size,orders:g.orders,revenue:Math.round(g.revenue*100)/100,
  searchersWhoClicked:overlap(g.clickers,g.searchers),searchersWhoCarted:overlap(g.carters,g.searchers),searchersWhoBought:searchBuyers,
  confirmedCarters:g.confirmedCarters.size,confirmedCarts:g.confirmedCarts,searchersWhoConfirmedCart:overlap(g.confirmedCarters,g.searchers),
  searchVisits:g.searchVisits.size,claimedClicks:g.claimedClicks,provenClicks:g.provenClicks,provenClickVisits:g.provenClickVisits.size,claimedCarts:g.claimedCarts,provenCartVisits:g.provenCartVisits.size,unproven:g.unproven,
  searchVisitClickRate:rate(g.provenClickVisits.size,g.searchVisits.size),searchVisitCartRate:rate(g.provenCartVisits.size,g.searchVisits.size),
  trackedSearches:g.searchIds.size,attributedCarts:g.attributedCarts,attributedOrders:g.attributedOrders,attributedRevenue:Math.round(g.attributedRevenue*100)/100,provenOrders:g.provenOrders,provenOrderRevenue:Math.round(g.provenOrderRevenue*100)/100,typedClicks:g.typedClicks,typedCarts:g.typedCarts,typedOrders:g.typedOrders,
  conversion:rate(g.buyers.size,g.visitors.size),searchConversion:rate(searchBuyers,g.searchers.size),
  searchClickRate:rate(overlap(g.clickers,g.searchers),g.searchers.size),searchCartRate:rate(overlap(g.carters,g.searchers),g.searchers.size),
  searchConfirmedCartRate:rate(overlap(g.confirmedCarters,g.searchers),g.searchers.size),
  revenuePerVisitor:rate(g.revenue,g.visitors.size),averageOrder:rate(g.revenue,g.orders)};};
 const semantix=view(groups.semantix),native=view(groups.native);
 const cmp=(x,n)=>compare({x:semantix[x],n:semantix[n]},{x:native[x],n:native[n]});
 const split=splitCheck(semantix.visitors,native.visitors,options.expectedShare),conflicts=both.size,assigned=semantix.visitors+native.visitors+conflicts;
 const reasons=[];
 if(!semantix.orders&&!native.orders)reasons.push('no-verified-orders');
 if(split.mismatch)reasons.push('split-mismatch');
 if(options.splitChanged)reasons.push('split-changed-in-window');
 if(assigned&&conflicts/assigned>0.01)reasons.push('group-conflicts');
 const quality={attributable:!reasons.length,reasons,conflicts,bots,split,assignment:byBucket?'bucket':'exposure',...(byBucket?{delivery}:{})};
 return {from:options.from,to:options.to,days:options.days,currency,quality,semantix,native,unknown:{...unknown,revenue:Math.round(unknown.revenue*100)/100},
  lift:{searchConversion:cmp('searchersWhoBought','searchers'),conversion:cmp('buyers','visitors'),searchCartRate:cmp('searchersWhoCarted','searchers'),searchConfirmedCartRate:cmp('searchersWhoConfirmedCart','searchers'),searchClickRate:cmp('searchersWhoClicked','searchers'),searchVisitClickRate:cmp('provenClickVisits','searchVisits'),searchVisitCartRate:cmp('provenCartVisits','searchVisits'),searchVisitOrderRate:cmp('provenOrders','searchVisits')}};
}

export async function readRolloutReport(project,args={},deps={}){
 const asked=reportOptions(args,deps.now?.()??Date.now()),dbName=project.existingClient?.dbName||project.dashboardExport?.dbName;
 if(!dbName)throw Error('נדרש לקוח מחובר למסד dashboard');
 let client=deps.client;
 if(!client){const uri=process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI;if(!uri)throw Error('חסר חיבור למסד');client=new MongoClient(uri,{serverSelectionTimeoutMS:8000});}
 try{
  if(!deps.client)await client.connect();
  // The split as it stands. Buckets hold only since its last change, so the window starts there; without a split the
  // groups come from exposures, and a window before a change mixes two splits.
  let rollout=null;try{const read=deps.readRollout||!deps.client&&readRollout;if(read)rollout=await read(project);}catch{}
  const percent=typeof rollout?.percent==='number'?rollout.percent:null,changedAt=rollout?.updatedAt?Date.parse(rollout.updatedAt):NaN;
  const options={...asked,...(percent!==null&&changedAt>Date.parse(asked.from)?{from:new Date(changedAt).toISOString()}:{})};
  const db=client.db(dbName),sources={},data={exposures:[],queries:[],clicks:[],carts:[],confirmed:[],checkouts:[]};
  const list=[['tracking_events','exposures',{event_type:'ab_exposure'}],['tracking_events','confirmed',{event_type:'add_to_cart_confirmed'}],['queries','queries',{}],['product_clicks','clicks',{}],['product_click_events','clicks',{}],['cart','carts',{event_type:'add_to_cart'}],['checkout_events','checkouts',{}]];
  const projection={_id:0,session_id:1,sessionId:1,search_id:1,visit_id:1,search_link:1,click_id:1,event_id:1,query:1,searchMode:1,product_id:1,product_name:1,product_url:1,card_path:1,items:1,received_at:1,user_agent:1,timestamp:1,created_at:1,event_type:1,ab_tests:1,order_id:1,total_price:1,currency:1,financial_status:1,status:1,'shopify_data.financial_status':1};
  await Promise.all(list.map(async([name,kind,extra])=>{
   const date={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
   const filter={$expr:{$and:[{$gte:[date,new Date(options.from)]},{$lt:[date,new Date(options.to)]}]},...extra};
   try{const rows=await db.collection(name).aggregate([{$match:filter},{$sort:{_id:-1}},{$limit:200001},{$project:projection}],{maxTimeMS:30000}).toArray();
    sources[kind==='confirmed'?'add_to_cart_confirmed':name]={status:'ok',rows:Math.min(rows.length,200000),truncated:rows.length>200000};data[kind].push(...rows.slice(0,200000));}
   catch{sources[kind==='confirmed'?'add_to_cart_confirmed':name]={status:'unavailable',rows:null,truncated:false};}
  }));
  const expectedShare=percent===null?null:percent/100,assignment=percent===null?null:{percent,pins:rollout.pins};
  return {...summarizeRollout(data,{...options,expectedShare,splitChanged:false,assignment}),sources};
 }finally{if(!deps.client)await client.close();}
}
