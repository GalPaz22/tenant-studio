// Live edition (rev 15) vs studio revision 16, on production's live catalog, run locally. Writes compare.json.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile,readFile} from 'node:fs/promises';
import {createDraftRuntime} from '../rikushet-alternatives-2026-11-18/module/engine/runtime.mjs';
import {loadEdition,mergeLive,manifest} from '../rikushet-alternatives-2026-11-18/module/search.mjs';
import {hash} from '../../core/hash.mjs';
const p=JSON.parse(await readFile('data/5abfb35b-d727-4424-a8b1-ad3dc1940a59.json','utf8')),next=p.revisions.at(-1);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const db=c.db('rikushet'),col=db.collection('semantix_module'),head=await col.findOne({_id:'rikushet:head'}),edition=await loadEdition(col,head);
const rows=await db.collection('products').find({},{projection:{_id:0}}).toArray();await c.close();
const cards=mergeLive(edition.snapshot.productCards,rows,edition.profile,manifest.tenantId);
const run=async(profile,number)=>{const rt=createDraftRuntime({...p,productCards:cards,productCardsProfileHash:hash(profile)},{number,profile});await rt.search.ready?.();if(rt.functionError)throw Error(rt.functionError);return rt;};
const a=await run(edition.profile,head.revision),b=await run(next.profile,next.number);
const queries=['תיק נסיעות | צ׳ימידן','צימידן','צ׳ימידן','תיק נסיעות','כירת גז ניידת','כירת גז','כיריים גז','גזייה','גזיה','גז לקמפינג','שק שינה איכותי','שק שינה','מזרן שטח קל משקל','מזרן','חגורת כסף','תיק רחצה','שק כביסה','משקל דיגיטלי למזוודה',
 'תרמי','חולצה תרמית','טבע נאות','טבע נאות | שחר | נשים','בקבוק תרמי','שעון','קסיו','לדרמן','osprey','מוצילה','נעליים','נעלי טיולים','פנס ראש','גז פלפל','תיק גב','תרמיל','מעיל','כובע גרב','t - shirt','חולצת smart dry','דרגות','שקיות חימום','צופים','lowa'];
const out=[];
for(const q of queries){const r1=await a.search({query:q,limit:24}),r2=await b.search({query:q,limit:24});
 const f=r=>r.matches.map(m=>m.id+' '+m.title+' '+m.price);const before=f(r1),after=f(r2);
 out.push({q,beforeCount:before.length,afterCount:after.length,same:JSON.stringify(before)===JSON.stringify(after),before:before.slice(0,8),after:after.slice(0,8),phase:r2.metadata?.phase});
 console.log((JSON.stringify(before)===JSON.stringify(after)?'  same ':'CHANGED')+' '+q+'  '+before.length+'→'+after.length+(JSON.stringify(before)===JSON.stringify(after)?'':'\n   before: '+before.slice(0,5).join(' ; ')+'\n   after:  '+after.slice(0,5).join(' ; ')));}
await writeFile('reports/rikushet-rev16-2026-12-02/compare.json',JSON.stringify({at:new Date().toISOString(),live:{revision:head.revision,digest:head.digest},next:next.number,out},null,1));
process.exit(0);
