// Exact product attribution. No name/family matching and no purchase credit merely for sharing a visitor.
export const DAY=864e5;
export const norm=v=>String(v??'').normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');
export const sid=r=>String(r.session_id||r.sessionId||'');
export const time=r=>+new Date(r.received_at||r.created_at||r.timestamp);
export const arm=r=>String(r.ab_tests?.semantix_takeover||'missing');
export const bot=r=>/bot\b|bot\/|crawl|spider|slurp|lighthouse|headless|facebookexternalhit|bingpreview|ahrefs|semrush/i.test(String(r.user_agent||''));
export const key=r=>[sid(r),r.visit_id||'',r.search_id||''].join('|');
const number=v=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null;
export function pathSku(u){try {const p=decodeURIComponent(new URL(u,'https://www.rikushet.co.il').pathname).split('/').filter(Boolean).pop()||'';return norm(p.replace(/\.html?$/i,''));}catch{return '';}}
export function dedup(rows,order=false){const seen=new Set();return rows.slice().sort((a,b)=>time(a)-time(b)).filter(r=>{const k=order?(r.order_id||r.event_id):r.event_id;if(!k)return true;if(seen.has(String(k)))return false;seen.add(String(k));return true;});}
export function skuResolver(products=[]){
 const aliases=new Map(),known=new Set();
 const add=(id,sku)=>{if(!id||!sku)return;const k=norm(id),s=aliases.get(k)||new Set();s.add(sku);aliases.set(k,s);};
 for(const p of products){const sku=norm(p.sku||p.SKU||pathSku(p.url||p.link||p.permalink));if(!sku)continue;known.add(sku);for(const id of [p.id,p.ItemID,p.sku,p.SKU,pathSku(p.url||p.link||p.permalink)])add(id,sku);}
 return r=>{
  // A store page path is the explicit card SKU. A Magento numeric id is a different namespace.
  const path=pathSku(r.card_path||r.product_url||r.url||r.link);
  if(path&&!['index','search','success','add','cart','checkout'].includes(path))return aliases.get(path)?.size===1?[...aliases.get(path)][0]:path;
  for(const id of [r.sku,r.catalog_product_id,r.product_id]){const a=aliases.get(norm(id));if(a?.size===1)return [...a][0];}
  return '';
 };
}
export function attribute(data,{from,to,pins={},percent=50}={}){
 const start=+new Date(from),end=+new Date(to),mature=end-DAY,resolve=skuResolver(data.products),diagnostics={clickFailures:{},addFailures:{},duplicateClicks:data.clicks.length-dedup(data.clicks).length,duplicateOrders:data.orders.length-dedup(data.orders,true).length};
 const bump=(o,k)=>o[k]=(o[k]||0)+1;
 const excludedIds=new Set([...Object.keys(pins),...[...data.clicks,...data.confirmed,...data.orders,...data.exposures].filter(bot).map(sid)]);
 const eligible=r=>sid(r)&&!excludedIds.has(sid(r))&&!bot(r);
 const queries=data.queries.filter(eligible),searches=new Map();
 for(const q of queries){if(!q.search_id||!q.visit_id||!norm(q.query))continue;const k=key(q),a=searches.get(k);if(!a)searches.set(k,{k,session:sid(q),visit:q.visit_id,id:q.search_id,query:norm(q.query),at:time(q),typed:q.searchMode==='typed',arms:new Set([arm(q)]),rows:1});else{a.at=Math.min(a.at,time(q));a.arms.add(arm(q));a.typed&&=q.searchMode==='typed';a.rows++;}}
 const clickProofs=new Map(),clickById=new Map(),evidence=[];
 const fullArms=['semantix','native'];
 function searchProof(r,lane){
  if(!sid(r)||!r.visit_id||!r.search_id)return {failure:'missing-visitor-visit-or-search-id'};
  const s=searches.get(key(r));
  if(!s){if(lane==='autocomplete'&&norm(r.search_query))return {s:{k:key(r),session:sid(r),visit:r.visit_id,id:r.search_id,query:norm(r.search_query),at:time(r),typed:false,arms:new Set([arm(r)]),unlogged:true}};return {failure:'search-not-logged-in-same-visit'};}
  if(s.at>time(r)+60000)return {failure:'search-logged-after-action'};
  if(norm(r.search_query)&&s.query!==norm(r.search_query))return {failure:'query-mismatch'};
  if(s.arms.size!==1||!s.arms.has(arm(r)))return {failure:'search-arm-mismatch'};
  return {s};
 }
 for(const r of dedup(data.clicks).filter(eligible)){
  if(r.event_id)clickById.set(String(r.event_id),r);
  if(!['results_page','typed_results','autocomplete'].includes(r.search_link))continue;
  let lane=r.search_link==='autocomplete'?'autocomplete':r.search_link==='typed_results'?'typed_results':'full_results';
  const p=searchProof(r,lane);if(p.failure){bump(diagnostics.clickFailures,p.failure);continue;}
  if(p.s.typed&&lane==='full_results')lane='typed_results';
  const sku=resolve(r);if(!sku){bump(diagnostics.clickFailures,'no-exact-sku');continue;}
  const e={r,s:p.s,sku,lane,type:'click',at:time(r),arm:arm(r)};clickProofs.set(r,e);evidence.push(e);
 }
 for(const r of dedup(data.confirmed).filter(eligible)){
  if(!['clicked_result','results_page','typed_results'].includes(r.search_link))continue;
  let p,lane,click;
  if(r.search_link==='clicked_result'){
   click=clickById.get(String(r.click_id));const cp=clickProofs.get(click);
   const failure=!cp?'click-not-proven':sid(click)!==sid(r)?'different-visitor':click.visit_id!==r.visit_id?'different-visit':click.search_id!==r.search_id?'different-search':arm(click)!==arm(r)?'different-arm':time(click)>time(r)?'click-after-add':resolve(r)!==cp.sku?'different-product':null;
   if(failure){bump(diagnostics.addFailures,failure);continue;}
   p={s:cp.s};lane=cp.lane;
  }else{lane=r.search_link==='typed_results'?'typed_results':'full_results';p=searchProof(r,lane);if(p.failure){bump(diagnostics.addFailures,p.failure);continue;}if(p.s.typed)lane='typed_results';}
  const sku=resolve(r);if(!sku){bump(diagnostics.addFailures,'no-exact-sku');continue;}
  evidence.push({r,s:p.s,sku,lane,type:'confirmed_add',at:time(r),arm:arm(r)});
 }
 const bySession=new Map();for(const e of evidence){const s=e.s.session;if(!bySession.has(s))bySession.set(s,[]);bySession.get(s).push(e);}
 const orders=dedup(data.orders,true).filter(eligible).filter(o=>o.order_id&&o.event_type==='checkout_completed'&&!/refunded|voided|cancel|unpaid|pending|failed/i.test(String(o.financial_status||o.status||'')));
 const lines=[],unmatched={ordersWithoutItems:0,items:0,itemsWithPriorExactClickOrAdd:0,itemsWithoutSameVisitEvidence:0,itemsWithOnlyOtherProductEvidence:0,itemsWithDifferentOrderArm:0};
 let oi=0;
 for(const o of orders){oi++;if(time(o)<start||time(o)>=end)continue;const items=o.items||[];if(!items.length)unmatched.ordersWithoutItems++;
  for(let index=0;index<items.length;index++){
   const item=items[index],sku=norm(item.sku||item.id||item.product_id);unmatched.items++;
   const all=(bySession.get(sid(o))||[]).filter(e=>e.at<=time(o)&&time(o)-e.at<=DAY&&time(o)-e.s.at<=DAY&&e.s.at>=start);
   const exact=all.filter(e=>e.sku===sku);if(exact.length)unmatched.itemsWithPriorExactClickOrAdd++;
   const sameVisit=exact.filter(e=>e.s.visit===o.visit_id);if(exact.length&&!sameVisit.length)unmatched.itemsWithoutSameVisitEvidence++;
   const candidates=sameVisit.filter(e=>e.arm===arm(o));if(sameVisit.length&&!candidates.length)unmatched.itemsWithDifferentOrderArm++;
   if(!exact.length&&all.length)unmatched.itemsWithOnlyOtherProductEvidence++;
   const pick=es=>es.slice().sort((a,b)=>b.at-a.at||(a.type==='confirmed_add'?-1:1))[0];
   const e=pick(candidates),cross=pick(exact.filter(e=>e.arm===arm(o)));
   if(!e&&!cross)continue;
   const chosen=e||cross,confirmed=candidates.some(x=>x.s.k===chosen.s.k&&x.type==='confirmed_add');
   const quantity=number(item.quantity),price=number(item.price);
   lines.push({orderKey:oi,lineKey:oi+':'+index,orderArm:arm(o),orderVisit:o.visit_id,orderAt:time(o),search:chosen.s,sku,name:item.name||null,quantity,value:quantity!==null&&price!==null?Math.round(quantity*price*100)/100:null,currency:o.currency||null,lane:chosen.lane,confirmed,sameVisit:!!e,method:chosen.type,orderHasOtherProductEvidence:all.some(x=>x.sku!==sku)});
  }
 }
 const exactArms=['semantix','native','native:fallback','semantix:fallback'];
 const contexts=[...searches.values()].filter(s=>s.at>=start&&s.at<end);
 // Distinct actual search contexts; an id can be reused for paging, so duplicate query rows do not inflate the denominator.
 const summarize=(a,{matureOnly=false,lane='all',sameVisit=true}={})=>{
  const ss=contexts.filter(s=>s.arms.size===1&&s.arms.has(a)&&(!matureOnly||s.at<=mature)&&(lane==='all'||(lane==='typed_results'?s.typed:!s.typed)));
  const sk=new Set(ss.map(s=>s.k));
  const ll=lines.filter(l=>l.orderArm===a&&(!sameVisit||l.sameVisit)&&(lane==='all'||l.lane===lane)&&(!matureOnly||sk.has(l.search.k)));
  const logged=ll.filter(l=>sk.has(l.search.k)),converted=new Set(logged.map(l=>l.search.k));
  const money={};for(const l of ll)if(l.currency&&l.value!==null)money[l.currency]=Math.round(((money[l.currency]||0)+l.value)*100)/100;
  return {arm:a,searchContexts:ss.length,queryRows:ss.reduce((n,s)=>n+s.rows,0),searchVisits:new Set(ss.map(s=>s.visit)).size,searchBrowsers:new Set(ss.map(s=>s.session)).size,convertedSearchContexts:converted.size,searchPurchaseRate:ss.length?converted.size/ss.length:null,ordersWithAttributedProduct:new Set(ll.map(l=>l.orderKey)).size,matchedOrderLines:ll.length,units:ll.reduce((n,l)=>n+(l.quantity||0),0),confirmedAddOrderLines:ll.filter(l=>l.confirmed).length,confirmedAddOrders:new Set(ll.filter(l=>l.confirmed).map(l=>l.orderKey)).size,itemValueByCurrency:money,unknownValueLines:ll.filter(l=>l.value===null).length,lanes:Object.fromEntries(['full_results','typed_results','autocomplete'].map(l=>[l,{lines:ll.filter(x=>x.lane===l).length,orders:new Set(ll.filter(x=>x.lane===l).map(x=>x.orderKey)).size}]))};
 };
 const queryStats=[];
 for(const a of exactArms){const groups=new Map();for(const s of contexts.filter(s=>s.arms.size===1&&s.arms.has(a)&&!s.typed&&s.at<=mature)){const g=groups.get(s.query)||{query:s.query,arm:a,searches:new Set(),converting:new Set(),orders:new Set(),lines:0,confirmedLines:0,value:0,products:new Map()};g.searches.add(s.k);groups.set(s.query,g);}
  for(const l of lines.filter(l=>l.sameVisit&&l.orderArm===a&&l.search.at<=mature&&l.lane==='full_results')){const g=groups.get(l.search.query);if(!g||!g.searches.has(l.search.k))continue;g.converting.add(l.search.k);g.orders.add(l.orderKey);g.lines++;g.confirmedLines+=+l.confirmed;if(l.currency==='ILS')g.value+=l.value||0;const p=g.products.get(l.sku)||{sku:l.sku,name:l.name,lines:0};p.lines++;g.products.set(l.sku,p);}
  for(const g of groups.values())queryStats.push({query:g.query,arm:a,searches:g.searches.size,convertingSearches:g.converting.size,rate:g.converting.size/g.searches.size,orders:g.orders.size,lines:g.lines,confirmedLines:g.confirmedLines,itemValueILS:Math.round(g.value*100)/100,products:[...g.products.values()]});
 }
 const observations={};for(const kind of ['queries','clicks','confirmed','orders','exposures']){observations[kind]={};for(const r of data[kind])if(time(r)>=start&&time(r)<end)bump(observations[kind],arm(r));}
 const visits=new Map();for(const q of queries){if(time(q)<start||time(q)>=end||!q.visit_id)continue;const k=[sid(q),q.visit_id].join('|'),g=visits.get(k)||new Set();g.add(arm(q));visits.set(k,g);}
 const byBucket={semantix:{visitors:new Set(),searchVisitors:new Set(),searchContexts:0},native:{visitors:new Set(),searchVisitors:new Set(),searchContexts:0}};
 const bucket=s=>{let h=0x811c9dc5;for(const c of s+':semantix_takeover'){h^=c.charCodeAt(0);h=Math.imul(h,0x01000193);}return (h>>>0)/4294967296*100<percent?'semantix':'native';};
 for(const r of data.exposures.filter(eligible)){if(time(r)>=start&&time(r)<end)byBucket[bucket(sid(r))].visitors.add(sid(r));}
 for(const s of contexts){const g=byBucket[bucket(s.session)];g.searchVisitors.add(s.session);g.searchContexts++;}
 const buckets=Object.fromEntries(Object.entries(byBucket).map(([k,v])=>[k,{exposedBrowsers:v.visitors.size,searchBrowsers:v.searchVisitors.size,searchContexts:v.searchContexts}]));
 const lineEvidence=lines.filter(l=>l.sameVisit).map(l=>({order:l.orderKey,arm:l.orderArm,query:l.search.query,lane:l.lane,sku:l.sku,product:l.name,quantity:l.quantity,itemValue:l.value,currency:l.currency,confirmedAdd:l.confirmed,mature24h:l.search.at<=mature,minutesSearchToPurchase:Math.round((l.orderAt-l.search.at)/600)/100,searchLogged:!l.search.unlogged}));
 return {window:{from:new Date(start).toISOString(),to:new Date(end).toISOString(),matureSearchCutoff:new Date(mature).toISOString()},observations,buckets,visitArmQuality:{total:visits.size,mixed:[...visits.values()].filter(v=>v.size>1).length,mixedSearchContexts:contexts.filter(s=>s.arms.size>1).length},exclusions:{pinnedAndBotBrowsers:excludedIds.size},diagnostics,orders:{recorded:orders.filter(o=>time(o)>=start&&time(o)<end).length,withItems:orders.filter(o=>time(o)>=start&&time(o)<end&&o.items?.length).length,...unmatched},current:exactArms.map(a=>summarize(a)),mature24h:exactArms.map(a=>summarize(a,{matureOnly:true})),fullResultsMature24h:exactArms.map(a=>summarize(a,{matureOnly:true,lane:'full_results'})),crossVisitSensitivity:exactArms.map(a=>summarize(a,{sameVisit:false})),queries:queryStats.sort((a,b)=>b.convertingSearches-a.convertingSearches||b.searches-a.searches),lineEvidence};
}
