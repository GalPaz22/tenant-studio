import { MongoClient } from 'mongodb';import {writeFile} from 'node:fs/promises';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const rows=await c.db('rikushet').collection('queries').aggregate([{$match:{timestamp:{$gte:new Date('2026-11-16T10:33:29Z')},query:{$type:'string'}}},{$project:{q:{$trim:{input:{$toLower:'$query'}}},arm:'$ab_tests.semantix_takeover'}},{$group:{_id:'$q',n:{$sum:1}}},{$match:{_id:{$ne:''}}},{$sort:{n:-1}}]).toArray();
await writeFile(new URL('distinct.json',import.meta.url),JSON.stringify(rows.map(r=>({q:r._id,n:r.n}))));
console.log('distinct',rows.length,'searches',rows.reduce((s,r)=>s+r.n,0),'top',rows.slice(0,3).map(r=>r._id+':'+r.n).join(' | '));await c.close();
