import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir='reports/manovino-missed-bundles-2026-11-21';
const data=JSON.parse(await readFile(dir+'/source-data.json','utf8'));
const live=JSON.parse(await readFile(dir+'/live-promotions.json','utf8'));
const from=+new Date(data.window.from),to=+new Date(data.window.to);
const when=r=>+new Date(r.timestamp||r.created_at);
const lines=r=>r.products?.length?r.products:r.cart_items||[];
const id=l=>String(l.product_id??l.id??'');
const quantity=l=>Number(l.quantity);
const amount=r=>Number(r.total_price??r.order_total??r.total)||0;
const sum=a=>a.reduce((n,x)=>n+x,0),round=n=>Math.round(n*100)/100;
const groups=[
 {key:'3_109',quantity:3,price:109.9,categoryId:'3851',liveId:'4224',oldId:'829'},
 {key:'3_129',quantity:3,price:129.9,categoryId:'3850',liveId:'4226',oldId:'830'},
 {key:'2_109',quantity:2,price:109.9,categoryId:'4035',liveId:'4225',oldId:'995'},
 {key:'2_149',quantity:2,price:149.9,categoryId:'3852',liveId:'4227',oldId:'811'},
 {key:'2_219',quantity:2,price:219,categoryId:'7737',liveId:'4211',oldId:'3602',savedPrice:209}
];
const savedById=new Map(data.products.map(p=>[String(p.id),p]));
const publicById=new Map(live.products.map(p=>[p.id,p]));
for(const g of groups){g.current=new Set(live.offers.find(o=>o.id===g.liveId)?.productIds||[]);g.saved=new Set(data.products.filter(p=>(p.Offers||[]).some(o=>String(o.ID)===g.oldId&&o.Active)).map(p=>String(p.id)));g.union=new Set([...g.current,...g.saved]);}
const raw=data.events.filter(r=>r.event_type==='checkout_completed'),byOrder=new Map();
for(const r of raw){const k=String(r.order_id||'');if(!k)continue;const a=byOrder.get(k)||[];a.push(r);byOrder.set(k,a);}
const allOrders=[...byOrder].map(([orderId,rows])=>{rows.sort((a,b)=>when(a)-when(b));return{...rows[0],order_id:orderId,firstRecordedAt:new Date(when(rows[0])).toISOString(),duplicateEvents:rows.length-1};});
const orders=allOrders.filter(r=>when(r)>=from&&when(r)<to);
let invalidLines=0;for(const o of orders)for(const l of lines(o))if(!(quantity(l)>0&&Number.isInteger(quantity(l))))invalidLines++;
assert.equal(invalidLines,0,'Cannot infer units from missing/invalid quantities');
const membership=(g,mode)=>mode==='current'?g.current:mode==='saved'?g.saved:g.union;
function evaluate(o,mode){const ls=lines(o);return groups.map(g=>{const members=membership(g,mode),eligible=ls.filter(l=>members.has(id(l))),units=sum(eligible.map(quantity));return{key:g.key,quantity:g.quantity,price:g.price,units,missing:units>0?g.quantity-units%g.quantity:null,fullBundles:Math.floor(units/g.quantity),remainder:units%g.quantity,eligible:eligible.map(l=>({id:id(l),name:l.product_name||l.name||publicById.get(id(l))?.name||savedById.get(id(l))?.name,quantity:quantity(l),recordedUnitPrice:Number(l.price)||null,currentLabel:g.current.has(id(l)),savedMembership:g.saved.has(id(l))}))};}).filter(g=>g.units>0);}
const opportunityOrders=[];
const summarize=mode=>{let eligibleOrders=0,singleOrders=0,singleBottleEntireOrder=0,pairOrders=0,tripleOrders=0,oneShortOrders=0,anyIncompleteOrders=0;
 const groupStats=groups.map(g=>({key:g.key,quantity:g.quantity,price:g.price,currentProducts:g.current.size,savedProducts:g.saved.size,bothProducts:[...g.current].filter(p=>g.saved.has(p)).length,ordersWithAnyEligible:0,exactlyOneEligible:0,exactlyOneAndNoOtherItems:0,exactlyOneWithCurrentAndSavedMembership:0,oneShort:0,completeOrMore:0,leftoverOneAfterFullBundles:0}));
 for(const o of orders){const totalUnits=sum(lines(o).map(quantity)),es=evaluate(o,mode);if(es.length)eligibleOrders++;
  const singles=es.filter(g=>g.units===1);if(singles.length){singleOrders++;if(totalUnits===1)singleBottleEntireOrder++;if(singles.some(g=>g.quantity===2))pairOrders++;if(singles.some(g=>g.quantity===3))tripleOrders++;}
  if(es.some(g=>g.units>0&&g.remainder>0))anyIncompleteOrders++;
  if(es.some(g=>g.units>0&&g.missing===1&&g.remainder>0))oneShortOrders++;
  for(const e of es){const g=groupStats.find(g=>g.key===e.key);g.ordersWithAnyEligible++;if(e.units===1){g.exactlyOneEligible++;if(totalUnits===1)g.exactlyOneAndNoOtherItems++;if(e.eligible.every(l=>l.currentLabel&&l.savedMembership))g.exactlyOneWithCurrentAndSavedMembership++;}if(e.missing===1&&e.remainder>0)g.oneShort++;if(e.units>=e.quantity)g.completeOrMore++;if(e.units>e.quantity&&e.remainder===1)g.leftoverOneAfterFullBundles++;}
  if(mode==='union'&&singles.length){const currentSingles=evaluate(o,'current').filter(g=>g.units===1);opportunityOrders.push({orderId:o.order_id,at:o.firstRecordedAt,total:amount(o),totalUnits,distinctItems:new Set(lines(o).map(id)).size,hasCurrentSingle:currentSingles.length>0,groups:singles,allLines:lines(o).map(l=>({id:id(l),name:l.product_name||l.name,quantity:quantity(l),recordedUnitPrice:Number(l.price)||null})),sessionHash:o.sessionHash});}
 }
 return{mode,totalOrders:orders.length,eligibleOrders,singleOrders,singleRateAmongAllOrders:round(100*singleOrders/orders.length),singleRateAmongEligibleOrders:round(100*singleOrders/eligibleOrders),singleBottleEntireOrder,pairOrders,tripleOrders,ordersBothPairAndTriple:pairOrders+tripleOrders-singleOrders,oneShortOrders,anyIncompleteOrders,groupStats};
};
const current=summarize('current'),saved=summarize('saved'),union=summarize('union');
const currentOpportunityOrders=orders.map(o=>{const currentSingles=evaluate(o,'current').filter(g=>g.units===1);const savedEval=evaluate(o,'saved');const corroborated=currentSingles.filter(g=>savedEval.some(s=>s.key===g.key&&s.units===1)&&g.eligible.every(l=>l.savedMembership));return{orderId:o.order_id,at:o.firstRecordedAt,total:amount(o),totalUnits:sum(lines(o).map(quantity)),groups:currentSingles,corroboratedGroupKeys:corroborated.map(g=>g.key),allLines:lines(o).map(l=>({id:id(l),name:l.product_name||l.name,quantity:quantity(l),recordedUnitPrice:Number(l.price)||null}))};}).filter(o=>o.groups.length);
const corroborated={orders:currentOpportunityOrders.filter(o=>o.corroboratedGroupKeys.length).length,pairOrders:currentOpportunityOrders.filter(o=>o.groups.some(g=>g.quantity===2&&o.corroboratedGroupKeys.includes(g.key))).length,groupStats:groups.map(g=>({key:g.key,orders:currentOpportunityOrders.filter(o=>o.corroboratedGroupKeys.includes(g.key)).length})),note:'Both current explicit labels and saved catalog membership count exactly one eligible unit in the same pool. This corroborates membership but is not an immutable promotion history.'};
const byProduct=new Map();for(const o of currentOpportunityOrders){for(const g of o.groups){for(const l of g.eligible){const key=l.id;const p=byProduct.get(key)||{id:l.id,name:l.name,group:g.key,orders:0,onlyBottleOrders:0,recordedUnitPrice:l.recordedUnitPrice};p.orders++;if(o.totalUnits===1)p.onlyBottleOrders++;byProduct.set(key,p);}}}
const starts=data.events.filter(r=>r.event_type==='checkout_initiated'&&when(r)>=from&&when(r)<to);const uniqueStarts=new Map();for(const r of starts){const sig=r.sessionHash+'|'+lines(r).map(l=>id(l)+':'+quantity(l)).sort().join('|');if(!uniqueStarts.has(sig))uniqueStarts.set(sig,r);}
const singleStartRows=[...uniqueStarts.values()].filter(r=>evaluate(r,'current').some(g=>g.units===1));
const strictProof=currentOpportunityOrders.filter(o=>o.totalUnits===1).map(o=>{const l=o.allLines[0],difference=round(o.total-l.recordedUnitPrice);return{orderId:o.orderId,at:o.at,product:l.name,recordedUnitPrice:l.recordedUnitPrice,orderTotal:o.total,difference,consistentWithListPriceAndShipping:Math.abs(difference-19.9)<.02||Math.abs(difference)<.02};});
const report={snapshotAt:data.snapshotAt,window:data.window,methodology:{main:'Completed browser purchase events, deduplicated globally by order_id using first observed completion date, then filtered to 8–21 November Israel time. Quantities are summed across all different products in each eligible pool. Exactly one unit in a promotion pool is the requested opportunity; orders are counted once overall even if several pools qualify.',current:'Current membership uses explicit live public offer labels, not category placement alone. Five base wine bundle pools are counted; larger overlapping November bundles use the same pools and are not double-counted.',saved:'Saved catalog offer memberships are a historical snapshot. Stored Active/StartDate/EndDate are not an immutable history and current labels differ; neither source alone proves a rule applied at purchase time.',cart:'Raw cart collection contains add_to_cart events only. Checkout initiated events are basket snapshots; repeated identical baskets for the same anonymous browser are deduplicated across the window for supplementary counts, not claimed as distinct final carts.'},rawCompletedEventsInWindow:raw.filter(r=>when(r)>=from&&when(r)<to).length,uniqueOrdersFirstCompletedInWindow:orders.length,replayedOldOrdersInWindow:[...byOrder.values()].filter(a=>Math.min(...a.map(when))<from&&a.some(r=>when(r)>=from&&when(r)<to)).length,allWindowOrdersHaveItems:orders.every(o=>lines(o).length>0),invalidQuantityLines:invalidLines,current,saved,union,corroborated,currentOpportunityProducts:[...byProduct.values()].sort((a,b)=>b.orders-a.orders),singleBottleEntireOrderEvidence:{orders:strictProof.length,listPlusShippingOrNoShippingMatches:strictProof.filter(o=>o.consistentWithListPriceAndShipping).length,examples:strictProof.slice(0,12)},checkoutInitiatedSupplement:{events:starts.length,uniqueBrowserBasketSignatures:uniqueStarts.size,withSingleEligibleInCurrentPool:singleStartRows.length,note:'Not additive to completed-order counts; an individual may have several basket signatures.'},rawCartCounts:data.cartCounts,currentOpportunityOrders,opportunityOrders,limitations:['This measures potential bundle-completion opportunities, not proof that a customer wanted more bottles or lost money.','No historical price-rule snapshots, coupon allocations, authoritative payment or refund records are available.','Current offer membership can differ from membership on the transaction date.','The five mapped wine bundle pools do not establish coverage of all possible beer, coupon or private-member offers.']};
assert.equal(new Set(opportunityOrders.map(o=>o.orderId)).size,union.singleOrders);
assert.equal(currentOpportunityOrders.length,current.singleOrders);
await writeFile(dir+'/analysis.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({snapshotAt:report.snapshotAt,orders:orders.length,current,corroborated,currentOpportunityProducts:report.currentOpportunityProducts.slice(0,10),singleBottleEntireOrderEvidence:report.singleBottleEntireOrderEvidence},null,2));
