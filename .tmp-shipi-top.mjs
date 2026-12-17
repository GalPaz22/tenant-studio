import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile} from 'node:fs/promises';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const db=c.db('shipi');
const from=new Date(Date.now()-90*864e5);
const date={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
const rows=await db.collection('queries').aggregate([{$match:{$expr:{$gte:[date,from]}}},{$project:{q:{$trim:{input:{$toLower:{$ifNull:['$query','']}}}},s:{$ifNull:['$session_id','$sessionId']},z:'$zero_results',e:'$searchEngine'}},{$match:{q:{$ne:''}}},{$group:{_id:'$q',n:{$sum:1},sess:{$addToSet:'$s'},zero:{$sum:{$cond:[{$eq:['$z',true]},1,0]}}}},{$project:{n:1,zero:1,sessions:{$size:'$sess'}}},{$sort:{sessions:-1,n:-1}},{$limit:800}],{allowDiskUse:true,maxTimeMS:120000}).toArray();
const clicks=await db.collection('product_clicks').aggregate([{$match:{$expr:{$gte:[date,from]}}},{$group:{_id:{q:{$trim:{input:{$toLower:{$ifNull:['$search_query','']}}}},p:'$product_name'},n:{$sum:1}}},{$sort:{n:-1}}],{allowDiskUse:true,maxTimeMS:120000}).toArray();
const byQ={};for(const r of clicks){(byQ[r._id.q]??=[]).push(r._id.p+' ×'+r.n);}
const out=rows.map(r=>({query:r._id,n:r.n,sessions:r.sessions,zero:r.zero,clicked:(byQ[r._id]||[]).slice(0,3)}));
await writeFile(process.argv[2],JSON.stringify(out,null,1));
const head=await db.collection('semantix_module').findOne({_id:'shipi:head'},{projection:{revision:1,digest:1}});
console.log(out.length,head, out.slice(0,40).map(r=>r.query+' '+r.sessions).join(' | '));
console.log(out.filter(r=>r.query.includes('טאג')||r.query.includes('tag')));
await c.close();
