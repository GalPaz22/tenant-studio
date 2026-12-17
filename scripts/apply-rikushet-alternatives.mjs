import 'dotenv/config';
import assert from 'node:assert/strict';
import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {hash} from '../core/hash.mjs';
import {publishModule} from '../core/module-publish.mjs';
import {withRikushetAlternatives,rikushetAccept} from './rikushet-alternatives.mjs';
import {loadEdition,mergeLive,manifest} from '../reports/rikushet-alternatives-2026-11-18/module/search.mjs';
import {createDraftRuntime} from '../reports/rikushet-alternatives-2026-11-18/module/engine/runtime.mjs';
import {createHookRunner} from '../reports/rikushet-alternatives-2026-11-18/module/engine/core/tenant-hooks.mjs';
const id='5abfb35b-d727-4424-a8b1-ad3dc1940a59',file='data/'+id+'.json',folder='reports/rikushet-alternatives-2026-11-18',source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1),profile=process.argv.includes('--apply')?JSON.parse(await readFile(folder+'/verification.json','utf8')).profile:withRikushetAlternatives(base.profile),number=base.number+1;
await mkdir(folder,{recursive:true});
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const db=c.db('rikushet'),col=db.collection('semantix_module'),head=await col.findOne({_id:'rikushet:head'}),edition=await loadEdition(col,head);assert.equal(head.revision,base.number);assert.equal(hash(edition.profile),hash(base.profile));
const rows=await db.collection('products').find({},{projection:{_id:0},maxTimeMS:30000}).limit(10001).toArray();assert.ok(rows.length<10001);
const cards=mergeLive(edition.snapshot.productCards,rows,profile,manifest.tenantId),rev={number,profile};
const rt=createDraftRuntime({...p,productCards:cards,productCardsProfileHash:hash(profile)},rev);await rt.search.ready?.();assert.equal(rt.functionError,null);
const rejected=['דרגות','דרגה','שקיות חימום','שקית חימום','מחממי ידיים','צופים','מדי צופים','lowa','לואה','zxqv999999'],positive=['לדרמן','שעון','טבע נאות','osprey','מוצילה','נעליים','פנס ראש','שק שינה','חולצה תרמית','גז פלפל','תיק גב לואה'];
const report=process.argv.includes('--apply')?JSON.parse(await readFile(folder+'/verification.json','utf8')):{at:new Date().toISOString(),base:{revision:head.revision,digest:head.digest},revision:number,profile,checks:[]};
if(process.argv.includes('--apply')){assert.equal(report.passed,true);assert.equal(report.base.digest,head.digest);assert.equal(report.revision,number);}
if(!process.argv.includes('--apply')){
for(const query of [...rejected,...positive]){const start=Date.now(),r=await rt.search({query,limit:24});const item={query,total:r.total,ms:Date.now()-start,status:r.status,phase:r.metadata?.phase,top:r.matches.slice(0,6).map(x=>x.title),functionErrors:r.metadata?.functionErrors};report.checks.push(item);console.log(JSON.stringify(item));assert.ok(!r.metadata?.functionErrors?.length);assert.ok(r.matches.every(x=>x.matchQuality!=='alternative'));assert.ok(r.matches.every(x=>rikushetAccept(x,query)));if(rejected.includes(query))assert.equal(r.matches.length,0,'Unrelated results: '+query);else assert.ok(r.matches.length,'Lost good results: '+query);}
// Source checks ensure a newly stocked valid product will pass the guard rather than a permanent query blacklist.
for(const [title,q] of [['שקיות חימום לידיים','שקיות חימום'],['דרגות סמל לצבא','דרגות'],['חולצת חאקי לצופים','צופים'],['נעלי LOWA לטיולים','lowa'],['תיק גב לואה ירוק 100 ליטר','תיק גב לואה']])assert.ok(rikushetAccept({title},q),title);
report.passed=true;await writeFile(folder+'/verification.json',JSON.stringify(report,null,2));
}
if(process.argv.includes('--apply')){
 const again=await col.findOne({_id:'rikushet:head'});assert.equal(again.digest,head.digest,'Production changed');assert.equal(await readFile(file,'utf8'),source,'Project changed');
 const at=new Date().toISOString(),backup='data/backups/'+id+'.before-alternatives-r'+base.number+'-'+Date.now()+'.json';await copyFile(file,backup);await writeFile(folder+'/production-before.json',JSON.stringify({head,edition},null,2));
 p.revisions.push({number,profile,createdAt:at,note:'תוצאות מאומתות בלבד: ביטול מילוי חלופות לא קשורות ובדיקת סוג מוצר בחיפושי חוסר',changes:['hooks','hookData']});p.productCardsProfileHash=hash(profile);p.updatedAt=at;p.rikushetAlternatives={revision:number,at,backup,report:folder+'/verification.json'};p.events??=[];p.events.push({at,text:'תיקון חלופות ריקושט: אין תיקים במקום דרגות וביגוד במקום שקיות חימום'});
 await createStore('data').save(p);report.publication=await publishModule(p,'rikushet',{client:c});report.backup=backup;assert.equal((await col.findOne({_id:'rikushet:head'})).digest,report.publication.digest);await writeFile(folder+'/verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify({published:report.publication,backup}));
}
createHookRunner(profile.hooks,profile.hookData,{tenant:id})?.close();
}finally{await c.close();}
