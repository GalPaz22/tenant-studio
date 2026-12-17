// Outreach for search leads: a personal report page built from a store's own search audit, and message drafts
// (email, LinkedIn, follow-ups) that quote what failed on that store. Nothing here sends anything: the person reviews,
// edits and sends each message themselves.

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KIND={head:'מחלקה',product:'מוצר',brand:'מותג',typo:'שגיאת הקלדה',layout:'מקלדת באנגלית',prefix:'תחילית',translit:'תעתיק',synonym:'מילה נרדפת',natural:'שפה חופשית'};
const SOLD=['head','product','brand'];
export const searchLink=(a,q)=>(a.shopperUrl||a.searchUrl||'').replace('{q}',encodeURIComponent(q))||null;

// The failures a store owner can check in ten seconds and cannot argue with, strongest first:
//   1. a near-identical search works but this one returns nothing (typo, keyboard layout, prefix)
//   2. a department, product or brand the store sells returns nothing
//   3. the rest (irrelevant results, free-language searches)
export function evidence(a,{limit=4}={}){
 const results=a?.results||[],by=new Map(results.map(r=>[r.q,r]));
 const out=[];
 for(const r of results){
  if(r.pass!==false||!r.measurable)continue;
  const base=r.of?by.get(r.of):null,contrast=!!(base&&base.pass&&base.count>0&&r.count===0);
  const rank=contrast?0:r.count===0&&SOLD.includes(r.kind)?1:r.count===0?2:3;
  out.push({q:r.q,kind:r.kind,label:KIND[r.kind]||r.kind,count:r.count,of:r.of||null,ofCount:base?.count??null,contrast,rank,
   reason:r.reason||null,titles:(r.titles||[]).slice(0,3),url:searchLink(a,r.q),ofUrl:r.of?searchLink(a,r.of):null});
 }
 // A store that lists products for a nonsense search: the plainest proof that its search never admits a miss.
 if(a?.noise)out.push({q:a.noise.q,kind:'noise',label:'חיפוש חסר משמעות',count:a.noise.count,noise:true,contrast:false,rank:0.5,reason:null,titles:(a.noise.titles||[]).slice(0,3),url:searchLink(a,a.noise.q),of:null,ofCount:null,ofUrl:null});
 // One example per kind before a second of the same kind: variety convinces more than repetition.
 out.sort((x,y)=>x.rank-y.rank);
 const picked=[],kinds=new Set();
 for(const e of out)if(!kinds.has(e.kind)&&picked.length<limit){picked.push(e);kinds.add(e.kind);}
 for(const e of out)if(!picked.includes(e)&&picked.length<limit)picked.push(e);
 return picked.sort((x,y)=>x.rank-y.rank);
}

export function summary(a){
 const measured=(a?.results||[]).filter(r=>r.measurable&&r.pass!==null);
 return {measured:measured.length,failed:measured.filter(r=>r.pass===false).length,zero:measured.filter(r=>r.count===0).length,zeroRate:a?.zeroRate??null,missRate:a?.missRate??null,noise:a?.noise||null,score:a?.score??null};
}

const plain=e=>e.noise?`"${e.q}" (מילה חסרת משמעות) מחזיר ${e.count} מוצרים במקום "לא נמצאו תוצאות"`:e.contrast?`"${e.of}" מחזיר ${e.ofCount} מוצרים, אבל "${e.q}" (${e.label}) מחזיר 0`
 :e.count===0?`"${e.q}" מחזיר 0 תוצאות`:`"${e.q}" מחזיר תוצאות לא רלוונטיות${e.reason?` (${e.reason})`:''}`;
export const evidenceLine=plain;

// ---------- the report page ----------
export function reportHtml(a,{sender={},contact={},generatedAt=new Date()}={}){
 const ev=evidence(a,{limit:4}),s=summary(a),name=a.title||a.host;
 const date=new Date(a.auditedAt||generatedAt).toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric'});
 const card=e=>`<article class="ev">
  <div class="ev-k">${esc(e.label)}</div>
  ${e.contrast?`<div class="pair"><div><span class="qq">${esc(e.of)}</span><span class="cnt ok">${e.ofCount} מוצרים</span></div><div><span class="qq">${esc(e.q)}</span><span class="cnt bad">0 תוצאות</span></div></div>
  <p>לקוח שהקליד אותה מילה עם ${e.kind==='layout'?'המקלדת על אנגלית':e.kind==='typo'?'טעות הקלדה אחת':'תחילית'} לא מצא אף מוצר, למרות שהמוצרים באתר.</p>`
  :e.noise?`<div class="pair"><div><span class="qq">${esc(e.q)}</span><span class="cnt bad">${e.count} מוצרים</span></div></div>
  <p>הקלדנו מילה חסרת משמעות וקיבלנו רשימת מוצרים${e.titles.length?` (${esc(e.titles.join(' · '))})`:''}. לקוח שטעה בהקלדה לא מבין שהחיפוש פספס, ופשוט רואה מוצרים שלא קשורים.</p>`
  :`<div class="pair"><div><span class="qq">${esc(e.q)}</span><span class="cnt ${e.count===0?'bad':'mid'}">${e.count===0?'0 תוצאות':e.count+' תוצאות לא רלוונטיות'}</span></div></div>
  <p>${e.count===0?(SOLD.includes(e.kind)?'זה משהו שהאתר מוכר, אבל החיפוש לא מוצא אותו.':'הלקוח יוצא בלי תוצאה.'):esc(e.titles.length?'מה שהוצג: '+e.titles.join(' · '):e.reason||'')}</p>`}
  ${e.url?`<a class="try" href="${esc(e.url)}" target="_blank" rel="noopener nofollow">נסו בעצמכם ↗</a>`:''}
 </article>`;
 const row=r=>`<tr><td class="m ${r.pass===null?'na':r.pass?'ok':'bad'}">${r.pass===null?'–':r.pass?'✓':'✗'}</td><td>${esc(r.q)}${r.of?` <small>במקום "${esc(r.of)}"</small>`:''}</td><td><small>${esc(KIND[r.kind]||r.kind)}</small></td><td class="n">${r.measurable?r.count:'—'}</td></tr>`;
 const who=[sender.name,sender.role].filter(Boolean).join(', ');
 const reach=[sender.bookingUrl&&`<a class="cta" href="${esc(sender.bookingUrl)}" target="_blank" rel="noopener">לקביעת שיחה של 15 דקות</a>`,
  sender.email&&`<a href="mailto:${esc(sender.email)}">${esc(sender.email)}</a>`,
  sender.phone&&`<a href="https://wa.me/${esc(String(sender.phone).replace(/^0/,'972').replace(/\D/g,''))}" target="_blank" rel="noopener">וואטסאפ ${esc(sender.phone)}</a>`].filter(Boolean).join('');
 return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>בדיקת חיפוש · ${esc(name)}</title>
<style>
:root{--ink:#16261f;--text:#33463c;--muted:#66786c;--line:#e1e8df;--bg:#f7f9f6;--panel:#fff;--brand:#0f241d;--accent:#d2e89d;
 --ok:#3d7829;--ok-bg:#eaf5e4;--mid:#8a6508;--mid-bg:#fdf8e8;--bad:#a1352a;--bad-bg:#fbeee8;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--ink:#e8efe9;--text:#cfdad2;--muted:#94a699;--line:#26332c;--bg:#0f1512;--panel:#161e1a;--brand:#d2e89d;--accent:#2d4a22;
 --ok:#8fd07a;--ok-bg:#1c2c1a;--mid:#e0b85a;--mid-bg:#2c2614;--bad:#f0907f;--bad-bg:#2f1b17;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Heebo","Assistant",sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:40px 16px 64px}
.brand{font-size:13px;letter-spacing:.06em;color:var(--muted);font-weight:600}
h1{color:var(--ink);font-size:30px;line-height:1.2;margin:10px 0 6px;letter-spacing:-.01em}
.sub{color:var(--muted);margin:0}
.kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:28px 0}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.kpi b{display:block;font-size:28px;color:var(--ink);font-variant-numeric:tabular-nums;line-height:1.2}
.kpi span{font-size:13px;color:var(--muted)}
h2{color:var(--ink);font-size:20px;margin:36px 0 12px}
.ev{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin-bottom:12px}
.ev-k{font-size:12px;font-weight:600;color:var(--muted);margin-bottom:8px}
.pair{display:grid;gap:6px}
.pair>div{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.qq{font-size:18px;font-weight:600;color:var(--ink)}
.cnt{font-size:13px;font-weight:600;border-radius:999px;padding:2px 10px;font-variant-numeric:tabular-nums}
.cnt.ok{background:var(--ok-bg);color:var(--ok)}.cnt.bad{background:var(--bad-bg);color:var(--bad)}.cnt.mid{background:var(--mid-bg);color:var(--mid)}
.ev p{margin:10px 0 0;font-size:14.5px}
.try{display:inline-block;margin-top:8px;font-size:13.5px;color:var(--ink)}
.fix{border-inline-start:3px solid var(--accent);padding:2px 14px;margin-bottom:12px}
.fix b{color:var(--ink);display:block}
details{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 16px}
summary{cursor:pointer;font-weight:600;color:var(--ink)}
table{width:100%;border-collapse:collapse;margin-top:10px;font-size:14px}
td{padding:7px 4px;border-top:1px solid var(--line)}
td.m{width:22px;font-weight:700}.ok{color:var(--ok)}.bad{color:var(--bad)}.na{color:var(--muted)}
td.n{text-align:left;font-variant-numeric:tabular-nums;color:var(--muted)}
small{color:var(--muted)}
.contact{background:var(--brand);color:var(--bg);border-radius:16px;padding:22px 22px;margin-top:36px}
.contact h2{color:var(--bg);margin:0 0 6px}
.contact p{margin:0 0 14px;opacity:.9}
.contact a{color:var(--bg);margin-inline-end:16px;display:inline-block;margin-bottom:6px}
.contact a.cta{background:var(--accent);color:#173822;text-decoration:none;font-weight:650;border-radius:10px;padding:9px 16px}
.foot{font-size:12.5px;color:var(--muted);margin-top:28px}
@media (max-width:600px){h1{font-size:24px}.kpis{grid-template-columns:1fr;gap:8px}.kpi{display:flex;align-items:baseline;gap:12px;padding:10px 14px}.kpi b{font-size:22px;min-width:64px}}
</style>
</head>
<body><div class="wrap">
<div class="brand">SEMANTIX · בדיקת חיפוש</div>
<h1>מה קורה כשמחפשים ב־${esc(name)}</h1>
<p class="sub">${contact.name?`הוכן עבור ${esc(contact.name)} · `:''}${esc(a.host)} · נבדק ב־${esc(date)}</p>

<div class="kpis">
 <div class="kpi"><b>${s.failed}/${s.measured}</b><span>חיפושים שלא מצאו את מה שחיפשו</span></div>
 ${s.noise?`<div class="kpi"><b>${s.missRate??'—'}%</b><span>מהחיפושים בלי תוצאה רלוונטית</span></div>`:`<div class="kpi"><b>${s.zeroRate??'—'}%</b><span>מהחיפושים החזירו 0 תוצאות</span></div>`}
 <div class="kpi"><b>${s.score??'—'}</b><span>ציון החיפוש מתוך 100</span></div>
</div>

<h2>מה מצאנו</h2>
${ev.map(card).join('')||'<p>לא נמצאו כשלים בולטים.</p>'}

${a.fixes?.length?`<h2>מה צריך כדי שזה יעבוד</h2>${a.fixes.map(f=>`<div class="fix"><b>${esc(f.label)}</b>${esc(f.fix)}</div>`).join('')}`:''}

<h2>כל החיפושים שבדקנו</h2>
<details><summary>${s.measured} חיפושים, כמו שלקוחות אמיתיים מקלידים</summary>
<table>${(a.results||[]).map(row).join('')}</table></details>

<section class="contact">
 <h2>רוצים לראות איך זה נראה עם חיפוש שמבין את הלקוחות?</h2>
 <p>נריץ את אותם חיפושים על הקטלוג שלכם ונראה מה הלקוחות היו מקבלים. בלי התחייבות ובלי שינוי באתר.${who?` · ${esc(who)}`:''}</p>
 ${reach}
</section>
<p class="foot">הבדיקה נעשתה דרך החיפוש הציבורי באתר, כמו שלקוח מחפש. התוצאות נכונות ליום הבדיקה וייתכן שהשתנו מאז.</p>
</div></body></html>`;
}

// ---------- message drafts ----------
export const LINKEDIN_NOTE_MAX=300;
export function draftPrompt(a,{contact={},sender={},reportUrl=null}={}){
 const ev=evidence(a,{limit:4}),s=summary(a),link=reportUrl||'[קישור לדוח]';
 return `You write cold outreach in Hebrew for Semantix, an AI on-site search for online stores. The reader runs an Israeli online store.
The goal of the first message is a reply, not a sale: be specific, short, human, and easy to say yes to.

Store: ${a.title||a.host} (${a.host}), platform ${a.platform||'unknown'}${a.providers?.length?`, current search provider ${a.providers.join(', ')}`:''}
Recipient: ${contact.name?`${contact.name}${contact.role?`, ${contact.role}`:''}`:'unknown name (address the store team, no name)'}
Sign every message exactly as: ${[sender.name,sender.role].filter(Boolean).join(', ')||'[השם שלך], Semantix'} (never invent a different name)
Audit: ${s.failed} of ${s.measured} realistic searches failed, ${s.noise?`${s.missRate}% showed nothing relevant (the store never shows "no results": even a nonsense search lists ${s.noise.count} products)`:`${s.zeroRate}% returned zero results`}.
Findings (use only these, never invent numbers or searches):
${ev.map((e,i)=>`${i+1}. ${plain(e)}`).join('\n')}
Report link: ${link}

Return JSON:
{"email":{"subject":"...","body":"..."},"linkedin_connect":"...","linkedin_message":"...","followup_1":"...","followup_2":"..."}
Rules for all:
- Hebrew, first person singular, plain and warm, no hype. The sender's gender is unknown: never use first-person present-tense verbs or adjectives that mark gender (מוסיף, מניח, שמח); use past tense, future tense or neutral phrasing (בדקתי, ריכזתי, אשמח, רציתי להוסיף), no exclamation marks, no emojis, no "I hope this finds you well".
- Address the reader in plural (אתם / לכם) unless a name is given; with a name, open with the first name only.
- Quote the store's own searches in Hebrew quotes as they appear above. Lead with the single most convincing finding.
- Never claim results for Semantix on their store; offer to show them instead.
email: subject 3-6 words, specific to their store, not clickbait. Body up to 90 words: the finding, why it costs sales in one sentence, the report link on its own line, a soft ask ("שווה 15 דקות?"), the sender's name. End with one short line saying that if it is not relevant they can reply and I will not write again.
linkedin_connect: a connection note, at most 280 characters, no link, one finding, no pitch.
linkedin_message: after they accept, up to 70 words, includes the report link.
followup_1: email reply 4 days later, up to 50 words, a second finding not used before, same soft ask.
followup_2: email reply 10 days later, up to 40 words, a polite last note that closes the loop, no guilt.`;
}

// Without a model: the same structure, filled from the findings, so the flow works and the person edits it.
export function templateDrafts(a,{contact={},sender={},reportUrl=null}={}){
 const ev=evidence(a,{limit:4}),[e1,e2]=ev,name=a.title||a.host,hi=contact.name?`היי ${String(contact.name).split(' ')[0]},`:'היי,';
 const link=reportUrl||'[קישור לדוח]',me=sender.name||'[השם שלך]',s=summary(a);
 const f1=e1?plain(e1):`${s.failed} מתוך ${s.measured} חיפושים באתר לא מצאו את מה שחיפשו`,f2=e2?plain(e2):null;
 return {
  email:{subject:`החיפוש באתר ${name}`,body:`${hi}\n\nבדקתי את החיפוש באתר ${name} כמו שלקוח מחפש: ${f1}.\nלקוח שלא מוצא בחיפוש בדרך כלל לא ממשיך לדפדף, הוא יוצא.\n\nריכזתי את מה שמצאתי בדף קצר:\n${link}\n\nשווה 15 דקות להראות לכם איך זה נראה עם חיפוש שמבין את הלקוחות?\n\n${me}\n\nאם זה לא רלוונטי, תכתבו לי ולא אפנה שוב.`},
  linkedin_connect:`${hi} בדקתי את החיפוש ב־${name}: ${f1}. אשמח להתחבר ולשתף מה עוד מצאתי.`.slice(0,LINKEDIN_NOTE_MAX),
  linkedin_message:`תודה על החיבור. ריכזתי את מה שמצאתי בחיפוש באתר בדף קצר:\n${link}\nשווה 15 דקות להראות לכם איך זה נראה אחרת?`,
  followup_1:`${hi}\nעוד דבר שראיתי: ${f2||(s.noise?`${s.missRate}% מהחיפושים לא הביאו תוצאה רלוונטית`:`${s.zeroRate}% מהחיפושים החזירו 0 תוצאות`)}.\nהדוח המלא: ${link}\nשווה 15 דקות?\n${me}`,
  followup_2:`${hi}\nלא אטריד יותר. אם בעתיד תרצו לשפר את החיפוש באתר, הדוח נשאר כאן: ${link}\nבהצלחה,\n${me}`,
 };
}

const str=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
export function cleanDrafts(d,fallback){
 const out={
  email:{subject:str(d?.email?.subject,120)||fallback.email.subject,body:str(d?.email?.body,3000)||fallback.email.body},
  linkedin_connect:str(d?.linkedin_connect,600)||fallback.linkedin_connect,
  linkedin_message:str(d?.linkedin_message,1500)||fallback.linkedin_message,
  followup_1:str(d?.followup_1,1500)||fallback.followup_1,
  followup_2:str(d?.followup_2,1500)||fallback.followup_2,
 };
 if(out.linkedin_connect.length>LINKEDIN_NOTE_MAX)out.linkedin_connect=fallback.linkedin_connect;
 return out;
}

export async function draftMessages(a,{ask,contact,sender,reportUrl}={}){
 const fallback=templateDrafts(a,{contact,sender,reportUrl});
 if(!ask)return {...fallback,by:'template'};
 try{return {...cleanDrafts(await ask(draftPrompt(a,{contact,sender,reportUrl})),fallback),by:'ai'};}
 catch(e){return {...fallback,by:'template',note:e.message};}
}

// Follow-ups are counted from the first message on any channel.
export const FOLLOW_UPS=[{key:'followup_1',days:4},{key:'followup_2',days:10}];
export function nextStep(log=[]){
 const first=log.find(x=>x.kind==='first');if(!first)return null;
 for(const f of FOLLOW_UPS)if(!log.some(x=>x.kind===f.key))return {key:f.key,due:new Date(new Date(first.at).getTime()+f.days*864e5).toISOString()};
 return null;
}
