// Read-only weekly reach. Raw visitor IDs remain in memory; only counts are exported.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile} from 'node:fs/promises';
const to=new Date(),from=new Date(+to-7*864e5);
const sid=r=>String(r.session_id||r.sessionId||'').trim();
const valid=s=>/^vis-/.test(s);
const inWindow=t=>{const n=+new Date(t);return n>=+from&&n<+to;};
const dt=field=>({$convert:{input:field,to:'date',onError:null,onNull:null}});
const eventDate=dt({$ifNull:['$timestamp',{$ifNull:['$created_at','$received_at']}]});
const matchDate=date=>({$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]}});
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
try{
 await c.connect();const db=c.db('woo-beautics-shop-co-il'),sets={},sources={},all=new Set();
 const names=new Set((await db.listCollections({},{nameOnly:true}).toArray()).map(x=>x.name));
 for(const name of ['queries','product_clicks','cart','checkout_events','tracking_events']){
  if(!names.has(name)){sources[name]={missing:true};continue;}
  const rows=await db.collection(name).aggregate([{$match:matchDate(eventDate)},{$limit:200001},{$project:{_id:0,session_id:1,sessionId:1,event_type:1}}],{maxTimeMS:45000}).toArray();
  if(rows.length>200000)throw Error(name+' truncated');
  const set=new Set(),excluded={};for(const r of rows){const s=sid(r);if(valid(s)){set.add(s);all.add(s);}else{const k=s?s.split('-')[0]:'missing';excluded[k]=(excluded[k]||0)+1;}}
  sets[name]=set;sources[name]={rows:rows.length,uniqueBrowserIds:set.size,excluded};
 }
 const convos=await db.collection('concierge_conversations').aggregate([
  {$match:{$or:[matchDate(dt('$created_at')),matchDate(dt('$updated_at'))]}},
  {$limit:20001},
  {$project:{
   _id:0,session_id:1,sessionId:1,created_at:1,updated_at:1,turns:1,reason:1,
   feedback:{$map:{input:{$ifNull:['$feedback',[]]},as:'f',in:{event:'$$f.event',at:'$$f.at'}}},
   transcript:{$map:{input:{$ifNull:['$transcript',[]]},as:'t',in:{
    at:'$$t.at',finished_at:'$$t.finished_at',error:'$$t.error',opening:'$$t.opening',
    hasMessage:{$gt:[{$strLenCP:{$ifNull:['$$t.message','']}},0]},
   }}},
  }},
 ],{maxTimeMS:45000}).toArray();
 if(convos.length>20000)throw Error('Conversations truncated');
 const created=new Set(),responded=new Set(),active=new Set(),engaged=new Set(),feedbackEvents={},excluded={},byReason={};let newConversations=0,withTranscript=0;
 for(const r of convos){const s=sid(r);if(!valid(s)){const k=s?s.split('-')[0]:'missing';excluded[k]=(excluded[k]||0)+1;continue;}
  if(inWindow(r.created_at)){created.add(s);active.add(s);newConversations++;const reason=r.reason||'unknown';byReason[reason]=(byReason[reason]||0)+1;if(r.transcript?.length){responded.add(s);withTranscript++;}}
  for(const t of r.transcript||[]){if(inWindow(t.at)||inWindow(t.finished_at)){active.add(s);if(!t.error)responded.add(s);if(t.hasMessage)engaged.add(s);}}
  for(const f of r.feedback||[])if(inWindow(f.at))feedbackEvents[f.event]=(feedbackEvents[f.event]||0)+1;
 }
 const search=sets.queries||new Set(),inter=(a,b)=>[...a].filter(x=>b.has(x)).length,pct=(n,d)=>d?+(100*n/d).toFixed(2):null;
 const observedWithConcierge=new Set([...all,...active]);
 const result={at:to,timezone:'Asia/Jerusalem',window:{from,to,days:7},dbName:db.databaseName,sources,conversations:{newConversations,withTranscript,uniqueNewConversationBrowsers:created.size,uniqueRespondedBrowsers:responded.size,uniqueActiveBrowsers:active.size,uniqueEngagedBrowsers:engaged.size,byReason,excluded,feedbackEvents},reach:{uniqueSearchers:search.size,newConciergeAmongSearchers:inter(created,search),newConciergeAmongSearchersPct:pct(inter(created,search),search.size),activeConciergeAmongSearchers:inter(active,search),activeConciergeAmongSearchersPct:pct(inter(active,search),search.size),respondedAmongSearchers:inter(responded,search),respondedAmongSearchersPct:pct(inter(responded,search),search.size),engagedAmongSearchers:inter(engaged,search),engagedAmongSearchersPct:pct(inter(engaged,search),search.size),conciergeBrowsersWithoutSearchInWindow:[...active].filter(s=>!search.has(s)).length,uniqueObservedBrowsers:observedWithConcierge.size,activeConciergeAmongObservedPct:pct(active.size,observedWithConcierge.size)},limitations:['Browser IDs are not verified unique people; only vis-prefixed production format included.','Conversation creation/response is a recorded concierge activation, not proof of a rendered/read impression.','Search-user denominator covers recorded searches; observed-event union is not all site visitors.','Older conversations count as active only with an in-window transcript event. No identities or messages exported.']};
 const stamp=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem'}).format(to);await writeFile('reports/beautics-concierge-reach-'+stamp+'.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
}finally{await c.close();}
