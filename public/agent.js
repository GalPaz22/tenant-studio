// The outreach agent page: leads waiting for Gal's searches, then each lead's conversation with the business.
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=async(url,opt={})=>{const r=await fetch(url,{headers:{'content-type':'application/json'},...opt,body:opt.body?JSON.stringify(opt.body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'HTTP '+r.status);return j;};
let data=null,tab='queries',timer=null;
const busy=new Set(),errors={};
// What Gal typed survives the page refreshing every few seconds: drafts are kept per field until sent.
const dirty={};
const val=(key,fallback)=>dirty[key]??fallback??'';
document.addEventListener('input',e=>{const k=e.target.dataset.k;if(k)dirty[k]=e.target.type==='checkbox'?e.target.checked:e.target.value;});

const STATE={capturing:['מצלם את החיפושים',''],ready_intro:['מוכן לפנייה','need'],waiting:['ממתין לתשובה',''],replied:['העסק ענה','need'],pitched:['ההצעה נשלחה','ok'],answered:['ענו על ההצעה','need'],closed:['נסגר','bad']};
const KIND={contact:'מסרו פרטי קשר',send_here:'ביקשו לשלוח כאן',not_interested:'לא מעוניינים',question:'שואלים שאלה',wait:'יחזרו אלינו',other:'תשובה אחרת'};
const time=t=>t?new Date(t).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}):'';
const phone=d=>d&&d.startsWith('972')?'0'+d.slice(3):d;

async function load(){
 try{data=await api('/api/agent');render();}catch(e){$('#list').innerHTML=`<div class="empty err">${esc(e.message)}</div>`;}
 clearTimeout(timer);timer=setTimeout(load,data?.active?.some(c=>c.agent.state==='capturing')?3000:data?.finder?.running?10000:30000);
}

function render(){
 const d=data,s=d.settings,hot=d.active.filter(c=>['ready_intro','replied','answered'].includes(c.agent.state)).length;
 $('#stats').innerHTML=[
  ...(s.focus?[`<span class="stat ok">רשימה: <b>${esc(s.focus.name)}</b></span>`]:[]),
  `<span class="stat"><b>${d.candidateCount}</b> מחכים לשאילתות</span>`,
  `<span class="stat"><b>${d.candidates.filter(c=>c.suggest?.state==='ready'&&c.suggest.queries.length).length}</b> עם שאילתות מוכנות${d.finder.running?' · <span class="spin"></span>':''}</span>`,
  `<span class="stat"><b>${d.active.length}</b> בתהליך</span>`,
  `<span class="stat">נשלחו היום <b>${s.sentToday}/${s.cap}</b></span>`,
  `<span class="stat">נבדקו <b>${d.audited}</b> · לא נבדקו <b>${d.unaudited}</b>${d.queue.running||d.queue.queued?` · בבדיקה ${d.queue.running}+${d.queue.queued}`:''}</span>`,
  `<span class="stat ${d.bridge?'ok':'bad'}">וואטסאפ ${d.bridge?'מחובר':'לא מחובר'}</span>`,
  `<span class="stat ${d.mail?'ok':''}" title="${d.mail?'':'להוסיף ל־.env: SMTP_USER, SMTP_PASS (סיסמת אפליקציה של Gmail)'}">מייל ${d.mail?'מוגדר':'לא מוגדר'}</span>`,
 ].join('');
 $('#auto').checked=s.autoAudit;
 const tabs=[['queries','מחכים לשאילתות שלך',d.candidateCount,false],['active','בתהליך',d.active.length,hot],['done','נסגרו',d.done.length,false]];
 $('#tabs').innerHTML=tabs.map(([k,t,n,h])=>`<button class="tab ${tab===k?'on':''}" data-tab="${k}">${t}<span class="n ${h?'hot':''}">${h?hot+' לטיפול':n}</span></button>`).join('');
 // Don't rebuild under the cursor: a refresh while Gal types would move the caret.
 const f=document.activeElement;if(f&&f.dataset?.k&&document.body.contains(f)&&!busy.size&&renderedTab===tab)return;
 renderedTab=tab;
 const rows=tab==='queries'?d.candidates:tab==='active'?d.active:d.done;
 $('#list').innerHTML=rows.length?rows.map(tab==='queries'?candidate:active).join(''):`<div class="empty">${tab==='queries'?(d.unaudited?'אין כרגע לידים שמחכים. אפשר להפעיל בדיקת חנויות רציפה כדי למצוא עוד.':'אין לידים שמחכים'):'אין כאן כלום עדיין'}</div>`;
}
let renderedTab=null;

const reachTags=r=>r.map(o=>`<span class="tag ${o.note?'warn':''}" title="${esc(o.note||'')}">${o.channel==='email'?'✉︎ ':'💬 '}${esc(o.label)}</span>`).join(' ');
function head(c,extra=''){
 return `<div class="ch"><span class="score" title="ציון החיפוש בבדיקה">${c.score??'–'}</span><h2>${esc(c.title)}</h2>
  <a class="host" href="https://${esc(c.host)}" target="_blank" rel="noopener">${esc(c.host)} ↗</a>
  ${c.platform?`<span class="tag">${esc(c.platform)}</span>`:''}${c.rank?`<span class="tag" title="דירוג תנועה עולמי">#${c.rank.toLocaleString()}</span>`:''}${extra}</div>`;
}
const searchUrl=(c,q)=>(c.searchUrl||`https://${c.host}/search?q={q}`).replace(/\{q\}|%7Bq%7D/gi,encodeURIComponent(q));

// What the finder found for this store: verified failing searches with their proof, or where it stands.
function suggestions(c){
 const sg=c.suggest,h=esc(c.host);
 if(!sg)return `<p class="note">הסוכן עוד לא חיפש באתר הזה. <button class="btn small" data-act="suggest" data-host="${h}">להציע שאילתות עכשיו</button></p>`;
 if(['queued','running'].includes(sg.state))return `<p class="note"><span class="spin"></span> ${sg.state==='running'?'מחפש באתר שאילתות אמיתיות שנכשלות…':'בתור לחיפוש שאילתות'}</p>`;
 if(!sg.queries.length)return `<p class="note">${esc(sg.note||'לא נמצאו')}${sg.tried?` (נוסו ${sg.tried} חיפושים)`:''}. <button class="btn small" data-act="suggest" data-host="${h}">לנסות שוב</button></p>`;
 return `<div class="sugg">${sg.queries.map(x=>`<div class="sg"><a href="${esc(searchUrl(c,x.q))}" target="_blank" rel="noopener"><b>${esc(x.q)}</b> ↗</a>
  <span class="proof ${x.count===0?'zero':''}">${esc(x.proof)}</span>${x.why?`<small>${esc(x.why)}</small>`:''}</div>`).join('')}</div>
  <p class="note">נבדקו ${sg.tried} חיפושים באתר · <button class="btn small ghost" data-act="suggest" data-host="${h}">חיפוש חדש</button></p>`;
}
function candidate(c){
 const k=`q:${c.host}`,ready=c.suggest?.state==='ready'&&c.suggest.queries.length;
 const prefill=ready?c.suggest.queries.map(x=>x.q).join('\n'):'';
 return `<section class="card ${ready?'ready':''}">${head(c,`<span class="spacer"></span>${reachTags(c.reach)}`)}
 <div class="cols">
  <div>
   <span class="lbl">שאילתות שהסוכן מצא (נבדקו באתר עצמו)</span>
   ${suggestions(c)}
   <span class="lbl">חיפוש מהיר באתר</span>
   <form class="try" data-try="${esc(c.host)}"><input placeholder="מה לחפש באתר שלהם…"><button class="btn small">חיפוש ↗</button></form>
  </div>
  <div>
   <span class="lbl">השאילתות להודעה (שורה לכל אחת, עד 6). מה שתמחק או תוסיף כאן הסוכן לומד ממנו</span>
   <textarea data-k="${k}" placeholder="קעריות מרק&#10;ספלי קפה&#10;מראות">${esc(val(k,prefill))}</textarea>
   <div class="actions"><button class="btn primary" data-act="queries" data-host="${esc(c.host)}" ${busy.has(c.host)?'disabled':''}>לסוכן: לצלם ולהכין פנייה</button>
   <button class="btn ghost" data-act="skip" data-host="${esc(c.host)}">לא רלוונטי</button>
   ${errors[c.host]?`<span class="err">${esc(errors[c.host])}</span>`:''}</div>
  </div>
 </div></section>`;
}

function shots(c){
 const g=c.agent;if(!g.shots?.length)return g.state==='capturing'?`<p class="note"><span class="spin"></span> מצלם ${g.queries.length} חיפושים באתר…</p>`:'';
 return `<span class="lbl">צילומי החיפושים (יצורפו להצעה)</span><div class="shots">${g.shots.map(s=>s.file?`<figure class="shot" style="margin:0" data-zoom="/agent/shots/${esc(c.host)}/${esc(s.file)}?${encodeURIComponent(g.updatedAt||'')}"><img loading="lazy" src="/agent/shots/${esc(c.host)}/${esc(s.file)}?${encodeURIComponent(g.updatedAt||'')}" alt=""><div>${esc(s.q)}${s.count===0?' <span class="bad">· 0</span>':s.count?` · ${s.count}`:''}</div></figure>`:`<div class="shot" style="padding:8px">${esc(s.q)}<br><span class="err">לא צולם</span></div>`).join('')}</div>`;
}
function thread(g){
 const t=g.thread||[];if(!t.length)return '';
 return `<span class="lbl">השיחה</span><div class="thread">${t.map(m=>`<div class="msg ${m.me?'me':'them'}">${esc(m.text)}<time>${m.me?'אני':'העסק'}${m.manual?' (הודבק)':''} · ${time(m.at)}${m.channel==='email'?' · מייל':''}</time></div>`).join('')}</div>`;
}
// A send box: recipient (WhatsApp number or e-mail), subject for e-mail, the text, and the send button.
function composer(c,step,draft,{title,attach=false,options=[]}={}){
 const h=c.host,k=f=>`${step}:${h}:${f}`,channel=val(k('channel'),draft.channel||'whatsapp'),g=c.agent||{};
 // Switching channel picks a recipient of that kind: the contact the business gave, else what the store publishes.
 const fallback=channel==='email'?(g.reply?.email||options.find(o=>o.channel==='email')?.to||''):(g.reply?.phone||g.intro?.to||options.find(o=>o.channel==='whatsapp')?.to||'');
 const to=val(k('to'),channel==='whatsapp'?phone((draft.channel||'whatsapp')===channel?draft.to:fallback):((draft.channel==='email')?draft.to:fallback));
 const opts=[...options.filter(o=>o.channel===channel).map(o=>({v:o.channel==='whatsapp'?phone(o.to):o.to,l:`${o.channel==='whatsapp'?phone(o.to):o.to} · ${o.label}${o.note?' ('+o.note+')':''}`}))];
 if(to&&!opts.some(o=>o.v===to))opts.unshift({v:to,l:to});
 return `<div><span class="lbl">${title}</span>
  <div class="row"><select data-k="${k('channel')}" data-rerender>${['whatsapp','email'].map(ch=>`<option value="${ch}" ${ch===channel?'selected':''}>${ch==='whatsapp'?'וואטסאפ':'מייל'}</option>`).join('')}</select>
  <input data-k="${k('to')}" list="dl-${esc(k('to'))}" value="${esc(to)}" placeholder="${channel==='whatsapp'?'מספר טלפון':'כתובת מייל'}"><datalist id="dl-${esc(k('to'))}">${opts.map(o=>`<option value="${esc(o.v)}">${esc(o.l)}</option>`).join('')}</datalist></div>
  ${channel==='email'?`<input data-k="${k('subject')}" value="${esc(val(k('subject'),draft.subject))}" placeholder="נושא" style="width:100%;margin-top:6px">`:''}
  <textarea data-k="${k('text')}" style="margin-top:6px;min-height:${step==='pitch'?'300px':'140px'}">${esc(val(k('text'),draft.text))}</textarea>
  ${attach?`<label class="sw"><input type="checkbox" data-k="${k('attach')}" ${val(k('attach'),true)?'checked':''}> לצרף את ${c.agent.shots.filter(s=>s.file).length} הצילומים</label>`:''}
  <div class="actions"><button class="btn primary" data-act="send" data-step="${step}" data-host="${esc(h)}" ${busy.has(h)||channel==='email'&&!data.mail?'disabled':''}>${channel==='email'?'שליחה במייל':'שליחה בוואטסאפ'}</button>
  ${channel==='email'&&!data.mail?`<a class="btn small" href="mailto:${esc(to)}?subject=${encodeURIComponent(val(k('subject'),draft.subject)||'')}&body=${encodeURIComponent(val(k('text'),draft.text)||'')}">פתיחה בתוכנת המייל</a><span class="note">מייל לא מוגדר ב־.env</span>`:''}
  ${channel==='whatsapp'&&!data.bridge?'<span class="err">גשר הוואטסאפ לא פועל</span>':''}
  ${errors[h+step]?`<span class="err">${esc(errors[h+step])}</span>`:''}</div></div>`;
}
function pasteBox(c){
 const k=`paste:${c.host}`;
 return `<details style="margin-top:10px"><summary class="note" style="cursor:pointer">ענו במייל או בטלפון? להדביק את התשובה</summary>
  <textarea data-k="${k}" placeholder="מה העסק ענה">${esc(val(k))}</textarea>
  <div class="actions"><button class="btn small" data-act="paste" data-host="${esc(c.host)}">לסוכן</button></div></details>`;
}

function active(c){
 const g=c.agent,[label,cls]=STATE[g.state]||[g.state,''],hot=['ready_intro','replied','answered'].includes(g.state);
 const close=g.state==='closed'?`<button class="btn small" data-act="reopen" data-host="${esc(c.host)}">פתיחה מחדש</button>`:`<button class="btn small ghost" data-act="close" data-host="${esc(c.host)}">סגירה</button>`;
 let body='';
 if(g.state==='capturing')body=shots(c);
 else if(g.state==='ready_intro')body=`<div class="cols"><div>${shots(c)}<span class="lbl">השאילתות</span><div class="note">${g.queries.map(esc).join(' · ')}</div>${g.error?`<p class="err">${esc(g.error)}</p>`:''}
  <p class="note">הפנייה הראשונה רק מבקשת את פרטי המנהל. ההצעה המלאה עם הצילומים תצא אחרי שיענו.</p></div>
  ${composer(c,'intro',g.intro||{},{title:'פנייה לעסק',options:c.reach})}</div>`;
 else if(g.state==='replied'){
  const r=g.reply||{},contact=[r.name,r.role,r.phone,r.email].filter(Boolean).join(' · ');
  body=`<div class="cols"><div>${thread(g)}
   <div class="reply"><b>${esc(KIND[r.kind]||'')}</b> · ${esc(r.summary||'')}${contact?`<br>איש קשר: <b>${esc(contact)}</b>`:''}</div>
   ${g.replyDraft||['question','wait','other'].includes(r.kind)?composer(c,'reply',{channel:'whatsapp',to:g.intro?.to,text:g.replyDraft},{title:'תשובה בשיחה הזו'}):''}
   ${shots(c)}${pasteBox(c)}</div>
   ${r.kind==='not_interested'?`<div><p>העסק לא מעוניין. כדאי לסגור.</p><button class="btn" data-act="close" data-host="${esc(c.host)}">סגירה</button></div>`:composer(c,'pitch',g.pitchDraft||{},{title:g.pitchDraft?.suggested?'ההצעה למנהל':'ההצעה (לא נמסר איש קשר, ייתכן שכדאי לענות קודם)',attach:true,options:c.reach})}</div>`;
 }
 else body=`<div class="cols"><div>${thread(g)}${pasteBox(c)}</div><div>${shots(c)}
   ${g.state==='waiting'?`<p class="note">נשלח ל־${esc(phone(g.intro?.to))} ב־${time(g.intro?.sentAt)}. הסוכן בודק את הוואטסאפ כל דקה.</p>`:''}
   ${g.state==='pitched'?`<p class="note">ההצעה נשלחה ל־${esc(phone(g.pitch?.to))} ב־${time(g.pitch?.sentAt)}.</p>`:''}
   ${g.state==='answered'?`<p class="reply">ענו על ההצעה. מכאן ממשיכים בשיחה עצמה.</p>${composer(c,'reply',{channel:g.pitch?.channel||'whatsapp',to:g.pitch?.to,text:''},{title:'תשובה'})}`:''}
   ${g.closedReason?`<p class="note">${esc(g.closedReason)}</p>`:''}</div></div>`;
 return `<section class="card ${hot?'hot':''}">${head(c,`<span class="state ${cls}">${label}</span><span class="spacer"></span><span class="note">${time(g.updatedAt)}</span>${close}`)}${body}</section>`;
}

// ---------- actions ----------
document.addEventListener('click',async e=>{
 const t=e.target.closest('[data-tab]');if(t){tab=t.dataset.tab;renderedTab=null;render();return;}
 const z=e.target.closest('[data-zoom]');if(z){$('#zoom img').src=z.dataset.zoom;$('#zoom').showModal();return;}
 if(e.target.closest('#zoom')){$('#zoom').close();return;}
 const b=e.target.closest('[data-act]');if(!b)return;
 const h=b.dataset.host,act=b.dataset.act;
 const go=async(fn,key=h)=>{busy.add(h);delete errors[key];render();try{await fn();}catch(err){errors[key]=err.message;}finally{busy.delete(h);renderedTab=null;await load();}};
 if(act==='queries')go(async()=>{const q=(b.closest('section').querySelector('textarea[data-k^="q:"]')?.value||'').split('\n').map(s=>s.trim()).filter(Boolean);await api(`/api/agent/${h}/queries`,{method:'POST',body:{queries:q}});delete dirty[`q:${h}`];tab='active';});
 if(act==='suggest')go(()=>api(`/api/agent/${h}/suggest`,{method:'POST'}));
 if(act==='skip')go(()=>api(`/api/agent/${h}/skip`,{method:'POST'}));
 if(act==='reopen')go(()=>api(`/api/agent/${h}/reopen`,{method:'POST'}));
 if(act==='close'){const reason=prompt('למה לסגור? (לא חובה)','');if(reason===null)return;go(()=>api(`/api/agent/${h}/close`,{method:'POST',body:{reason}}));}
 if(act==='paste')go(async()=>{await api(`/api/agent/${h}/reply`,{method:'POST',body:{text:dirty[`paste:${h}`]||''}});delete dirty[`paste:${h}`];});
 if(act==='send'){
  const step=b.dataset.step,k=f=>`${step}:${h}:${f}`,c=[...data.active,...data.done].find(x=>x.host===h),g=c.agent;
  const base=step==='intro'?g.intro:step==='pitch'?g.pitchDraft:{channel:g.pitch?.channel||'whatsapp',to:g.pitch?.to||g.intro?.to,text:g.replyDraft};
  const channel=val(k('channel'),base?.channel||'whatsapp');
  const box=b.closest('section'),field=f=>box.querySelector(`[data-k="${k(f)}"]`);
  const body={step,channel,to:field('to')?.value.trim()||'',subject:field('subject')?.value||base?.subject,text:field('text')?.value??'',attach:field('attach')?field('attach').checked:true};
  if(!confirm(`לשלוח ${step==='intro'?'את הפנייה':step==='pitch'?'את ההצעה':'את התשובה'} ל־${body.to} ב${channel==='email'?'מייל':'וואטסאפ'}?`))return;
  go(async()=>{await api(`/api/agent/${h}/send`,{method:'POST',body});for(const f of ['channel','to','subject','text','attach'])delete dirty[k(f)];},h+step);
 }
});
document.addEventListener('change',e=>{if(e.target.matches('[data-rerender]')){dirty[e.target.dataset.k]=e.target.value;delete dirty[e.target.dataset.k.replace(/:channel$/,':to')];renderedTab=null;document.activeElement.blur();render();}});
document.addEventListener('submit',e=>{const f=e.target.closest('[data-try]');if(!f)return;e.preventDefault();const q=f.querySelector('input').value.trim();if(!q)return;const c=data.candidates.find(x=>x.host===f.dataset.try);window.open(searchUrl(c,q),'_blank','noopener');});
$('#auto').addEventListener('change',async e=>{await api('/api/agent/settings',{method:'PUT',body:{autoAudit:e.target.checked}});load();});

const settings=$('#settings');
$('#openSettings').onclick=()=>{const s=data.settings;$('#sIntro').value=s.intro;$('#sPitch').value=s.pitch;$('#sCap').value=s.cap;settings.showModal();};
$('#sSave').onclick=async()=>{await api('/api/agent/settings',{method:'PUT',body:{intro:$('#sIntro').value,pitch:$('#sPitch').value,cap:$('#sCap').value}});settings.close();load();};
$('#sReset').onclick=()=>{if(confirm('להחזיר את שני הנוסחים למקור?')){$('#sIntro').value='';$('#sPitch').value='';$('#sSave').click();}};
load();
