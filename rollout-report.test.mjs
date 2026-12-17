import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarizeRollout,proveSearchLinks,proveOrders,compare,reportOptions,readRolloutReport,bucketOf} from './core/rollout-report.mjs';
import {PIXEL_SOURCE,buildShopifyTakeover,buildWooTakeover} from './core/takeover-export.mjs';

const T='2026-10-04T12:00:00Z',opts={from:'2026-10-01T00:00:00Z',to:'2026-10-08T00:00:00Z',days:7};
const ex=(s,g,at=T)=>({event_type:'ab_exposure',session_id:s,ab_tests:{semantix_takeover:g},timestamp:at});

test('every event is counted in its visitor group, and conversion is measured among searchers',()=>{
 const exposures=[...['a1','a2','a3','a4'].map(s=>ex(s,'semantix')),...['b1','b2','b3','b4'].map(s=>ex(s,'native')),ex('old','semantix','2026-09-01T00:00:00Z'),
  ex('moved','native','2026-10-02T00:00:00Z'),ex('moved','semantix','2026-10-03T00:00:00Z')];
 const q=(s,at=T)=>({query:'כוס',session_id:s,timestamp:at});
 const data={exposures,
  queries:[q('a1'),q('a1'),q('a2'),q('a3'),q('b1'),q('b2'),q('stranger'),{query:'x',timestamp:T},q('a1','2026-09-01T00:00:00Z')],
  clicks:[{session_id:'a1',timestamp:T},{session_id:'a2',timestamp:T},{session_id:'b1',timestamp:T},{sessionId:'a4',timestamp:T}],
  carts:[{event_type:'add_to_cart',session_id:'a1',timestamp:T},{event_type:'add_to_cart',session_id:'b1',timestamp:T},{event_type:'add_to_cart',session_id:'late',ab_tests:{semantix_takeover:'native'},timestamp:T}],
  checkouts:[
   {event_type:'checkout_initiated',session_id:'a1',timestamp:T},
   {event_type:'checkout_completed',session_id:'a1',order_id:'100',total_price:200,currency:'ILS',timestamp:T},
   {event_type:'checkout_completed',session_id:'a1',order_id:'100',total_price:200,timestamp:T},          // the same order reported twice
   {event_type:'checkout_completed',session_id:'a4',order_id:'101',total_price:50,timestamp:T},           // bought without searching
   {event_type:'checkout_completed',session_id:'b3',order_id:'102',total_price:80,timestamp:T},
   {event_type:'checkout_completed',session_id:'b2',order_id:'103',total_price:10,financial_status:'refunded',timestamp:T},
   {event_type:'checkout_completed',session_id:null,order_id:'104',total_price:999,timestamp:T}]};
 const r=summarizeRollout(data,opts);
 assert.deepEqual([r.semantix.visitors,r.native.visitors],[4,5],'a visitor seen in both groups is out; a cart event fills in a visitor with none');assert.equal(r.quality.conflicts,1);
 assert.deepEqual([r.semantix.searchers,r.semantix.searches,r.native.searchers,r.native.searches],[3,4,2,2]);
 assert.deepEqual([r.semantix.searchersWhoClicked,r.semantix.searchersWhoCarted,r.semantix.searchersWhoBought],[2,1,1]);
 assert.deepEqual([r.semantix.orders,r.semantix.revenue,r.semantix.buyers],[2,250,2]);
 assert.equal(r.semantix.searchConversion,1/3);assert.equal(r.semantix.conversion,2/4);assert.equal(r.semantix.checkoutStarters,1);
 assert.deepEqual([r.native.orders,r.native.revenue,r.native.searchersWhoBought,r.native.searchConversion],[1,80,0,0]);
 assert.deepEqual(r.unknown,{searches:2,clicks:0,carts:0,orders:1,revenue:999,noSession:1});
 assert.equal(r.currency,'ILS');
 assert.equal(r.lift.searchConversion.significant,false,'three searchers prove nothing');
});

test('a gap counts as real only when it is beyond chance',()=>{
 assert.equal(compare({x:30,n:1000},{x:30,n:1000}).significant,false);
 const small=compare({x:33,n:1000},{x:30,n:1000});assert.equal(small.significant,false);assert.ok(Math.abs(small.lift-0.1)<1e-9);
 const big=compare({x:60,n:1000},{x:30,n:1000});assert.equal(big.significant,true);assert.equal(big.lift,1);assert.ok(big.z>3);
 assert.equal(compare({x:0,n:0},{x:1,n:10}),null);assert.equal(compare({x:5,n:100},{x:0,n:100}).lift,null);
 assert.throws(()=>reportOptions({days:0}),/90/);assert.equal(reportOptions({},Date.parse('2026-10-15T00:00:00Z')).from,'2026-10-01T00:00:00.000Z');
});

test('the report reads the store database, and a collection that is missing does not fail it',async()=>{
 const rows={tracking_events:[ex('a1','semantix'),ex('b1','native')],queries:[{query:'x',session_id:'a1',timestamp:T}],checkout_events:[{event_type:'checkout_completed',session_id:'a1',order_id:'1',total_price:40,timestamp:T}]};
 const seen=[],client={db:name=>{seen.push(name);return {collection:c=>({aggregate:stages=>({toArray:async()=>{if(!rows[c])throw Error('ns not found');assert.ok(stages[0].$match.$expr);return rows[c];}})})};}};
 const r=await readRolloutReport({existingClient:{dbName:'shop'}},{days:7},{client,now:()=>Date.parse('2026-10-05T00:00:00Z')});
 assert.equal(seen[0],'shop');assert.equal(r.semantix.searchConversion,1);assert.equal(r.native.visitors,1);
 assert.equal(r.sources.queries.status,'ok');assert.equal(r.sources.cart.status,'unavailable');
 await assert.rejects(readRolloutReport({},{},{client}),/מחובר/);
});

test('purchases are reported from checkout: the Shopify pixel and the WooCommerce server',async()=>{
 const engine='(function(){const S=window.SemantixSettings||{};})();',project={id:'p',url:'https://www.shop.example/',takeover:{siteConfig:{platform:'shopify',features:{fullReplace:true}}}};
 const {files}=buildShopifyTakeover(project,{apiBase:'https://api.example.com',engine});
 assert.match(files['extensions/semantix-pixel/shopify.extension.toml'],/type = "web_pixel_extension"[\s\S]*runtime_context = "strict"[\s\S]*\[settings\.fields\.apiKey\]/);
 assert.equal(files['extensions/semantix-pixel/src/index.js'],PIXEL_SOURCE);
 assert.ok(JSON.parse(files['extensions/semantix-pixel/package.json']).dependencies['@shopify/web-pixels-extension']);
 // The pixel, run with a stand-in for Shopify's sandbox.
 const subs={},sent=[];let registered;
 new Function('register','fetch',PIXEL_SOURCE.replace(/^import .*$/m,''))(fn=>{registered=fn;},async(u,o)=>{sent.push([u,o.headers['X-API-Key'],JSON.parse(o.body).document]);return {};});
 const storage={localStorage:{semantix_visitor_id:'vis-1',semantix_ab_current:'{"semantix_takeover":"semantix"}'},sessionStorage:{semantix_last_query:'כוס קפה'}};
 registered({analytics:{subscribe:(n,f)=>{subs[n]=f;}},settings:{apiBase:'https://api.example/',apiKey:'key1'},
  browser:{localStorage:{getItem:async k=>storage.localStorage[k]??null},sessionStorage:{getItem:async k=>storage.sessionStorage[k]??null}}});
 const checkout={token:'tok',order:{id:'gid://shopify/Order/55'},totalPrice:{amount:120.5},subtotalPrice:{amount:100},currencyCode:'ILS',lineItems:[{title:'כוס',quantity:2,variant:{id:'gid://shopify/ProductVariant/9',sku:'s9',price:{amount:60.25},product:{id:'gid://shopify/Product/7'}}}]};
 await subs.checkout_started({timestamp:T,data:{checkout:{...checkout,order:null}}});await subs.checkout_completed({timestamp:T,data:{checkout}});
 assert.deepEqual(sent.map(x=>[x[0],x[1],x[2].event_type,x[2].order_id]),[['https://api.example/search-to-cart','key1','checkout_initiated',null],['https://api.example/search-to-cart','key1','checkout_completed','55']]);
 assert.deepEqual(sent[1][2],{event_type:'checkout_completed',timestamp:T,platform:'shopify',source:'web-pixel',checkout_token:'tok',order_id:'55',total_price:120.5,subtotal_price:100,currency:'ILS',
  line_items:[{product_id:'7',variant_id:'9',name:'כוס',sku:'s9',quantity:2,price:60.25}],session_id:'vis-1',search_query:'כוס קפה',ab_tests:{semantix_takeover:'semantix'}});
 // A visitor the engine never saw still produces the order, without a group.
 storage.localStorage={};storage.sessionStorage={};await subs.checkout_completed({timestamp:T,data:{checkout}});
 assert.equal(sent[2][2].session_id,null);assert.equal('ab_tests' in sent[2][2],false);
 // The order is countable by the report as it is sent.
 const r=summarizeRollout({exposures:[ex('vis-1','semantix')],queries:[{query:'כוס קפה',session_id:'vis-1',timestamp:T}],checkouts:[sent[1][2]]},opts);
 assert.equal(r.semantix.searchConversion,1);assert.equal(r.semantix.revenue,120.5);
 const woo=buildWooTakeover({...project,takeover:{siteConfig:{platform:'woocommerce',features:{fullReplace:true}}}},{apiBase:'https://api.example.com',apiKey:'site_key_12345678',engine}).files;
 const php=woo['semantix-search/commerce.php'];
 assert.match(php,/add_action\('woocommerce_thankyou'/);assert.match(php,/_semantix_reported/);assert.match(php,/'event_type' => 'checkout_completed'/);assert.match(php,/semantix_ab_current/);
});

test('bots and visitors seen in both groups are out; fallback events assign nobody',()=>{
 const bot={user_agent:'Mozilla/5.0 (compatible; Googlebot/2.1)'};
 const r=summarizeRollout({exposures:[{...ex('g','native'),...bot},ex('both','native','2026-10-02T00:00:00Z'),ex('both','semantix','2026-10-03T00:00:00Z'),ex('f','native:fallback'),ex('a','semantix'),ex('b','native')]},opts);
 assert.equal(r.semantix.visitors,1);assert.equal(r.native.visitors,1);assert.equal(r.quality.conflicts,1);assert.equal(r.quality.bots,1);
});
test('the search id follows a search to a confirmed cart and an order',()=>{
 const r=summarizeRollout({exposures:[ex('a','semantix')],queries:[{query:'כוס',session_id:'a',search_id:'s1',timestamp:T}],
  confirmed:[{event_type:'add_to_cart_confirmed',session_id:'a',search_id:'s1',search_link:'results_page',timestamp:T},{event_type:'add_to_cart_confirmed',session_id:'a',search_id:'other',search_link:'results_page',timestamp:T}],
  checkouts:[{event_type:'checkout_completed',session_id:'a',search_id:'s1',order_id:'9',total_price:50,timestamp:T}]},opts);
 assert.equal(r.semantix.confirmedCarts,2);assert.equal(r.semantix.attributedCarts,1);assert.equal(r.semantix.attributedOrders,1);assert.equal(r.semantix.attributedRevenue,50);assert.equal(r.semantix.searchersWhoConfirmedCart,1);
});
test('a click and an add count as from the search only when the stored rows prove the whole chain',()=>{
 const at=m=>`2026-10-04T12:${String(m).padStart(2,'0')}:00Z`,query={query:'כוס',session_id:'a',search_id:'s1',visit_id:'v1',timestamp:at(0)};
 const click=(id,extra={})=>({event_id:id,session_id:'a',visit_id:'v1',search_id:'s1',search_link:'results_page',product_id:'7',product_url:'https://x.co/007',received_at:at(1),timestamp:at(1),...extra});
 const add=(extra={})=>({event_type:'add_to_cart_confirmed',session_id:'a',visit_id:'v1',search_id:'s1',search_link:'clicked_result',click_id:'c1',product_id:'7',product_url:'https://x.co/007',created_at:at(2),timestamp:at(2),...extra});
 const clicks=[click('c1'),click('c2',{search_id:'gone'}),click('c3',{search_link:'none',search_id:undefined}),click('c4',{session_id:'z',product_id:'8'})];
 const confirmed=[add(),add({product_id:'internal-7'}),add({product_id:'9',product_url:'https://x.co/009'}),add({visit_id:'v2'}),add({click_id:'missing'}),add({click_id:'c2'}),add({created_at:at(0),timestamp:at(0)}),add({search_link:'none',click_id:undefined,search_id:undefined}),add({search_link:undefined,click_id:undefined})];
 const {proofs}=proveSearchLinks({queries:[query],clicks,confirmed});
 assert.deepEqual(clicks.map(r=>proofs.get(r)?.failure),[null,'search-not-logged',undefined,'search-of-another-visitor']);
 assert.deepEqual(confirmed.map(r=>proofs.get(r)?.failure),[null,null,'click-on-another-product','click-in-another-visit','click-not-found','click-not-proven','click-after-add',undefined,undefined]);
 const r=summarizeRollout({exposures:[ex('a','semantix')],queries:[query],clicks,confirmed},opts);
 assert.equal(r.semantix.provenClicks,1);assert.equal(r.semantix.claimedClicks,2);assert.equal(r.semantix.attributedCarts,2);assert.equal(r.semantix.claimedCarts,7);assert.equal(r.semantix.searchVisitCartRate,1);assert.equal(r.semantix.unproven['click-in-another-visit'],1);
});
test('an order is proven only by a proven add of the same product, before the order',()=>{
 const at=m=>`2026-10-04T12:${String(m).padStart(2,'0')}:00Z`,query={query:'כוס',session_id:'a',search_id:'s1',visit_id:'v1',timestamp:at(0)};
 const clicks=[{event_id:'c1',session_id:'a',visit_id:'v1',search_id:'s1',search_link:'results_page',product_id:'online:1',product_name:'כוס',product_url:'https://x.co/digital/011',received_at:at(1)}];
 const add=(extra={})=>({event_type:'add_to_cart_confirmed',session_id:'a',visit_id:'v1',search_id:'s1',search_link:'results_page',product_id:'55',product_url:'https://x.co/catalogsearch/result/?q=x',card_path:'/022',created_at:at(2),...extra});
 const confirmed=[add(),add({search_link:'clicked_result',click_id:'c1',product_id:'66',product_url:'https://x.co/digital/011',card_path:undefined}),add({search_id:'gone',card_path:'/033'}),add({search_link:'none',search_id:undefined,card_path:'/044'}),add({card_path:undefined,created_at:at(3)})];
 const order=(id,items,extra={})=>({event_type:'checkout_completed',order_id:id,session_id:'a',total_price:100,items,created_at:at(5),timestamp:at(5),...extra});
 const item=(id,price=10,name='אחר')=>({id,name,quantity:'2.00',price:String(price)});
 const orders=[order('1',[item('022'),item('999')]),order('2',[item('011')]),order('3',[item('600','5','כוס')]),order('4',[item('033')]),order('5',[item('044')]),order('6',[item('022')],{session_id:'z'}),order('7',[item('022')],{created_at:at(1)}),order('8',[item('undefined')])];
 const {proofs}=proveSearchLinks({queries:[query],clicks,confirmed}),proven=proveOrders({orders,clicks,confirmed,proofs});
 assert.deepEqual(orders.filter(o=>proven.has(o)).map(o=>o.order_id),['1','2','3']);
 assert.equal(proven.get(orders[0]).value,20);assert.deepEqual(proven.get(orders[0]).items.map(i=>i.id),['022']);
 const r=summarizeRollout({exposures:[ex('a','semantix')],queries:[query],clicks,confirmed,checkouts:orders.slice(0,5).map(o=>({...o,timestamp:T}))},opts);
 assert.equal(r.semantix.orders,5);assert.equal(r.semantix.provenOrders,3);assert.equal(r.semantix.provenOrderRevenue,50);
});
test('a pick from the typing list proves the pick and stays out of the group rates',()=>{
 const at=m=>`2026-10-04T12:${String(m).padStart(2,'0')}:00Z`,typed={query:'פיפ',searchMode:'typed',session_id:'a',search_id:'t1',visit_id:'v1',timestamp:at(1)};
 const clicks=[{event_id:'c1',session_id:'a',visit_id:'v1',search_id:'t1',search_link:'typed_results',product_id:'1',product_url:'https://x.co/011',received_at:at(1),timestamp:at(1)},{event_id:'c2',session_id:'a',visit_id:'v1',search_id:'nope',search_link:'typed_results',product_id:'2',received_at:at(1),timestamp:at(1)}];
 const confirmed=[{event_type:'add_to_cart_confirmed',session_id:'a',visit_id:'v1',search_id:'t1',search_link:'clicked_result',click_id:'c1',product_id:'1',product_url:'https://x.co/011',created_at:at(2),timestamp:at(2)}];
 const orders=[{event_type:'checkout_completed',order_id:'9',session_id:'a',total_price:10,items:[{id:'011',quantity:'1',price:'10'}],created_at:at(3),timestamp:at(3)}];
 const {proofs}=proveSearchLinks({queries:[typed],clicks,confirmed});
 assert.equal(proofs.get(clicks[0]).typed,true);assert.equal(proofs.get(confirmed[0]).typed,true);assert.equal(proofs.get(confirmed[0]).proven,true);assert.equal(proofs.get(clicks[1]).failure,'search-not-logged');
 assert.equal(proveOrders({orders,clicks,confirmed,proofs}).get(orders[0]).typed,true);
 const r=summarizeRollout({exposures:[ex('a','semantix')],queries:[{...typed,timestamp:T}],clicks,confirmed,checkouts:orders},opts);
 assert.equal(r.semantix.searches,0);assert.equal(r.semantix.searchers,0);assert.equal(r.semantix.provenClicks,0);assert.equal(r.semantix.typedClicks,1);assert.equal(r.semantix.typedCarts,1);assert.equal(r.semantix.typedOrders,1);assert.equal(r.semantix.provenOrders,0);assert.equal(r.semantix.unproven['search-not-logged'],1);
});
test('quality says when a difference cannot be attributed yet',()=>{
 const many=n=>Array.from({length:n},(_,i)=>i);
 let r=summarizeRollout({exposures:[...many(2433).map(i=>ex('s'+i,'semantix')),...many(32806).map(i=>ex('n'+i,'native'))]},{...opts,expectedShare:0.1});
 assert.equal(r.quality.attributable,false);assert.deepEqual(r.quality.reasons,['no-verified-orders','split-mismatch']);assert.ok(r.quality.split.z<-3);
 r=summarizeRollout({exposures:[...many(100).map(i=>ex('s'+i,'semantix')),...many(900).map(i=>ex('n'+i,'native'))],checkouts:[{event_type:'checkout_completed',session_id:'s1',order_id:'1',total_price:10,timestamp:T}]},{...opts,expectedShare:0.1});
 assert.equal(r.quality.attributable,true);
});
test('groups by bucket: every visitor counts alike, whichever events carry a group',()=>{
 const ids=Array.from({length:4000},(_,i)=>'vis-'+i),sx=ids.filter(s=>bucketOf(s,10)==='semantix');
 assert.ok(sx.length>320&&sx.length<480,'about 10%');assert.equal(bucketOf('vis-1',0),'native');assert.equal(bucketOf('vis-1',100),'semantix');
 // Fixed vectors of the engine's hashToUnit: changing the bucket here without the engine would swap visitors between groups.
 assert.equal(bucketOf('vis-1788953630806-yd2espq7',100),'semantix');
 const a=sx[0],b=sx[1],n=ids.find(s=>bucketOf(s,10)==='native'),m=ids.findLast(s=>bucketOf(s,10)==='native'),pin=sx[2],bot=sx[3];
 const q=s=>({query:'כוס',session_id:s,timestamp:T});
 const r=summarizeRollout({exposures:[ex(a,'native:fallback'),ex(n,'semantix'),{...ex(bot,'semantix'),user_agent:'Googlebot/2.1'}],queries:[q(a),q(b),q(n),q(m),q(pin),q(bot)],carts:[{event_type:'add_to_cart',session_id:b,timestamp:T}]},{...opts,assignment:{percent:10,pins:{[pin]:'semantix'}}});
 assert.deepEqual([r.semantix.searchers,r.native.searchers,r.semantix.searchersWhoCarted],[2,2,1],'no exposure needed; pinned and bots out; the tag does not move a visitor');
 assert.equal(r.quality.assignment,'bucket');assert.deepEqual(r.quality.delivery,{semantixVisitors:2,gotNative:1});assert.equal(r.quality.conflicts,0);
});
test('with a split the report starts at its last change, and buckets apply',async()=>{
 const sx=Array.from({length:99},(_,i)=>'vis-'+i).find(s=>bucketOf(s,50)==='semantix');
 const rows={queries:[{query:'x',session_id:sx,timestamp:T},{query:'old',session_id:sx,timestamp:'2026-09-30T00:00:00Z'}]};let match;
 const client={db:()=>({collection:c=>({aggregate:stages=>({toArray:async()=>{match=stages[0].$match;return rows[c]||[];}})})})};
 const r=await readRolloutReport({existingClient:{dbName:'shop'}},{days:7},{client,now:()=>Date.parse('2026-10-05T00:00:00Z'),readRollout:async()=>({percent:50,pins:{},updatedAt:'2026-10-02T00:00:00Z'})});
 assert.equal(r.from,'2026-10-02T00:00:00.000Z');assert.deepEqual(r.quality.reasons.includes('split-changed-in-window'),false);
 assert.equal(r.semantix.searches,1,'a search before the change is out');assert.equal(r.quality.split.expectedShare,0.5);assert.ok(match);
});
