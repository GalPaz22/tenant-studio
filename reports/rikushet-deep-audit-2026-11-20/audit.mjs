import { MongoClient } from 'mongodb';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { allocateMerchandiseCents, compareProductMoney } from '../../tmp/semantix-real-analytics/lib/search-product-money.js';
import { attribute } from '../rikushet-product-attribution-2026-11-19/attribution.mjs';

const folder = new URL('./', import.meta.url), DAY = 86400000;
const reference = JSON.parse(await readFile(new URL('dashboard.json', folder)));
const end = +new Date(reference.generatedAt), start = Date.parse(reference.purchases.window.from);
const fixed = Date.parse('2026-11-19T10:39:08.759Z'), cutoff = end - DAY;
const arms = ['semantix', 'native'], text = v => v == null ? '' : String(v).trim();
const browser = r => text(r.session_id || r.sessionId), arm = r => r.ab_tests?.semantix_takeover || 'missing';
const time = r => +new Date(r.received_at || r.created_at || r.timestamp);
const bot = r => /bot\b|bot\/|crawl|spider|slurp|lighthouse|headless|facebookexternalhit|bingpreview|ahrefs|semrush/i.test(r.user_agent || '');
const round = n => Math.round(n * 100) / 100;
const fraction = (n, d) => d ? n / d : null;
const sum = a => a.reduce((n, v) => n + v, 0);
const tally = (rows, fn) => { const out = {}; for (const r of rows) { const k = fn(r); out[k] = (out[k] || 0) + 1; } return out; };

// Instrument the deployed calculation in memory, without modifying its source.
// Identifiers in this trace never reach a saved report or console output.
const original = await readFile(new URL('../../tmp/semantix-real-analytics/lib/search-product-purchases.js', import.meta.url), 'utf8');
const marker = "return { version: 'exact-product-same-visit-24h-v1', complete: measurable,";
assert.equal(original.split(marker).length, 2);
const instrumented = original.replace(/^import[^\n]+\n/, '').replace('export function summarizePurchasedSearches', 'function summarizePurchasedSearches')
  .replace('resolveProduct({ product_id: item.id })', "resolveProduct({ product_id: item.id, product_role: 'order_item' })")
  .replace(marker, "return { __audit: {contexts, lines, evidence}, version: 'exact-product-same-visit-24h-v1', complete: measurable,");
const summarize = new Function('allocateMerchandiseCents', 'compareProductMoney', `${instrumented}\nreturn summarizePurchasedSearches;`)(allocateMerchandiseCents, compareProductMoney);

const uri = process.env.STUDIO_DASHBOARD_MONGODB_URI || process.env.MONGODB_URI;
if (!uri) throw Error('Missing Mongo URI');
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 5, retryWrites: false });
try {
  await client.connect(); const db = client.db('rikushet');
  const account = await client.db('users').collection('users').findOne({username:'rikushet'}, {projection:{_id:0,'credentials.siteConfig.abTests':1},maxTimeMS:10000});
  const config = account.credentials.siteConfig.abTests.semantix_takeover;
  assert.equal(config.sticky, false); assert.equal(config.variants[0].id, 'semantix');
  assert.equal(config.variants[0].weight, config.variants[1].weight);
  assert.equal(Date.parse(config.updatedAt), start);
  const head = await db.collection('semantix_module').findOne({_id:'rikushet:head'}, {projection:{_id:0,revision:1,digest:1,publishedAt:1},maxTimeMS:10000});
  const projection = {_id:1,query:1,search_query:1,session_id:1,sessionId:1,search_id:1,visit_id:1,search_link:1,click_id:1,event_id:1,product_id:1,catalog_product_id:1,product_name:1,product_url:1,card_path:1,items:1,received_at:1,user_agent:1,timestamp:1,created_at:1,search_started_at:1,event_type:1,interaction_type:1,ab_tests:1,order_id:1,total_price:1,currency:1,financial_status:1,status:1,searchMode:1,searchEngine:1,searchRevision:1,elapsedMs:1,total:1,results_count:1,count:1,resultsCount:1,metadata:1,deliveredProducts:1,zero_results:1,searchStatus:1,searchPhase:1,failureReason:1,engineElapsedMs:1};
  const filter = {$expr:{$and:[{$gte:[{$convert:{input:{$ifNull:['$received_at',{$ifNull:['$created_at','$timestamp']}]},to:'date',onError:null,onNull:null}},new Date(start)]},{$lt:[{$convert:{input:{$ifNull:['$received_at',{$ifNull:['$created_at','$timestamp']}]},to:'date',onError:null,onNull:null}},new Date(end)]}]}};
  const data = {}, sources = {};
  await Promise.all([['queries','queries',{}],['product_clicks','clicks',{}],['tracking_events','carts',{event_type:'add_to_cart_confirmed'}],['checkout_events','orders',{event_type:'checkout_completed'}],['tracking_events','exposures',{event_type:'ab_exposure'}]].map(async ([collection,key,extra]) => {
    const rows = await db.collection(collection).find({$and:[filter,extra]}, {projection,maxTimeMS:45000}).limit(500001).batchSize(3000).toArray();
    assert.ok(rows.length < 500001, `Truncated ${key}`); data[key] = rows; sources[key] = {collection,rows:rows.length,truncated:false};
    console.error(`Read ${key}: ${rows.length}`);
  }));
  data.products = await db.collection('products').find({}, {projection:{_id:0,id:1,sku:1,name:1,title:1,url:1,link:1,siteCard:1},maxTimeMS:30000}).limit(10001).toArray();
  assert.ok(data.products.length < 10001);
  const aliases = new Map();
  for (const p of data.products) {
    const sku = text(p.sku || p.siteCard?.sku).toLowerCase(), id = text(p.id).toLowerCase(), canonical = sku ? `sku:${sku}` : id;
    for (const a of [id,sku,sku&&`sku:${sku}`,text(p.siteCard?.productId)].filter(Boolean)) {
      if (!aliases.has(a)) aliases.set(a,canonical); else if (aliases.get(a) !== canonical) aliases.set(a,null);
    }
  }
  function resolveProduct(r) {
    const id = text(r.product_id).toLowerCase(); if (!id) return '';
    let path = '';
    try { const u = new URL(r.card_path || r.product_url || '', 'https://www.rikushet.co.il');
      if (['rikushet.co.il','www.rikushet.co.il'].includes(u.hostname)) { const p = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '').toLowerCase(); if (/^[a-z0-9][a-z0-9_-]{3,40}$/.test(p)) path = p; }
    } catch {}
    const a = aliases.get(id), b = path && aliases.get(`sku:${path}`);
    if ((aliases.has(id) && !a) || (path && aliases.has(`sku:${path}`) && !b) || (a && b && a !== b)) return '';
    const value = a || b || id; return value.startsWith('sku:') ? value : '';
  }
  let currentResolver=resolveProduct;
  const calculate = (input=data, from=start, to=end) => summarize(input, {from:new Date(from),to:new Date(to),resolveProduct:currentResolver,pins:config.pins,complete:true,ordersAvailable:true});
  const published = calculate();
  const strip = p => { const {__audit, ...publicReport} = p; return publicReport; };
  for (const key of arms) for (const field of ['searches','purchasedSearches','orders','value']) assert.deepEqual(published.groups[key][field], reference.purchases.groups[key][field], `Dashboard cross-check ${key}.${field}`);
  const orderSkus=new Set(data.orders.flatMap(o=>(o.items||[]).map(i=>text(i.id).toLowerCase())).filter(s=>/^[a-z0-9][a-z0-9_-]{3,40}$/.test(s)));
  function resolveOrderAnchored(r){
    const known=resolveProduct(r);if(known)return known;
    const raw=text(r.product_id).toLowerCase();if(!raw||aliases.has(raw))return '';
    if(r.product_role==='order_item'&&orderSkus.has(raw))return `sku:${raw}`;
    try{const url=new URL(r.card_path||r.product_url||'','https://www.rikushet.co.il');
      if(!['rikushet.co.il','www.rikushet.co.il'].includes(url.hostname))return '';
      const sku=decodeURIComponent(url.pathname.split('/').filter(Boolean).pop()||'').toLowerCase();
      if(orderSkus.has(sku)&&!aliases.has(`sku:${sku}`))return `sku:${sku}`;
    }catch{}return '';
  }
  currentResolver=resolveOrderAnchored;
  const primary=calculate();
  const independent = attribute({...data,confirmed:data.carts}, {from:new Date(start),to:new Date(end),pins:config.pins,percent:50});
  const independentCheck = independent.fullResultsMature24h.filter(g => arms.includes(g.arm));

  function facts(p) {
    const cs = p.__audit.contexts.filter(s => !s.typed && s.at <= +new Date(p.window.to));
    const keys = new Set(cs.map(s => s.key));
    const lines = p.__audit.lines.filter(l => l.lane === 'results' && keys.has(l.search.key));
    return {cs,lines};
  }
  function clusters(p, onlyConfirmed=false) {
    const {cs, lines:allLines} = facts(p), lines = allLines.filter(l => !onlyConfirmed || l.confirmed), groups = {};
    const browserArms=new Map();for(const c of cs){const tags=browserArms.get(c.browser)||new Set();tags.add(c.arm);browserArms.set(c.browser,tags);}
    const overlapping=new Set([...browserArms].filter(([,tags])=>tags.size>1).map(([id])=>id));
    for (const a of arms) {
      const m = new Map(); for (const c of cs.filter(c=>c.arm===a&&!overlapping.has(c.browser))) { const v = m.get(c.browser)||{searches:0,converting:0,converted:0,value:0,orders:new Set()}; v.searches++; m.set(c.browser,v); }
      const converting = new Set(lines.map(l=>l.search.key));
      for (const c of cs.filter(c=>c.arm===a&&!overlapping.has(c.browser))) if (converting.has(c.key)) m.get(c.browser).converting++;
      for (const l of lines.filter(l=>l.search.arm===a&&!overlapping.has(l.search.browser))) { const v=m.get(l.search.browser); v.converted=1; v.orders.add(l.order); if(l.currency==='ILS' && l.value!==null) v.value+=l.value; }
      groups[a] = [...m.values()].map(v=>({...v,orders:v.orders.size}));
    }
    groups.excludedCrossArmBrowsers=overlapping.size;
    return groups;
  }
  const logFactorials=[0]; function lf(n){for(let i=logFactorials.length;i<=n;i++)logFactorials[i]=logFactorials[i-1]+Math.log(i);return logFactorials[n];}
  const choose=(n,k)=>k<0||k>n?-Infinity:lf(n)-lf(k)-lf(n-k);
  function fisher(x,n,y,m){const k=x+y,N=n+m,logp=i=>choose(n,i)+choose(m,k-i)-choose(N,k), observed=logp(x);let p=0;for(let i=Math.max(0,k-m);i<=Math.min(n,k);i++)if(logp(i)<=observed+1e-9)p+=Math.exp(logp(i));return Math.min(1,p);}
  function wilson(x,n){if(!n)return null;const z=1.95996398454,p=x/n,d=1+z*z/n,c=(p+z*z/2/n)/d,h=z*Math.sqrt(p*(1-p)/n+z*z/4/n/n)/d;return[c-h,c+h];}
  function infer(p) {
    const g=clusters(p), a=g.semantix,b=g.native, x=sum(a.map(c=>c.converted)),y=sum(b.map(c=>c.converted)), n=a.length,m=b.length;
    const lowerA=wilson(x,n),lowerB=wilson(y,m),pa=fraction(x,n),pb=fraction(y,m);
    return {unit:'Browser with at least one mature full search; at most one conversion per browser. As-served diagnostic, not a pre-registered causal ITT test.',
      semantix:{browsers:n,convertingBrowsers:x,rate:pa,ci95:lowerA},native:{browsers:m,convertingBrowsers:y,rate:pb,ci95:lowerB},
      excludedCrossArmBrowsers:g.excludedCrossArmBrowsers,relativeRisk:pb>0?pa/pb:null,fisherTwoSidedP:n&&m?fisher(x,n,y,m):null,
      newcombeDifference95:n&&m?[pa-pb-Math.sqrt((pa-lowerA[0])**2+(lowerB[1]-pb)**2),pa-pb+Math.sqrt((lowerA[1]-pa)**2+(pb-lowerB[0])**2)]:null};
  }
  let seed=20492611;const random=()=>{let t=seed+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
  function bootstrap(p, B=20000) {
    const g=clusters(p), a=g.semantix,b=g.native;if(!a.length||!b.length)return null;
    const differences=[],normalized=[],searchConversion=[];
    for(let i=0;i<B;i++) { let av=0,an=0,ac=0,bv=0,bn=0,bc=0;
      for(let j=0;j<a.length;j++){const c=a[Math.floor(random()*a.length)];av+=c.value;an+=c.searches;ac+=c.converting;}
      for(let j=0;j<b.length;j++){const c=b[Math.floor(random()*b.length)];bv+=c.value;bn+=c.searches;bc+=c.converting;}
      differences.push(100*(av/an-bv/bn));normalized.push((av/an-bv/bn)*p.groups.semantix.searches);searchConversion.push(ac/an-bc/bn);
    }
    const interval=v=>{v.sort((a,b)=>a-b);return[v[Math.floor(.025*B)],v[Math.floor(.975*B)]];};
    return {replicates:B,unit:'Browser resampled within each observed arm, all its searches and purchases kept together',moneyPer100Difference95:interval(differences),normalizedMoneyDifference95:interval(normalized),searchPurchaseDifference95:interval(searchConversion),caveat:'Exploratory percentile bootstrap with very few purchasing browsers, conditional on observed cohort and capture. Not proof of incrementality or a sequentially valid test.'};
  }
  const hashArm=s=>{let h=0x811c9dc5;for(let i=0;i<(s+':semantix_takeover').length;i++){h^=(s+':semantix_takeover').charCodeAt(i);h=Math.imul(h,0x01000193);}return(h>>>0)/4294967296<.5?'semantix':'native';};
  const excluded = new Set([...Object.keys(config.pins||{}),...[...data.queries,...data.clicks,...data.carts,...data.orders,...data.exposures].filter(bot).map(browser)]);
  const clean=r=>browser(r)&&!excluded.has(browser(r));
  const observed = new Map();
  for (const r of [...data.queries,...data.clicks,...data.carts,...data.orders,...data.exposures].filter(clean)) { const tags=observed.get(browser(r))||new Set();tags.add(arm(r));observed.set(browser(r),tags); }
  const mixedPlain = new Set([...observed].filter(([,tags])=>tags.has('semantix')&&tags.has('native')).map(([id])=>id));
  const mixedAny = new Set([...observed].filter(([,tags])=>tags.size>1).map(([id])=>id));
  const stableInput=Object.fromEntries(['queries','clicks','carts','orders'].map(k=>[k,data[k].filter(r=>clean(r)&&!mixedAny.has(browser(r))&&arm(r)===hashArm(browser(r)))]));
  const stable=calculate(stableInput);
  const confirmedInput={queries:data.queries,clicks:[],carts:data.carts.map(r=>{
    if(r.search_link!=='clicked_result')return r;
    const click=data.clicks.find(c=>c.event_id===r.click_id&&browser(c)===browser(r));
    return click&&currentResolver(click)&&currentResolver(click)===currentResolver(r)&&arm(click)===arm(r)&&click.visit_id===r.visit_id&&click.search_id===r.search_id&&time(click)<=time(r)?{...r,search_link:click.search_link}:r;
  }),orders:data.orders};
  const confirmed=calculate(confirmedInput);
  // Sensitivity to assignment rather than recorded service: includes fallback events.
  // This remains conditional on observed searchers; it is not a full-site ITT result.
  const assignedInput=Object.fromEntries(['queries','clicks','carts','orders'].map(k=>[k,data[k].filter(clean).map(r=>({...r,ab_tests:{...r.ab_tests,semantix_takeover:hashArm(browser(r))}}))]));
  const assigned=calculate(assignedInput);
  const {cs,lines}=facts(primary);
  const exposed=new Map();for(const r of data.exposures.filter(clean)){const old=exposed.get(browser(r));if(old===undefined||time(r)<old)exposed.set(browser(r),time(r));}
  const assignedExposure={semantix:{browsers:0,converted:0,value:0},native:{browsers:0,converted:0,value:0}};
  const exposureConverted=new Set();
  for(const[id,first]of exposed)if(first<=cutoff)assignedExposure[hashArm(id)].browsers++;
  for(const l of assigned.__audit.lines.filter(l=>l.lane==='results')){const first=exposed.get(l.search.browser);const order=assignedInput.orders.find(o=>text(o.order_id)===l.order);
    if(first===undefined||first>cutoff||!order||time(order)>first+DAY||l.search.at<first)continue;
    exposureConverted.add(l.search.browser);if(l.currency==='ILS')assignedExposure[l.search.arm].value+=l.value||0;
  }
  for(const id of exposureConverted)assignedExposure[hashArm(id)].converted++;
  for(const a of arms){assignedExposure[a].value=round(assignedExposure[a].value);assignedExposure[a].rate=fraction(assignedExposure[a].converted,assignedExposure[a].browsers);}
  const coverage={};
  for(const a of arms){const clicks=data.clicks.filter(r=>clean(r)&&arm(r)===a),claims=clicks.filter(r=>['results_page','typed_results','autocomplete'].includes(r.search_link));
    const unique=[...new Map(claims.map((r,i)=>[text(r.event_id||r._id)||`i${i}`,r])).values()];
    const q=data.queries.filter(r=>clean(r)&&arm(r)===a),o=data.orders.filter(r=>clean(r)&&arm(r)===a);
    coverage[a]={queryRows:q.length,typedQueryRows:q.filter(r=>r.searchMode==='typed').length,fullQueryRows:q.filter(r=>r.searchMode!=='typed').length,
      queryContextCoverage:fraction(q.filter(r=>r.search_id&&r.visit_id&&r.query).length,q.length),
      clickEvents:clicks.length,explicitSearchClickClaims:unique.length,resolvedSearchClickProducts:unique.filter(resolveProduct).length,productIdentityCoverage:fraction(unique.filter(resolveProduct).length,unique.length),
      fullResultClaims:unique.filter(r=>r.search_link==='results_page').length,fullResultProductIdentityCoverage:fraction(unique.filter(r=>r.search_link==='results_page'&&resolveProduct(r)).length,unique.filter(r=>r.search_link==='results_page').length),
      orderEvents:o.length,orderItemsCoverage:fraction(o.filter(r=>r.items?.length&&r.visit_id).length,o.length),
      queryRecordedAssignmentMismatches:q.filter(r=>arm(r)!==hashArm(browser(r))).length,
      fullSearchesWithClick:primary.groups[a].clickedSearches,fullSearchesWithCart:primary.groups[a].cartedSearches};
  }
  const exposedBucket=arms.map(a=>({arm:a,n:[...exposed].filter(([id])=>hashArm(id)===a).length}));
  const exposureN=sum(exposedBucket.map(x=>x.n)), exposureZ=(exposedBucket[0].n-exposureN*.5)/Math.sqrt(exposureN*.25);
  const orderValues=new Map();for(const l of lines.filter(l=>l.currency==='ILS')){const k=JSON.stringify([l.search.arm,l.order]);const o=orderValues.get(k)||{arm:l.search.arm,value:0,searches:new Set(),confirmed:false};o.value+=l.value||0;o.searches.add(l.search.key);o.confirmed||=l.confirmed;orderValues.set(k,o);}
  const concentration={};for(const a of arms){const values=[...orderValues.values()].filter(o=>o.arm===a).sort((a,b)=>b.value-a.value), total=sum(values.map(o=>o.value));concentration[a]={orders:values.length,largestOrderValue:round(values[0]?.value||0),largestOrderShare:fraction(values[0]?.value||0,total),topTwoShare:fraction(sum(values.slice(0,2).map(v=>v.value)),total),orderValues:values.map(v=>round(v.value)),maxSearchesInSingleOrder:Math.max(0,...values.map(v=>v.searches.size))};}
  const baseline=primary.groups.native.value?.find(v=>v.currency==='ILS')?.amount,ours=primary.groups.semantix.value?.find(v=>v.currency==='ILS')?.amount;
  const moneyLeaveOneOrderOut=[...orderValues.values()].map(o=>o.arm==='semantix'?(ours-o.value)-baseline/primary.groups.native.searches*primary.groups.semantix.searches:ours-(baseline-o.value)/primary.groups.native.searches*primary.groups.semantix.searches);
  const queryGroups=new Map();for(const c of cs){const g=queryGroups.get(c.query)||new Set();g.add(c.arm);queryGroups.set(c.query,g);}
  const sharedKeys=new Set(cs.filter(c=>queryGroups.get(c.query).size===2).map(c=>c.key));
  const queryMix={};for(const a of arms){const q=cs.filter(c=>c.arm===a),shared=q.filter(c=>sharedKeys.has(c.key)),ls=lines.filter(l=>l.search.arm===a&&sharedKeys.has(l.search.key));queryMix[a]={totalFullSearches:q.length,sharedQuerySearches:shared.length,sharedQueryShare:fraction(shared.length,q.length),sharedConvertingSearches:new Set(ls.map(l=>l.search.key)).size,sharedOrders:new Set(ls.map(l=>l.order)).size,sharedValueILS:round(sum(ls.filter(l=>l.currency==='ILS').map(l=>l.value||0)))};}
  const before=calculate(data,start,fixed+DAY), after=fixed<cutoff?calculate(data,fixed,end):null;
  const daily=[];for(let from=start;from<cutoff;){const next=Math.min(cutoff,Date.parse(new Date(from+2*3600000).toISOString().slice(0,10)+'T22:00:00Z'));const boundary=next>from?next:from+DAY;const to=Math.min(boundary,cutoff);daily.push({from:new Date(from).toISOString(),to:new Date(to).toISOString(),report:strip(calculate(data,from,to+DAY))});from=to;}
  const uaTiming={queryFieldKeys:await db.collection('queries').aggregate([{$match:filter},{$limit:5000},{$project:{keys:{$map:{input:{$objectToArray:'$$ROOT'},as:'x',in:'$$x.k'}}}},{$unwind:'$keys'},{$group:{_id:'$keys',n:{$sum:1}}},{$sort:{n:-1}}],{maxTimeMS:30000}).toArray(),
    eventArms:Object.fromEntries(['queries','clicks','carts','orders','exposures'].map(k=>[k,tally(data[k].filter(clean),arm)])),
    missingUserAgentBySource:Object.fromEntries(['queries','clicks','carts','orders','exposures'].map(k=>[k,data[k].filter(r=>!r.user_agent).length])),
    searchLatencyByPeriod:Object.fromEntries([['before',start,fixed],['after',fixed,end]].map(([name,f,t])=>{const vals=data.queries.filter(r=>clean(r)&&arm(r)==='semantix'&&r.searchMode!=='typed'&&time(r)>=f&&time(r)<t&&Number.isFinite(r.elapsedMs)).map(r=>r.elapsedMs).sort((a,b)=>a-b);return[name,{n:vals.length,median:vals[Math.floor(.5*(vals.length-1))]??null,p95:vals[Math.floor(.95*(vals.length-1))]??null}];}))};
  const conversionEvidence=lines.map((l,i)=>({line:i+1,arm:l.search.arm,query:l.search.query,product:l.name,value:l.value,currency:l.currency,confirmedCart:l.confirmed,searchAt:new Date(l.search.at).toISOString(),postFix:l.search.at>=fixed}));
  const orderEvidence=[...orderValues].map(([key,v],i)=>{
    const id=JSON.parse(key)[1], o=data.orders.find(o=>text(o.order_id)===id),items=(o?.items||[]).map(item=>({sku:item.id,quantity:item.quantity,price:item.price,name:item.name}));
    return {order:i+1,arm:v.arm,matchedValue:round(v.value),matchedSearches:v.searches.size,reportedOrderTotal:o?.total_price,currency:o?.currency,
      itemSubtotal:round(sum(items.map(i=>Number(i.price)*Number(i.quantity)))),duplicateIdenticalItemRows:items.length-new Set(items.map(i=>JSON.stringify(i))).size,items};
  });
  const positiveValueSensitivity=Object.fromEntries(arms.map(a=>{const ls=lines.filter(l=>l.search.arm===a&&l.value>0);return[a,{orders:new Set(ls.map(l=>l.order)).size,convertingSearches:new Set(ls.map(l=>l.search.key)).size,convertingBrowsers:new Set(ls.map(l=>l.search.browser)).size}];}));
  const queryTelemetry=Object.fromEntries([['before',start,fixed],['after',fixed,end]].map(([period,f,t])=>[period,Object.fromEntries(arms.map(a=>{
    const unique=new Map();for(const q of data.queries)if(clean(q)&&arm(q)===a&&q.searchMode!=='typed'&&time(q)>=f&&time(q)<t){const key=JSON.stringify([browser(q),q.visit_id,q.search_id]);if(!unique.has(key))unique.set(key,q);}
    const rows=[...unique.values()],withCount=rows.filter(r=>Number.isFinite(r.deliveredProducts)),withZero=rows.filter(r=>typeof r.zero_results==='boolean');
    return[a,{searchContexts:rows.length,reportedResultCount:withCount.length,zeroByDeliveredCount:withCount.filter(r=>r.deliveredProducts===0).length,reportedZeroFlag:withZero.length,zeroFlags:withZero.filter(r=>r.zero_results).length,
      statuses:tally(rows,r=>String(r.searchStatus??'missing')),revisions:tally(rows,r=>String(r.searchRevision??'missing')),phases:tally(rows,r=>String(r.searchPhase??'missing')),failureReasons:tally(rows.filter(r=>r.failureReason),r=>String(r.failureReason))}];
  }))]));
  const sharedByQuery=[];
  for(const[query,tags]of queryGroups)if(tags.size===2){const row={query};for(const a of arms){const qs=cs.filter(c=>c.query===query&&c.arm===a),ls=lines.filter(l=>l.search.query===query&&l.search.arm===a);row[a]={searches:qs.length,convertingSearches:new Set(ls.map(l=>l.search.key)).size,value:sum(ls.filter(l=>l.currency==='ILS').map(l=>l.value||0))};}sharedByQuery.push(row);}
  const sharedN=sum(sharedByQuery.map(q=>q.semantix.searches+q.native.searches));
  const commonQueryStandardized=Object.fromEntries(arms.map(a=>[a,{valuePer100:100*sum(sharedByQuery.map(q=>(q.semantix.searches+q.native.searches)/sharedN*q[a].value/q[a].searches)),purchaseRate:sum(sharedByQuery.map(q=>(q.semantix.searches+q.native.searches)/sharedN*q[a].convertingSearches/q[a].searches))}]));
  for(const a of arms){const i=independentCheck.find(g=>g.arm===a);assert.equal(primary.groups[a].orders,i.ordersWithAttributedProduct);assert.equal(primary.groups[a].purchasedSearches,i.convertedSearchContexts);}
  const report={generatedAt:new Date().toISOString(),cutoff:reference.generatedAt,sourceWindow:{from:new Date(start).toISOString(),matureSearchCutoff:new Date(cutoff).toISOString()},head,sources,
    config:{enabled:config.enabled,sticky:config.sticky,updatedAt:config.updatedAt,variants:config.variants.map(v=>({id:v.id,weight:v.weight})),pinnedBrowsers:Object.keys(config.pins||{}).length},
    primary:strip(primary),publishedDashboard:strip(published),dashboardVerified:true,identityCorrection:'Exact same-store product-path SKU anchored to a recorded order SKU is accepted even when absent from the connected catalog. Bare unknown numeric product IDs and foreign paths are not accepted. All search/click/cart/visit/time checks still apply.',independentCheck,independentEvidence:independent.lineEvidence,
    browserInference:infer(primary),clusterBootstrap:bootstrap(primary),
    positiveValueBrowserInference:{semantix:{convertingBrowsers:positiveValueSensitivity.semantix.convertingBrowsers,browsers:infer(primary).semantix.browsers},native:{convertingBrowsers:positiveValueSensitivity.native.convertingBrowsers,browsers:infer(primary).native.browsers},fisherTwoSidedP:fisher(positiveValueSensitivity.semantix.convertingBrowsers,infer(primary).semantix.browsers,positiveValueSensitivity.native.convertingBrowsers,infer(primary).native.browsers),note:'Positive reported merchandise value is not payment-ledger verification. No converted cross-arm browser occurred in this snapshot.'},
    beforeFix:{report:strip(before),browserInference:infer(before)},afterFix:after?{matureHours:(cutoff-fixed)/3600000,report:strip(after),browserInference:infer(after)}:null,
    sensitivities:{confirmedCartRequired:strip(confirmed),stableAssignmentOnly:strip(stable),assignmentIncludingFallback:strip(assigned),
      firstExposure24hAssigned:assignedExposure,firstExposure24hAssignedFisherP:fisher(assignedExposure.semantix.converted,assignedExposure.semantix.browsers,assignedExposure.native.converted,assignedExposure.native.browsers),
      caveat:'Hash-assignment sensitivity uses the configured deterministic browser bucket. Searcher sensitivity is conditional on observed searches. First-exposure cohort uses only captured exposure browsers and their first 24h; neither repairs missing event capture.'},
    assignmentDiagnostics:{observedBrowsers:observed.size,mixedPlainBrowsers:mixedPlain.size,mixedAnyTagBrowsers:mixedAny.size,excludedPinnedOrBotBrowsers:excluded.size,exposedBucket,exposureSplitZ:exposureZ,exposureSplitTest:'z test of observed intended bucket counts vs 50/50, only a sample-ratio diagnostic'},
    coverage,concentration,moneyLeaveOneOrderOut:{min:round(Math.min(...moneyLeaveOneOrderOut)),max:round(Math.max(...moneyLeaveOneOrderOut))},queryMix,commonQueryStandardized,daily,conversionEvidence,orderEvidence,positiveValueSensitivity,queryTelemetry,uaTiming,
    interpretation:'Exploratory small-sample check of verified product chains. Browser ID is the assignment unit, not each search. Monetary values are reported merchandise, not verified net receipts or proven additional revenue. Repeated looks and selected conversion-dependent attribution limit confirmatory claims.'};
  // Explicit privacy guard: no raw shopper, visit, search, event or order IDs in the persisted report.
  const forbidden=new Set(['session_id','sessionId','visit_id','search_id','click_id','order_id','event_id','__audit']);
  function check(o){if(!o||typeof o!=='object')return;for(const[k,v]of Object.entries(o)){assert.ok(!forbidden.has(k),`Private field ${k}`);check(v);}}
  check(report);await writeFile(new URL('audit.json',folder),JSON.stringify(report,null,2),{mode:0o600});
  console.log(JSON.stringify({at:report.cutoff,primary:report.primary.groups,browserInference:report.browserInference,bootstrap:report.clusterBootstrap,afterFix:report.afterFix,beforeFixGroups:report.beforeFix.report.groups,coverage,concentration,queryMix,assignment:report.assignmentDiagnostics,sensitivities:Object.fromEntries(Object.entries(report.sensitivities).map(([k,v])=>[k,v?.groups||v]))},null,2));
}finally{await client.close();}
