import 'dotenv/config';
import express from 'express';
import {mkdir,readFile,writeFile,readdir,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {auditStore,pageFetcher,isShop,platformHint} from './core/prospect.mjs';
import {askProcessing} from './model.mjs';
import {reportHtml,draftMessages,nextStep,evidence} from './core/outreach.mjs';
import {randomBytes} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {browserFetcher} from './core/prospect-browser.mjs';
import {findQueries,learnFrom,proofLine} from './core/query-finder.mjs';
import {readSearches,reachOptions,captureSearches,closeShots,introText,pitchText,pitchSubject,DEFAULT_INTRO,DEFAULT_PITCH,waSend,waBridgeUp,waIncoming,mailReady,mailSend,readReply,pitchTarget,notify,intlPhone} from './core/outreach-agent.mjs';

// Local workspace for prospecting: the found stores, their search audits, and where each lead stands.
//   node prospect-server.mjs [--port 4180]   → http://127.0.0.1:4180
// Listens on 127.0.0.1 only (the data holds business contact details). Audits run here, a few at a time,
// and keep the Mac from idle-sleeping while they run.

const HERE=dirname(fileURLToPath(import.meta.url));
const DIR=resolve(process.env.PROSPECT_DIR||'data/prospects'),AUDITS=DIR+'/audits',STORES=DIR+'/stores.json',RANKED=DIR+'/ranked.json',PIPELINE=DIR+'/pipeline.json',SETTINGS=DIR+'/settings.json',SITE=DIR+'/site';
const PORT=Number(process.argv[process.argv.indexOf('--port')+1])||4180,PARALLEL=3,THRESHOLD=70;
const NOT_SHOP=/\.(ac|gov|muni|idf|k12|net)\.il$/i,HOST=/^[a-z0-9][a-z0-9.-]{1,120}$/;
const readJson=async(f,d)=>{try{return JSON.parse(await readFile(f,'utf8'));}catch{return d;}};
const saveJson=async(f,v)=>{const t=f+'.tmp';await writeFile(t,JSON.stringify(v,null,1),{mode:0o600});await rename(t,f);};
const safeName=h=>h.replace(/[^a-z0-9.-]/gi,'_');
const STAGES=['new','todo','contacted','replied','demo','won','lost'];

async function audits(){
 await mkdir(AUDITS,{recursive:true});const out=new Map();
 for(const f of await readdir(AUDITS)){if(!f.endsWith('.json'))continue;const a=await readJson(`${AUDITS}/${f}`,null);if(a){out.set(a.host,a);if(a.movedFrom)out.set(a.movedFrom,a);}}
 return out;
}
async function listStores(){
 const [ranked,crawl,pipeline,done]=await Promise.all([readJson(RANKED,{sites:{}}),readJson(STORES,{stores:{}}),readJson(PIPELINE,{}),audits()]);
 const rows=new Map();
 for(const s of Object.values(ranked.sites)){if(!s.store||!isShop(s)||NOT_SHOP.test(s.host))continue;const host=s.movedTo||s.host;rows.set(host,{host,rank:s.rank,platform:s.platform,source:'traffic'});}
 for(const s of Object.values(crawl.stores)){if(s.productUrls<20)continue;const r=rows.get(s.host)||{host:s.host,platform:platformHint(s),source:'crawl'};r.productUrls=s.productUrls;rows.set(s.host,r);}
 for(const host of Object.keys(pipeline))if(!rows.has(host))rows.set(host,{host,source:'manual'});
 return [...rows.values()].map(r=>{
  const a=done.get(r.host),p=pipeline[r.host]||{};
  return {...r,title:a?.title||null,platform:a?.platform||r.platform||null,providers:a?.providers||[],
   audit:a?{status:a.status,score:a.score??null,grade:a.grade||null,confidence:a.confidence||null,lead:!!a.lead,zeroRate:a.zeroRate??null,note:a.note||null,auditedAt:a.auditedAt,contacts:!!(a.contacts&&(a.contacts.emails?.length||a.contacts.phones?.length))}:null,
   stage:p.stage||'new',notes:p.notes||'',excluded:!!p.excluded,updatedAt:p.updatedAt||null,next:nextStep(p.log),
   state:queue.includes(r.host)?'queued':running.has(r.host)?'running':null};
 });
}

// ---------- audit queue ----------
const queue=[],running=new Map(),get=pageFetcher(),browser=process.env.PROSPECT_NO_BROWSER?null:browserFetcher();let caffeinate=null,finished=0;
const ask=(process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY)?askProcessing:null;
function keepAwake(on){
 if(process.platform!=='darwin')return;
 if(on&&!caffeinate){caffeinate=spawn('caffeinate',['-i','-w',String(process.pid)],{stdio:'ignore'});caffeinate.on('exit',()=>{caffeinate=null;});}
 if(!on&&caffeinate){caffeinate.kill();caffeinate=null;}
}
// A dropped connection (sleep, Wi-Fi) fails every remaining store in a second. When a store looks unreachable, check that
// the internet itself answers; if not, the store goes back to the front of the queue and the queue waits for the network.
const NET_FAIL=/ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|ECONNRESET|ETIMEDOUT|socket hang up/i;
let offline=false;
const online=()=>lookup('google.com').then(()=>true,()=>false);
async function waitOnline(){
 if(offline)return;offline=true;console.log('אין חיבור לאינטרנט, התור ממתין');
 while(!(await online()))await new Promise(r=>setTimeout(r,30000));
 offline=false;console.log('החיבור חזר, התור ממשיך');pump();
}
async function runOne(host){
 running.set(host,Date.now());let a,timer;
 try{a=await Promise.race([auditStore(host,{get,browser,ask,threshold:THRESHOLD}),new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error('הבדיקה חרגה מ־12 דקות')),12*60000);})]);}
 catch(e){a={host,status:'error',note:e.message,auditedAt:new Date().toISOString()};if(/חרגה/.test(e.message))await browser?.close();}
 finally{clearTimeout(timer);}
 if(['unreachable','error'].includes(a.status)&&NET_FAIL.test(a.note||'')&&!(await online())){
  running.delete(host);queue.unshift(host);waitOnline();return;
 }
 const ranked=await readJson(RANKED,{sites:{}}),r=Object.values(ranked.sites).find(s=>s.host===host||s.movedTo===host||s.host===a.host);if(r)a.rank=r.rank;
 // A store that turned us away (rate limit or bot check) is tried once more 6 hours later, at a quieter moment;
 // nothing here tries to get past the protection itself.
 if(['unreachable','blocked'].includes(a.status)&&/בוטים/.test(a.note||'')){const prev=(await audits()).get(host);if(prev?.retriedAt)a.retriedAt=prev.retriedAt;else{a.retryAt=new Date(Date.now()+6*3600e3).toISOString();}}
 await saveJson(`${AUDITS}/${safeName(a.host||host)}.json`,a);
 console.log(`${host}: ${a.status==='audited'?'ציון '+a.score:a.status+' '+(a.note||'')}`);
 if(a.lead&&reachOptions(a.contacts).length)newLeads.push(a.title||a.host);
 running.delete(host);finished++;pump();
}
function pump(){
 while(!offline&&running.size<PARALLEL&&queue.length)runOne(queue.shift());
 keepAwake(running.size>0);
 // Chrome is started on demand and closed once the queue is empty.
 if(!running.size&&(!queue.length||offline))browser?.close();
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{await browser?.close();process.exit(0);});

// ---------- http ----------
const app=express();app.use(express.json({limit:'1mb'}));
const route=fn=>async(req,res)=>{try{res.json(await fn(req,res));}catch(e){res.status(400).json({error:e.message});}};
const hostParam=h=>{h=String(h||'').toLowerCase().replace(/^www\./,'');if(!HOST.test(h))throw Error('כתובת לא תקינה');return h;};
app.get('/',(_,res)=>res.sendFile(HERE+'/public/prospects.html'));
app.get('/prospects.js',(_,res)=>res.sendFile(HERE+'/public/prospects.js'));
app.get('/api/stores',route(async()=>({stores:await listStores(),ai:!!ask,threshold:THRESHOLD})));
app.get('/api/audit/:host',route(async req=>{const h=hostParam(req.params.host),a=(await audits()).get(h);if(!a)throw Error('אין בדיקה לאתר הזה');return a;}));
app.get('/api/queue',route(async()=>({running:[...running.keys()],queued:queue,finished,offline})));
app.post('/api/queue',route(async req=>{
 const hosts=(req.body.hosts||[]).slice(0,500).map(hostParam);
 for(const h of hosts)if(!queue.includes(h)&&!running.has(h))queue.push(h);
 pump();return {queued:queue.length,running:running.size};
}));
// A store typed in by hand (a domain or any URL on it): kept in the pipeline as "manual" and audited right away.
app.post('/api/stores',route(async req=>{
 const raw=String(req.body?.url||'').trim();let h;
 try{h=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw).hostname;}catch{throw Error('כתובת לא תקינה');}
 h=hostParam(h);if(!h.includes('.'))throw Error('כתובת לא תקינה');
 const all=await readJson(PIPELINE,{}),known=(await listStores()).some(s=>s.host===h);
 if(!all[h]){all[h]={stage:'new',addedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};await mkdir(DIR,{recursive:true});await saveJson(PIPELINE,all);}
 const audited=(await audits()).has(h);
 if(!audited&&!queue.includes(h)&&!running.has(h)){queue.push(h);pump();}
 return {host:h,known,audited,queued:!audited};
}));
app.delete('/api/queue',route(async()=>{queue.length=0;return {queued:0,running:running.size};}));
const SENDER_FIELDS=['name','role','email','phone','bookingUrl','reportBase'],CONTACT_FIELDS=['name','role','email','linkedin'];
const pick=(o,keys,n=300)=>Object.fromEntries(keys.map(k=>[k,String(o?.[k]??'').trim().slice(0,n)]).filter(([,v])=>v));
const settings=()=>readJson(SETTINGS,{});
const savePipeline=async(h,fn)=>{const all=await readJson(PIPELINE,{}),p={...all[h]};await fn(p);p.updatedAt=new Date().toISOString();all[h]=p;await mkdir(DIR,{recursive:true});await saveJson(PIPELINE,all);return p;};
const leadAudit=async h=>{const a=(await audits()).get(h);if(!a||a.status!=='audited')throw Error('אין בדיקת חיפוש מוצלחת לאתר הזה');return a;};
// The report lives at <reportBase>/<token>/ once the site folder is hosted; the token keeps reports from being guessed.
const reportToken=p=>p.reportToken||(p.reportToken=randomBytes(9).toString('base64url'));
const reportUrl=(base,token)=>base?base.replace(/\/*$/,'/')+token+'/':null;

app.get('/api/settings',route(settings));
app.put('/api/settings',route(async req=>{const s=pick(req.body,SENDER_FIELDS);await mkdir(DIR,{recursive:true});await saveJson(SETTINGS,s);return s;}));
app.get('/api/pipeline/:host',route(async req=>{const h=hostParam(req.params.host),p=(await readJson(PIPELINE,{}))[h]||{},s=await settings();
 return {...p,next:nextStep(p.log),reportUrl:p.reportToken?reportUrl(s.reportBase,p.reportToken):null,evidence:evidence((await audits()).get(h)||{})};}));
app.get('/report/:host',async(req,res)=>{try{const h=hostParam(req.params.host),a=await leadAudit(h),p=(await readJson(PIPELINE,{}))[h]||{};
 res.type('html').send(reportHtml(a,{sender:await settings(),contact:p.contact||{}}));}catch(e){res.status(404).type('text').send(e.message);}});
// Writes the report into data/prospects/site/<token>/index.html: that folder is what gets hosted (Cloudflare Pages etc.).
app.post('/api/report/:host/export',route(async req=>{
 const h=hostParam(req.params.host),a=await leadAudit(h),s=await settings();let token;
 const p=await savePipeline(h,p=>{token=reportToken(p);});
 await mkdir(`${SITE}/${token}`,{recursive:true});
 await writeFile(`${SITE}/${token}/index.html`,reportHtml(a,{sender:s,contact:p.contact||{}}));
 await writeFile(`${SITE}/robots.txt`,'User-agent: *\nDisallow: /\n');
 await writeFile(`${SITE}/index.html`,'<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Semantix</title>');
 return {token,file:`${SITE}/${token}/index.html`,url:reportUrl(s.reportBase,token)};
}));
app.post('/api/drafts/:host',route(async req=>{
 const h=hostParam(req.params.host),a=await leadAudit(h),s=await settings(),all=await readJson(PIPELINE,{}),cur=all[h]||{};
 const url=cur.reportToken?reportUrl(s.reportBase,cur.reportToken):null;
 const drafts=await draftMessages(a,{ask,contact:cur.contact||{},sender:s,reportUrl:url});
 const p=await savePipeline(h,p=>{p.drafts={...drafts,at:new Date().toISOString()};});return p.drafts;
}));
const CHANNELS=['email','linkedin','whatsapp','phone'],KINDS=['first','linkedin_message','followup_1','followup_2','reply'];
app.post('/api/outreach/:host',route(async req=>{
 const h=hostParam(req.params.host),{channel,kind}=req.body||{};
 if(!CHANNELS.includes(channel)||!KINDS.includes(kind))throw Error('ערוץ או סוג לא מוכר');
 const p=await savePipeline(h,p=>{p.log=[...(p.log||[]),{at:new Date().toISOString(),channel,kind}];
  if(kind==='reply')p.stage='replied';else if(['new','todo'].includes(p.stage||'new'))p.stage='contacted';});
 return {...p,next:nextStep(p.log)};
}));
app.delete('/api/outreach/:host/last',route(async req=>{const h=hostParam(req.params.host);const p=await savePipeline(h,p=>{p.log=(p.log||[]).slice(0,-1);});return {...p,next:nextStep(p.log)};}));

app.patch('/api/pipeline/:host',route(async req=>{
 const h=hostParam(req.params.host),all=await readJson(PIPELINE,{}),p={...all[h]};
 if(req.body.contact!==undefined)p.contact=pick(req.body.contact,CONTACT_FIELDS);
 if(req.body.drafts!==undefined&&p.drafts){const d=req.body.drafts;for(const k of ['linkedin_connect','linkedin_message','followup_1','followup_2'])if(typeof d[k]==='string')p.drafts[k]=d[k].slice(0,3000);
  if(d.email)p.drafts.email={subject:String(d.email.subject??p.drafts.email.subject).slice(0,200),body:String(d.email.body??p.drafts.email.body).slice(0,5000)};}
 if(req.body.stage!==undefined){if(!STAGES.includes(req.body.stage))throw Error('שלב לא מוכר');p.stage=req.body.stage;}
 if(req.body.notes!==undefined)p.notes=String(req.body.notes).slice(0,5000);
 if(req.body.excluded!==undefined)p.excluded=!!req.body.excluded;
 p.updatedAt=new Date().toISOString();all[h]=p;await mkdir(DIR,{recursive:true});await saveJson(PIPELINE,all);return p;
}));

// ---------- the outreach agent (/agent) ----------
// Leads with a failed search audit and a way to reach the business wait for Gal's searches; the agent screenshots them,
// sends the intro asking for the site manager, reads the WhatsApp reply and drafts the pitch. Gal approves every send.
const SHOTS=DIR+'/shots',AGENT=DIR+'/agent.json';
const agentSettings=async()=>({intro:DEFAULT_INTRO,pitch:DEFAULT_PITCH,cap:20,autoAudit:false,...await readJson(AGENT,{})});
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'});
const newLeads=[];
setInterval(()=>{if(!newLeads.length)return;const n=newLeads.splice(0);notify(`${n.length} לידים חדשים לסוכן`,n.slice(0,3).join(', ')+(n.length>3?' ועוד':'')+'. מחכים לשאילתות שלך');},30*60000).unref();
const saveAgent=(h,fn)=>savePipeline(h,async p=>{p.agent={...p.agent};await fn(p.agent,p);p.agent.updatedAt=new Date().toISOString();});
function leadCard(r,a,p){
 const ev=evidence(a,{limit:4});
 return {host:r.host,title:a.title||r.host,score:a.score,grade:a.grade,platform:a.platform,rank:r.rank||a.rank||null,zeroRate:a.zeroRate,
  searchUrl:a.shopperUrl||a.searchUrl||null,reach:reachOptions(a.contacts),hints:ev.filter(e=>!['typo','layout','prefix','noise'].includes(e.kind)).map(e=>({q:e.q,count:e.count,label:e.label})),
  suggest:p.suggest?{...p.suggest,queries:(p.suggest.queries||[]).map(x=>({...x,proof:proofLine(x)}))}:null,agent:p.agent||null,stage:p.stage||'new'};
}
app.get('/agent',(_,res)=>res.sendFile(HERE+'/public/agent.html'));
app.get('/agent.js',(_,res)=>res.sendFile(HERE+'/public/agent.js'));
app.get('/agent/shots/:host/:file',(req,res)=>{try{const h=hostParam(req.params.host),f=String(req.params.file);if(!/^\d+\.(png|jpg)$/.test(f))throw 0;res.sendFile(`${SHOTS}/${safeName(h)}/${f}`);}catch{res.status(404).end();}});
app.get('/api/agent',route(async()=>{
 const [all,stores,pipeline,s]=await Promise.all([audits(),listStores(),readJson(PIPELINE,{}),agentSettings()]);
 const candidates=[],active=[],done=[];let unaudited=0;
 const focus=s.focus?.hosts?.length?new Set(s.focus.hosts):null;
 for(const r of stores){
  const a=all.get(r.host),p=pipeline[r.host]||{};
  if(!a){unaudited++;continue;}
  if(a.status!=='audited')continue;
  if(p.agent){(['closed'].includes(p.agent.state)?done:active).push(leadCard(r,a,p));continue;}
  // A chosen list (agent.json focus) replaces the general pool: only its stores are offered.
  if(focus&&!focus.has(r.host))continue;
  if(!(a.lead||focus)||p.excluded||p.agentSkip||!['new','todo'].includes(p.stage||'new'))continue;
  const c=leadCard(r,a,p);if(c.reach.length)candidates.push(c);
 }
 // Worst search first; among equals, the store with more traffic.
 // Stores with verified suggestions come first (one click away), then worst search first, then more traffic.
 const ready=c=>c.suggest?.state==='ready'&&c.suggest.queries.length?0:1;
 const order=focus?new Map(s.focus.hosts.map((h,i)=>[h,i])):null;
 candidates.sort((x,y)=>ready(x)-ready(y)||(order?order.get(x.host)-order.get(y.host):(x.score??99)-(y.score??99)||(x.rank??1e9)-(y.rank??1e9)));
 active.sort((x,y)=>String(y.agent.updatedAt).localeCompare(String(x.agent.updatedAt)));
 const sent=(s.sent||{})[today()]||0;
 return {finder:{running:finding,queued:findQueue.length},learned:{liked:(s.learned?.liked||[]).length,rejected:(s.learned?.rejected||[]).length},candidates:candidates.slice(0,80),candidateCount:candidates.length,active,done:done.slice(0,50),unaudited,audited:all.size,
  queue:{queued:queue.length,running:running.size,offline},bridge:await waBridgeUp(),mail:mailReady(),ai:!!ask,
  settings:{intro:s.intro,pitch:s.pitch,cap:s.cap,autoAudit:s.autoAudit,sentToday:sent,focus:s.focus?{name:s.focus.name,count:s.focus.hosts.length}:null},sender:(await settings()).name||'גל'};
}));
app.put('/api/agent/settings',route(async req=>{
 const s=await agentSettings(),b=req.body||{};
 if(typeof b.intro==='string')s.intro=b.intro.slice(0,3000)||DEFAULT_INTRO;
 if(typeof b.pitch==='string')s.pitch=b.pitch.slice(0,8000)||DEFAULT_PITCH;
 if(b.cap!==undefined)s.cap=Math.max(1,Math.min(100,Number(b.cap)||20));
 if(b.autoAudit!==undefined)s.autoAudit=!!b.autoAudit;
 await saveJson(AGENT,s);if(s.autoAudit)feedAudits();return s;
}));
// Gal's searches → screenshots → the intro draft. Runs in the background; the page polls.
app.post('/api/agent/:host/queries',route(async req=>{
 const h=hostParam(req.params.host),a=await leadAudit(h);
 const qs=[...new Set((req.body?.queries||[]).map(q=>String(q).trim().slice(0,80)).filter(Boolean))].slice(0,6);
 if(!qs.length)throw Error('צריך לפחות שאילתה אחת');
 const s=await agentSettings(),sender=(await settings()).name||'גל',reach=reachOptions(a.contacts);
 const cur=(await readJson(PIPELINE,{}))[h]||{};
 if(cur.suggest?.queries?.length||!cur.agent){s.learned=learnFrom(s.learned||{},{host:h,title:a.title,suggested:(cur.suggest?.queries||[]).map(x=>x.q),submitted:qs});await saveJson(AGENT,s);}
 // New searches after the intro went out (before the pitch) only replace the screenshots and the pitch draft.
 let back=null;
 await saveAgent(h,g=>{back=g.intro?.sentAt?g.state:null;Object.assign(g,{state:'capturing',queries:qs,shots:[],thread:g.thread||[],error:null});});
 shooting++;
 captureSearches(a,qs,`${SHOTS}/${safeName(h)}`).then(shots=>saveAgent(h,g=>{
  g.shots=shots;
  if(back){g.state=back;if(g.pitchDraft)g.pitchDraft.text=pitchText({host:h,title:a.title},shots,{template:s.pitch,sender,name:g.reply?.name});return;}
  Object.assign(g,{state:'ready_intro',intro:{channel:reach[0]?.channel||'whatsapp',to:reach[0]?.to||'',text:introText({host:h,title:a.title},{template:s.intro,sender}),subject:`שיתוף פעולה עסקי: ${a.title||h}`}});
 })).catch(e=>saveAgent(h,g=>{g.state=back||'ready_intro';g.error='צילום נכשל: '+e.message;}))
  .finally(()=>{if(!--shooting)closeShots();});
 return {state:'capturing'};
}));
let shooting=0;
app.post('/api/agent/:host/skip',route(async req=>{const h=hostParam(req.params.host);await savePipeline(h,p=>{p.agentSkip=true;});return {ok:true};}));
app.post('/api/agent/:host/close',route(async req=>{
 const h=hostParam(req.params.host),lost=req.body?.lost!==false;
 await saveAgent(h,(g,p)=>{g.state='closed';g.closedReason=String(req.body?.reason||'').slice(0,200);if(lost)p.stage='lost';});return {ok:true};
}));
app.post('/api/agent/:host/reopen',route(async req=>{const h=hostParam(req.params.host);await saveAgent(h,g=>{g.state=g.pitch?.sentAt?'pitched':g.intro?.sentAt?'waiting':'ready_intro';});return {ok:true};}));
// Every send passes here, from a click in the agent page.
app.post('/api/agent/:host/send',route(async req=>{
 const h=hostParam(req.params.host),a=await leadAudit(h),b=req.body||{},step=b.step;
 if(!['intro','pitch','reply'].includes(step))throw Error('שלב לא מוכר');
 const p=(await readJson(PIPELINE,{}))[h]||{},g=p.agent||{};
 const channel=b.channel==='email'?'email':'whatsapp',text=String(b.text||'').trim();
 if(!text)throw Error('ההודעה ריקה');
 let to=String(b.to||'').trim();
 if(channel==='whatsapp'){to=intlPhone(to);if(!to)throw Error('מספר וואטסאפ לא תקין');}
 else if(!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(to))throw Error('כתובת מייל לא תקינה');
 const s=await agentSettings(),day=today(),sent=(s.sent||{})[day]||0;
 if(step==='intro'&&sent>=s.cap)throw Error(`הגעת למכסה היומית (${s.cap} פניות ראשונות). אפשר לשנות בהגדרות`);
 if(step==='intro'&&g.intro?.sentAt)throw Error('הפנייה הראשונה כבר נשלחה לעסק הזה');
 const files=(g.shots||[]).filter(x=>x.file).map(x=>`${SHOTS}/${safeName(h)}/${x.file}`);
 const attach=step==='pitch'&&b.attach!==false&&files.length;
 if(channel==='whatsapp'){
  await waSend(to,{text});
  if(attach)for(const [i,f] of files.entries()){await new Promise(r=>setTimeout(r,1200));await waSend(to,{file:f,text:i===0?'כמה דוגמאות מהחיפוש באתר שלכם 👇':''}).catch(()=>{});}
 }else await mailSend({to,subject:String(b.subject||pitchSubject(a)).slice(0,200),text,files:attach?files:[],from:process.env.SMTP_FROM});
 const at=new Date().toISOString();
 if(step==='intro'){s.sent={[day]:sent+1};await saveJson(AGENT,s);}
 return saveAgent(h,(g,p)=>{
  g.thread=[...(g.thread||[]),{me:true,text,at,channel,to}];
  if(step==='intro'){g.intro={...g.intro,channel,to,text,sentAt:at};g.state='waiting';g.watch=channel==='whatsapp'?[to]:[];g.seenAt=at;}
  else if(step==='pitch'){g.pitch={...g.pitch,channel,to,text,subject:b.subject||null,sentAt:at,attached:!!attach};g.state='pitched';if(channel==='whatsapp'&&!(g.watch||[]).includes(to))g.watch=[...(g.watch||[]),to];g.seenAt=at;}
  else {g.state=g.pitch?.sentAt?'pitched':'waiting';g.seenAt=at;}
  p.log=[...(p.log||[]),{at,channel,kind:step==='intro'?'first':step==='pitch'?'first':'reply'}];
  if(['new','todo'].includes(p.stage||'new'))p.stage='contacted';
 });
}));
// A reply that came by e-mail (or anywhere the agent cannot read) is pasted in by Gal and handled the same way.
app.post('/api/agent/:host/reply',route(async req=>{
 const h=hostParam(req.params.host),text=String(req.body?.text||'').trim().slice(0,4000);if(!text)throw Error('אין טקסט');
 await onReply(h,[{me:false,text,at:new Date().toISOString(),manual:true}]);return (await readJson(PIPELINE,{}))[h]?.agent;
}));
async function onReply(h,msgs){
 const a=(await audits()).get(h)||{host:h};let note=null;
 await saveAgent(h,async(g,p)=>{
  g.thread=[...(g.thread||[]),...msgs];g.seenAt=msgs.at(-1).at;
  if(g.state==='pitched'||g.pitch?.sentAt){g.state='answered';p.stage='replied';note=`${a.title||h} ענו על ההצעה`;return;}
  const r=await readReply({host:h,title:a.title},g.thread,{ask});g.reply={...r,at:new Date().toISOString()};
  if(r.kind==='not_interested'){g.state='replied';note=`${a.title||h}: לא מעוניינים`;return;}
  const target=pitchTarget(r,g.intro?.to)||{channel:g.intro?.channel||'whatsapp',to:g.intro?.to||''},s=await agentSettings(),sender=(await settings()).name||'גל';
  g.replyDraft=r.suggested_reply||'';
  {g.pitchDraft={...target,suggested:!!pitchTarget(r,g.intro?.to),text:pitchText({host:h,title:a.title},g.shots||[],{template:s.pitch,sender,name:r.name}),subject:pitchSubject(a)};
   if(r.name||r.email||r.phone)p.contact={...p.contact,...(r.name&&{name:r.name}),...(r.role&&{role:r.role}),...(r.email&&{email:r.email})};}
  g.state='replied';p.stage='replied';note=`${a.title||h} ענו: ${r.summary||''}`;
 });
 if(note)notify('תשובה מעסק',note);
}
// Every minute: new WhatsApp messages from businesses the agent wrote to.
let watching=false;
async function watchReplies(){
 if(watching)return;watching=true;
 try{
  const all=await readJson(PIPELINE,{});
  for(const [h,p] of Object.entries(all)){
   const g=p.agent;if(!g||!['waiting','pitched','replied','answered'].includes(g.state)||!g.watch?.length)continue;
   const seen=new Set((g.thread||[]).filter(m=>m.id).map(m=>m.id)),fresh=[];
   for(const to of g.watch)for(const m of await waIncoming(to,g.seenAt||g.intro?.sentAt).catch(()=>[]))if(!seen.has(m.id)){seen.add(m.id);fresh.push({me:false,text:m.text,at:m.at,id:m.id,from:to});}
   if(fresh.length)await onReply(h,fresh.sort((x,y)=>x.at.localeCompare(y.at)));
  }
 }catch(e){console.log('בדיקת תשובות נכשלה:',e.message);}finally{watching=false;}
}
setInterval(watchReplies,60000).unref();setTimeout(watchReplies,5000).unref();
// Growing the pool: with auto-audit on, whenever the audit queue empties the next 30 unaudited stores go in
// (most visited first, then the largest catalogs).
async function feedAudits(){
 const s=await agentSettings();if(!s.autoAudit||queue.length||running.size||offline)return;
 const done=await audits(),stores=await listStores();
 const next=stores.filter(r=>!done.has(r.host)&&!r.excluded).sort((x,y)=>(x.rank??1e9)-(y.rank??1e9)||(y.productUrls||0)-(x.productUrls||0)).slice(0,30).map(r=>r.host);
 if(next.length){for(const h of next)queue.push(h);console.log(`סוכן: ${next.length} חנויות נוספו לבדיקה`);pump();}
}
setInterval(()=>feedAudits().catch(()=>{}),120000).unref();setTimeout(()=>feedAudits().catch(()=>{}),8000).unref();

// ---------- the query finder: suggested searches, prepared ahead ----------
// Up to AHEAD candidates keep verified suggestions ready; Gal can also ask for one store now (front of the line).
const AHEAD=15,findQueue=[];let finding=null;
async function findFor(h){
 const a=(await audits()).get(h);if(!a||a.status!=='audited')return;
 finding=h;await savePipeline(h,p=>{p.suggest={...p.suggest,state:'running',at:new Date().toISOString()};});
 try{
  const s=await agentSettings();
  const r=await findQueries(a,{ask,get,read:qs=>readSearches(a,qs),learned:s.learned||{}});
  await savePipeline(h,p=>{p.suggest={state:'ready',at:new Date().toISOString(),queries:r.queries,tried:r.tried,note:r.note||(r.queries.length?null:'לא נמצאו חיפושים אמיתיים שנכשלים')};});
  console.log(`שאילתות ל־${h}: ${r.queries.map(x=>x.q).join(', ')||'אין'}`);
 }catch(e){await savePipeline(h,p=>{p.suggest={state:'failed',at:new Date().toISOString(),queries:[],note:e.message}});}
 finally{finding=null;}
}
async function findNext(){
 if(finding||!ask)return;
 let h=findQueue.shift();
 if(!h){
  const {candidates}=await fetchAgentList();
  if(candidates.filter(c=>c.suggest?.state==='ready'&&c.suggest.queries.length).length>=AHEAD)return;
  // A store left 'queued' or 'running' by a restart is picked up again.
  h=candidates.find(c=>!c.suggest||['queued','running'].includes(c.suggest.state))?.host;
 }
 if(h)await findFor(h);
}
const fetchAgentList=async()=>{const r=await fetch(`http://127.0.0.1:${PORT}/api/agent`);return r.json();};
setInterval(()=>findNext().catch(e=>console.log('מציע השאילתות:',e.message)),20000).unref();
app.post('/api/agent/:host/suggest',route(async req=>{
 const h=hostParam(req.params.host);await leadAudit(h);
 if(finding!==h&&!findQueue.includes(h))findQueue.unshift(h);
 await savePipeline(h,p=>{p.suggest={...p.suggest,state:'queued',queries:p.suggest?.queries||[]};});
 findNext().catch(()=>{});return {queued:true};
}));

// Second try for stores that turned us away: their audit is redone once its retryAt has passed.
setInterval(async()=>{try{
 const now=new Date().toISOString();
 for(const a of new Set((await audits()).values()))if(a.retryAt&&a.retryAt<=now&&!a.retriedAt&&!queue.includes(a.host)&&!running.has(a.host)){
  await saveJson(`${AUDITS}/${safeName(a.host)}.json`,{...a,retryAt:null,retriedAt:now});queue.push(a.host);
 }
 pump();
}catch{}},15*60000).unref();

app.listen(PORT,'127.0.0.1',()=>console.log(`ממשק הלידים: http://127.0.0.1:${PORT}${ask?'':'  (בלי מפתח Gemini: שאילתות ושיפוט פשוטים יותר)'}`));
