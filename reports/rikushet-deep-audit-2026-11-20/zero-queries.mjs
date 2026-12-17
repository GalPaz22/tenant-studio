import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
const folder=new URL('./',import.meta.url),r=JSON.parse(await readFile(new URL('audit.json',folder))),from=new Date(r.sourceWindow.from),to=new Date(r.cutoff),fixed=new Date('2026-11-19T10:39:08.759Z');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,retryWrites:false});
try{await c.connect();const date={$convert:{input:{$ifNull:['$received_at',{$ifNull:['$created_at','$timestamp']}]},to:'date',onError:null,onNull:null}};
 const rows=await c.db('rikushet').collection('queries').aggregate([
 {$match:{$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]},'ab_tests.semantix_takeover':'semantix',searchMode:{$ne:'typed'}}},
 {$sort:{timestamp:1}},{$group:{_id:{browser:{$ifNull:['$session_id','$sessionId']},visit:'$visit_id',search:'$search_id'},query:{$first:'$query'},zero:{$first:'$zero_results'},at:{$first:date},status:{$first:'$searchStatus'}}},
 {$group:{_id:{query:'$query',period:{$cond:[{$gte:['$at',fixed]},'after','before']}},searches:{$sum:1},zeroFlags:{$sum:{$cond:[{$eq:['$zero',true]},1,0]}},statuses:{$addToSet:'$status'}}},
 {$sort:{zeroFlags:-1}},{$project:{_id:0,query:'$_id.query',period:'$_id.period',searches:1,zeroFlags:1,statuses:1}}
 ],{maxTimeMS:30000}).toArray();
 const top=rows.filter(r=>r.period==='after'&&r.zeroFlags).slice(0,25).map(r=>({...r,before:rows.find(b=>b.period==='before'&&b.query===r.query)||null}));
 const output={at:new Date().toISOString(),cutoff:r.cutoff,note:'Raw per-context diagnostic, no native zero-result field is available. Before/after query mix and routing differ; this is not a causal test of worse search quality. Bot exposure filtering used in the main audit is not applied here.',top};
 await writeFile(new URL('zero-queries.json',folder),JSON.stringify(output,null,2),{mode:0o600});console.log(JSON.stringify(output,null,2));
}finally{await c.close();}
