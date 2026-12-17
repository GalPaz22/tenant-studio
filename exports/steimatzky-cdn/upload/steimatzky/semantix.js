/*! Semantix concierge · steimatzky.co.il · c4c90c12193f · built 2026-12-13T11:11:27.690Z */
(function(){
// Private: only these visitors (1); every other browser stops here, before anything runs or is sent.
var ALLOW=["vis-gal-fe5d4ad08dd4"];
try{var pv=new URLSearchParams(location.search).get('semantix_vid'),lv=null;try{lv=localStorage.getItem('semantix_visitor_id');}catch(e){}
if(ALLOW.indexOf(pv)>=0){try{localStorage.setItem('semantix_visitor_id',pv);}catch(e){}}
else if(pv!=null||ALLOW.indexOf(lv)<0)return;}catch(e){return;}
if(window.__semantix_concierge_ran)return;window.__semantix_concierge_ran=true;
var me=document.currentScript,T=window.SemantixSettings||{};
try{var th=document.createElement('style');th.id='semantix-steimatzky-concierge';th.textContent=".sx-cx-panel,.sx-cx-launcher{--sx-green:#095d0e;--sx-green-dark:#074a0b;--sx-ink:#1d1d1d;--sx-grey:#6f6f6f;--sx-line:#e3e5ea;--sx-soft:#f3f5f2;font-family:inherit}.sx-cx-panel{position:fixed;top:0;right:0;bottom:0;z-index:2147483640;display:flex;flex-direction:column;box-sizing:border-box;width:420px;max-width:100vw;background:#fff;color:var(--sx-ink);box-shadow:-10px 0 30px rgba(0,0,0,.14),0 0 0 1px rgba(0,0,0,.06);transform:translateX(calc(100% + 40px));visibility:hidden;transition:transform .38s cubic-bezier(.22,1,.36,1),visibility 0s linear .38s;text-align:start}.sx-cx-panel.is-open{transform:none;visibility:visible;transition:transform .38s cubic-bezier(.22,1,.36,1),visibility 0s}.sx-cx-panel *,.sx-cx-panel *::before,.sx-cx-panel *::after{box-sizing:border-box}.sx-cx-head{display:flex;align-items:center;gap:10px;padding:16px 20px;background:var(--sx-green);color:#fff}.sx-cx-tag{flex:none;padding:3px 8px;border-radius:4px;background:rgba(255,255,255,.18);font-size:13px;font-weight:700;line-height:1.3;white-space:nowrap}.sx-cx-head h2{flex:1;min-width:0;margin:0;padding:0;color:#fff;font-family:inherit;font-size:19px;font-weight:700;line-height:1.25}.sx-cx-panel .sx-cx-close{flex:none;display:grid!important;place-items:center;width:34px!important;height:34px!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:6px!important;background:transparent!important;color:#fff!important;box-shadow:none!important;cursor:pointer}.sx-cx-panel .sx-cx-close:hover,.sx-cx-panel .sx-cx-close:focus-visible{background:rgba(255,255,255,.18)!important}.sx-cx-close svg{display:block;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}.sx-cx-thread{display:flex;flex:1;flex-direction:column;gap:14px;min-height:0;overflow-y:auto;overflow-x:hidden;padding:20px;background:#fff;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}.sx-cx-intro{margin:0;color:var(--sx-grey);font-size:14px;line-height:1.5}.sx-cx-message{max-width:92%;padding:11px 15px;border-radius:12px;font-size:16px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;animation:sx-cx-message .3s ease both}.sx-cx-message strong{font-weight:700}@keyframes sx-cx-message{from{opacity:0;transform:translateY(6px)}}.sx-cx-agent{align-self:flex-start;background:var(--sx-soft);color:var(--sx-ink)}.sx-cx-user{align-self:flex-end;background:var(--sx-green);color:#fff}.sx-cx-error{align-self:flex-start;background:#fdf1f0;color:#8a1f17}.sx-cx-thinking{display:flex;align-items:center;gap:5px;align-self:flex-start;color:var(--sx-grey);font-size:13px;padding:6px 0}.sx-cx-thinking i{display:block;width:6px;height:6px;border-radius:50%;background:var(--sx-green);animation:sx-cx-dot 1.05s ease-in-out infinite}.sx-cx-thinking i:nth-child(2){animation-delay:.12s}.sx-cx-thinking i:nth-child(3){animation-delay:.24s;margin-inline-end:5px}@keyframes sx-cx-dot{0%,60%,100%{opacity:.25;transform:none}30%{opacity:1;transform:translateY(-3px)}}.sx-cx-skeleton{display:flex;flex-direction:column;gap:10px;width:100%}.sx-cx-skeleton div{height:96px;border-radius:8px;background:var(--sx-line);animation:sx-cx-skeleton 1.3s ease-in-out infinite}.sx-cx-skeleton div:nth-child(2){animation-delay:.15s}@keyframes sx-cx-skeleton{0%,100%{opacity:.45}50%{opacity:1}}.sx-cx-cards{display:flex;flex-direction:column;gap:10px;width:100%}.sx-cx-panel a.sx-cx-card{display:flex;align-items:stretch;gap:14px;padding:10px;border:1px solid var(--sx-line);border-radius:8px;background:#fff;color:var(--sx-ink);text-decoration:none;transition:border-color .15s ease}.sx-cx-panel a.sx-cx-card:hover{border-color:var(--sx-green);color:var(--sx-ink);text-decoration:none}.sx-cx-card-media{flex:0 0 64px;height:92px;display:grid;place-items:center;overflow:hidden;background:var(--sx-soft)}.sx-cx-card-media img{max-width:100%;max-height:100%;object-fit:contain}.sx-cx-card-body{display:flex;flex:1;flex-direction:column;justify-content:center;gap:5px;min-width:0}.sx-cx-card-name{font-size:15px;font-weight:600;line-height:1.35}.sx-cx-card-author{color:var(--sx-grey);font-size:13px}.sx-cx-card-price{font-size:15px;font-weight:700;color:var(--sx-green)}.sx-cx-card-price del{margin-inline-end:8px;color:#b2b2b2;font-weight:400}.sx-cx-card-price ins{text-decoration:none;background:none}.sx-cx-note{color:var(--sx-grey);font-size:13px;line-height:1.4}.sx-cx-compose{display:flex;align-items:stretch;gap:8px;margin:0;padding:12px 20px 16px;border-top:1px solid var(--sx-line);background:#fff}.sx-cx-panel .sx-cx-compose input{flex:1;min-width:0;height:46px!important;margin:0!important;padding:0 14px!important;border:1px solid #cfd3cc!important;border-radius:8px!important;background:#fff!important;color:var(--sx-ink)!important;font-family:inherit;font-size:16px!important;box-shadow:none!important;outline:none}.sx-cx-panel .sx-cx-compose input:focus{border-color:var(--sx-green)!important}.sx-cx-panel .sx-cx-compose input::placeholder{color:#9a9a9a;opacity:1}.sx-cx-panel .sx-cx-compose button{flex:none;display:grid!important;place-items:center;width:46px!important;height:46px!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:8px!important;background:var(--sx-green)!important;color:#fff!important;box-shadow:none!important;cursor:pointer}.sx-cx-panel .sx-cx-compose button:hover{background:var(--sx-green-dark)!important}.sx-cx-panel .sx-cx-compose button:disabled{opacity:.45;cursor:default}.sx-cx-compose svg{display:block;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}.sx-cx-launcher{position:fixed;right:14px;bottom:68px;z-index:2147483639;display:block!important;width:56px!important;height:56px!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:50%!important;background:transparent!important;box-shadow:none!important;filter:drop-shadow(0 4px 10px rgba(0,0,0,.28));cursor:pointer;transition:transform .2s ease,filter .2s ease;animation:sx-cx-launcher .5s cubic-bezier(.22,1,.36,1) both}.sx-cx-launcher:hover,.sx-cx-launcher:focus-visible{transform:scale(1.05);filter:drop-shadow(0 6px 14px rgba(0,0,0,.34))}.sx-cx-logo{display:block;width:100%;height:100%;background:url(https://www.steimatzky.co.il/pub/media/favicon/websites/1/favi.png) no-repeat 50% 50%/contain}.sx-cx-dot{position:absolute;top:1px;right:1px;width:12px;height:12px;border-radius:50%;background:#e5484d;box-shadow:0 0 0 2px #fff}.sx-cx-dot[hidden]{display:none}.sx-cx-launcher[hidden]{display:none!important}@keyframes sx-cx-launcher{from{opacity:0;transform:translateY(24px)}}@media (max-width:767px){.sx-cx-panel{top:auto;left:0;width:100%;height:80vh;height:80dvh;border-radius:16px 16px 0 0;overflow:hidden;box-shadow:0 -10px 30px rgba(0,0,0,.18);transform:translateY(calc(100% + 40px))}.sx-cx-head{padding:12px 16px}.sx-cx-head h2{font-size:17px}.sx-cx-thread{padding:16px}.sx-cx-message{max-width:96%;padding:10px 13px;font-size:15px}.sx-cx-compose{padding:10px 16px calc(12px + env(safe-area-inset-bottom,0px))}.sx-cx-launcher{right:10px;bottom:64px;width:50px!important;height:50px!important}}@media (prefers-reduced-motion:reduce){.sx-cx-panel,.sx-cx-panel *,.sx-cx-launcher{animation-duration:.01ms!important;transition-duration:.01ms!important}}";document.head.appendChild(th);}catch(e){}
var S={apiBase:((me&&me.getAttribute('data-api'))||T.apiBase||'https://api.semantix-ai.com').replace(/\/+$/,''),apiKey:(me&&me.getAttribute('data-key'))||T.apiKey||"fe68c9a09570036a82b98343434rggggf45",endpoints:{"siteConfig":"/site-config","search":"/search","fastSearch":"/fast-search","productClick":"/product-click","searchToCart":"/search-to-cart","zeroSearch":"/zero-search","logQuery":"/log-query","autocomplete":"/autocomplete"}};
function semantixConcierge(S){
var CLOSED='semantix_cx_closed',RECENT='semantix_cx_recent',REPEAT_WINDOW=10*60*1000,REPEAT_SAME_MS=5000,REPEATS=3,STEP_MS=2200;
var FILLERS=['בודק מה הכי מתאים לך…','עוד רגע, מסכם המלצה…'];
var INTRO={alternatives:'לא מצאתי בדיוק את מה שחיפשת. אעזור לך לבחור חלופה טובה.',out_of_stock:'הספר שחיפשת אזל כרגע. הנה מה שאפשר להשיג במקומו.',repeated:'נראה שעדיין לא מצאת את מה שחיפשת. אני כאן לעזור.',consultative:'בדקתי מה יכול להתאים לך.'};
var nativeFetch=window.fetch,st={panel:null,launcher:null,thread:null,form:null,input:null,session:null,conversation:null,busy:false,pending:null,search:''};
function api(path,body){var h={'Content-Type':'application/json'};if(S.apiKey)h['X-API-Key']=S.apiKey;return nativeFetch.call(window,S.apiBase+path,{method:'POST',headers:h,body:JSON.stringify(body)});}
function store(k,v){try{if(v===undefined)return sessionStorage.getItem(k);if(v===null)sessionStorage.removeItem(k);else sessionStorage.setItem(k,v);}catch(e){}return null;}
function visitor(){try{return localStorage.getItem('semantix_visitor_id')||null;}catch(e){return null;}}
function nativeGroup(){try{return (JSON.parse(localStorage.getItem('semantix_fx')||'null')||{}).fullReplace===false;}catch(e){return false;}}

/* Repeated searches: the tab's recent searches; a search like two earlier ones, no result opened in between. */
var FINALS={'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'};
function tokens(q){return String(q||'').toLowerCase().replace(/[֑-ׇ]/g,'').replace(/[ךםןףץ]/g,function(c){return FINALS[c];}).replace(/["'`׳״]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(' ').filter(Boolean).map(function(t){return t.length>=4&&/^[והבלמשכ]/.test(t)?t.slice(1):t;});}
function grams(q){var s=' '+tokens(q).join(' ')+' ',o={};for(var i=0;i<s.length-2;i++)o[s.substr(i,3)]=1;return Object.keys(o);}
function shared(a,b){var o={},n=0;a.forEach(function(x){o[x]=1;});b.forEach(function(x){if(o[x])n++;});return n;}
function alike(a,b){var ta=tokens(a),tb=tokens(b);if(ta.join(' ')===tb.join(' '))return true;var n=shared(ta,tb),ga=grams(a),gb=grams(b);return n/(ta.length+tb.length-n)>=.5||2*shared(ga,gb)/(ga.length+gb.length)>=.55;}
function recent(){try{var l=JSON.parse(store(RECENT)||'[]');return Array.isArray(l)?l:[];}catch(e){return [];}}
function countRepeat(q){
 var now=Date.now(),list=recent().filter(function(r){return r&&!r.clicked&&now-r.at<=REPEAT_WINDOW;}),last=list[list.length-1];
 // A reload runs the same search again; that is not the shopper asking again.
 if(last&&last.q===q&&now-last.at<REPEAT_SAME_MS)return list.filter(function(r){return alike(r.q,q);}).length;
 list.push({q:q,at:now});store(RECENT,JSON.stringify(list.slice(-8)));
 return list.filter(function(r){return alike(r.q,q);}).length;
}
function markClicked(){var l=recent();l.forEach(function(r){r.clicked=true;});store(RECENT,JSON.stringify(l));}

/* Something the store doesn't carry ("אליאס", 13.12): the search shows its nearest products without calling them
   alternatives, or nothing at all. A short name-like search that no product on screen is called by is sent as
   alternatives, and the server checks it again before it opens. Words that only say what kind of product is wanted
   don't count, so "ספרי בישול" is answered by a cookbook on screen. */
var KIND=/^(?:ספר|ספרי|ספרים|הספר|משחק|משחקי|המשחק|קופסה|קופסא|קופסת|קלפים|צעצוע|לילדים|ילדים|סדרה|סדרת|כרך|חלק)$/;
var ASKS=/מתנ|המלצ|ממליצ|מומלצ|מתאימ|לגיל|משהו|מחפש|רוצה|איזה|כדאי|דומה ל|\?/;
var TOP_AUTHOR=4;
function authorOf(p){return p.author||(p.specifications&&p.specifications.author)||'';}
function notOnScreen(query,products){
 if(ASKS.test(query))return false;
 var all=tokens(query),asked=all.filter(function(w){return !KIND.test(w);});if(!asked.length)asked=all;
 if(!asked.length||asked.length>4||/^[\d\s-]+$/.test(query))return false;
 return !products.some(function(p,i){var own=' '+tokens((p.title||p.name||'')+' '+(i<TOP_AUTHOR?authorOf(p):'')).join(' ')+' ';return asked.every(function(w){return own.indexOf(' '+w)>=0;});});
}
/* The moment: asked after the results are on screen. */
function onSearch(request,data){
 if(nativeGroup())return;
 var query=String(request.query||'').trim();if(query.length<2)return;
 if(st.asked===query)return;st.asked=query;
 st.search=query;st.session=request.session_id||request.sessionId||st.session||visitor();
 var repeats=countRepeat(query);
 if(st.conversation||st.busy)return;
 var shown=(Array.isArray(data&&data.products)?data.products:[]).slice(0,24).map(function(p,i){return {id:p.id||p.product_id,title:p.title||p.name,author:i<TOP_AUTHOR?authorOf(p):'',inStock:(p.stockStatus||p.stock_status)==='instock'};});
 // The search showed its closest products instead of a full match: the concierge helps choose.
 var list=Array.isArray(data&&data.products)?data.products:[];
 var alternatives=!!(data&&data.metadata&&data.metadata.closestFallback===true)||notOnScreen(query,list);
 api('/concierge/decide',{query:query,session_id:st.session,repeats:repeats,shown:shown,alternatives:alternatives}).then(function(r){return r.ok?r.json():null;}).then(function(d){
  if(!d||!d.open||!d.trigger||st.search!==query||st.conversation)return;
  if(d.trigger.reason==='repeated')store(RECENT,null);
  start(d.trigger);
 }).catch(function(){});
}
function start(trigger){
 build();
 if(store(CLOSED)==='1'){st.pending=trigger;showLauncher(true);return;}
 st.pending=null;showLauncher(false);st.thread.textContent='';st.conversation=null;
 var text=INTRO[trigger.reason];if(text){var intro=document.createElement('p');intro.className='sx-cx-intro';intro.textContent=text;st.thread.appendChild(intro);}
 open();send(null,trigger);
}

/* The panel */
var MARK='<span class="sx-cx-logo" aria-hidden="true"></span>';
var HELLO='היי, אני יועץ הספרים. מה מחפשים היום? אפשר לכתוב שם של ספר, סופר, נושא או למי זו מתנה.';
var CLOSE='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',SEND='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>';
function build(){
 if(st.panel)return;
 var p=document.createElement('aside');p.className='sx-cx-panel';p.dir='rtl';p.setAttribute('role','dialog');p.setAttribute('aria-label','יועץ הספרים');
 p.innerHTML='<header class="sx-cx-head"><span class="sx-cx-tag" aria-hidden="true">✦ AI</span><h2>יועץ הספרים</h2><button type="button" class="sx-cx-close" aria-label="סגירה">'+CLOSE+'</button></header><div class="sx-cx-thread" aria-live="polite"></div><form class="sx-cx-compose"><input type="text" maxlength="1000" autocomplete="off" placeholder="ספר לי מה אתה מחפש…" aria-label="הודעה ליועץ"><button type="submit" aria-label="שליחה">'+SEND+'</button></form>';
 document.body.appendChild(p);
 st.panel=p;st.thread=p.querySelector('.sx-cx-thread');st.form=p.querySelector('form');st.input=p.querySelector('input');
 var l=document.createElement('button');l.type='button';l.className='sx-cx-launcher';l.dir='rtl';l.setAttribute('aria-label','יועץ הספרים');l.title='יועץ הספרים';l.innerHTML=MARK+'<span class="sx-cx-dot" hidden></span>';document.body.appendChild(l);st.launcher=l;
 l.addEventListener('click',function(){store(CLOSED,null);var t=st.pending;if(t)return start(t);showLauncher(false);
  if(!st.thread.childNodes.length){var h=bubble('agent',HELLO);h.classList.add('sx-cx-hello');}
  open();});
 p.querySelector('.sx-cx-close').addEventListener('click',close);
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&isOpen())close();});
 st.form.addEventListener('submit',function(e){e.preventDefault();var m=st.input.value.trim();if(!m||st.busy)return;st.input.value='';send(m,null);});
}
function isOpen(){return !!st.panel&&st.panel.classList.contains('is-open');}
function showLauncher(on){if(!st.launcher)return;st.launcher.hidden=!on;st.launcher.querySelector('.sx-cx-dot').hidden=!st.pending;}
function open(){showLauncher(false);st.panel.classList.add('is-open');
 // On a phone focus would raise the keyboard over the answer.
 if(window.innerWidth>=768)setTimeout(function(){if(isOpen()&&!st.busy)st.input.focus();},400);}
function close(){st.panel.classList.remove('is-open');store(CLOSED,'1');showLauncher(true);}
function scroll(){st.thread.scrollTop=st.thread.scrollHeight;}
function esc(t){return String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function write(el,text){el.textContent='';String(text||'').replace(/^[ \t]*\*[ \t]+/gm,'• ').trim().split(/(\*\*[^*\n]+\*\*)/g).forEach(function(part){if(!part)return;if(/^\*\*[^*\n]+\*\*$/.test(part)){var b=document.createElement('strong');b.textContent=part.slice(2,-2);el.appendChild(b);}else el.appendChild(document.createTextNode(part));});}
function bubble(kind,text){var b=document.createElement('div');b.className='sx-cx-message sx-cx-'+kind;write(b,text);st.thread.appendChild(b);scroll();return b;}
function price(v){var n=Number(v);return isNaN(n)?esc(v):'₪'+(n%1?n.toFixed(2):n);}
function safeUrl(u){return /^(https?:)?\//.test(String(u||''))?u:'#';}
function cards(products){
 var seen={},list=(products||[]).filter(function(p){var id=p&&p.product_id,name=p&&p.name;if(!id||seen[id]||seen[name])return false;seen[name]=true;return seen[id]=true;});
 if(!list.length)return null;
 var box=document.createElement('div');box.className='sx-cx-cards';
 box.innerHTML=list.map(function(p){return '<a class="sx-cx-card product_link" data-semantix-ai="1" data-semantix-pid="'+esc(p.product_id)+'" href="'+esc(safeUrl(p.url))+'"><span class="sx-cx-card-media">'+(p.image?'<img src="'+esc(p.image)+'" alt="" loading="lazy">':'')+'</span><span class="sx-cx-card-body"><span class="sx-cx-card-name">'+esc(p.name)+'</span>'+(p.price!=null?'<span class="sx-cx-card-price">'+(p.regular_price?'<del>'+price(p.regular_price)+'</del>':'')+'<ins>'+price(p.price)+'</ins></span>':'')+(p.match_reason?'<span class="sx-cx-note">'+esc(p.match_reason)+'</span>':'')+'</span></a>';}).join('');
 return box;
}
function searching(q){q=String(q||'').replace(/\s+/g,' ').trim();return q?'מחפש "'+(q.length>40?q.slice(0,40)+'…':q)+'" בקטלוג…':'רגע, בודק…';}
function send(message,trigger){
 if(st.busy)return;st.busy=true;st.input.disabled=true;st.form.querySelector('button').disabled=true;
 if(message)bubble('user',message);
 var think=document.createElement('div');think.className='sx-cx-thinking';think.setAttribute('role','status');think.innerHTML='<i></i><i></i><i></i><span></span>';st.thread.appendChild(think);
 var skeleton=document.createElement('div');skeleton.className='sx-cx-skeleton';skeleton.setAttribute('aria-hidden','true');skeleton.innerHTML='<div></div><div></div>';st.thread.appendChild(skeleton);scroll();
 var timer=null,answer=null,text='',products=[],box=null;
 function status(t,i){clearTimeout(timer);if(!think)return;think.querySelector('span').textContent=t;i=i||0;if(i<FILLERS.length)timer=setTimeout(function(){status(FILLERS[i],i+1);},STEP_MS);}
 function stopThink(){clearTimeout(timer);if(think){think.remove();think=null;}}
 function stopSkeleton(){if(skeleton){skeleton.remove();skeleton=null;}}
 function above(el){var at=box||skeleton;if(at)st.thread.insertBefore(el,at);}
 function showCards(){if(box)return;box=cards(products);if(!box)return;if(skeleton)st.thread.insertBefore(box,skeleton);else st.thread.appendChild(box);stopSkeleton();}
 function say(chunk){stopThink();if(!answer){answer=bubble('agent','');above(answer);}text+=chunk||'';write(answer,text);if(!box)scroll();}
 function fail(m){stopThink();stopSkeleton();bubble('error',m||'משהו השתבש. אפשר לנסות שוב.');}
 function onEvent(name,d){
  if(name==='meta')st.conversation=d.conversation_id||st.conversation;
  if(name==='tool_start'){if(d.tool==='search_catalog'&&d.query)status(searching(d.query));else if(d.tool==='get_product')status('בודק את פרטי הספרים…');else if(d.tool==='find_alternatives')status('מחפש חלופות במלאי…');else if(d.tool==='present_products')status('בוחר את הספרים המתאימים לך…');}
  if(name==='tool_end'&&d.tool==='search_catalog'&&d.count>0)status('מצאתי '+d.count+' ספרים, משווה ביניהם…');
  if(name==='tool_end'&&d.tool==='present_products'){(d.products||[]).forEach(function(p){products.push(p);});status('מכין לך המלצה…');showCards();}
  if(name==='text')say(d.text);
  if(name==='text_reset'){text='';if(answer){answer.remove();answer=null;}}
  if(name==='error')fail(d.message);
 }
 status(searching(message||(trigger&&trigger.query)));
 var body={session_id:st.session||(st.session=visitor())};if(st.conversation)body.conversation_id=st.conversation;if(message)body.message=message;
 if(trigger)body.trigger={reason:trigger.reason,query:trigger.query,product_ids:trigger.product_ids||[]};
 api('/concierge/chat',body).then(function(r){
  if(!r.ok)throw Error('HTTP '+r.status);
  if((r.headers.get('content-type')||'').indexOf('text/event-stream')<0)return r.json().then(function(d){st.conversation=d.conversation_id||st.conversation;if(d.error)fail(d.error);else say(d.reply);(d.products||[]).forEach(function(p){products.push(p);});});
  var reader=r.body.getReader(),decoder=new TextDecoder(),buffer='';
  function read(){return reader.read().then(function(c){if(c.done)return;buffer+=decoder.decode(c.value,{stream:true});var frames=buffer.split('\n\n');buffer=frames.pop();frames.forEach(function(f){var e=f.match(/^event: (.+)$/m),d=f.match(/^data: (.*)$/m);if(!e||!d)return;var v;try{v=JSON.parse(d[1]);}catch(x){return;}onEvent(e[1],v);});return read();});}
  return read();
 }).catch(function(){fail('לא הצלחתי להתחבר כרגע. אפשר לנסות שוב.');}).then(function(){
  stopThink();showCards();stopSkeleton();st.busy=false;st.input.disabled=false;st.form.querySelector('button').disabled=false;scroll();
  if(isOpen()&&window.innerWidth>=768)st.input.focus();
 });
}

/* The engine's search, read on its way past. */
window.fetch=function(input,init){
 var run=nativeFetch.apply(this,arguments);
 try{
  var url=typeof input==='string'?input:(input&&input.url)||'',body=init&&init.body;
  if(init&&init.method==='POST'&&typeof body==='string'&&url===S.apiBase+S.endpoints.search){var request=JSON.parse(body);if(request&&request.query&&!request.cursor)run.then(function(r){if(r.ok)r.clone().json().then(function(d){onSearch(request,d);}).catch(function(){});}).catch(function(){});}
 }catch(e){}
 return run;
};
function ready(fn){if(document.body)fn();else document.addEventListener('DOMContentLoaded',fn);}
ready(function(){try{build();showLauncher(!isOpen());}catch(e){}});
function nativeShown(){
 return [].slice.call(document.querySelectorAll('.products .product-item:not(.semantix-product-card)')).slice(0,24).map(function(it){
  var link=it.querySelector('a.product_link[href]'),name=it.querySelector('.name'),author=it.querySelector('.author'),oos=it.querySelector('.product_stampa_outofstock');
  return {id:((link&&link.getAttribute('href'))||'').split('/').pop().split('?')[0],title:name?name.textContent.trim():'',author:author?author.textContent.trim():'',stockStatus:oos&&oos.offsetParent?'outofstock':'instock'};
 }).filter(function(p){return p.title;});
}
function onResultsPage(){try{
 if(!/^\/catalogsearch\/result/.test(location.pathname))return;
 var q=(new URLSearchParams(location.search).get('q')||'').trim();if(q.length<2||st.asked===q)return;
 onSearch({query:q},{products:nativeShown()});
}catch(e){}}
if(document.readyState==='complete')setTimeout(onResultsPage,600);else window.addEventListener('load',function(){setTimeout(onResultsPage,600);});
document.addEventListener('click',function(e){var t=e.target;if(t&&t.closest&&t.closest('.semantix-product-card,[data-semantix-atc],.product-item a,.sx-cx-card'))markClicked();},true);
}
try{semantixConcierge(S);}catch(e){}
})();
