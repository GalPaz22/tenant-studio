window.SemantixSettings={apiBase:"https://api.semantix-ai.com",apiKey:"",engineSrc:(document.currentScript&&document.currentScript.src||'').replace(/semantix-config\.js(\?.*)?$/,'semantix-engine.js?v=7fe90459d35e'),version:"7fe90459d35e",endpoints:{"siteConfig":"/site-config","search":"/search","fastSearch":"/fast-search","productClick":"/product-click","searchToCart":"/search-to-cart","zeroSearch":"/zero-search","autocomplete":"/autocomplete"},
siteConfig:{"platform":"woocommerce","queryParams":["s","q"],"selectors":{"resultsGrid":["ul.products"],"productCard":["li.product"],"noResults":[".woocommerce-no-products-found",".woocommerce-info",".no-results"],"searchInput":"input[name=\"s\"]"},"features":{"fullReplace":true,"zeroReplace":true,"autocomplete":true},"replace":{"scope":"main","root":"main","searchPath":"^/","shell":[{"tag":"div","cls":["woocommerce"]},{"tag":"ul","cls":["products","columns-4"]}],"loader":{"type":"bar"}},"nativeCard":{"useCustomTemplate":true,"cardTemplate":"\u003cli class=\"product\">\u003ca class=\"woocommerce-LoopProduct-link woocommerce-loop-product__link\" href=\"{{url}}\">\u003cimg src=\"{{image}}\" alt=\"{{name}}\">\u003ch2 class=\"woocommerce-loop-product__title\">{{name}}\u003c/h2>\u003cspan class=\"price\">{{price}} ₪\u003c/span>\u003c/a>\u003cbutton type=\"button\" data-semantix-atc=\"1\" data-semantix-atc-url=\"{{url}}\" data-semantix-atc-id=\"{{id}}\" data-semantix-atc-oos=\"{{outOfStock}}\">הוספה לסל\u003c/button>\u003c/li>"},"clickTracking":{"enabled":true},"cartInterceptor":{"enabled":false},"addToCart":{"mode":"engine"}}};
if(window.SemantixWooTracking){window.SemantixSettings.apiBase=window.SemantixWooTracking.apiBase;window.SemantixSettings.apiKey=window.SemantixWooTracking.apiKey;}
if(window.SemantixSettings.apiKey){(function(){var S=window.SemantixSettings,C=S.siteConfig,KEY='semantix_remote_v1',TTL=300000,style=null,started=false;
function merge(over){for(var k in over){var v=over[k],b=C[k];C[k]=(v&&typeof v==='object'&&!Array.isArray(v)&&b&&typeof b==='object'&&!Array.isArray(b))?Object.assign({},b,v):v;}}
function list(v){return (Array.isArray(v)?v:[v]).filter(function(x){return typeof x==='string'&&x.trim();});}
function wanted(){try{var f=C.features||{},r=C.replace||{};if(!f.fullReplace||f.disabled===true||f.shadowMode===true)return null;
if(r.searchPath&&!new RegExp(r.searchPath).test(location.pathname))return null;
var p=new URLSearchParams(location.search),k=(C.queryParams&&C.queryParams.length)?C.queryParams:['q'],hit=false;for(var i=0;i<k.length;i++)if((p.get(k[i])||'').trim())hit=true;if(!hit)return null;
try{var fx=JSON.parse(localStorage.getItem('semantix_fx')||'null');if(fx&&fx.fullReplace===false)return null;}catch(e){}
var g=r.scope==='main'?list(r.root).map(function(s){return s+'>*';}):[];if(!g.length)g=list(C.selectors&&C.selectors.resultsGrid);if(!g.length)return null;
var h=list(r.hide);return g.join(',')+'{visibility:hidden!important}'+(h.length?h.join(',')+'{display:none!important}':'');}catch(e){return null;}}
function hide(){var css=wanted();if(!css){if(style){style.remove();style=null;}return;}if(style)return;
style=document.createElement('style');style.id='semantix-antiflicker';style.textContent=css;document.head.appendChild(style);
var st=style;setTimeout(function(){st.remove();},Number((C.replace||{}).revealTimeoutMs)>0?Number(C.replace.revealTimeoutMs):2500);}
function start(){if(started)return;started=true;C.consent=Object.assign({},C.consent,{enabled:false});hide();var s=document.createElement('script');s.src=S.engineSrc;s.async=false;document.head.appendChild(s);}
function refresh(done){try{fetch(S.apiBase+S.endpoints.siteConfig,{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':S.apiKey}})
.then(function(r){return r.ok?r.json():(r.status===404?{}:null);})
.then(function(cfg){if(cfg&&typeof cfg==='object'&&!Array.isArray(cfg)){try{localStorage.setItem(KEY,JSON.stringify({ts:Date.now(),key:S.apiKey,cfg:cfg}));}catch(e){}if(done)done(cfg);}else if(done)done(null);})
.catch(function(){if(done)done(null);});}catch(e){if(done)done(null);}}
var kept=null;try{kept=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}
if(kept&&kept.key===S.apiKey&&kept.cfg){merge(kept.cfg);start();if(Date.now()-kept.ts>TTL)refresh(null);}
else{hide();var timer=setTimeout(start,2000);refresh(function(cfg){clearTimeout(timer);if(!started&&cfg)merge(cfg);start();});}
})();}
