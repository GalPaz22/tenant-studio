// Publishes the studio's latest Rikushet revision (12) as the live module edition, the way apply-rikushet-fix-1119 did:
// parts first, then one guarded swap of the head pointer. The rollout split and the store's products are not touched.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createStore} from '../store.mjs';
import {moduleEdition} from '../core/module-publish.mjs';
import {hash} from '../core/hash.mjs';
import {validateHooks} from '../core/tenant-hooks.mjs';
const folder='reports/rikushet-rev12-2026-11-22',id='5abfb35b-d727-4424-a8b1-ad3dc1940a59',file='data/'+id+'.json';
const source=await readFile(file,'utf8'),p=JSON.parse(source),rev=p.revisions.at(-1);
assert.equal(rev.number,12);validateHooks(rev.profile.hooks,rev.profile.hookData);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await c.connect();const col=c.db('rikushet').collection('semantix_module'),users=c.db('users').collection('users'),head=await col.findOne({_id:'rikushet:head'});
 console.log('live head before:',head.revision,head.digest);
 const split=await users.findOne({username:'rikushet'},{projection:{_id:0,'credentials.siteConfig.abTests':1,semantix:1}}),at=new Date().toISOString(),backup='data/backups/'+id+'.before-rev12-'+Date.now()+'.json';
 await copyFile(file,backup);await writeFile(folder+'/production-before.json',JSON.stringify({head,split},null,2),{mode:0o600});
 p.productCardsProfileHash=hash(rev.profile);p.updatedAt=at;p.events.push({at,text:'ריקושט: גרסה 12 פורסמה לפרודקשן (תמיד תוצאות, קולומביה)'});
 const edition=moduleEdition(p);assert.equal(edition.revision,12);
 const raw=Buffer.from(JSON.stringify(edition)),gz=gzipSync(raw,{level:6}),digest=createHash('sha256').update(gz).digest('hex').slice(0,24),partBytes=8*1024*1024,parts=Math.ceil(gz.length/partBytes);
 for(let i=0;i<parts;i++)await col.replaceOne({_id:`rikushet:${digest}:${i}`},{kind:'part',slug:'rikushet',digest,part:i,data:gz.subarray(i*partBytes,(i+1)*partBytes)},{upsert:true});
 assert.equal(await readFile(file,'utf8'),source,'Project changed while preparing publication');
 const next={kind:'head',slug:'rikushet',revision:edition.revision,digest,parts,bytes:gz.length,rawBytes:raw.length,products:edition.snapshot.productCards.length,previous:head.digest,publishedAt:at,publishedBy:'tenant-studio'};
 const swapped=await col.replaceOne({_id:'rikushet:head',digest:head.digest},next);assert.equal(swapped.matchedCount,1,'Production changed; active pointer not changed');
 await createStore('data').save(p);
 assert.equal((await col.findOne({_id:'rikushet:head'})).digest,digest);
 const after=await users.findOne({username:'rikushet'},{projection:{_id:0,'credentials.siteConfig.abTests':1,semantix:1}});assert.deepEqual(after,split,'Rollout configuration changed');
 const report={at,publication:next,backup,splitUnchanged:true};await writeFile(folder+'/publication.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await c.close();}
