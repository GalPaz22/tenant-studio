// Haturki: filters menu in the site's own (empty) right-hand column on /search-results.
// Reads the products from the engine's search responses (categories, price, stock) and hides the cards that do not match.
// Built into dist/semantix-haturki.js by build-bundle.mjs; runs before the engine so it sees the first response.
(function(){
if(window.__sx_filters)return;window.__sx_filters=true;
if(!/\/search-results/.test(location.pathname))return;
var products={},order=[],F={cats:{},stock:false,sale:false,min:null,max:null},root=null,timer=0;
function pid(x){return String(x||'').split(':').pop();}
function take(d){
 var list=d&&d.products;if(!Array.isArray(list))return;
 list.forEach(function(p){if(!p||!p.id)return;var k=pid(p.id);if(!products[k])order.push(k);products[k]=p;});
 schedule();
}
var of=window.fetch;
if(of)window.fetch=function(u){
 var url=String(u&&u.url||u),p=of.apply(this,arguments);
 if(/\/(fast-search|search)(\/|\?|$)/.test(url.split('?')[0]+'/')&&!/autocomplete|zero-search/.test(url))p.then(function(r){try{r.clone().json().then(take,function(){});}catch(e){}},function(){});
 return p;
};

// The engine answers a repeated query from its own session cache (no request at all): read the products from there too.
function fromCache(){
 if(order.length)return;
 try{var c=JSON.parse(sessionStorage.getItem('semantix_search_cache_v1')||'null'),q=new URLSearchParams(location.search).get('q')||'';
  var e=c&&(c[q]||c[q.trim()]);if(e&&Array.isArray(e.products)&&e.products.length)take({products:e.products});}catch(x){}
}
function schedule(){clearTimeout(timer);timer=setTimeout(render,120);}

// The "nothing found" page has no results layout: build the store's own (filters column + results column) around the grid
// the engine creates there, so the results open in the same grid as a normal search. The store's "no results" block and its
// recommended products are hidden while Semantix has results.
var NATIVE_GRID='grid grid-cols-2 max-[336px]:grid-cols-1 justify-items-center min-[600px]:grid-cols-3 min-[888px]:grid-cols-4 min-[888px]:justify-items-stretch min-[1024px]:grid-cols-3 min-[1024px]:justify-items-center min-[1301px]:grid-cols-4 min-[1301px]:justify-items-stretch min-[1700px]:[grid-template-columns:repeat(auto-fit,minmax(284px,1fr))] min-[1700px]:justify-items-center gap-6';
function nativeNone(){var m=document.querySelector('main');return m&&m.querySelector(':scope > div.flex.flex-col.py-20');}
function hideNative(on){
 var m=document.querySelector('main');if(!m)return;
 var nr=nativeNone();if(nr)nr.style.display=on?'none':'';
 [].forEach.call(m.children,function(c){if((c.className+'').indexOf('group/tabs')>-1)c.style.display=on?'none':'';});
}
// Builds the store's results layout (filters column + results column) on the "nothing found" page. While the engine is still
// searching, the grid holds placeholder cards; the engine's own loader is hidden by the stylesheet below.
function buildLayout(){
 var main=document.querySelector('main');if(!main)return null;
 var wrap=main.querySelector('[data-sx-layout]');if(wrap)return wrap;
 wrap=document.createElement('div');wrap.setAttribute('data-sx-layout','1');wrap.className='w-full lg:px-10';
 var sk='';for(var i=0;i<8;i++)sk+='<div class="sxf-skel"><i></i><b></b><b></b></div>';
 wrap.innerHTML='<div class="flex flex-row gap-8"><aside class="hidden lg:block w-77.5 shrink-0 border-s border-zinc-300 ps-6" style="position:sticky;top:120px;align-self:flex-start"></aside>'
  +'<div class="flex-1 min-w-0 flex flex-col pt-4 lg:pt-0"><div class="pb-2 mb-2 lg:pb-3 lg:mb-4"><span class="text-sm text-forground" data-sx-count></span></div>'
  +'<div class="flex flex-col border-t border-zinc-200 pt-8 lg:pr-10 lg:border-r gap-8 scroll-mt-56" data-sx-grid-slot><div class="'+NATIVE_GRID+'" data-sx-skel>'+sk+'</div></div></div></div>';
 var anchor=nativeNone()||main.lastElementChild;
 anchor&&anchor.parentNode===main?main.insertBefore(wrap,anchor):main.appendChild(wrap);
 hideNative(true);
 return wrap;
}
function zeroLayout(){
 var g=document.querySelector('main .semantix-zero-grid');
 // Searching (engine loader present, no grid yet): placeholders inside the results layout.
 if(!g){if(document.querySelector('[data-semantix-loader="1"]')&&nativeNone())buildLayout();return;}
 if(g.closest('[data-sx-layout]'))return;
 var wrap=buildLayout();if(!wrap)return;
 var slot=wrap.querySelector('[data-sx-grid-slot]'),sk=slot.querySelector('[data-sx-skel]');
 if(sk)sk.remove();slot.appendChild(g);
}
// The search ended with nothing: take the layout away and give the store's own "no results" page back.
function zeroGiveUp(){
 var w=document.querySelector('[data-sx-layout]');
 if(!w||document.querySelector('main .semantix-zero-grid')||document.querySelector('[data-semantix-loader="1"]'))return;
 w.remove();hideNative(false);
}
function updateCount(){var s=document.querySelector('[data-sx-count]');if(s)s.textContent='סך הכל מוצרים: '+(order.length||document.querySelectorAll('article[data-semantix-pid]').length);}

// Wide screens: the menu sits in the store's right-hand column. Narrow screens (the store hides that column below 1024px):
// a "סינון" button above the results opens the same menu as a drawer that slides in from the right.
var drawerOpen=false;
function wide(){return window.matchMedia('(min-width:1024px)').matches;}
function setOpen(v){drawerOpen=v;if(root)root.classList.toggle('sxf-open',v);var b=document.getElementById('sxf-backdrop');if(b)b.classList.toggle('sxf-open',v);}
function place(){
 var a=aside();if(!root||!a)return;
 if(wide()){
  if(root.parentNode!==a)a.appendChild(root);
  root.classList.remove('sxf-drawer','sxf-open');
  var t=document.getElementById('sxf-toggle');if(t)t.remove();var bd=document.getElementById('sxf-backdrop');if(bd)bd.remove();
  return;
 }
 if(root.parentNode!==document.body)document.body.appendChild(root);
 root.classList.add('sxf-drawer');root.classList.toggle('sxf-open',drawerOpen);
 if(!document.getElementById('sxf-backdrop')){var d=document.createElement('div');d.id='sxf-backdrop';d.addEventListener('click',function(){setOpen(false);});document.body.appendChild(d);}
 var g=document.querySelector('article[data-semantix-pid]');g=g&&g.parentElement;
 if(g&&g.parentNode&&!document.getElementById('sxf-toggle')){
  var b=document.createElement('button');b.id='sxf-toggle';b.type='button';b.textContent='סינון';
  b.addEventListener('click',function(){setOpen(true);});g.parentNode.insertBefore(b,g);
 }
}
window.addEventListener('resize',function(){if(root)place();});
function aside(){return document.querySelector('main aside');}
function num(v){return typeof v==='number'?v:parseFloat(v)||0;}
function matches(p,skip){
 if(skip!=='cats'){var on=Object.keys(F.cats).filter(function(c){return F.cats[c];});
  if(on.length&&!on.some(function(c){return(p.categories||[]).indexOf(c)>-1;}))return false;}
 if(F.stock&&p.stockStatus&&p.stockStatus!=='instock')return false;
 if(F.sale&&!p.onSale)return false;
 var pr=num(p.price);
 if(F.min!=null&&pr<F.min)return false;
 if(F.max!=null&&pr>F.max)return false;
 return true;
}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function render(){
 zeroLayout();updateCount();
 var a=aside();if(!a||!order.length)return;
 if(!root||!root.isConnected){root=document.createElement('div');root.id='sx-filters';root.setAttribute('dir','rtl');a.appendChild(root);
  root.addEventListener('change',onChange);root.addEventListener('click',onClick);}
 place();
 var counts={},prices=order.map(function(k){return num(products[k].price);}).filter(Boolean);
 order.forEach(function(k){var p=products[k];if(!matches(p,'cats'))return;(p.categories||[]).forEach(function(c){counts[c]=(counts[c]||0)+1;});});
 var cats=Object.keys(counts).sort(function(x,y){return counts[y]-counts[x]||x.localeCompare(y,'he');});
 Object.keys(F.cats).forEach(function(c){if(F.cats[c]&&cats.indexOf(c)<0)cats.push(c);});
 var lo=Math.floor(Math.min.apply(null,prices)),hi=Math.ceil(Math.max.apply(null,prices));
 var focus=document.activeElement&&document.activeElement.id,sel=document.activeElement&&document.activeElement.selectionStart;
 var h='<div class="sxf-head"><span>סינון</span><button type="button" data-sxf="close" class="sxf-x">✕</button>'+(active()?'<button type="button" data-sxf="clear">נקה הכל</button>':'')+'</div>';
 if(cats.length>1||Object.keys(F.cats).some(function(c){return F.cats[c];})){
  h+='<div class="sxf-group"><div class="sxf-title">קטגוריה</div>';
  cats.slice(0,14).forEach(function(c){h+='<label class="sxf-row"><input type="checkbox" data-cat="'+esc(c)+'"'+(F.cats[c]?' checked':'')+'><span>'+esc(c)+'</span><em>'+(counts[c]||0)+'</em></label>';});
  h+='</div>';}
 if(isFinite(lo)&&hi>lo){
  h+='<div class="sxf-group"><div class="sxf-title">מחיר</div><div class="sxf-price"><input id="sxf-min" type="number" inputmode="numeric" min="0" placeholder="'+lo+'" value="'+(F.min==null?'':F.min)+'"><span>–</span><input id="sxf-max" type="number" inputmode="numeric" min="0" placeholder="'+hi+'" value="'+(F.max==null?'':F.max)+'"><span class="sxf-cur">₪</span></div></div>';}
 h+='<div class="sxf-group"><div class="sxf-title">זמינות</div>'
  +'<label class="sxf-row"><input type="checkbox" data-flag="stock"'+(F.stock?' checked':'')+'><span>במלאי בלבד</span></label>'
  +'<label class="sxf-row"><input type="checkbox" data-flag="sale"'+(F.sale?' checked':'')+'><span>במבצע</span></label></div>';
 root.innerHTML=h;
 if(focus){var el=document.getElementById(focus);if(el){el.focus();try{el.setSelectionRange(sel,sel);}catch(e){}}}
 apply();
}
function active(){return F.stock||F.sale||F.min!=null||F.max!=null||Object.keys(F.cats).some(function(c){return F.cats[c];});}
function apply(){
 if(root&&root.isConnected&&!wide()&&!document.getElementById('sxf-toggle'))place();
 var shown=0;
 document.querySelectorAll('article[data-semantix-pid]').forEach(function(el){
  var p=products[pid(el.getAttribute('data-semantix-pid'))],ok=!p||matches(p);
  el.style.display=ok?'':'none';if(ok)shown++;
 });
 var m=document.getElementById('sxf-empty');
 if(active()&&!shown&&order.length){if(!m){var g=document.querySelector('article[data-semantix-pid]');m=document.createElement('div');m.id='sxf-empty';m.textContent='אין מוצרים שמתאימים לסינון';if(g&&g.parentNode)g.parentNode.insertBefore(m,g.parentNode.firstChild);}}
 else if(m)m.remove();
}
function onChange(e){
 var t=e.target;
 if(t.dataset.cat!=null)F.cats[t.dataset.cat]=t.checked;
 else if(t.dataset.flag)F[t.dataset.flag]=t.checked;
 else if(t.id==='sxf-min')F.min=t.value===''?null:Number(t.value);
 else if(t.id==='sxf-max')F.max=t.value===''?null:Number(t.value);
 render();
}
function onClick(e){if(e.target.closest('[data-sxf=close]')){setOpen(false);return;}var b=e.target.closest('[data-sxf=clear]');if(b){F={cats:{},stock:false,sale:false,min:null,max:null};render();}}
// Cards arrive (and load-more adds more) after our render: re-apply the filter and make sure the menu is in place.
new MutationObserver(function(){zeroLayout();setTimeout(zeroGiveUp,700);if(!order.length&&document.querySelector('article[data-semantix-pid]'))fromCache();if(order.length){if(!root||!root.isConnected)schedule();else apply();}}).observe(document.documentElement,{childList:true,subtree:true});
var st=document.createElement('style');st.id='sx-filters-css';
st.textContent='#sx-filters{font-size:14px;color:#1a1a1a;padding-block:4px;position:sticky;top:120px}'
+'#sx-filters .sxf-head{display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:16px;padding-bottom:12px;border-bottom:1px solid #d4d4d8}'
+'#sx-filters .sxf-head button{font-weight:400;font-size:13px;text-decoration:underline;color:#e0405a;background:none;border:0;cursor:pointer}'
+'#sx-filters .sxf-group{padding:14px 0;border-bottom:1px solid #e4e4e7}'
+'#sx-filters .sxf-title{font-weight:600;margin-bottom:8px}'
+'#sx-filters .sxf-row{display:flex;align-items:center;gap:8px;padding:4px 0;cursor:pointer}'
+'#sx-filters .sxf-row input{accent-color:#e0405a;width:16px;height:16px;margin:0}'
+'#sx-filters .sxf-row em{margin-inline-start:auto;font-style:normal;color:#8a8a8a;font-size:12px}'
+'#sx-filters .sxf-price{display:flex;align-items:center;gap:6px}'
+'#sx-filters .sxf-price input{width:72px;border:1px solid #d4d4d8;border-radius:8px;padding:6px 8px;font:inherit;text-align:center}'
+'#sx-filters .sxf-x{display:none;font-size:18px;text-decoration:none;color:#1a1a1a;margin-inline-start:auto;padding:0 4px}'
+'#sx-filters.sxf-drawer{position:fixed;top:0;right:0;left:auto;height:100vh;width:min(320px,86vw);background:#fff;z-index:2147483000;overflow:auto;padding:16px 20px;box-shadow:-8px 0 24px rgba(0,0,0,.18);transform:translateX(105%);transition:transform .25s ease;box-sizing:border-box}'
+'#sx-filters.sxf-drawer.sxf-open{transform:none}'
+'#sx-filters.sxf-drawer .sxf-x{display:inline-block}'
+'#sx-filters.sxf-drawer .sxf-head button[data-sxf=clear]{margin-inline-start:12px}'
+'#sxf-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:2147482999;display:none}#sxf-backdrop.sxf-open{display:block}'
+'#sxf-toggle{align-self:flex-start;margin:0 0 4px;padding:8px 18px;border:1px solid #d4d4d8;border-radius:999px;background:#fff;font:inherit;font-size:14px;cursor:pointer}'
+'.semantix-branded-loader{display:none!important}'
+'.sxf-skel{width:clamp(170px,15.625vw,300px);min-height:clamp(330px,28.125vw,540px);border-radius:15px;background:#f3f3f3;display:flex;flex-direction:column;align-items:center;padding:16px 10px;gap:12px;animation:sxfp 1.2s ease-in-out infinite}'
+'.sxf-skel i{display:block;width:70%;height:62%;border-radius:10px;background:#e6e6e6}.sxf-skel b{display:block;height:12px;width:60%;border-radius:6px;background:#e6e6e6}'
+'@keyframes sxfp{0%,100%{opacity:1}50%{opacity:.55}}'
+'#sxf-empty{grid-column:1/-1;text-align:center;padding:40px 0;color:#6b6b6b}';
(document.head||document.documentElement).appendChild(st);
})();
