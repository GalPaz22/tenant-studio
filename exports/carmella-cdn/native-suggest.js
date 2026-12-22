// Carmella's own suggestion list under the header search field (vue-simple-suggest, on every page) asks
// POST /ajax.php?search=<letters> and shows the first 10 of `suggestions`, the shop's own product objects; the same answer
// also becomes the store's search results (setSearchResultProducts). For a visitor in the Semantix group this file answers
// that one request with Semantix's suggestions (GET /autocomplete), each as the shop's own product object, so the list
// looks and works exactly as before (picture, name, "+" to cart, product popup). Anything else, a late or empty answer,
// or a visitor in the store's own group: the shop's request goes out untouched.
// Included in the bundle by build-bundle.mjs (siteConfig.nativeSuggest); runs inside the bundle, where S is in scope.
function nativeSuggest(S){
 var conf=S.siteConfig&&S.siteConfig.nativeSuggest;
 if(!conf||conf.enabled!==true||window.__semantix_native_suggest)return;
 window.__semantix_native_suggest=true;
 var ask=Math.min(Math.max(Number(conf.limit)||16,1),24),waitMs=Number(conf.waitMs)||3000,field=conf.input||'#search';
 var store=(S.siteConfig.replace&&S.siteConfig.replace.store)||{};
 var answers=new Map(),products=new Map();
 function on(){
  var c=window.__SemantixDebug&&window.__SemantixDebug.cfg,f=c&&c.features||{},fresh=(window.SemantixSettings&&window.SemantixSettings.siteConfig&&window.SemantixSettings.siteConfig.features)||{};
  return !!c&&f.disabled!==true&&f.shadowMode!==true&&fresh.disabled!==true&&fresh.shadowMode!==true;
 }
 // The letters are the shopper's: a visible header field holds them right now.
 function typed(q){
  var els=document.querySelectorAll(field);
  for(var i=0;i<els.length;i++)if(els[i].offsetParent&&String(els[i].value||'').trim()===String(q).trim())return true;
  return false;
 }
 function available(x){
  if(store.stockKey&&x[store.stockKey]===false)return false;
  var u=store.unavailable;return !(u&&typeof u.key==='string'&&x[u.key]===u.value);
 }
 // The shop's own object: the theme's product cache (what its pages read), else the shop's ajax by id.
 function product(id){
  id=String(id).split(':').pop();
  if(!products.has(id)){
   var cache=typeof window.cache_url==='string'?window.cache_url:'';
   var byId=function(){return fetch('/ajax.php?getProductById=&id='+encodeURIComponent(id),{method:'POST',credentials:'same-origin'}).then(function(r){return r.ok?r.json():null;});};
   var p=(cache?fetch(cache+'products/'+encodeURIComponent(id)+'.json',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;}):Promise.resolve(null))
    .then(function(x){return x&&String(x.id)===id?x:byId();})
    .then(function(x){return x&&typeof x==='object'&&String(x.id)===id?x:null;})
    .catch(function(){return null;});
   products.set(id,p);p.then(function(v){if(!v)products.delete(id);});
  }
  return products.get(id);
 }
 function answer(q){
  q=String(q).trim();
  if(!answers.has(q)){
   if(answers.size>40)answers.clear();
   var h={'Content-Type':'application/json'};if(S.apiKey)h['X-API-Key']=S.apiKey;
   var p=fetch(S.apiBase+(S.endpoints&&S.endpoints.autocomplete||'/autocomplete')+'?query='+encodeURIComponent(q)+'&limit='+ask,{headers:h})
    .then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();})
    .then(function(d){
     var rows=Array.isArray(d)?d:[].concat(d&&d.suggestions||[],d&&d.products||[]),seen={},ids=[];
     rows.forEach(function(r){if(r&&r.id!=null&&!seen[r.id]){seen[r.id]=1;ids.push(r.id);}});
     return Promise.all(ids.map(product));
    })
    .then(function(list){
     var items=list.filter(function(x){return x&&available(x);});
     // Products found, none of them on the shop's shelves: an empty list. The shop's own answer to such a word is a
     // loose spelling match (cucumbers for "פותחן").
     return items.length||list.length?{suggestions:items,total:items.length,phrase:q,engine:'semantix'}:null;
    });
   answers.set(q,p);p.then(function(v){if(!v)answers.delete(q);},function(){answers.delete(q);});
  }
  return answers.get(q);
 }
 // The shop waits a second after the last letter before it asks; the answer is fetched while it waits.
 var timer=0;
 document.addEventListener('input',function(e){
  var t=e.target;try{if(!(t instanceof HTMLInputElement)||!t.matches(field))return;}catch(x){return;}
  clearTimeout(timer);var q=String(t.value||'').trim();
  if(q.length<2||!on())return;
  timer=setTimeout(function(){answer(q).catch(function(){});},200);
 },true);

 function respond(xhr,body){
  var text=JSON.stringify(body);
  function def(k,v){try{Object.defineProperty(xhr,k,{configurable:true,get:function(){return v;}});}catch(e){}}
  def('readyState',4);def('status',200);def('statusText','OK');def('responseText',text);
  def('response',xhr.responseType==='json'?body:text);def('responseURL',xhr.__sxUrl||'');
  xhr.getAllResponseHeaders=function(){return 'content-type: application/json\r\n';};
  xhr.getResponseHeader=function(n){return /^content-type$/i.test(n)?'application/json':null;};
  ['readystatechange','load','loadend'].forEach(function(t){try{xhr.dispatchEvent(new ProgressEvent(t));}catch(e){}});
 }
 var X=XMLHttpRequest.prototype,open=X.open,send=X.send,abort=X.abort;
 X.open=function(method,url){
  this.__sxQ=null;
  try{var u=new URL(url,location.href);
   if(u.origin===location.origin&&/\/ajax\.php$/.test(u.pathname)&&u.searchParams.has('search')&&String(method).toUpperCase()==='POST'){this.__sxQ=u.searchParams.get('search');this.__sxUrl=u.href;}
  }catch(e){}
  return open.apply(this,arguments);
 };
 X.abort=function(){this.__sxAborted=true;return abort.apply(this,arguments);};
 X.send=function(){
  var xhr=this,args=arguments,q=xhr.__sxQ;
  if(q==null||String(q).trim().length<2||!on()||!typed(q))return send.apply(xhr,args);
  var done=false;
  function native(){if(done)return;done=true;if(!xhr.__sxAborted)send.apply(xhr,args);}
  var late=setTimeout(native,waitMs);
  answer(q).then(function(body){
   clearTimeout(late);if(done)return;
   if(!body)return native();
   done=true;if(!xhr.__sxAborted)respond(xhr,body);
   follow(body.phrase);
  },function(){clearTimeout(late);native();});
 };
 // On the results page the shop hides this list (body.search-results … .suggestions) and the typed answer becomes the
 // grid instead. The engine keeps the grid on the address's words, so the address follows the letters through the
 // shop's own router; the engine then shows the full Semantix results for them, as for a search sent with Enter.
 // The router's own guard asks the same question again before the address changes; following once per phrase keeps
 // that answer from starting the navigation over and over.
 var router=null,following='';
 function appRouter(){
  if(router)return router;
  for(var n=document.body&&document.body.querySelectorAll('*'),i=0;n&&i<n.length;i++){var v=n[i].__vue__;if(v&&v.$router&&typeof v.$router.replace==='function')return (router=v.$router);}
  return null;
 }
 function follow(q){
  try{
   q=String(q).trim();
   var p=new URLSearchParams(location.search),key=(S.siteConfig.queryParams||['s'])[0];
   if(!p.get(key)||p.get(key).trim()===q){following='';return;}
   if(following===q)return;
   var r=appRouter();if(!r)return;
   following=q;
   var query={};p.forEach(function(v,k){query[k]=v;});query[key]=q;
   setTimeout(function(){
    try{var done=r.replace({path:location.pathname,query:query});if(done&&typeof done.then==='function')done.then(function(){following='';},function(){following='';});else setTimeout(function(){following='';},3000);}catch(e){following='';}
   },0);
  }catch(e){}
 }
}
