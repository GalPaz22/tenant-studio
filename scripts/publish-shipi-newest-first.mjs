import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {publishModule,readPublished} from '../core/module-publish.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),file=resolve(root,'data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json');
const p=JSON.parse(await readFile(file,'utf8'));assert.equal(p.revisions.at(-1).number,31);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await c.connect();
 const before=await readPublished(p,'shipi',{client:c});console.log('before',before.revision,before.digest);
 assert.equal(before.revision,29,'published head is not rev 29');
 const r=await publishModule(p,'shipi',{client:c});
 const after=await readPublished(p,'shipi',{client:c});assert.equal(after.digest,r.digest);console.log('after',after.revision,after.digest);
}finally{await c.close()}
