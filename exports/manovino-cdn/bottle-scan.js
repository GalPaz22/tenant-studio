// Mano Vino bottle scan (pilot): a camera button beside the site's search icon. The shopper photographs a bottle
// (phone camera, or a file on a computer); the photo is shrunk here, sent to POST /manovino/bottle-scan, and the
// answer either opens the bottle's product page (one clear match) or offers up to three bottles to choose from.
// Nothing is drawn unless the browser is in the pilot: ?semantix_scan=1 turns it on (kept in localStorage),
// ?semantix_scan=0 turns it off, or the visitor id is in S.visitors. Phones only (a touch screen that is a phone, not a
// computer or a large tablet). Built into dist/semantix-manovino-scan.js.
function semantixManoVinoScan(S){
var FLAG='semantix_scan',VID='manovino_visitor_id',MAX_SIDE=1280,MAX_BYTES=650*1024;
var CAMERA='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 4.5h6l1.5 2.25H20a1.5 1.5 0 0 1 1.5 1.5v10.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V8.25A1.5 1.5 0 0 1 4 6.75h3.5L9 4.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
var st={sheet:null,input:null,busy:false,scan:null,photo:null};

function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch(e){}return null;}
function visitor(){try{var q=(location.search.match(/[?&]semantix_vid=(vis_[\w-]{4,80})/)||[])[1];if(q){ls(VID,JSON.stringify(q));return q;}var v=JSON.parse(ls(VID)||'null');return typeof v==='string'?v:null;}catch(e){return null;}}
function inPilot(){
 var m=location.search.match(/[?&]semantix_scan=([01])/);
 if(m)ls(FLAG,m[1]==='1'?'1':null);
 if(ls(FLAG)==='1')return true;
 var v=visitor();return !!(v&&(S.visitors||[]).indexOf(v)>=0);
}
function api(path,body){return fetch(S.apiBase+path,{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':S.apiKey},body:JSON.stringify(body),keepalive:path!=='/manovino/bottle-scan'});}
function event(action,id){if(st.scan)api('/manovino/bottle-scan/event',{scan_id:st.scan,action:action,id:id==null?null:String(id)}).catch(function(){});}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function price(p){var n=p.salePrice||p.price;return n?('₪'+(Math.round(n*100)/100).toLocaleString('he-IL')):'';}

/* One button, beside the search icon the shopper can see. The theme prints several (the round .toggle-search in the
   header, and .searchBtn copies that are hidden or off screen at some widths), so the button moves to the visible one. */
var btn=null;
function anchor(){
 var all=document.querySelectorAll('.toggle-search,.searchBtn');
 for(var i=0;i<all.length;i++){var r=all[i].getBoundingClientRect();if(r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth)return all[i];}
 return null;
}
function mount(){
 if(!btn){btn=el('button','sx-scan-btn');btn.type='button';btn.innerHTML=CAMERA;btn.setAttribute('aria-label','צילום בקבוק: מצאו אותו באתר');btn.title='צלמו בקבוק ונמצא אותו באתר';btn.addEventListener('click',pick);}
 var a=anchor();
 if(a){btn.classList.remove('sx-scan-float');btn.innerHTML=CAMERA;if(btn.previousSibling!==a)a.parentNode.insertBefore(btn,a.nextSibling);return;}
 if(!btn.classList.contains('sx-scan-float')){btn.classList.add('sx-scan-float');btn.innerHTML=CAMERA+'<span>צילום בקבוק</span>';document.body.appendChild(btn);}
}
// The file input has to be clicked inside the tap itself, or the phone won't open its camera.
function pick(){
 if(st.busy)return;
 if(!st.input){
  st.input=el('input');st.input.type='file';st.input.accept='image/*';st.input.setAttribute('capture','environment');st.input.hidden=true;
  st.input.addEventListener('change',function(){var f=st.input.files&&st.input.files[0];st.input.value='';if(f)run(f);});
  document.body.appendChild(st.input);
 }
 st.input.click();
}

/* The sheet */
function sheet(){
 if(st.sheet)return st.sheet;
 var wrap=el('div','sx-scan');wrap.setAttribute('role','dialog');wrap.setAttribute('aria-modal','true');wrap.setAttribute('aria-label','זיהוי בקבוק');wrap.dir='rtl';
 wrap.innerHTML='<div class="sx-scan-backdrop"></div><div class="sx-scan-box"><button type="button" class="sx-scan-close" aria-label="סגירה">×</button><div class="sx-scan-head"><img class="sx-scan-photo" alt="הבקבוק שצילמתם"><div><span class="sx-scan-kicker">צילום בקבוק</span><h2 class="sx-scan-title"></h2><p class="sx-scan-status" role="status" aria-live="polite"></p></div></div><div class="sx-scan-body"></div><p class="sx-scan-note">התמונה משמשת רק לזיהוי הבקבוק ולא נשמרת.</p></div>';
 wrap.querySelector('.sx-scan-close').addEventListener('click',close);
 wrap.querySelector('.sx-scan-backdrop').addEventListener('click',close);
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&st.sheet&&st.sheet.classList.contains('sx-open'))close();});
 document.body.appendChild(wrap);st.sheet=wrap;return wrap;
}
function show(title,status){
 var s=sheet();s.querySelector('.sx-scan-title').textContent=title;s.querySelector('.sx-scan-status').textContent=status||'';
 s.querySelector('.sx-scan-body').textContent='';s.classList.add('sx-open');document.documentElement.classList.add('sx-scan-lock');return s.querySelector('.sx-scan-body');
}
function close(){if(!st.sheet)return;if(!st.busy)event('close');st.sheet.classList.remove('sx-open','sx-busy');document.documentElement.classList.remove('sx-scan-lock');}
function actions(body,label){
 var row=el('div','sx-scan-actions'),again=el('button','sx-scan-again','צילום נוסף');again.type='button';
 again.addEventListener('click',function(){event('retry');pick();});row.appendChild(again);
 if(label){var a=el('a','sx-scan-search','לחפש "'+label+'" באתר');a.href='/AISearch/?q='+encodeURIComponent(label);a.addEventListener('click',function(){event('search');});row.appendChild(a);}
 body.appendChild(row);
}
function card(p){
 var a=el('a','sx-scan-card');a.href=p.url;
 var img=el('img');img.src=p.image;img.alt='';img.loading='lazy';a.appendChild(img);
 var t=el('span','sx-scan-card-text');t.appendChild(el('b',null,p.name));if(p.volume)t.appendChild(el('small',null,p.volume));a.appendChild(t);
 a.appendChild(el('strong',null,price(p)));
 a.addEventListener('click',function(){event('open',p.id);});
 return a;
}

/* Photo → small JPEG (the camera's 12 MP is not needed and would be slow on a phone connection). */
function decode(file){
 if(window.createImageBitmap)return createImageBitmap(file,{imageOrientation:'from-image'}).catch(function(){return img(file);});
 return img(file);
}
function img(file){return new Promise(function(ok,no){var u=URL.createObjectURL(file),i=new Image();i.onload=function(){ok(i);setTimeout(function(){URL.revokeObjectURL(u);},0);};i.onerror=function(){URL.revokeObjectURL(u);no(new Error('decode'));};i.src=u;});}
function shrink(src,side,q){
 var w=src.width||src.naturalWidth,h=src.height||src.naturalHeight;if(!w||!h)throw new Error('decode');
 var k=Math.min(1,side/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);
 var g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(src,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q);
}
function bytes(dataUrl){return Math.floor((dataUrl.length-dataUrl.indexOf(',')-1)*3/4);}

function run(file){
 if(st.busy)return;
 if(!/^image\//.test(file.type||'image/')||file.size>25*1024*1024){show('לא הצלחנו לפתוח את התמונה','אפשר לנסות תמונה אחרת.');return;}
 st.busy=true;st.scan=null;
 var body=show('רגע, מזהים את הבקבוק…','משווים לבקבוקים שעל המדף שלנו');st.sheet.classList.add('sx-busy');
 var photoEl=st.sheet.querySelector('.sx-scan-photo');photoEl.removeAttribute('src');
 var started=Date.now();
 decode(file).then(function(src){
  var data=shrink(src,MAX_SIDE,.85);if(bytes(data)>MAX_BYTES)data=shrink(src,1024,.78);if(bytes(data)>MAX_BYTES)data=shrink(src,800,.72);
  if(src.close)try{src.close();}catch(e){}
  photoEl.src=data;
  var slow=setTimeout(function(){if(st.busy)st.sheet.querySelector('.sx-scan-status').textContent='בודקים את פרטי התווית…';},2500);
  var ctl=window.AbortController?new AbortController():null,timer=setTimeout(function(){if(ctl)ctl.abort();},40000);
  return fetch(S.apiBase+'/manovino/bottle-scan',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':S.apiKey},body:JSON.stringify({image:data,visitor_id:visitor(),page:location.pathname+location.search}),signal:ctl&&ctl.signal})
   .then(function(r){return r.json().catch(function(){return {};}).then(function(d){d.status=r.status;return d;});})
   .then(function(d){clearTimeout(slow);clearTimeout(timer);return d;},function(e){clearTimeout(slow);clearTimeout(timer);throw e;});
 }).then(function(d){answer(d,Date.now()-started);},function(e){
  st.busy=false;st.sheet.classList.remove('sx-busy');
  var b=show(e&&e.message==='decode'?'לא הצלחנו לקרוא את התמונה':'הזיהוי לא הצליח הפעם',e&&e.name==='AbortError'?'זה לקח יותר מדי זמן. אפשר לנסות שוב.':'אפשר לצלם שוב, או לחפש את הבקבוק בשם.');
  actions(b,'');
 });
}
// The engine decides: the bottle itself is in the shop → its product page; otherwise "not exactly this, but these are
// similar" with in-stock bottles like it (the ones it might be first, then wines like what the label says).
/* Three answers, as the merchant asked:
   in stock     → "מעולה, יש לנו!" + its card and a button to its page, and one more wine like it;
   sold out     → "כרגע לצערנו חסר" + "עדכנו אותי כשחוזר" (the site's own back-in-stock form on the product page)
                  and in-stock wines like it from the menu;
   not carried  → "לא מצאנו בדיוק את זה, אבל אלה דומים". */
function heading(c,text){c.appendChild(el('p','sx-scan-sub',text));}
function more(c,list){list.forEach(function(p){var k=card(p);k.addEventListener('click',function(){event('similar',p.id);});c.appendChild(k);});}
function cta(c,text,href,onClick){var a=el('a','sx-scan-cta',text);a.href=href;a.addEventListener('click',onClick);c.appendChild(a);return a;}
function answer(d,ms){
 st.busy=false;st.sheet.classList.remove('sx-busy');st.scan=d.scan_id||null;
 if(d.status===429){actions(show('צילמתם הרבה בקבוקים ברצף','אפשר לנסות שוב בעוד כמה דקות, או לחפש בשם.'),'');return;}
 if(d.status!==200){actions(show('הזיהוי לא זמין כרגע','אפשר לנסות שוב בעוד רגע, או לחפש את הבקבוק בשם.'),'');return;}
 if(d.bottleVisible===false){actions(show('לא ראינו בקבוק בתמונה','צלמו בקבוק אחד, עם התווית הקדמית מקרוב ובלי השתקפות.'),'');return;}
 var similar=(d.similar||[]).filter(function(p){return p&&p.url;});
 var f=d.found&&d.found.url?d.found:null;
 if(f&&f.inStock!==false){
  var a=show('מעולה, יש לנו!',f.name);a.appendChild(card(f));
  cta(a,'לדף היין',f.url,function(){event('open',f.id);});
  if(similar.length){heading(a,'ועוד אחד שאולי תאהבו:');more(a,similar.slice(0,1));}
  return;
 }
 if(f){
  var b=show('כרגע לצערנו חסר',f.name);var k=card(f);k.classList.add('sx-scan-soldout');b.appendChild(k);
  // The product page opens the site's own form (OpenInventoryUpdateForm), so the merchant's usual process sends the update.
  cta(b,'עדכנו אותי כשחוזר',f.url.split('#')[0]+'#sx-notify',function(){event('notify',f.id);});
  if(similar.length){heading(b,'בינתיים, אפשרויות דומות מהתפריט:');more(b,similar);}
  actions(b,'');return;
 }
 var c=show('לא מצאנו בדיוק את זה',similar.length?'אבל אלה דומים:':'ולא מצאנו משהו דומה מספיק על המדף.');
 if(d.identified){var seen=el('p','sx-scan-seen');seen.appendChild(el('span',null,'בתמונה: '));seen.appendChild(el('bdi',null,d.identified));c.appendChild(seen);}
 more(c,similar);
 actions(c,similar.length?'':(d.label||''));
}

/* Back from "עדכנו אותי כשחוזר": on the product page, open the site's back-in-stock form once it is ready. */
function notifyOnPage(){
 if(location.hash!=='#sx-notify')return;
 try{history.replaceState(null,'',location.pathname+location.search);}catch(e){}
 var n=0,t=setInterval(function(){
  if(typeof window.OpenInventoryUpdateForm==='function'&&window.jQuery&&document.readyState==='complete'){clearInterval(t);try{window.OpenInventoryUpdateForm();}catch(e){}}
  else if(++n>40)clearInterval(t);
 },250);
}

// A phone: its browser says so, or a touch-only screen no wider than a small tablet.
function phone(){
 try{if(/iPhone|iPod|Android.+Mobile|Mobi/i.test(navigator.userAgent))return true;
  return matchMedia('(hover: none) and (pointer: coarse)').matches&&Math.min(screen.width,screen.height)<=600;}catch(e){return false;}
}
if(!phone()||!inPilot())return;
notifyOnPage();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
// The theme draws the header again on some pages (and the mobile menu late): put the button back when it goes missing.
var tries=0,again=setInterval(function(){mount();if(++tries>10)clearInterval(again);},1000);
var rs;addEventListener('resize',function(){clearTimeout(rs);rs=setTimeout(mount,200);});
}
