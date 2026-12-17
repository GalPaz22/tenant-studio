// The outreach agent: takes a store whose search audit failed, waits for Gal to name searches that return bad results,
// screenshots those searches on the store's own site, asks the business (WhatsApp, else e-mail) to be put in touch with
// whoever runs the site, reads the reply, and prepares the full pitch for that person.
// Every message leaves only when Gal presses send in the agent page: one approval per message.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {chromium} from 'playwright-core';
import {parseResults} from './prospect.mjs';

const run=promisify(execFile);
const esc=s=>String(s??'');

// ---------- phones ----------
// Israeli numbers in international form (972…), the form the WhatsApp bridge takes.
export function intlPhone(p){
 let d=String(p||'').replace(/[^\d+]/g,'');if(!d||d.startsWith('*'))return null;
 if(d.startsWith('+'))d=d.slice(1);if(d.startsWith('00'))d=d.slice(2);
 if(d.startsWith('0'))d='972'+d.slice(1);
 return /^972\d{8,9}$/.test(d)||/^\d{10,15}$/.test(d)&&!d.startsWith('972')?d:null;
}
export const isMobile=d=>/^9725\d{8}$/.test(d||'');
// Where to reach the business, best first: a WhatsApp link the store published, then mobile numbers, then landlines
// (some businesses run WhatsApp Business on a landline, so those are offered but marked), then e-mail.
const PLATFORM_MAIL=/(^|\.)(konimbo\.co\.il|wix(press)?\.com|shopify\.com|wordpress\.(com|org)|woocommerce\.com|magento\.com|godaddy\.com|sentry\.io|example\.com)$/i;
export function reachOptions(contacts={}){
 const out=[],seen=new Set(),add=(channel,to,label,note)=>{const k=channel+to;if(to&&!seen.has(k)){seen.add(k);out.push({channel,to,label,note:note||null});}};
 // Phone numbers on the page are Israeli ones (0…/+972…); a WhatsApp link may be any country.
 const local=p=>/^(\+?972|0)/.test(String(p).replace(/[^\d+]/g,''))?intlPhone(p):null;
 for(const w of contacts.whatsapp||[]){const d=intlPhone(w);if(d)add('whatsapp',d,'וואטסאפ מהאתר');}
 for(const p of contacts.phones||[]){const d=local(p);if(d&&isMobile(d))add('whatsapp',d,'נייד');}
 for(const p of contacts.phones||[]){const d=local(p);if(d&&!isMobile(d))add('whatsapp',d,'קווי','ייתכן שאין בו וואטסאפ');}
 // Addresses of the store's platform or agency (Konimbo staff, Wix…) are not the business.
 for(const e of contacts.emails||[])if(!PLATFORM_MAIL.test(e.split('@')[1]||''))add('email',e,'מייל');
 return out;
}

// ---------- screenshots of Gal's searches on the store ----------
export const searchUrlFor=(a,q)=>{
 const t=a?.shopperUrl||a?.searchUrl||(a?.origin||`https://${a?.host}/`).replace(/\/?$/,'/')+'search?q={q}';
 return t.replace(/\{q\}|%7Bq%7D/gi,encodeURIComponent(q));
};
const HIDE='[id*="cookie" i]:not(html):not(body):not(main),[class*="cookie" i]:not(html):not(body):not(main),[id*="consent" i]:not(html):not(body):not(main),[class*="consent" i]:not(html):not(body):not(main),[class*="gdpr" i]:not(html):not(body):not(main),[id*="onetrust" i]:not(html):not(body):not(main),[class*="newsletter-popup" i]:not(html):not(body):not(main),[class*="popup-overlay" i]:not(html):not(body):not(main){display:none!important}';
// One headless Chrome shared by screenshots and the query finder; it closes a minute after the last page is done.
let shotBrowser=null,openContexts=0,idleTimer=null;
async function withContext(fn){
 openContexts++;clearTimeout(idleTimer);
 try{
  if(!shotBrowser||!shotBrowser.isConnected())shotBrowser=await chromium.launch({channel:process.env.PROSPECT_BROWSER||'chrome',headless:true});
  const ctx=await shotBrowser.newContext({locale:'he-IL',viewport:{width:1280,height:900},deviceScaleFactor:1});
  try{return await fn(ctx);}finally{await ctx.close().catch(()=>{});}
 }finally{if(!--openContexts)idleTimer=setTimeout(closeShots,60000);}
}
export async function closeShots(){if(openContexts)return;const b=shotBrowser;shotBrowser=null;await b?.close().catch(()=>{});}
// A results page as the shopper sees it, after its scripts ran, with cookie banners out of the way.
async function openSearch(ctx,url,settleMs){
 const page=await ctx.newPage();
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
 await page.waitForLoadState('networkidle',{timeout:8000}).catch(()=>{});
 await page.waitForTimeout(settleMs);
 await page.keyboard.press('Escape').catch(()=>{});
 await page.getByRole('button',{name:/^(דחיית הכל|דחה הכל|דחייה|סירוב|reject all|decline( all)?)$/i}).first().click({timeout:1500}).catch(()=>{});
 await page.addStyleTag({content:HIDE}).catch(()=>{});
 await page.waitForTimeout(400);
 return page;
}
// Reads searches without screenshots: count, titles and whether the store said "no results".
export async function readSearches(audit,queries,{settleMs=1800,gapMs=1200}={}){
 return withContext(async ctx=>{
  const out=[];
  for(const q of queries){
   const url=searchUrlFor(audit,q);let page;
   try{page=await openSearch(ctx,url,settleMs);const r=parseResults(await page.content(),q,page.url());out.push({q,url,...r});}
   catch(e){out.push({q,url,measurable:false,count:0,titles:[],error:e.message.split('\n')[0]});}
   finally{await page?.close().catch(()=>{});}
   await new Promise(r=>setTimeout(r,gapMs));
  }
  return out;
 });
}
export async function captureSearches(audit,queries,dir,{settleMs=2500,onShot=()=>{}}={}){
 await mkdir(dir,{recursive:true});
 return withContext(async ctx=>{const out=[];
  for(const [i,q] of queries.entries()){
   const url=searchUrlFor(audit,q),file=`${i+1}.jpg`;let page;
   try{
    page=await openSearch(ctx,url,settleMs);
    const h=Math.min(1400,await page.evaluate(()=>document.documentElement.scrollHeight).catch(()=>1400));
    await page.screenshot({path:`${dir}/${file}`,type:'jpeg',quality:82,clip:{x:0,y:0,width:1280,height:Math.max(900,h)}});
    let count=null;try{const r=parseResults(await page.content(),q,page.url());if(r.measurable)count=r.count;}catch{}
    out.push({q,url,file,count,at:new Date().toISOString()});
   }catch(e){out.push({q,url,file:null,count:null,error:e.message.split('\n')[0]});}
   finally{await page?.close().catch(()=>{});}
   onShot(out.at(-1));
  }
 return out;});
}

// ---------- messages ----------
export const DEFAULT_INTRO=`היי (:
קוראים לי {sender}, אני מוביל את סמנטיקס, חברת סטארט-אפ שבונה מערכות לחנויות אונליין ועובדת עם סטימצקי, גארמין, ריקושט, קבוצת פוקס ועוד.
יש לנו הצעה לשיתוף פעולה עסקי שקשורה לאתר שלכם ({host}). אפשר לקבל את הפרטים של מי שמנהל/ת את האתר או את האונליין? טלפון או מייל, מה שנוח.
תודה רבה!`;
export const DEFAULT_PITCH=`{greeting}

קוראים לי {sender}, מוביל את סמנטיקס- חברת סטארט-אפ שפועלת באקו-סיסטם הקטן והחמים שנקרא האי קומרס הישראלי. בגדול- אנחנו בונים מערכות ומוצרים מתקדמים ומגניבים שעוזרים לחנויות למכור יותר, ועובדים היום עם סטימצקי, ריקושט, גארמין, קבוצת פוקס, העץ של יאשה, מנו וינו ועוד המוןןן מותגים מדהימים שלכולם הצלחנו לפתח פתרונות שהזיזו את המחט משמעותית.

פונה אליכם עם הצעה מעניינת. בדקנו קצת את האתר שלכם, וזיהינו שיש טראפיק-קילר רציני והוא החיפוש שלכם. יש לכם קטלוג מגוון וגדול, והחיפוש הוא כנראה המקום שאותו החלק שבאמת מגיע לקנות באתר פוגש אצלכם הכי הרבה. והוא ממש גרוע- {examples} ועוד המון חיפושים שפשוט מובילים לנטישה ובלבול- ואנחנו מכירים את זה מקרוב מאוד.

היינו רוצים לבנות לכם מערכת חיפוש חדשה- שתחזיר תמיד את התוצאות הנכונות והטובות, גם אם החיפוש מעורפל, בשפה זרה, או אפילו מכוון למוצר שלא במלאי/בקטלוג- ואנחנו נדע לתת את החלופות המתאימות. בקיצור, חיפוש שעובד כמו מוכר טוב בחנות. אנחנו נפתח, נטמיע ונעלה את המערכת שלנו ללא עלות למבחן a/b שבו חצי מהגולשים יקבלו את שלנו וחצי את שלכם- ומשם נמדוד שבועיים. כל מה שאנחנו רוצים להראות לכם זה שאנחנו מנצחים בענק ומכניסים לכם יותר כסף, ומשם אני בטוח שיהיה קל להמשיך.

אם נשמע מעניין ורלוונטי- נשמח להרחיב בעניין או בכל עניין אחר. אחלה יום (:`;

// "ב" before a Hebrew word, "ב-" before Latin letters or digits.
const withB=q=>/^[֐-׿]/.test(q)?'ב'+q:'ב-'+q;
// The sentence that names Gal's searches: "כשמחפשים X מקבלים תוצאות לא קשורות, כנ׳׳ל בY, Z".
export function examplesLine(shots){
 const qs=shots.map(s=>s.q).filter(Boolean);if(!qs.length)return '';
 const zero=shots.length&&shots.every(s=>s.count===0);
 const head=`כשמחפשים ${qs[0]} ${zero?'לא מקבלים אף תוצאה':'מקבלים תוצאות לא קשורות'}`;
 if(qs.length===1)return head+',';
 return `${head}, כנ׳׳ל ${withB(qs[1])}${qs.length>2?', '+qs.slice(2).join(', '):''}`;
}
const fill=(t,v)=>esc(t).replace(/\{(\w+)\}/g,(m,k)=>v[k]!=null?v[k]:m);
export function introText(lead,{template=DEFAULT_INTRO,sender='גל'}={}){return fill(template,{sender,host:lead.host,title:lead.title||lead.host});}
export function pitchText(lead,shots,{template=DEFAULT_PITCH,sender='גל',name=''}={}){
 const first=String(name||'').trim().split(/\s+/)[0];
 return fill(template,{sender,host:lead.host,title:lead.title||lead.host,greeting:first?`היי ${first} (:`:'היי (:',examples:examplesLine(shots)});
}
export const pitchSubject=lead=>`הצעה לשיתוף פעולה: החיפוש באתר ${lead.title&&lead.title.length<40?lead.title:lead.host}`;

// ---------- WhatsApp (the local whatsapp-mcp bridge, logged in as Gal) ----------
const BRIDGE=process.env.WHATSAPP_BRIDGE||'http://localhost:8080/api';
const WA_STORE=process.env.WHATSAPP_STORE||homedir()+'/whatsapp-mcp/whatsapp-bridge/store';
export async function waSend(to,{text,file}={}){
 const r=await fetch(BRIDGE+'/send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({recipient:to,message:text||'',...(file&&{media_path:file})}),signal:AbortSignal.timeout(60000)});
 let j={};try{j=await r.json();}catch{}
 if(!r.ok||!j.success)throw Error('וואטסאפ: '+(j.message||'HTTP '+r.status));
 return j;
}
export const waBridgeUp=()=>fetch(BRIDGE+'/send',{method:'GET',signal:AbortSignal.timeout(3000)}).then(r=>r.status===405,()=>false);
const sql=async(db,q)=>{const {stdout}=await run('sqlite3',['-readonly','-json',db,q],{maxBuffer:8<<20});return stdout.trim()?JSON.parse(stdout):[];};
const lit=s=>"'"+String(s).replace(/'/g,"''")+"'";
// Incoming messages from this number since a time. WhatsApp often files a business chat under its LID rather than its
// number, so the number's LID (from the bridge's own map) is watched too.
// The bridge stores times as text in Israel local time ("2026-12-07 16:19:54+02:00"), so the cutoff is written the same way.
const bridgeTime=t=>new Date(t).toLocaleString('sv-SE',{timeZone:'Asia/Jerusalem'});
export async function waIncoming(phone,since){
 const lids=await sql(WA_STORE+'/whatsapp.db',`select lid from whatsmeow_lid_map where pn=${lit(phone)}`).catch(()=>[]);
 const jids=[phone+'@s.whatsapp.net',...lids.map(l=>l.lid+'@lid')];
 const rows=await sql(WA_STORE+'/messages.db',`select id,chat_jid,content,media_type,timestamp from messages where is_from_me=0 and chat_jid in (${jids.map(lit).join(',')}) and timestamp>${lit(bridgeTime(since))} order by timestamp`);
 return rows.map(r=>({id:r.id,chat:r.chat_jid,text:r.content||(r.media_type?`[${r.media_type}]`:''),at:new Date(r.timestamp.replace(' ','T')).toISOString()}));
}

// ---------- e-mail (SMTP from .env: SMTP_USER + SMTP_PASS, Gmail app password by default) ----------
export const mailReady=()=>!!(process.env.SMTP_USER&&process.env.SMTP_PASS);
export async function mailSend({to,subject,text,files=[],from}){
 if(!mailReady())throw Error('אין הגדרות SMTP ב־.env (SMTP_USER, SMTP_PASS)');
 const {createTransport}=await import('nodemailer');
 const t=createTransport({host:process.env.SMTP_HOST||'smtp.gmail.com',port:Number(process.env.SMTP_PORT||465),secure:Number(process.env.SMTP_PORT||465)===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
 return t.sendMail({from:from||process.env.SMTP_FROM||process.env.SMTP_USER,to,subject,text,attachments:files.map((path,i)=>({filename:`search-${i+1}.jpg`,path}))});
}

// ---------- reading the business's reply ----------
export function replyPrompt(lead,thread){
 return `אתה עוזר לגל, מנכ"ל סמנטיקס, בפנייה עסקית לחנות אונליין (${lead.title||lead.host}, ${lead.host}).
גל שלח לעסק בוואטסאפ הודעה שמבקשת את פרטי מי שמנהל את האתר/האונליין. זו השיחה (הודעות העסק אחרי ההודעה של גל):
${thread.map(m=>`${m.me?'גל':'העסק'}: ${m.text}`).join('\n')}

סווג את התשובה האחרונה של העסק והחזר JSON בלבד:
{"kind":"contact"|"send_here"|"not_interested"|"question"|"wait"|"other",
 "name":"שם איש הקשר אם נמסר, אחרת ריק","role":"תפקיד אם נמסר","phone":"טלפון אם נמסר","email":"מייל אם נמסר",
 "summary":"משפט אחד בעברית: מה העסק ענה",
 "suggested_reply":"אם kind הוא question או wait: תשובה קצרה, חמה ואנושית בשם גל, בלי להמציא עובדות. אחרת ריק"}
contact = מסרו טלפון או מייל של מישהו. send_here = ביקשו לשלוח את ההצעה כאן/בהודעה/שהם יעבירו. not_interested = לא מעוניינים או ביקשו לא לפנות.
question = שואלים מה ההצעה או מי אתה. wait = "נבדוק ונחזור", "המנהל לא זמין". other = כל דבר אחר (בוט אוטומטי, שעות פעילות וכו').`;
}
const PHONE=/(?:\+?972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}|(?:\+?972[-\s]?|0)[23489][-\s]?\d{3}[-\s]?\d{4}/;
const EMAIL=/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
// Without the model: a phone or e-mail in the reply is a contact; "לא מעוניין" ends it; anything else waits for Gal.
export function readReplyPlain(text){
 const phone=PHONE.exec(text)?.[0]||'',email=EMAIL.exec(text)?.[0]||'';
 if(phone||email)return {kind:'contact',name:'',role:'',phone,email,summary:'מסרו פרטי קשר',suggested_reply:''};
 if(/לא מעוניי|לא רלוונטי|להסיר|אל תפנ|stop/i.test(text))return {kind:'not_interested',summary:'לא מעוניינים',name:'',phone:'',email:''};
 return {kind:'other',summary:text.slice(0,140),name:'',phone:'',email:'',suggested_reply:''};
}
export async function readReply(lead,thread,{ask}={}){
 const last=thread.filter(m=>!m.me).map(m=>m.text).join('\n');
 if(!ask)return readReplyPlain(last);
 try{const j=await ask(replyPrompt(lead,thread));if(j&&j.kind)return {...readReplyPlain(''),...j,phone:j.phone||PHONE.exec(last)?.[0]||'',email:j.email||EMAIL.exec(last)?.[0]||''};}catch{}
 return readReplyPlain(last);
}
// What to do with a reply: who gets the pitch, on which channel.
export function pitchTarget(reply,introTo){
 const phone=intlPhone(reply.phone),email=reply.email?.trim();
 if(reply.kind==='contact'&&phone)return {channel:'whatsapp',to:phone};
 if(reply.kind==='contact'&&email)return {channel:'email',to:email};
 if(reply.kind==='send_here')return {channel:'whatsapp',to:introTo};
 return null;
}

// macOS notification so a reply or a new lead reaches Gal without the page open.
export function notify(title,body){
 if(process.platform!=='darwin')return;
 const q=s=>JSON.stringify(String(s).slice(0,200));
 run('osascript',['-e',`display notification ${q(body)} with title ${q(title)}`]).catch(()=>{});
}
