import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {appsDir} from './core/shopify-apps.mjs';
import {REFINEMENTS_RUNTIME} from './core/results-refinements.mjs';
import {DISCOVERY_RUNTIME,collectionDiscoveryConfig,patchStorefrontDiscovery} from './core/storefront-discovery.mjs';
import {buildShopifyTakeover} from './core/takeover-export.mjs';
import {engineSuggestions} from './core/takeover-preview.mjs';
const config=collectionDiscoveryConfig({});
function runtime(readPage=null){return vm.runInNewContext(REFINEMENTS_RUNTIME+DISCOVERY_RUNTIME+(readPage?';readCollectionResultsPage=testReadPage;':'')+';({buildDiscoveryIndex,rankCollectionDiscovery,discoveryKey,autocompleteOfferLabels,isCollectionDiscoveryQuery,collectionResultsUrl,selectedCollectionContext,broadCollectionProductResults,interleaveCollectionProducts})',{
 testReadPage:readPage,productKey:p=>String(p.id),DOMException,cfg:{queryParams:['q'],replace:{discovery:config}},URL,location:{href:'https://shop.example/search?q=home&sx_collection=%2Fcollections%2Fold',origin:'https://shop.example'},onResultsPath:()=>true,detectPlatform:()=> 'shopify',document:{querySelectorAll:()=>[]}
});}
test('broad intent chooses only merchant collections with verified navigation links',()=>{
 const ui=runtime();const catalog={'1':{collections:['מטבח','כלי אוכל'],tags:['צלחות']},'2':{collections:['חדר שינה'],tags:['מצעים']},'3':{categories:['לא קולקציה'],tags:['כלי בית']}};
 const index=ui.buildDiscoveryIndex(catalog),links=new Map(['מטבח','כלי אוכל','חדר שינה','לא קולקציה'].map(label=>[ui.discoveryKey(label),{label,url:'/collections/'+encodeURIComponent(label)}]));
 const options=ui.rankCollectionDiscovery('כלי בית',index,links);
 assert.ok(options.length);assert.ok(options.every(option=>['מטבח','כלי אוכל','חדר שינה'].includes(option.label)));
 assert.ok(!options.some(option=>option.label==='לא קולקציה'),'category and tag names cannot invent collections');
 assert.equal(ui.rankCollectionDiscovery('כלי בית',index,new Map()).length,0,'no unverified/guessed handles');
 assert.equal(ui.isCollectionDiscoveryQuery('כלי בית'),true);assert.equal(ui.isCollectionDiscoveryQuery('אביזרים לבית'),true);assert.equal(ui.isCollectionDiscoveryQuery('כל המוצרים'),true);assert.equal(ui.isCollectionDiscoveryQuery('אני מחפש כלי בית'),true);
 assert.equal(ui.isCollectionDiscoveryQuery('כלי בית עד 100 שח'),false);assert.equal(ui.isCollectionDiscoveryQuery('כוסות קרמיקה ללא ידית'),false);assert.equal(ui.isCollectionDiscoveryQuery('כלי מטבח ללא פלסטיק'),false);
});
test('offer badges preserve merchant labels and derive discounts only from valid price pairs',()=>{
 const ui=runtime(),labels=p=>Array.from(ui.autocompleteOfferLabels(p));
 assert.deepEqual(labels({price:62.93,regularPrice:89.9}),['30% הנחה']);
 for(const price of [null,undefined,'',-1,'unknown'])assert.deepEqual(labels({price,regularPrice:100}),[]);
 assert.deepEqual(labels({price:100,regularPrice:100}),[]);
 assert.deepEqual(labels({price:1,regularPrice:300}),['99% הנחה'],'never round up to 100 percent');
 assert.deepEqual(labels({price:75,regularPrice:100,badges:[{text:'25%OFF'},{text:'2+1 מתנה'}]}),['25%OFF','2+1 מתנה']);
});
test('Fox Home export configures deterministic collection discovery and preserves explicit opt-out',()=>{
 const project={url:'https://www.foxhome.co.il',takeover:{siteConfig:{platform:'shopify',replace:{scope:'main'}}}};
 const output=buildShopifyTakeover(project,{engine:'window.SemantixSettings;'});
 assert.match(output.files['extensions/semantix-search/blocks/semantix-search.liquid'],/"discovery":\{"enabled":true/);
 assert.equal(project.takeover.siteConfig.replace.discovery,undefined);
 assert.match(output.files['extensions/semantix-search/blocks/semantix-search.liquid'],/"productsOnly":true/);
 assert.match(output.files['extensions/semantix-search/blocks/semantix-search.liquid'],/"suggestions":0/);
 assert.equal(project.takeover.siteConfig.autocomplete,undefined,'export does not mutate the project');
 project.takeover.siteConfig.replace.discovery={enabled:false};
 assert.match(buildShopifyTakeover(project,{engine:'window.SemantixSettings;'}).files['extensions/semantix-search/blocks/semantix-search.liquid'],/"discovery":\{"enabled":false/);
});
test('runtime is idempotent and adds collection routing and offer badges to current app engine',()=>{
 const engine=readFileSync(join(appsDir(),'foxhome/extensions/semantix-search/assets/semantix-engine.js'),'utf8');
 const patched=patchStorefrontDiscovery(engine);new vm.Script(patched);assert.equal(patchStorefrontDiscovery(patched),patched);
 assert.match(patched,/await waitForCollectionDiscovery\(payload.query/);
 assert.match(patched,/paintAutocompleteOffers\(row, prod\)/);
 assert.match(patched,/hydrateAutocompleteOffers\(p, products, q\)/);
 assert.match(patched,/Semantix model-assisted fallback v7/);
 assert.equal(patched.split('if (data?.collectionBrowse) showSelectedCollectionContext').length,2,'one broad-context hook after upgrading');
});

test('product-only autocomplete rejects category/query rows and accepts real products without image or price',()=>{
 const ui=vm.runInNewContext(DISCOVERY_RUNTIME+';({isAutocompleteProductRow})',{URL,location:{href:'https://shop.example/'},detectPlatform:()=> 'shopify'});
 assert.equal(ui.isAutocompleteProductRow({id:'1',source:'products'},'https://shop.example/products/bedding'),true);
 assert.equal(ui.isAutocompleteProductRow({id:'2'},'/collections/bedding/products/sheet'),true);
 assert.equal(ui.isAutocompleteProductRow({id:'3'},'/he/products/sheet'),true);
 assert.equal(ui.isAutocompleteProductRow({id:'4',image:'image',price:10},'/collections/bedding'),false);
 assert.equal(ui.isAutocompleteProductRow({source:'queries'},'/products/bedding'),false);
 assert.equal(ui.isAutocompleteProductRow('מצעים',null),false);
});

test('broad autocomplete returns product cards, ignoring the collection selected on the results page',async()=>{
 const calls=[];
 const ui=vm.runInNewContext(REFINEMENTS_RUNTIME+DISCOVERY_RUNTIME+`;readCollectionResultsPage=testReadPage;loadDiscoveryCatalog=async()=>testCatalog;realCollectionLinks=()=>testLinks;({collectionDiscoveryResponse})`,{
  URL,DOMException,cfg:{autocomplete:{productsOnly:true},replace:{discovery:config}},detectPlatform:()=> 'shopify',productKey:p=>String(p.id),
  onResultsPath:()=>true,location:{href:'https://shop.example/search?q=home&sx_collection=%2Fcollections%2Fold',origin:'https://shop.example'},
  testCatalog:{'1':{collections:['מצעים'],tags:['מצעי פרקל']}},testLinks:new Map([['מצעים',{label:'מצעים',url:'/collections/bedding'}]]),
  testReadPage:async(context,path)=>{calls.push(path);return {products:[{id:'1',title:'סט מצעים',url:'/products/bedding',price:100,badges:[{text:'30%OFF'}]}]};}
 });
 const data=await ui.collectionDiscoveryResponse('מצעים');
 assert.deepEqual(calls,['/collections/bedding']);assert.equal(data.products.length,1);assert.equal(data.collectionSuggestions,undefined);assert.equal(data.products[0].badges[0].text,'30%OFF');
});

test('broad and implicit collection results use the local keyword menu without adding a collection menu',()=>{
 let paints=0,removed=0;
 const state={products:[{id:'bedding-1'}]};
 const head={querySelectorAll:selector=>{assert.equal(selector,'[data-sx-collection-options],[data-sx-collection-context]');return [{remove:()=>removed++}];}};
 const ui=vm.runInNewContext(DISCOVERY_RUNTIME+';({showSelectedCollectionContext})',{
  URL,location:{href:'https://shop.example/search?q=bedding'},resultsRefinementsEnabled:()=>true,
  localResultState:()=>state,paintResultRefinements:(h,products,q)=>{assert.equal(h,head);assert.equal(products,state.products);assert.equal(q,'מצעים');paints++;}
 });
 ui.showSelectedCollectionContext(head,{browse:true,label:'מצעים'},'מצעים');
 ui.showSelectedCollectionContext(head,{url:'/collections/bedding',label:'מצעים'},'מצעים');
 assert.equal(paints,2);assert.equal(removed,2);assert.equal(state.collectionContext.label,'מצעים');
});

test('preview suggestions preserve promotion data when the product supplies it',()=>{
 const [row]=engineSuggestions([{id:'1',title:'כוס',url:'https://s/p',price:75,regularPrice:100,badges:[{text:'25% הנחה'}]}],url=>url);
 assert.equal(row.regularPrice,100);assert.deepEqual(row.badges,[{text:'25% הנחה'}]);
});

test('collection choices target search results and preserve the original query',()=>{
 const ui=runtime();const target=ui.collectionResultsUrl('כלי בית','/collections/kitchen');
 assert.equal(target.origin,'https://shop.example');assert.equal(target.pathname,'/search');
 assert.equal(target.searchParams.get('q'),'כלי בית');assert.equal(target.searchParams.get('sx_collection'),'/collections/kitchen');
 assert.equal(ui.collectionResultsUrl('כלי בית').searchParams.has('sx_collection'),false);
 assert.throws(()=>ui.selectedCollectionContext(),/not in the store navigation/,'unverified collection scopes cannot cause an arbitrary fetch');
});

test('broad result response contains diverse product cards before a collection is selected',async()=>{
 const calls=[];
 const ui=runtime(async(context,path)=>{calls.push(path);return {products:context.url==='/a'?[{id:'1'},{id:'2'}]:context.url==='/b'?[{id:'3'},{id:'1'}]:[{id:'4'}],pagination:{collectionNextUrl:context.url==='/a'?'/a?page=2':null}};});
 const response=await ui.broadCollectionProductResults('כלי בית',['a','b','c','d'].map(name=>({label:name,url:'/'+name})),new AbortController().signal);
 assert.deepEqual(calls,['/a','/b','/c']);
 assert.deepEqual(Array.from(response.products,p=>p.id),['1','3','4','2'],'interleave real products and deduplicate overlaps');
 assert.equal(response.metadata.llmCalls,0);assert.equal(response.metadata.llmUsed,false);
 assert.equal(response.collectionSuggestions,undefined,'the results page must not receive a collection-only response');
 assert.equal(response.pagination.browseSources.length,2,'unfetched collections and remaining pages stay available');
});

function fallbackRuntime(readPage,{catalog={'1':{collections:['מגבות']}},links=new Map([['מגבות',{label:'מגבות',url:'/collections/towels'}]]),enabled=true,productsOnly=true}={}) {
 return vm.runInNewContext(REFINEMENTS_RUNTIME+DISCOVERY_RUNTIME+`;readCollectionResultsPage=testReadPage;loadDiscoveryCatalog=async()=>testCatalog;realCollectionLinks=()=>testLinks;({ensureSearchProducts})`,{
  URL,DOMException,productKey:p=>String(p.id),testReadPage:readPage,testCatalog:catalog,testLinks:links,
  cfg:{autocomplete:{productsOnly},replace:{discovery:{...config,enabled}}},detectPlatform:()=> 'shopify',location:{href:'https://shop.example/search',origin:'https://shop.example'}
 });
}
const fallbackProduct={id:'1',title:'מגבת רחצה',url:'/products/towel',stockStatus:'instock'};
test('empty search uses nearby merchant products with a visible alternative label',async()=>{
 const calls=[],ui=fallbackRuntime(async(context,path)=>{calls.push(path);return {products:[fallbackProduct],pagination:{hasMore:false}};});
 const data=await ui.ensureSearchProducts({products:[]},'מגבות ירוקות',new AbortController().signal);
 assert.equal(data.products.length,1);assert.equal(data.searchFallback.kind,'related');assert.match(data.searchFallback.message,/לא נמצאה התאמה מדויקת/);assert.equal(data.metadata.llmCalls,0);assert.deepEqual(calls,['/collections/towels']);
});
test('unknown query and category-only autocomplete use native catalog products, never category options',async()=>{
 const ui=fallbackRuntime(async()=>({products:[fallbackProduct],pagination:{hasMore:false}}),{catalog:{},links:new Map()});
 for(const input of [{products:[]},[{source:'collections',url:'/collections/towels',title:'מגבות',price:10}]]) {
  const data=await ui.ensureSearchProducts(input,'zzzzzz',undefined,true);
  assert.equal(data.products[0].id,'1');assert.equal(data.searchFallback.kind,'catalog');assert.equal(data.collectionSuggestions,undefined);
 }
});
test('nonempty responses and disabled stores are untouched; cancelled fallback cannot paint old products',async()=>{
 let calls=0;const read=async()=>{calls++;return {products:[fallbackProduct]};};
 const ui=fallbackRuntime(read),data={products:[fallbackProduct]};assert.equal(await ui.ensureSearchProducts(data,'מגבת'),data);
 const empty={products:[]};assert.equal(await fallbackRuntime(read,{enabled:false}).ensureSearchProducts(empty,'x'),empty);
 assert.equal(await fallbackRuntime(read,{productsOnly:false}).ensureSearchProducts(empty,'x',undefined,true),empty);
 const ctrl=new AbortController();ctrl.abort();await assert.rejects(ui.ensureSearchProducts(empty,'x',ctrl.signal),{name:'AbortError'});assert.equal(calls,0);
});
test('empty, sold out, and failed collection pages cannot hide an available catalog product',async()=>{
 const calls=[];const ui=fallbackRuntime(async(context,path)=>{calls.push(path);
  if(path==='/collections/towels')return {products:[{...fallbackProduct,stockStatus:'outofstock'}],pagination:{collectionNextUrl:'/collections/towels?page=2'}};
  if(path.endsWith('page=2'))throw Error('collection temporarily unavailable');
  return {products:[fallbackProduct],pagination:{hasMore:false}};
 });
 const data=await ui.ensureSearchProducts({products:[]},'מגבות');assert.equal(data.products.length,1);assert.deepEqual(calls,['/collections/towels','/collections/towels?page=2','/collections/all']);assert.equal(data.searchFallback.kind,'catalog');
});
test('empty entire catalog stays honest and does not fabricate a product',async()=>{
 const empty={products:[]};const ui=fallbackRuntime(async()=>({products:[],pagination:{hasMore:false}}),{catalog:{},links:new Map()});assert.equal(await ui.ensureSearchProducts(empty,'x'),empty);
});

test('empty and unverified autocomplete consult full semantic search before a native catalog fallback',async()=>{
 const requests=[];const product={id:'vase',title:'אגרטל זכוכית',url:'/products/vase',matchQuality:'alternative'};
 const ui=vm.runInNewContext(REFINEMENTS_RUNTIME+DISCOVERY_RUNTIME+`;({ensureSearchProducts})`,{URL,DOMException,
  cfg:{autocomplete:{productsOnly:true,limit:6},replace:{discovery:config}},detectPlatform:()=> 'shopify',location:{href:'https://shop.example/',origin:'https://shop.example'},
  S:{apiBase:'https://api.example',endpoints:{search:'/search'}},headers:()=>({'X-API-Key':'test'}),
  fetch:async(url,opts)=>{requests.push({url,body:JSON.parse(opts.body)});return{ok:true,json:async()=>({products:[product],metadata:{closestFallback:true,rankedByModel:true,llmCalls:2},message:'מוצרים חלופיים מתוך הקטלוג'})};}
 });
 for(const rows of [[],[product]]){const data=await ui.ensureSearchProducts(rows,'ייחור',undefined,true);assert.equal(data.products[0].id,'vase');assert.equal(data.searchFallback.kind,'model');assert.equal(data.metadata.llmCalls,2);}
 assert.equal(requests.length,2);assert.ok(requests.every(r=>r.url==='https://api.example/search'&&r.body.query==='ייחור'&&r.body.modern===true));
});
test('model alternatives remain clearly labelled on the results page',async()=>{
 const ui=fallbackRuntime(async()=>{throw Error('native fallback should not run');});const data=await ui.ensureSearchProducts({products:[{...fallbackProduct,matchQuality:'alternative'}],metadata:{closestFallback:true,rankedByModel:true,llmCalls:3},message:'חלופות שנבחרו לפי החיפוש'},'ייחור');assert.equal(data.searchFallback.kind,'model');assert.equal(data.searchFallback.message,'חלופות שנבחרו לפי החיפוש');assert.equal(data.metadata.llmCalls,3);
});
