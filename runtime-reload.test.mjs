import test,{after} from 'node:test';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {existingProject} from './existing-client.mjs';
import {buildMiniServer} from './mini-server.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {hash} from './core/hash.mjs';
import {buildSearchIndex,buildSearchIndexAsync,createIndexRetriever} from './core/search-index.mjs';
import {createDraftRuntime} from './runtime.mjs';

const profile={productTypes:{},colors:{},finishes:{},tagDefinitions:{},badgeCandidates:{},queryAliases:{},badgeRules:[],pipeline:{outOfStock:'hide'}};
const temp=await mkdtemp(join(tmpdir(),'runtime-reload-'));
after(()=>rm(temp,{recursive:true,force:true}));
const project=existingProject('reloadtest',{dbName:'reloadtest'},[{id:'book',name:'ספר בדיקה',price:80,stockStatus:'instock'}]);project.revisions[0].profile=profile;
const generated=buildMiniServer(project);
for(const [name,content] of Object.entries(generated.files)){if(/\/(snapshot|profile)\.json$/.test(name))continue;await mkdir(dirname(join(temp,name)),{recursive:true});await writeFile(join(temp,name),content);}
await symlink(fileURLToPath(new URL('./node_modules',import.meta.url)),join(temp,'node_modules'));
const {adaptRow,mergeLive,createRowLoader,createTenantSearch,manifest}=await import(pathToFileURL(join(temp,'tenants',generated.manifest.slug,'search.mjs')));
const row=(extra={})=>({id:'book',sku:'001234567',title:'ספר בדיקה',stockStatus:'instock',status:'ACTIVE',price:80,lastSeenAt:'2026-11-03',...extra});
const card=(extra={})=>({id:'book',tenantId:manifest.tenantId,title:'ספר בדיקה',description:'',categories:[],tags:[],colors:[],finishes:[],stockStatus:'instock',price:80,hidden:false,specifications:{derived:'kept'},...extra});
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
async function until(fn){for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Background rebuild did not complete');}
function publication(products=[card()]){
 let edition,gate=null,broken=false;
 const set=(revision,p=products,extra={})=>{const data=gzipSync(JSON.stringify({revision,profile:{...profile,...extra},snapshot:{productCards:p}}));edition={head:{digest:createHash('sha256').update(data).digest('hex').slice(0,24),parts:1,revision},data};};
 set(1);
 const store={findOne:async()=>({...edition.head}),find:()=>{const current=edition;return {toArray:async()=>{if(gate)await gate.promise;if(broken)throw Error('injected download failure');return [{part:0,data:current.data}];}};}};
 return {store,set,pause(){gate=defer();return ()=>{gate.resolve();gate=null;};},break(){broken=true;}};
}

test('bounded catalog hash is identical to native JSON, including sparse arrays and custom serializers',()=>{
 const values=[[],[null,undefined,NaN,Infinity,()=>{},Symbol('x')],Array(4),Array.from({length:300},(_,i)=>({i,title:'שלום 😀',nested:[i,null]})),[{toJSON(key){return key;}}],[new Date('2026-11-03')]];
 for(const value of values)assert.equal(hash(value),createHash('sha256').update(JSON.stringify(value)).digest('hex'));
 const custom=[];custom.toJSON=()=>({replaced:true});assert.equal(hash(custom),createHash('sha256').update(JSON.stringify(custom)).digest('hex'));
 const circular=[];circular.push(circular);assert.throws(()=>hash(circular),TypeError);
});

test('source SKU and author survive new products, existing enrichment, and partial source rows',()=>{
 for(const source of [{author:'סופר חדש'},{siteCard:{author:'סופר חדש'}},{specifications:{author:'סופר חדש'}}]){
  const raw=row(source),adapted=adaptRow(raw);assert.equal(adapted.specifications.author,'סופר חדש');
  const fresh=mergeLive([], [raw],profile,manifest.tenantId)[0];assert.equal(fresh.sku,'001234567');assert.equal(fresh.specifications.author,'סופר חדש');
  const merged=mergeLive([card({sku:'old',specifications:{author:'ישן',derived:'kept'}})],[raw],profile,manifest.tenantId)[0];
  assert.equal(merged.sku,'001234567');assert.deepEqual(merged.specifications,{author:'סופר חדש',derived:'kept'});
 }
 const kept=mergeLive([card({sku:'001234567',specifications:{author:'known'}})],[row({sku:'',author:''})],profile,manifest.tenantId)[0];assert.equal(kept.sku,'001234567');assert.equal(kept.specifications.author,'known');
});

test('async index preserves exact retrieval and yields while constructing large catalogs',async()=>{
 const products=Array.from({length:1024},(_,i)=>card({id:String(i),sku:String(i).padStart(9,'0')}));let ticked=false;setImmediate(()=>ticked=true);
 const actual=await buildSearchIndexAsync(products,'test'),expected=buildSearchIndex(products,'test');assert.equal(ticked,true);
 delete actual.builtAt;delete expected.builtAt;assert.deepEqual(actual,expected);
});

test('only an explicit family alias can replace a hidden exact SKU; visible exact SKU still wins',()=>{
 const printed=card({id:'printed',sku:'001234567',hidden:true}),digital=card({id:'digital',sku:'009876543'}),products=[printed,digital];
 const p={...profile,scopedAliases:[{term:'001234567',mode:'only',productIds:['printed','digital']}]};
 assert.deepEqual(createIndexRetriever(products,p,buildSearchIndex(products,'1'))('001234567').matches.map(x=>x.id),['digital']);
 assert.equal(createIndexRetriever(products,profile,buildSearchIndex(products,'1'))('001234567').total,0);
 printed.hidden=false;assert.deepEqual(createIndexRetriever(products,p,buildSearchIndex(products,'1'))('001234567').matches.map(x=>x.id),['printed']);
});

test('module download and rule rebuild keep serving the old runtime; immutable index is reused',async()=>{
 const pub=publication(),events=[],runtimes=[],rows=[row({categories:['ספרים'],siteCard:{author:'מחבר מקור'}})];
 const loader=async()=>rows;loader.reload=async()=>rows;
 const search=createTenantSearch({loadRows:loader,checkMs:0,onLifecycle:e=>events.push(e),createRuntime:(...args)=>{const rt=createDraftRuntime(...args);runtimes.push(rt);return rt;}});
 const suggest=()=>search.suggest({moduleStore:pub.store,query:'001234567',limit:8});
 assert.equal((await suggest()).revision,1);assert.equal(rows[0].author,'מחבר מקור','compaction retains author');assert.equal(rows[0].sku,'001234567');
 pub.set(2,undefined,{queryAliases:{'כינוי':'ספר בדיקה'}});const resume=pub.pause();
 const during=await Promise.race([suggest(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Request blocked on module download')),300))]);assert.equal(during.revision,1);
 resume();await until(()=>events.length===2||(suggest(),false));
 assert.equal((await suggest()).revision,2);assert.equal(events[1].indexReused,true);assert.equal(runtimes[0].index,runtimes[1].index);assert.equal(runtimes[1].products[0].specifications.author,'מחבר מקור');
 pub.set(3,[card({title:'ספר בדיקה חדש'})]);await suggest();await until(()=>events.length===3||(suggest(),false));
 assert.equal(events[2].indexReused,false);assert.equal((await suggest()).revision,3);
});

test('failed publication retains working runtime and source loader projects the required fields',async()=>{
 const pub=publication(),search=createTenantSearch({loadRows:async()=>[row()],checkMs:0});const suggest=()=>search.suggest({moduleStore:pub.store,query:'001234567',limit:8});
 assert.equal((await suggest()).revision,1);pub.set(2);pub.break();assert.equal((await suggest()).revision,1);await new Promise(r=>setTimeout(r,20));assert.equal((await suggest()).revision,1);
 let projection;const cursor={limit(){return this;},batchSize(){return this;},async toArray(){return [row({author:'a'})];},async close(){}};
 const rows=await createRowLoader()({find:(_q,options)=>{projection=options.projection;return cursor;}});assert.equal(rows[0].author,'a');assert.equal(projection.sku,1);assert.equal(projection.author,1);assert.equal(projection['siteCard.author'],1);
});
