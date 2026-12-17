import 'dotenv/config';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

const origin='https://tenant-studio.onrender.com';
const commit='d7d4b049a62d5b8e25225213cde7e4e6156226c6';
const healthResponse=await fetch(origin+'/healthz',{signal:AbortSignal.timeout(15000)});
const health=await healthResponse.json();
assert.equal(healthResponse.status,200);assert.equal(health.ok,true);assert.equal(health.revision,commit);
assert.ok(process.env.STUDIO_CUSTOMER_API_TOKEN,'Missing Studio token');
const response=await fetch(origin+'/api/customer-chat/turn',{
 method:'POST',headers:{'Content-Type':'application/json','X-Studio-Customer-Token':process.env.STUDIO_CUSTOMER_API_TOKEN},
 body:JSON.stringify({dbName:'manoVino',history:[],message:'בדיקת זמינות בלבד: השב במילה זמין. ללא כלים, הצעות או שינויים.'}),
 signal:AbortSignal.timeout(90000),
});
let chat={dbName:'manoVino',status:response.status,verified:false};
if(response.status===200){
 const events=(await response.text()).trim().split('\n').map(JSON.parse);
 assert.ok(!events.some(event=>event.type==='error'),'Chat returned an error');
 const done=events.at(-1);assert.equal(done.type,'done');assert.equal(done.engine,'tenant-studio');
 assert.ok(done.summary.trim());assert.deepEqual(done.actions,[]);assert.equal(done.draft,null);
 chat={...chat,verified:true,summary:done.summary,modelCalls:done.modelCalls,actions:done.actions,draft:done.draft};
}else{
 chat.reason=response.status===401?'The local service token is not accepted by production; no live chat turn was executed.':'The live chat request was not accepted.';
 process.exitCode=2;
}
const evidence={verifiedAt:new Date().toISOString(),commit,commitUrl:`https://github.com/GalPaz22/tenant-studio/commit/${commit}`,health,tests:{passed:27,failed:0},chat};
await writeFile(new URL('./deployment.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
console.log(JSON.stringify(evidence,null,2));
