// Mano Vino "מבצעים בשבילך": a sale popup built from the store's own bundle deals ("שניים ב-109.9", "שלושה ב-129.9"),
// served by the promotion engine (POST /promotions/discover, POST /pe/signal). Built into dist/semantix-manovino-foryou.js
// by build-bundle.mjs. The store's deals are bundles, not price cuts, so the saving is worked out here: n bottles at the
// shelf price minus the deal's total.
function semantixManoVinoForYou(S){
var STATE='semantix_mvfy_state',LOGO='https://media.getmood.io/warehouse/dynamic/311683.svg';
var NUMS={'שניים':2,'שתיים':2,'שלושה':3,'שלוש':3,'ארבעה':4,'ארבע':4,'חמישה':5,'חמש':5,'שישה':6,'שש':6};
var T={compose:'הרכיבו לי זוג או שלישייה',composeTitle:'הסומלייה של מנו וינו',composeSub:'ספרו מה אתם מחפשים ואבנה לכם מארז במבצע',modeDeals:'כל המבצעים',modeCompose:'הרכבה אישית',ph:'למשל: שני אדומים לחורף ורוזה אחד מפרובנס',eyebrow:'מבצע בשבילך',eyebrowGeneral:'מבצע במנו וינו',cta:'לכל המבצעים',tab:'מבצעים',title:'המבצעים של מנו וינו',subPersonal:'נבחרו לפי מה שחיפשת וצפית באתר',subGeneral:'הבקבוקים שנמצאים עכשיו במבצע',all:'הכל',forYou:'בשבילך',save:'חוסכים',perBottle:'לבקבוק'};
var st={products:[],deals:[],index:{},personal:false,cat:'',root:null,last:null,busy:false};
var el=function(t,c,h){var n=document.createElement(t);if(c)n.className=c;if(h!==undefined)n.innerHTML=h;return n;};
var esc=function(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
function store(k,v){try{if(v===undefined)return sessionStorage.getItem(k);if(v===null)sessionStorage.removeItem(k);else sessionStorage.setItem(k,v);}catch(e){}return null;}
function money(n){var v=Math.round(Number(n)*100)/100;if(!isFinite(v))return '';var s=v.toFixed(2).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1');return '₪'+s;}
var first=function(v){return [].concat(v||[]).filter(Boolean)[0]||'';};
function visitor(){try{var v=JSON.parse(localStorage.getItem('manovino_visitor_id')||'null');if(v)return v;v='vis_'+Date.now()+'_'+Math.random().toString(36).slice(2);localStorage.setItem('manovino_visitor_id',JSON.stringify(v));return v;}catch(e){return 'vis_'+Math.random().toString(36).slice(2);}}
function push(name,data){try{window.dataLayer=window.dataLayer||[];window.dataLayer.push({event:'semantix_'+name,semantix:data||{}});}catch(e){}}
function post(path,body,base){return fetch((base||S.apiBase)+path,{method:'POST',headers:{'Content-Type':'application/json','x-api-key':S.apiKey},body:JSON.stringify(body),keepalive:true});}
function signal(type,p){if(!p)return;try{post('/pe/signal',{session_id:visitor(),event_type:type,product_id:String(p.id||''),product_name:p.name||'',category:p.category||[],softCategory:p.softCategory||[],client_ts:new Date().toISOString()}).catch(function(){});}catch(e){}}

// "הדילים מהשולחן | 2 ב149.9", "נובמבר סייל | 4-269" or "שניים ב- 109.9" → {key,n,total}; the campaign label before "|" is dropped,
// and promotions the store left unnamed, or that are not a bundle, are skipped.
function parseDeal(pr){
 var name=String((pr&&pr.name)||'').split('|').pop().replace(/\s+/g,' ').trim(),m=name.match(/^(\S+?) ?(?:ב ?-?|-) ?(\d+(?:\.\d+)?)$/);
 if(!m)return null;var n=NUMS[m[1]]||(/^\d+$/.test(m[1])?Number(m[1]):0),total=Number(m[2]);
 return n>1&&n<=6&&total>0?{key:({2:'שניים',3:'שלושה',4:'ארבעה',5:'חמישה',6:'שישה'}[n]||n)+' ב-'+m[2],n:n,total:total}:null;
}
// Every bundle deal a bottle carries: the store lists a bottle's promotions in a different order on every sync, and a bottle can
// sit in two ("2 ב149.9" and "4-269"), so each deal gets its own entry.
function dealsOf(p){var seen={},out=[];(p.promotions||[]).forEach(function(x){var d=parseDeal(x);if(d&&!seen[d.key]){seen[d.key]=1;out.push(d);}});return out;}
function dealOf(p){return dealsOf(p)[0]||null;}
function usable(list){
 var seen={},out=[];
 (list||[]).forEach(function(p){
  if(!p||!p.image||!p.url||!p.name||!(Number(p.price)>0))return;
  if(p.stockStatus&&p.stockStatus!=='instock')return;
  dealsOf(p).forEach(function(d){
   var full=d.n*Number(p.price),save=full-d.total,k=p.id+'|'+d.key;
   if(save<=0||seen[k])return;seen[k]=1;
   var e=Object.assign({},p);e._deal=d;e._save=save;e._pct=Math.round(save/full*100);e._each=d.total/d.n;out.push(e);
  });
 });
 return out;
}
// No profile: the biggest saving first, two per wine type so the card is not four reds in a row.
var isWine=function(p){return /^יין/.test(first(p.category));};
function rankGeneral(list){return list.slice().sort(function(a,b){return (isWine(b)-isWine(a))||b._pct-a._pct||b._save-a._save;});}
// The drawer shows up to PER_DEAL bottles of each deal, the card the best one.
var PER_DEAL=30;
function capPerDeal(list){var n={};return list.filter(function(p){n[p._deal.key]=(n[p._deal.key]||0)+1;return n[p._deal.key]<=PER_DEAL;});}
function load(){
 return fetch(S.apiBase+'/promotions/discover',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':S.apiKey},body:JSON.stringify({session_id:visitor(),limit:800})})
 .then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(function(d){
  var personal=!!d.hasSignals,list=usable(d.products),top={};
  (d.products||[]).forEach(function(p){var dl=dealOf(p);if(dl)st.index[String(p.id)]=dl;});
  if(!personal)list=rankGeneral(list);
  ((d.profileSnapshot||{}).topCategories||[]).slice(0,3).forEach(function(c){top[c.category]=1;});
  list=capPerDeal(list);
  list.forEach(function(p){p._mine=personal&&[].concat(p.category||[],p.softCategory||[]).some(function(c){return top[c];});});
  return {products:list,personal:personal};
 });
}
// Some catalog images 404: the lead card is the first of the top picks whose picture loads, and a broken one in the drawer is dropped.
function leadWithImage(list){
 var top=list.slice(0,8),i=0;
 return new Promise(function(done){(function next(){
  if(i>=top.length)return done(list);var p=top[i++],im=new Image();
  im.onload=function(){list.splice(list.indexOf(p),1);list.unshift(p);done(list);};im.onerror=next;im.src=p.image;
 })();});
}
function groupDeals(list){
 var map={},order=[];
 list.forEach(function(p){var k=p._deal.key;if(!map[k]){map[k]={key:k,n:p._deal.n,total:p._deal.total,items:[]};order.push(k);}map[k].items.push(p);});
 return order.map(function(k){return map[k];}).sort(function(a,b){return b.items.length-a.items.length;});
}
function dealLabel(d){return {2:'שניים',3:'שלושה',4:'ארבעה',5:'חמישה',6:'שישה'}[d.n]+' ב־'+money(d.total);}

function priceHtml(p){return '<span class="mvfy-price"><b>'+esc(money(p._each).replace('₪',''))+'</b><small>₪</small></span><span class="mvfy-each">'+T.perBottle+' · במחיר מדף <del>'+esc(money(p.price))+'</del></span>';}
function pic(p,extra){return '<span class="mvfy-pic"><img src="'+esc(p.image)+'" alt="'+esc(p.name)+'" loading="lazy">'+(extra||'')+'</span>';}

function build(){
 var r=el('div','mvfy-root');r.setAttribute('dir','rtl');st.root=r;
 var card=el('aside','mvfy-card');card.setAttribute('aria-label',T.eyebrow);
 card.innerHTML='<button type="button" class="mvfy-x" aria-label="סגירה"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'+
  '<a class="mvfy-main" href="#"><span class="mvfy-media"><img alt=""></span><span class="mvfy-info"><span class="mvfy-eyebrow"></span><span class="mvfy-deal"></span><span class="mvfy-name"></span><span class="mvfy-prices"></span></span></a>'+
  '<div class="mvfy-actions"><button type="button" class="mvfy-cta mvfy-cta-compose"><span>'+T.compose+'</span><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><button type="button" class="mvfy-cta mvfy-cta-all"><span>'+T.cta+'</span></button></div>';
 var tab=el('button','mvfy-tab','<span class="mvfy-tab-dot"></span><span>'+T.tab+'</span>');tab.type='button';tab.setAttribute('aria-label',T.eyebrow);
 var ov=el('div','mvfy-overlay');
 ov.innerHTML='<aside class="mvfy-drawer" role="dialog" aria-modal="true" aria-label="'+T.title+'"><header class="mvfy-head"><div class="mvfy-brand"><img src="'+LOGO+'" alt="MANO VINO"><h2>'+T.title+'</h2><p class="mvfy-sub"></p></div><button type="button" class="mvfy-x mvfy-x-drawer" aria-label="סגירה"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header><div class="mvfy-modes" role="tablist"><button type="button" class="mvfy-mode" data-m="deals">'+T.modeDeals+'</button><button type="button" class="mvfy-mode" data-m="compose">'+T.modeCompose+'</button></div><div class="mvfy-tabs" role="tablist"></div><div class="mvfy-grid"></div><div class="mvfy-chat"><div class="mvfy-thread"></div><form class="mvfy-form"><input type="text" maxlength="300" autocomplete="off" placeholder="'+T.ph+'" aria-label="'+T.ph+'"><button type="submit" aria-label="שליחה"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button></form></div></aside>';
 r.appendChild(card);r.appendChild(tab);r.appendChild(ov);document.body.appendChild(r);
 var q=function(s){return r.querySelector(s);};
 q('.mvfy-card .mvfy-x').addEventListener('click',minimize);
 q('.mvfy-cta-all').addEventListener('click',function(){openDrawer('deals');});
 q('.mvfy-cta-compose').addEventListener('click',function(){openDrawer('compose');});
 q('.mvfy-main').addEventListener('click',function(){var p=st.products[0];signal('click',p);push('foryou_click',{product_id:p&&p.id,from:'card',personalised:st.personal});});
 tab.addEventListener('click',show);
 ov.addEventListener('click',function(e){if(e.target===ov)closeDrawer();});
 q('.mvfy-x-drawer').addEventListener('click',closeDrawer);
 Array.prototype.forEach.call(r.querySelectorAll('.mvfy-mode'),function(b){b.addEventListener('click',function(){setMode(b.getAttribute('data-m'));});});
 function send(){var i=q('.mvfy-form input'),v=i.value.trim();if(v&&!st.busy){i.value='';ask(v);}}
 q('.mvfy-form').addEventListener('submit',function(e){e.preventDefault();send();});
 // The store's own scripts listen for Enter on the page: take the key here so it sends the request and goes no further.
 ['keydown','keypress','keyup'].forEach(function(type){q('.mvfy-form input').addEventListener(type,function(e){
  e.stopPropagation();if(type==='keydown'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();send();}});});
 document.addEventListener('keydown',function(e){if(e.key==='Escape')closeDrawer();});
}
function fillCard(p){
 var r=st.root,a=r.querySelector('.mvfy-main'),img=r.querySelector('.mvfy-media img');
 a.href=p.url;img.src=p.image;img.alt=p.name;
 r.querySelector('.mvfy-eyebrow').textContent=st.personal?T.eyebrow:T.eyebrowGeneral;
 r.querySelector('.mvfy-deal').textContent=dealLabel(p._deal);
 r.querySelector('.mvfy-name').textContent=p.name.replace(/\s*\|\s*המלצה של מנו/,'');
 r.querySelector('.mvfy-prices').innerHTML=priceHtml(p);
}
function renderTabs(){
 var box=st.root.querySelector('.mvfy-tabs');
 if(st.deals.length<2){box.hidden=true;return;}box.hidden=false;
 var items=[{key:'',label:T.all,count:st.products.length}].concat(st.deals.map(function(d){return {key:d.key,label:dealLabel(d),count:d.items.length};}));
 box.innerHTML=items.map(function(i){return '<button type="button" role="tab" class="mvfy-chip'+(i.key===st.cat?' is-on':'')+'" data-k="'+esc(i.key)+'">'+esc(i.label)+'<i>'+i.count+'</i></button>';}).join('');
 Array.prototype.forEach.call(box.querySelectorAll('.mvfy-chip'),function(b){b.addEventListener('click',function(){st.cat=b.getAttribute('data-k');renderTabs();renderGrid();});});
}
function renderGrid(){
 var r=st.root,grid=r.querySelector('.mvfy-grid');
 r.querySelector('.mvfy-sub').textContent=st.personal?T.subPersonal:T.subGeneral;
 var html='';
 st.deals.forEach(function(d){
  if(st.cat&&d.key!==st.cat)return;
  html+='<h3 class="mvfy-group"><span>'+esc(dealLabel(d))+'</span><em>'+d.items.length+' בקבוקים</em></h3>';
  d.items.forEach(function(p){
   html+='<a class="mvfy-item" href="'+esc(p.url)+'" data-id="'+esc(p.id)+'">'+pic(p,p._mine?'<span class="mvfy-mine">'+T.forYou+'</span>':'')+
    '<span class="mvfy-iname">'+esc(p.name.replace(/\s*\|\s*המלצה של מנו/,''))+'</span><span class="mvfy-prices">'+priceHtml(p)+'</span></a>';
  });
 });
 grid.innerHTML=html;grid.scrollTop=0;
 Array.prototype.forEach.call(grid.querySelectorAll('.mvfy-pic img'),function(im){im.addEventListener('error',function(){var a=im.closest('.mvfy-item');if(a)a.remove();});});
 Array.prototype.forEach.call(grid.querySelectorAll('.mvfy-item'),function(a){a.addEventListener('click',function(){
  var id=a.getAttribute('data-id'),p=st.products.filter(function(x){return String(x.id)===id;})[0];signal('click',p);push('foryou_click',{product_id:id,from:'drawer',personalised:st.personal});});});
}

/* The composer: the shopper says what they want ("שני אדומים לחורף ורוזה אחד מפרובנס"). */
var PROMPTS=['שני אדומים לחורף ורוזה אחד מפרובנס','זוג יינות לארוחת שישי','שלישייה למתנה עד 300 ₪'];
function thread(){return st.root.querySelector('.mvfy-thread');}
function scrollDown(){var t=thread();t.scrollTop=t.scrollHeight;}
function say(cls,text){var d=el('div','mvfy-msg '+cls);d.textContent=text;thread().appendChild(d);scrollDown();return d;}
function startChat(){
 var t=thread();if(t.children.length)return;
 say('mvfy-agent','אני הסומלייה של מנו וינו. אמרו לי מה מתאים לכם, ואבנה זוג או שלישייה מתוך מבצעי החבילות, כך שהסט עולה בדיוק כמו המבצע. אחר כך אפשר לבקש שינוי, למשל ״תחליף את הרוזה״.');
 var c=el('div','mvfy-starters');PROMPTS.forEach(function(p){var b=el('button','mvfy-start');b.type='button';b.textContent=p;b.addEventListener('click',function(){ask(p);});c.appendChild(b);});
 t.appendChild(c);
}
// The server builds the set from inside one deal (POST /concierge/bundle): only bottles that carry the deal can be picked, so
// the set costs the deal's total. This renders it: the bottles, the model's line for each, the price and the saving.
function bundleHtml(d){
 var items=d.products,word={2:'הזוג',3:'השלישייה'}[items.length]||'המארז';
 var rows=items.map(function(p){
  return '<a class="mvfy-brow" href="'+esc(p.url)+'" data-id="'+esc(p.product_id)+'"><span class="mvfy-bpic"><img src="'+esc(p.image)+'" alt="" loading="lazy"></span><span class="mvfy-binfo"><span class="mvfy-bname">'+esc(String(p.name).replace(/\s*\|\s*המלצה של מנו/,''))+'</span>'+(p.why?'<span class="mvfy-bwhy">'+esc(p.why)+'</span>':'')+'<span class="mvfy-bmeta">'+esc(money(p.price))+' במחיר מדף</span></span></a>';}).join('');
 return '<div class="mvfy-bundle"><div class="mvfy-bhead"><span>'+word+' שלך</span><em>'+esc(dealLabel(d.deal))+'</em></div>'+rows+
  '<div class="mvfy-bsum"><span>סה״כ<b>'+esc(money(d.total))+'</b><del>'+esc(money(d.full))+'</del></span>'+'</div></div>';
}
function ask(text){
 if(st.busy)return;st.busy=true;
 var t=thread(),st0=t.querySelector('.mvfy-starters');if(st0)st0.remove();
 say('mvfy-user',text);
 var wait=el('div','mvfy-wait','<i></i><i></i><i></i>');t.appendChild(wait);scrollDown();
 post('/concierge/bundle',{message:text,session_id:visitor(),previous:st.last||undefined},S.chatBase)
 .then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();})
 .then(function(d){
  wait.remove();
  if(d.reply)say('mvfy-agent',d.reply);
  var items=(d.products||[]).filter(function(p){return p&&p.product_id&&p.image&&p.url&&Number(p.price)>0;});
  if(!items.length||!d.deal)return;
  d.products=items;st.last={deal:d.deal.key,ids:items.map(function(p){return p.product_id;})};
  var b=el('div','mvfy-msg mvfy-bwrap',bundleHtml(d));t.appendChild(b);scrollDown();
  Array.prototype.forEach.call(b.querySelectorAll('.mvfy-brow'),function(a){a.addEventListener('click',function(){
   var p=items.filter(function(x){return x.product_id===a.getAttribute('data-id');})[0];signal('click',p&&{id:p.product_id,name:p.name});push('foryou_compose_click',{product_id:p&&p.product_id,deal:d.deal.key});});});
  push('foryou_compose_shown',{deal:d.deal.key,products:items.length,save:d.save});
 }).catch(function(e){try{console.warn('[semantix foryou]',e);}catch(x){}wait.remove();say('mvfy-error','לא הצלחתי לבנות מארז כרגע. נסו שוב בעוד רגע.');})
 .then(function(){st.busy=false;});
 push('foryou_compose_ask',{});
}
function show(){st.root.classList.add('is-card');st.root.classList.remove('is-min');store(STATE,'open');}
function minimize(){st.root.classList.remove('is-card');st.root.classList.add('is-min');store(STATE,'min');push('foryou_minimise',{});}
function setMode(m){
 var r=st.root,c=m==='compose';r.classList.toggle('is-chat',c);
 Array.prototype.forEach.call(r.querySelectorAll('.mvfy-mode'),function(b){b.classList.toggle('is-on',b.getAttribute('data-m')===m);});
 r.querySelector('.mvfy-sub').textContent=c?T.composeSub:(st.personal?T.subPersonal:T.subGeneral);
 r.querySelector('.mvfy-head h2').textContent=c?T.composeTitle:T.title;
 if(c){startChat();var i=r.querySelector('.mvfy-form input');if(i&&innerWidth>767)setTimeout(function(){i.focus();},350);}
}
function openDrawer(mode){
 renderTabs();renderGrid();var r=st.root;setMode(mode==='compose'?'compose':'deals');r.classList.add('is-drawer');r.classList.remove('is-card');r.classList.add('is-min');
 document.documentElement.classList.add('mvfy-lock');push('foryou_open',{products:st.products.length,personalised:st.personal});
 if(mode!=='compose'){var x=r.querySelector('.mvfy-x-drawer');if(x)x.focus();}
}
function closeDrawer(){if(!st.root||!st.root.classList.contains('is-drawer'))return;st.root.classList.remove('is-drawer');document.documentElement.classList.remove('mvfy-lock');}

// The age gate, Flashy's popup and the site's drawers come first.
function openDialog(root){return !!(root&&root.querySelector&&root.querySelector('dialog[open]'));}
function blocked(){
 if(document.visibilityState==='hidden'||openDialog(document))return true;
 var hosts=document.querySelectorAll('flashy-popup');for(var i=0;i<hosts.length;i++)if(openDialog(hosts[i].shadowRoot))return true;
 for(var e=document.elementFromPoint(innerWidth/2,innerHeight/2);e&&e!==document.body&&e!==document.documentElement;e=e.parentElement){
  if(openDialog(e.shadowRoot))return true;
  if(e.closest('.sx-mv-panel,.sx-mv-launcher,.mvfy-root'))return false;
  if(getComputedStyle(e).position==='fixed'&&e.offsetWidth*e.offsetHeight>=innerWidth*innerHeight*.25)return true;
 }
 // On a phone the cookie banner spans the bottom edge, exactly where the card goes: wait for it to be closed.
 if(innerWidth<768)for(var b=document.elementFromPoint(innerWidth/2,innerHeight-10);b&&b!==document.body&&b!==document.documentElement;b=b.parentElement){
  if(b.closest('.mvfy-root,.sx-mv-panel,.sx-mv-launcher'))break;
  if(getComputedStyle(b).position==='fixed')return true;
 }
 return false;
}
function whenFree(fn){var tries=0;(function wait(){if(blocked()&&tries++<240)return setTimeout(wait,500);fn();})();}

function init(){
 if(/cart|checkout|basket|payment|thank/i.test(location.pathname)&&!S.anyPage)return;
 load().then(function(res){
  if(!res.products.length)return;
  return leadWithImage(res.products).then(function(list){
  st.products=list;st.personal=res.personal;st.deals=groupDeals(list);
  build();fillCard(st.products[0]);
  window.SemantixManoVinoForYou={open:openDrawer,close:closeDrawer,ask:function(t){openDrawer('compose');ask(t);}};
  var prev=store(STATE);
  if(prev==='min'){st.root.classList.add('is-min');return;}
  setTimeout(function(){
   if(document.querySelector('.sx-mv-panel.is-open')){st.root.classList.add('is-min');return;}
   whenFree(function(){show();push('foryou_shown',{product_id:st.products[0].id,personalised:st.personal});});
  },prev==='open'?800:S.delay);
  });
 }).catch(function(){});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
}
