// Printed or digital: a book sold in both editions asks which one before the card's cart button adds it, as the store's
// own grid does (its quick-view window). Editions are separate products, each with its own form on the product page;
// which ones a book has comes from that page, not from the card (a card can show a digital price the page doesn't sell).
// The pick goes back to the engine's own add as data-semantix-atc-form, so tracking, the toast and the minicart are as
// for any other add. One edition only: the click goes straight through, as before; one of two sold out: the other is added.
function semantixEdition(){
// A sold-out edition keeps its form on the page ("פיתוי משעשע": the printed one is sold out, the digital one on sale); the
// store marks it inside its block with an inline idus-outofstock call whose flag is "true" ("false" when in stock).
var SOLD_OUT=/if \("true" == 'true'\)\s*\{\s*\$\(document\)\.trigger\('idus-outofstock'/;
var FORM=' form[action*="/checkout/cart/add/"]',ED={printed:'.options_book .regular_book'+FORM,digital:'.options_book .digital_book'+FORM},pages={},pass=null;
function page(url){
 if(!pages[url]){pages[url]=fetch(url,{credentials:'same-origin',headers:{Accept:'text/html'}}).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.text();}).then(function(h){
  var d=new DOMParser().parseFromString(h,'text/html'),out={};
  for(var k in ED){var f=d.querySelector(ED[k]);if(!f)continue;var b=f.closest('.regular_book,.digital_book');out.forms=(out.forms||0)+1;
   if(SOLD_OUT.test(b.innerHTML))continue;
   var p=b.querySelector('[data-price-type="finalPrice"]');out[k]={price:p?Number(p.getAttribute('data-price-amount')):0};}
  return out;});pages[url].catch(function(){delete pages[url];});}
 return pages[url];
}
function price(n){return n>0?(Math.round(n*100)/100).toString()+' ₪':'';}
function close(){document.querySelectorAll('.semantix-edition').forEach(function(n){n.remove();});}
function go(btn,sel){if(sel)btn.setAttribute('data-semantix-atc-form',sel);else btn.removeAttribute('data-semantix-atc-form');pass=btn;btn.click();pass=null;}
function choose(btn,card,eds){
 close();
 var box=document.createElement('div');box.className='semantix-edition';box.setAttribute('role','dialog');box.setAttribute('aria-label','בחירת גרסה');box.dir='rtl';
 var t=document.createElement('div');t.className='semantix-edition-title';t.textContent='איזו גרסה להוסיף לסל?';box.appendChild(t);
 [['printed','מודפס'],['digital','דיגיטלי']].forEach(function(e){
  var b=document.createElement('button');b.type='button';b.className='semantix-edition-pick';b.setAttribute('data-edition',e[0]);
  var n=document.createElement('span');n.textContent=e[1];var p=document.createElement('span');p.className='semantix-edition-price';p.textContent=price(eds[e[0]].price);
  b.append(n,p);b.addEventListener('click',function(ev){ev.preventDefault();ev.stopPropagation();close();go(btn,ED[e[0]]);});box.appendChild(b);});
 var x=document.createElement('button');x.type='button';x.className='semantix-edition-close action-close';x.setAttribute('aria-label','סגור');x.textContent='×';
 x.addEventListener('click',function(ev){ev.preventDefault();ev.stopPropagation();close();});box.appendChild(x);
 box.addEventListener('click',function(ev){ev.stopPropagation();});
 (card.querySelector('.image-wrapper')||card).appendChild(box);
 box.querySelector('button').focus({preventScroll:true});
}
function target(e){var btn=e.target&&e.target.closest&&e.target.closest('[data-semantix-atc]'),card=btn&&btn.closest("[data-semantix-ai='1']");return card&&btn.getAttribute('data-semantix-atc-oos')!=='true'?{btn:btn,card:card,url:btn.getAttribute('data-semantix-atc-url')}:null;}
// Before the engine's capture listener on document: window capture runs first.
window.addEventListener('click',function(e){
 if(e.target&&e.target.closest&&!e.target.closest('.semantix-edition'))close();
 var h=target(e);if(!h||!h.url||h.btn===pass||h.btn.getAttribute('aria-busy')==='true')return;
 e.preventDefault();e.stopImmediatePropagation();
 h.btn.classList.add('semantix-edition-wait');
 page(h.url).then(function(eds){h.btn.classList.remove('semantix-edition-wait');if(eds.printed&&eds.digital)choose(h.btn,h.card,eds);
  // One edition on sale where the page has two: that one's form, not the page's main form (often the sold-out one).
  else if(eds.forms>1&&(eds.printed||eds.digital))go(h.btn,ED[eds.printed?'printed':'digital']);else go(h.btn,'');},
  function(){h.btn.classList.remove('semantix-edition-wait');go(h.btn,'');});
},true);
// The shopper heads for the button: read the page now, so the choice is there on the click.
document.addEventListener('pointerover',function(e){var h=e.target&&e.target.closest&&e.target.closest('.drawer')&&target({target:e.target.closest('.drawer').querySelector('[data-semantix-atc]')});if(h&&h.url)page(h.url).catch(function(){});},{passive:true});
document.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
}
