import 'dotenv/config';import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';import {MongoClient} from 'mongodb';
import {publishModule,readPublished} from './core/module-publish.mjs';
const p=JSON.parse(await readFile('data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json','utf8'));assert.equal(p.revisions.at(-1).number,33);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);
try{await c.connect();const before=await readPublished(p,'shipi',{client:c});assert.equal(before.revision,32);
const r=await publishModule(p,'shipi',{client:c});const after=await readPublished(p,'shipi',{client:c});console.log('published',after.revision,after.digest,r.digest);}finally{await c.close();}
