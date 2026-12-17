// Sends Rikushet's refreshed studio catalog to production: products (upsert by id), catalog:head so the module reloads its
// rows, and the module edition (badges — brand, sale bar, colour dots — live in the edition, not in products).
// Run after: node exports/rikushet-cdn/refresh-prices.mjs --apply (and add-new-products when the store added items).
// The rollout split is not touched.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {moduleEdition} from '../core/module-publish.mjs';
import {syncProductsToDashboard} from '../core/dashboard-connect.mjs';
const id='5abfb35b-d727-4424-a8b1-ad3dc1940a59',file='data/'+id+'.json',day=new Date().toISOString().slice(0,10);
const source=await readFile(file,'utf8'),p=JSON.parse(source);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await c.connect();const db=c.db('rikushet'),col=db.collection('semantix_module'),users=c.db('users').collection('users');
 const split=await users.findOne({username:'rikushet'},{projection:{_id:0,'credentials.siteConfig.abTests':1,semantix:1}});
 const before=await db.collection('products').find({}).toArray(),head=await col.findOne({_id:'rikushet:head'}),catHead=await col.findOne({_id:'catalog:head'});
 const backup=`data/backups/rikushet-production-products-before-${day}.json`;
 await writeFile(backup,JSON.stringify({products:before,head,catalogHead:catHead}),{mode:0o600});
 console.log('backup',backup,before.length,'products; live head',head.revision,head.digest);
 const sync=await syncProductsToDashboard(p);console.log('products synced',sync);
 const at=new Date().toISOString(),runId='refresh-'+day;
 await col.updateOne({_id:'catalog:head'},{$set:{catalogVersion:runId,updatedAt:new Date(),products:sync.products}},{upsert:true});
 const edition=moduleEdition(p),raw=Buffer.from(JSON.stringify(edition)),gz=gzipSync(raw,{level:6}),digest=createHash('sha256').update(gz).digest('hex').slice(0,24),partBytes=8*1024*1024,parts=Math.ceil(gz.length/partBytes);
 for(let i=0;i<parts;i++)await col.replaceOne({_id:`rikushet:${digest}:${i}`},{kind:'part',slug:'rikushet',digest,part:i,data:gz.subarray(i*partBytes,(i+1)*partBytes)},{upsert:true});
 assert.equal(await readFile(file,'utf8'),source,'Project changed while preparing publication');
 const next={kind:'head',slug:'rikushet',revision:edition.revision,digest,parts,bytes:gz.length,rawBytes:raw.length,products:edition.snapshot.productCards.length,previous:head.digest,publishedAt:at,publishedBy:'tenant-studio'};
 const swapped=await col.replaceOne({_id:'rikushet:head',digest:head.digest},next);assert.equal(swapped.matchedCount,1,'Production changed; active pointer not changed');
 const after=await users.findOne({username:'rikushet'},{projection:{_id:0,'credentials.siteConfig.abTests':1,semantix:1}});assert.deepEqual(after,split,'Rollout configuration changed');
 console.log(JSON.stringify({at,catalogVersion:runId,publication:next,hidden:await db.collection('products').countDocuments({hidden:true}),total:await db.collection('products').countDocuments()},null,2));
}finally{await c.close();}
