// Uses saved public Shipi HTML/CSS, local search replies and the packaged assets.
// No search or measurement is sent to production.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {load} from 'cheerio';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url),fixture=new URL('../exports/shipi-qa/',import.meta.url);
const source=await readFile(new URL('results.html',fixture),'utf8'),zero=await readFile(new URL('zero.html',fixture),'utf8');
const $=load(source),zero$=load(zero);
const products=$('main .products-row > .product-col').slice(0,8).map((_,el)=>({
 id:$(el).find('.btn-add-cart').attr('data-id'),name:$(el).find('.archive-prod-thumb img').attr('alt'),
 price:Number($(el).find('.product-price').text().replace(/[^\d.]/g,'')),url:$(el).find('.archive-prod-thumb').attr('href'),image:$(el).find('img').attr('src'),
})).get();
assert.equal(products.length,8);
$('main .product-col').slice(8).remove();$('script,noscript').remove();zero$('script,noscript').remove();
const themeLinks=$('link[rel="stylesheet"]').map((_,n)=>$(n).attr('href')).get().filter(s=>s.includes('/themes/'));
let styles='';for(let i=0;i<themeLinks.length;i++){
 const css=await readFile(new URL('theme-'+i+'.css',fixture),'utf8');
 styles+='<style>'+css.replace(/url\((['"]?)([^)'"]+)\1\)/g,(full,quote,url)=>'url("'+new URL(url,themeLinks[i]).href+'")')+'</style>';
}
const DIR=process.argv[2]||process.env.SHIPI_DIR||'shipi-no-autocomplete',PORT=Number(process.argv[3]||process.env.PORT)||4394;
// The store's own cards (cards.php): the saved page's real cards by id. ?cards=off|slow on the page; 8 products, the 3rd is left out.
const storeCardHtml={};source.replace(/x/,'');$('main .products-row > .product-col').each((_,el)=>{const id=$(el).find('.btn-add-cart').attr('data-id');if(id)storeCardHtml[id]=$.html(el);});
const cardCalls=[];
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.searchParams.get('wc-ajax')==='semantix_cards'){
  cardCalls.push(u.search);const mode=u.searchParams.get('harness')||'';res.setHeader('Content-Type','application/json');
  if(mode==='off'){res.statusCode=500;return res.end('off');}
  if(mode==='slow')await new Promise(r=>setTimeout(r,5000));
  const ids=(u.searchParams.get('ids')||'').split(',').filter(Boolean),cards={};for(const id of ids)if(id!==products[2].id&&storeCardHtml[id])cards[id]=storeCardHtml[id];
  return res.end(JSON.stringify({cards,order:Object.keys(cards).map(Number),missing:ids.filter(i=>!cards[i]).map(Number)}));
 }
 if(u.pathname==='/cards-calls'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(cardCalls));}
 if(u.pathname.startsWith('/assets/')){
  const file=u.pathname.split('/').at(-1);
  res.setHeader('Content-Type','text/javascript');
  let js=await readFile(new URL('exports/'+DIR+'/semantix-search/assets/'+file,root),'utf8');
  if(file==='semantix-config.js'){js=js.replace(/apiBase:"[^"]*"/,'apiBase:"/api"');const mode=new URL(req.headers.referer||'http://x').searchParams.get('cards');if(mode)js=js.replace('/?wc-ajax=semantix_cards','/?wc-ajax=semantix_cards&harness='+mode);}
  return res.end(js);
 }
 if(u.pathname.startsWith('/api/')){
  let body='';for await(const c of req)body+=c;const data=body?JSON.parse(body):{};
  res.setHeader('Content-Type','application/json');
  if(u.pathname==='/api/search'){await new Promise(r=>setTimeout(r,Number(process.env.DELAY||4000)));return res.end(JSON.stringify({products:data.query==='empty'?[]:[...products].reverse()}));}
  res.statusCode=u.pathname==='/api/site-config'?404:200;return res.end('{}');
 }
 const zeroPage=/zero|empty/.test(u.pathname);
 const main=zeroPage?zero$('main').prop('outerHTML'):$('main').prop('outerHTML');
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.end(`<!doctype html><html dir="rtl" lang="he"><head><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body class="${$('body').attr('class')||''}">${main}<script>window.SemantixWooTracking={apiBase:'/api',apiKey:'local',serverCartTracking:true,nativeClickTracking:true,productIdPrefix:''};</script><script src="/assets/semantix-commerce.js"></script><script src="/assets/semantix-config.js"></script></body></html>`);
}).listen(PORT,'127.0.0.1',()=>console.log('http://127.0.0.1:'+PORT));
