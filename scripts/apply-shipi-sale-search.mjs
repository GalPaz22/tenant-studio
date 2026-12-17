import 'dotenv/config';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {shipiSale,withShipiSaleSearch,shipiSaleRedirectPlugin} from './shipi-sale-search.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
import {sellable} from '../core/core.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {createStore} from '../store.mjs';
import {zipFiles} from '../zip.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc';
const file=resolve(root,'data',id+'.json'),out=resolve(root,'reports/shipi-search-2026-11-18');
await mkdir(out,{recursive:true});
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
let before,after;
try{
 await c.connect();const db=c.db('shipi'),store=db.collection('semantix_module');
 const head=await store.findOne({_id:'shipi:head'});assert.equal(head.revision,base.number);
 const parts=await store.find({kind:'part',slug:'shipi',digest:head.digest}).sort({part:1}).toArray();assert.equal(parts.length,head.parts);
 const gz=Buffer.concat(parts.map(x=>Buffer.from(x.data.buffer)));assert.equal(createHash('sha256').update(gz).digest('hex').slice(0,24),head.digest);
 const edition=JSON.parse(gunzipSync(gz));assert.equal(hash(edition.profile),hash(base.profile),'Local and published profiles differ');
 const user=await c.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}});
 const wooHeaders={Authorization:'Basic '+Buffer.from(user.credentials.wooKey+':'+user.credentials.wooSecret).toString('base64')};
 const catUrl=new URL('/wp-json/wc/v3/products/categories',user.credentials.wooUrl);catUrl.search=new URLSearchParams({slug:shipiSale.slug});
 const catResponse=await fetch(catUrl,{headers:wooHeaders,signal:AbortSignal.timeout(30000)});assert.equal(catResponse.status,200);
 const [category]=await catResponse.json();assert.equal(category.name,shipiSale.category);assert.ok(category.count>0);
 const wooUrl=new URL('/wp-json/wc/v3/products',user.credentials.wooUrl);wooUrl.search=new URLSearchParams({category:String(category.id),per_page:'100',status:'publish'});
 const response=await fetch(wooUrl,{headers:wooHeaders,signal:AbortSignal.timeout(30000)});assert.equal(response.status,200);
 const sourceProducts=await response.json();assert.equal(sourceProducts.length,Number(response.headers.get('x-wp-total')),'Must load the whole category');
 assert.ok(sourceProducts.every(x=>x.categories.some(c=>c.id===category.id)));
 const members=new Map(sourceProducts.map(x=>[String(x.id),x]));
 const cards=p.productCards.map(card=>{
  const product=members.get(String(card.id).split(':').pop());
  if(!product)return card;
  // Refresh only verified campaign membership; preserve enriched taxonomy and commercial fields.
  return {...card,categories:[...new Set([...card.categories,shipiSale.category])]};
 });
 assert.equal(cards.filter(x=>x.categories.includes(shipiSale.category)).length,members.size,'Campaign members missing from the snapshot');
 const restoreNumber=process.argv.find(x=>x.startsWith('--restore-hooks-from='))?.split('=')[1];
 const policyBase=restoreNumber?p.revisions.find(x=>x.number===Number(restoreNumber)).profile:base.profile;
 const profile=withShipiSaleSearch(policyBase);validateHooks(profile.hooks,profile.hookData);
 assert.deepEqual(profile.hooks,policyBase.hooks,'Campaign aliases must preserve every existing tenant hook, including SKU rules');
 before=createHookRunner(base.profile.hooks,base.profile.hookData,{tenant:id});
 after=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
 const products=await after.transformProducts(cards);assert.equal(products.length,cards.length);
 const index=buildSearchIndex(products,'shipi-sale-2026'),retrieve=createIndexRetriever(products,profile,index);
 const expected=new Set(products.filter(x=>sellable(x,profile)&&x.categories.includes(shipiSale.category)).map(x=>x.id));assert.ok(expected.size);
 const checks=[];
 for(const query of [...shipiSale.aliases,'BLACK FRIDAY','בלאק-פריידי','׳בלאק נובמבר׳']){
  const rewritten=await after.rewriteQuery(query),r=retrieve(rewritten),matches=await after.rerank(r.matches,rewritten);
  assert.deepEqual(new Set(matches.map(x=>x.id)),expected,query);
  checks.push({query,rewritten,total:matches.length,passed:true});
 }
 const activity=JSON.parse(await readFile(resolve(root,'reports/shipi-search-audit-2026-11-01/activity.json'),'utf8'));
 const recent=await db.collection('queries').aggregate([{$sort:{_id:-1}},{$limit:5000},{$group:{_id:'$query',searches:{$sum:1}}},{$sort:{searches:-1}},{$limit:80}],{maxTimeMS:30000}).toArray();
 const queries=[...new Set([...activity.queries.map(q=>q.query),...recent.map(q=>q._id)].filter(x=>typeof x==='string'&&x.trim()))];
 const changed=[];
 for(const query of queries){
  const b=await before.rewriteQuery(query),a=await after.rewriteQuery(query);
  if(a!==b){assert.equal(a,'sxguard0collection'+shipiSale.collection,'Unrelated query changed: '+query);changed.push({query,before:b,after:a});}
 }
 const report={at:new Date().toISOString(),baseRevision:base.number,publishedDigest:head.digest,sourceCategory:{id:category.id,name:category.name,slug:category.slug,url:shipiSale.url},sourceProducts:sourceProducts.map(x=>({id:x.id,title:x.name})),eligibleProducts:expected.size,checks,regressionQueries:queries.length,changed,recentQueries:recent.map(x=>({query:x._id,searches:x.searches})),passed:true};
 await writeFile(resolve(out,'verification.json'),JSON.stringify(report,null,2));
 const plugin=shipiSaleRedirectPlugin();await mkdir(resolve(root,'exports/shipi-sale-search/shipi-sale-search'),{recursive:true});
 await writeFile(resolve(root,'exports/shipi-sale-search/shipi-sale-search/shipi-sale-search.php'),plugin);
 await writeFile(resolve(root,'exports/shipi-sale-search.zip'),zipFiles({'shipi-sale-search/shipi-sale-search.php':plugin}));
 console.log(JSON.stringify({stage:'verified',baseRevision:base.number,saleProducts:expected.size,checks:checks.length,regressionQueries:queries.length,changed}));
 if(process.argv.includes('--apply')){
  assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');assert.equal((await readPublished(p,'shipi',{client:c})).digest,head.digest,'Published revision changed');
  const backup=resolve(root,'data/backups',id+'.before-sale-search-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
  const at=new Date().toISOString(),number=base.number+1;
  p.revisions.push({number,profile,createdAt:at,note:'חיפוש בלאק נובמבר, בלאק פריידי ומבצעים לפי קטגוריית המבצע הפעילה; רענון שיוך מוצרים מ-WooCommerce',changes:['hooks','hookData','productCards']});
  p.productCards=products;p.productCardsProfileHash=hash(profile);p.searchIndex=index;p.mongoPolicyDirty=true;p.updatedAt=at;
  p.events.push({at,text:'נוספו ביטויי המבצעים בעברית ובאנגלית, לפי קטגוריית בלאק פריידי 2026 הפעילה'});
  await createStore(resolve(root,'data')).save(p);
  report.publication=await publishModule(p,'shipi',{client:c});assert.equal((await readPublished(p,'shipi',{client:c})).digest,report.publication.digest);
  report.backup=backup;report.savedRevision=number;await writeFile(resolve(out,'verification.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({published:report.publication,backup}));
 }
}finally{before?.close();after?.close();await c.close();}
