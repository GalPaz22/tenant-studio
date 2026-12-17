// Haturki shopper concierge (demo): a chat panel on the search results page, like Mano Vino's. It asks the harness
// (POST /__sx/concierge/decide) whether this search is a moment for advice — a named product that is not in the catalog or
// is sold out, nothing found, or a request for a recommendation — and if so opens a drawer from the right (a sheet from
// the bottom on a phone) that starts working at once and answers in a chat. Answers come from the studio's concierge
// (/__sx/concierge/stream, newline-delimited events: thinking, step, products, done, error).
// Demo only: the harness injects this file; it is not part of dist/semantix-haturki.js.
(function(){
if(window.__sx_hc)return;window.__sx_hc=true;
var q=(new URLSearchParams(location.search).get('q')||'').trim();
if(!/^\/search-results/.test(location.pathname)||q.length<2)return;
var API='/__sx/concierge',st={open:false,trigger:null,history:[],conv:null,busy:false,panel:null,thread:null,input:null,launcher:null,asked:false};
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function safe(u){u=String(u||'');return /^(https?:)?\/\//.test(u)||u.charAt(0)==='/'?u:'#';}
function post(path,body){return fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}

var OPENERS={
 out_of_stock:'«'+q+'» אזל כרגע מהמלאי. אני בודק מה אפשר להציע במקום.',
 no_results:'לא מצאתי את «'+q+'» בקטלוג שלנו. אני בודק מה הכי קרוב למה שחיפשת.',
 merchant_policy:'«'+q+'» לא נראה אצלנו במלאי. אני בודק מה הכי קרוב למה שחיפשת.',
 conversational:'אני בודק מה הכי מתאים למה שחיפשת, רגע אחד.',
 non_literal:'אני בודק מה הכי מתאים למה שחיפשת, רגע אחד.'
};
var CHIPS=['כשר בלבד','עד ₪100','יבש וקליל','משהו אחר'];

function build(){
 var p=document.createElement('aside');p.className='sx-hc-panel';p.dir='rtl';p.setAttribute('role','dialog');p.setAttribute('aria-label','היועץ של הטורקי');
 p.innerHTML='<header class="sx-hc-head"><div><b>היועץ של הטורקי</b><span>עוזר חכם · AI</span></div><button type="button" class="sx-hc-close" aria-label="סגירה">✕</button></header>'
  +'<div class="sx-hc-thread"></div>'
  +'<form class="sx-hc-form"><input type="text" placeholder="כתוב לי מה אתה מחפש…" maxlength="400" autocomplete="off"><button type="submit" aria-label="שליחה">←</button></form>';
 document.body.appendChild(p);
 st.panel=p;st.thread=p.querySelector('.sx-hc-thread');st.input=p.querySelector('input');
 p.querySelector('.sx-hc-close').addEventListener('click',function(){setOpen(false);});
 p.querySelector('form').addEventListener('submit',function(e){e.preventDefault();var v=st.input.value.trim();if(v&&!st.busy){st.input.value='';ask(v);}});
 var l=document.createElement('button');l.type='button';l.className='sx-hc-launcher';l.dir='rtl';l.hidden=true;l.innerHTML='<span>היועץ</span>';
 l.addEventListener('click',function(){setOpen(true);});document.body.appendChild(l);st.launcher=l;
}
function setOpen(v){st.open=v;st.panel.classList.toggle('is-open',v);st.launcher.hidden=v||!st.asked;if(v)setTimeout(function(){try{st.input.focus();}catch(e){}},350);}
function scroll(){st.thread.scrollTop=st.thread.scrollHeight;}
function write(el,text){
 el.textContent='';String(text||'').trim().split(/(\*\*[^*\n]+\*\*)/g).forEach(function(part){
  if(!part)return;if(/^\*\*[^*\n]+\*\*$/.test(part)){var b=document.createElement('strong');b.textContent=part.slice(2,-2);el.appendChild(b);}else el.appendChild(document.createTextNode(part.replace(/^[ \t]*\*[ \t]+/gm,'• ')));});
}
function bubble(kind,text){var b=document.createElement('div');b.className='sx-hc-msg sx-hc-'+kind;write(b,text);st.thread.appendChild(b);scroll();return b;}
function cards(list){
 if(!list||!list.length)return;var box=document.createElement('div');box.className='sx-hc-cards';
 box.innerHTML=list.map(function(p){
  var price=typeof p.price==='number'?'<span class="sx-hc-price">₪'+esc(p.price)+'</span>':'';
  return '<a class="sx-hc-card" href="'+esc(safe(p.url))+'" data-pid="'+esc(p.id)+'"><span class="sx-hc-img"><img src="'+esc(p.image||'')+'" alt="" loading="lazy"></span><span class="sx-hc-name">'+esc(p.title)+'</span>'+price+'</a>';}).join('');
 st.thread.appendChild(box);scroll();
}
function chips(){
 var box=document.createElement('div');box.className='sx-hc-chips';
 box.innerHTML=CHIPS.map(function(c){return '<button type="button">'+esc(c)+'</button>';}).join('');
 box.addEventListener('click',function(e){var b=e.target.closest('button');if(b&&!st.busy){box.remove();ask(b.textContent);}});
 st.thread.appendChild(box);scroll();
}
function intro(){
 var d=document.createElement('div');d.className='sx-hc-intro';
 d.innerHTML='<span>חיפשת</span><strong>'+esc(q)+'</strong><p></p>';
 d.querySelector('p').textContent=OPENERS[st.trigger&&st.trigger.reason]||OPENERS.conversational;
 st.thread.appendChild(d);
}
function ask(message){
 st.busy=true;st.asked=true;
 if(message!==q||st.history.length)bubble('user',message);
 var think=document.createElement('div');think.className='sx-hc-thinking';think.innerHTML='<i></i><i></i><i></i><span></span>';st.thread.appendChild(think);scroll();
 var say=function(t){think.querySelector('span').textContent=t||'';};
 var finish=function(){st.busy=false;if(think.parentNode)think.remove();};
 post('/stream',{message:message,trigger:st.trigger,history:st.history.slice(-8),conversationId:st.conv||undefined}).then(function(res){
  if(!res.ok||!res.body)throw Error('http '+res.status);
  var reader=res.body.getReader(),dec=new TextDecoder(),buf='',got=false;
  function line(l){
   var e;try{e=JSON.parse(l);}catch(x){return;}
   if(e.type==='thinking'||e.type==='step')say(e.text);
   else if(e.type==='error'){finish();bubble('error','משהו השתבש, נסה שוב בעוד רגע.');}
   else if(e.type==='done'){
    got=true;finish();st.conv=e.conversationId||st.conv;
    bubble('agent',e.reply);cards(e.products);
    st.history.push({role:'user',text:message},{role:'assistant',text:e.reply});
    if(st.history.length<=2)chips();
   }
  }
  function pump(){return reader.read().then(function(r){
   if(r.done){if(buf.trim())line(buf.trim());if(!got&&st.busy){finish();bubble('error','לא התקבלה תשובה, נסה שוב.');}return;}
   buf+=dec.decode(r.value,{stream:true});for(var i;(i=buf.indexOf('\n'))>=0;buf=buf.slice(i+1)){var l=buf.slice(0,i).trim();if(l)line(l);}return pump();});}
  return pump();
 }).catch(function(){finish();bubble('error','אין חיבור ליועץ כרגע.');});
}
function start(trigger){
 st.trigger=trigger;build();intro();st.panel.classList.add('is-ready');
 requestAnimationFrame(function(){setOpen(true);});
 ask(q);
}
// The decision comes from the studio (a few seconds: the query is judged alone while the search itself is checked).
post('/decide',{query:q}).then(function(r){return r.json();}).then(function(d){if(d&&d.open&&d.trigger)start(d.trigger);}).catch(function(){});
})();
