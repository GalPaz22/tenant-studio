import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {normalizeRecord} from './core/catalog.mjs';
import {existingProject,applyLiveRows,LIVE_PROJECTION} from './existing-client.mjs';
import {taxonomySummary} from './core/taxonomy.mjs';
import {shopifyTaxonomy} from './core/shopify-taxonomy.mjs';
import {tools,studioAgent} from './core/studio-agent.mjs';
import {validateProfile} from './model.mjs';
import {createDraftRuntime} from './runtime.mjs';
import {createSearchService} from './core/semantic.mjs';
import {createIndexRetriever} from './core/search-index.mjs';
import {fetchFeed,applyFeed} from './core/shopify-feed.mjs';
import {authorizedPage} from './core/connectors.mjs';
import {buildMiniServer} from './mini-server.mjs';

const docs=()=>[
 {id:'1',name:'ספל לבן',url:'https://shop.example/a',categories:['ספלים'],collections:[{id:'c1',title:'אירוח חגיגי'}],stockStatus:'instock',price:40},
 {id:'2',name:'צלחת לבנה',categories:['צלחות'],collections:['אירוח חגיגי'],stockStatus:'instock',price:120},
 {id:'3',name:'ספל כחול',categories:['ספלים'],collections:['קיץ'],stockStatus:'instock',price:30},
 {id:'4',name:'ספל מוסתר',categories:['ספלים'],collections:['אירוח חגיגי'],stockStatus:'instock',price:20,hidden:true},
 {id:'5',name:'ספל אזל',categories:['ספלים'],collections:['אירוח חגיגי'],stockStatus:'outofstock',price:20},
];
const project=()=>{const p=existingProject('store',{dbName:'store'},docs());p.revisions[0].profile.pipeline.expansion='off';return p;};
const ctxOf=p=>({p,profile:structuredClone(p.revisions[0].profile)});
const ids=r=>r.matches.map(p=>p.id);

test('source normalization keeps categories and collections separate and searchable',async()=>{
 const custom=normalizeRecord({id:'x',name:'כלי',url:'/x',categories:['בית'],collections:'[{"title":"חג"},{"name":"חדש"}]'},'custom','https://shop.example','https://shop.example/feed');
 assert.deepEqual(custom.collections,['חג','חדש']);assert.ok(custom.evidence[0].quote.includes('חג'));
 const shop=normalizeRecord({id:'s',title:'כלי',handle:'s',product_type:'כלים',categories:['בית > מטבח'],collections:[{title:'חג'}]},'shopify','https://shop.example','feed');
 assert.deepEqual(shop.categories,['כלים','בית > מטבח']);assert.deepEqual(shop.collections,['חג']);
 const p=project(),rt=createDraftRuntime(p,p.revisions[0]);
 assert.deepEqual(ids(await rt.suggest('אירוח חגיגי')),['1','2']);
 assert.equal(LIVE_PROJECTION.collections,1);assert.deepEqual(p.existingClient.collections,['אירוח חגיגי','קיץ']);
});

test('taxonomy discovery separates kinds, deduplicates memberships, counts availability and pages all groups',()=>{
 const p=project();p.productCards[0].collections.push('אירוח חגיגי');p.productCards[0].categories.push('אירוח חגיגי');
 const first=taxonomySummary(p.productCards,{limit:1});assert.ok(first.nextOffset);assert.equal(first.coverage.collections,5);
 const groups=[];for(let offset=0;offset!==null;){const page=taxonomySummary(p.productCards,{limit:1,offset});groups.push(...page.groups);offset=page.nextOffset;}
 assert.equal(groups.length,first.total);
 assert.deepEqual(groups.find(g=>g.field==='collections'&&g.value==='אירוח חגיגי'),{field:'collections',value:'אירוח חגיגי',products:4,visible:2,sample:[{id:'1',title:'ספל לבן'},{id:'2',title:'צלחת לבנה'},{id:'4',title:'ספל מוסתר'}]});
 assert.equal(groups.find(g=>g.field==='categories'&&g.value==='אירוח חגיגי').products,1);
 assert.equal(taxonomySummary(p.productCards,{field:'collections',contains:'חגיגי'}).total,1);
});

test('dynamic links intersect groups, words and budgets, and follow added, moved and removed memberships',async()=>{
 const p=project(),ctx=ctxOf(p);
 const linked=tools.link_taxonomy.run(ctx,{term:'מתנות',field:'collections',values:['אירוח חגיגי']});
 assert.equal(linked.includesFutureProducts,true);assert.equal(linked.products,4);assert.equal(linked.visible,2);
 tools.link_taxonomy.run(ctx,{term:'כוסות',field:'categories',values:['ספלים']});
 p.revisions[0].profile=ctx.profile;
 let rt=createDraftRuntime(p,p.revisions[0]);
 assert.deepEqual(ids(await rt.search({query:'מתנות עד 100'})),['1']);
 assert.deepEqual(ids(await rt.search({query:'מתנות כוסות'})),['1']);
 assert.deepEqual(ids(await rt.search({query:'מתנות לבנה'})),['2']);
 assert.deepEqual(ids(await rt.suggest('מתנות')),['1','2']);
 assert.equal((await rt.search({query:'מתנות'})).metadata.llmUsed,false);
 const fresh=[...docs(),{id:'6',name:'קערה חדשה',categories:['קערות'],collections:['אירוח חגיגי'],price:60,stockStatus:'instock'}];
 fresh[0].collections=[];fresh[2].collections=['אירוח חגיגי'];applyLiveRows(p,fresh);
 rt=createDraftRuntime(p,p.revisions[0]);
 assert.deepEqual(ids(await rt.search({query:'מתנות עד 100'})).sort(),['3','6']);
 assert.equal(ctx.profile.scopedAliases,undefined,'the rule never captures IDs');
 assert.ok((await rt.suggest('כוסות')).matches.every(c=>c.categories.includes('ספלים')));
 const unchanged=await rt.search({query:'כחול'});assert.deepEqual(ids(unchanged),['3']);
});

test('links support a union larger than 200 products, reject invented groups and unsafe profiles, and can be removed',()=>{
 const p=existingProject('large',{dbName:'large'},Array.from({length:250},(_,id)=>({id,name:'כלי '+id,categories:['בית'],collections:['חג'],stockStatus:'instock'}))),ctx=ctxOf(p);
 assert.equal(tools.link_taxonomy.run(ctx,{term:'מתנות',field:'collections',values:['חג']}).products,250);
 assert.throws(()=>tools.link_taxonomy.run(ctx,{term:'חוץ',field:'collections',values:['המצאה']}),/לא קיים/);
 assert.throws(()=>validateProfile({...ctx.profile,taxonomyAliases:[{term:'x',field:'hidden',values:['חג']}]}),/taxonomy/);
 assert.throws(()=>validateProfile({...ctx.profile,taxonomyAliases:[{term:'x',field:'collections',values:[]}]}),/taxonomy/);
 assert.throws(()=>validateProfile({...ctx.profile,taxonomyAliases:[{term:'X',field:'collections',values:['חג']},{term:'x',field:'collections',values:['חג']}]}),/taxonomy/);
 assert.equal(tools.list_rules.run(ctx).taxonomy.length,1);
 tools.remove_rule.run(ctx,{kind:'taxonomy',key:'מתנות'});assert.deepEqual(ctx.profile.taxonomyAliases,[]);
});

test('the studio agent discovers memberships, saves a reversible structural rule, and searches it',async()=>{
 const p=project(),replies=[{tools:[{name:'taxonomy',field:'collections'}]},{tools:[{name:'link_taxonomy',term:'מתנות',field:'collections',values:['אירוח חגיגי','קיץ']},{name:'search',query:'מתנות'}]},{message:'קישרתי את מתנות לקולקציות',verify:['מתנות']}],prompts=[];
 const next=await studioAgent(p,'קשר את ״מתנות״ לקולקציות אירוח חגיגי וקיץ',{
  model:async prompt=>{prompts.push(prompt);return replies.shift()||{message:'בוצע',verify:['מתנות']};},
  judge:async()=>({requestSatisfied:true,queries:[{query:'מתנות',returned:['1','2','3'].map(id=>({id,verdict:'wanted'})),missing:[]}],summary:'המוצרים שייכים לקולקציות'}),
  services:{workspaceContext:async()=>null,createSearch:(p,profile)=>q=>createIndexRetriever(p.productCards,{...profile,tenantId:p.id},p.searchIndex)(q)},
 });
 assert.equal(next.revisions.length,2);assert.equal(p.revisions.length,1);
 assert.deepEqual(next.revisions.at(-1).profile.taxonomyAliases,[{term:'מתנות',field:'collections',values:['אירוח חגיגי','קיץ']}]);
 assert.match(prompts[0],/merchant-product-membership/);
 assert.equal(next.messages.at(-1).verification.satisfied,true);
 assert.deepEqual(ids(await createDraftRuntime(next,next.revisions.at(-1)).search({query:'מתנות'})),['1','2','3']);
});

test('a deep or failed search cannot return products outside a linked collection',async()=>{
 const p=project(),ctx=ctxOf(p);tools.link_taxonomy.run(ctx,{term:'מתנות',field:'collections',values:['אירוח חגיגי']});
 const client={...ctx.profile,tenantId:p.id},retrieve=createIndexRetriever(p.productCards,client,p.searchIndex);
 const run=createSearchService(p.productCards,client,async()=>{throw Error('offline')},{retrieve,lightweightRouter:false});
 const r=await run({query:'מתנות משהו מיוחד עבור חבר טוב'});
 assert.ok(r.matches.length);assert.ok(r.matches.every(c=>c.collections.includes('אירוח חגיגי')));
 const emptyClient={...client,taxonomyAliases:[{term:'מתנות',field:'collections',values:['קולקציה שהוסרה']}]};
 const empty=createSearchService(p.productCards,emptyClient,async()=>{throw Error('offline')},{retrieve:createIndexRetriever(p.productCards,emptyClient,p.searchIndex),lightweightRouter:false});
 assert.deepEqual(ids(await empty({query:'מתנות'})),[]);
});

test('Shopify collection pagination fails on incomplete or repeating cursors and retains every title',async()=>{
 const p={id:'p',category:{fullName:'Home > Kitchen'},collections:{nodes:[{id:'1',title:'חג'}],pageInfo:{hasNextPage:true,endCursor:'next'}}};
 const r=await shopifyTaxonomy(p,async(query,args)=>{assert.match(query,/collections\(first:100,after:\$cursor\)/);assert.equal(args.cursor,'next');return {product:{collections:{nodes:[{id:'2',title:'חדש'}],pageInfo:{hasNextPage:false}}}};});
 assert.deepEqual(r,{categories:['Home > Kitchen'],collections:['חג','חדש']});
 await assert.rejects(()=>shopifyTaxonomy(p,async()=>({product:{collections:p.collections}})),/חוזר/);
 await assert.rejects(()=>shopifyTaxonomy(p,async()=>({})),/לא הושלמו/);
});

test('both Shopify import paths request real taxonomy, exhaust membership pages, and sync removals',async()=>{
 const p=project();p.platform='shopify';
 const old=process.env.STUDIO_CONNECTORS;process.env.STUDIO_CONNECTORS=JSON.stringify({[p.id]:{host:'shop.example',shop:'fixture.myshopify.com',token:'secret'}});
 const node={id:'gid://shopify/Product/1',title:'ספל לבן',handle:'cup',descriptionHtml:'',productType:'ספלים',category:{fullName:'בית'},tags:[],status:'ACTIVE',onlineStoreUrl:'https://shop.example/products/cup',images:{nodes:[]},variants:{nodes:[],pageInfo:{hasNextPage:false}},collections:{nodes:[{id:'c1',title:'חג'}],pageInfo:{hasNextPage:true,endCursor:'collections-next'}}};
 const response=(query,args)=>{
  if(args.id){assert.match(query,/collections/);assert.equal(args.cursor,'collections-next');return {product:{collections:{nodes:[{id:'c2',title:'חדש'}],pageInfo:{hasNextPage:false}}}};}
  assert.match(query,/category\{fullName\}/);assert.match(query,/collections\(first:5\)/);assert.ok((args.limit||args.n)<=10);
  return {shop:{currencyCode:'ILS'},products:{nodes:[node],pageInfo:{hasNextPage:false}}};
 };
 try{
  const imported=await authorizedPage(p,{pageSize:25,page:1},async(url,{body})=>{const {query,variables}=JSON.parse(body);return JSON.stringify({data:response(query,variables)});});
  assert.deepEqual(imported.rows[0].collections,['חג','חדש']);
  const feed=await fetchFeed({shop:'fixture.myshopify.com',token:'secret',fetch:async(url,{body})=>{const {query,variables}=JSON.parse(body);return {ok:true,status:200,json:async()=>({data:response(query,variables)})};}});
  p.vectorIndex={contentHash:'old'};p.studioVectors={ids:['1']};applyFeed(p,feed);
  assert.deepEqual(p.productCards[0].collections,['חג','חדש']);assert.equal(p.vectorIndex,undefined);assert.equal(p.studioVectors,undefined);
  feed[0].collections=[];applyFeed(p,feed);assert.deepEqual(p.productCards[0].collections,[]);
 }finally{if(old===undefined)delete process.env.STUDIO_CONNECTORS;else process.env.STUDIO_CONNECTORS=old;}
});

test('exported tenant module keeps dynamic links current when only source memberships change',async()=>{
 const p=project(),ctx=ctxOf(p);tools.link_taxonomy.run(ctx,{term:'מתנות',field:'collections',values:['אירוח חגיגי']});p.revisions[0].profile=ctx.profile;
 const dir=await mkdtemp(join(tmpdir(),'taxonomy-module-'));
 try{
  const {files,manifest}=buildMiniServer(p);for(const [file,content] of Object.entries(files)){await mkdir(dirname(join(dir,file)),{recursive:true});await writeFile(join(dir,file),content);}
  await symlink(new URL('./node_modules',import.meta.url).pathname,join(dir,'node_modules'),'dir');
  const {createTenantSearch}=await import(pathToFileURL(join(dir,'tenants',manifest.slug,'search.mjs')).href);
  let rows=docs(),clock=0;
  const run=createTenantSearch({loadRows:async()=>rows,liveRebuildMs:0,now:()=>clock});const collection={};
  const request={query:'מתנות',limit:10};
  assert.deepEqual(ids(await run({collection,request})),['1','2']);
  rows=docs();rows[0].collections=[];rows[2].collections=['אירוח חגיגי'];clock+=61000;
  await run({collection,request});await new Promise(resolve=>setTimeout(resolve,30));
  assert.deepEqual(ids(await run({collection,request})),['2','3']);
 }finally{await rm(dir,{recursive:true,force:true});}
});
