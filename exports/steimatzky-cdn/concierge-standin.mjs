// A stand-in for checking the concierge panel: a page shaped like the store's results, the real bundle (dist), and a mocked
// API. The decide answer runs the server's rules on a small made-up catalog; nothing here touches the store, the
// production service or the database. node exports/steimatzky-cdn/concierge-standin.mjs, then http://localhost:4395/?sx_q=...
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const HERE=new URL('./',import.meta.url),PORT=4395;
const {soldOutNamed,worthClassifying,shownBooks}=await import(process.env.CONCIERGE_RULES||'/Users/galpaz/Desktop/dashboard-server-concierge-worktree/tenants/steimatzky/concierge.mjs');
const book=(id,title,author,stockStatus='instock')=>({id:String(id),name:title,title,author,price:78,image:'',url:'/p/'+id,stockStatus});
const BOOKS=[book(1,'הארי פוטר ואבן החכמים','ג׳יי קיי רולינג'),book(2,'הארי פוטר וחדר הסודות','ג׳יי קיי רולינג'),book(3,'קיצור תולדות האנושות','יובל נח הררי'),book(4,'הספר הנדיר','סופר ידוע','outofstock'),book(5,'אליס בארץ הפלאות','לואיס קרול'),book(6,'ספר אחר של אותו סופר','סופר ידוע')];
const seen=[],find=q=>{if(/ריק/.test(q))return [];const w=q.split(/\s+/);const m=BOOKS.filter(b=>b.stockStatus==='instock'&&w.some(x=>(b.title+' '+b.author).includes(x)));return m.length?m:BOOKS.filter(b=>b.stockStatus==='instock').slice(0,4);};
const PAGE=`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>stand-in</title>
<style>body{margin:0;font-family:Arial}header{background:#fff;border-bottom:1px solid #ddd;padding:14px 24px}main{padding:24px}</style>
<script async src="/bundle.js" data-key="standin" data-api="/api"></script></head><body><header><strong>סטימצקי</strong> <form action="/" style="display:inline"><input name="q"></form></header><div id="maincontent" class="page-main"><ul class="products list items product-items"></ul></div></body></html>`;
const send=(res,type,body,code=200)=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'});res.end(body);};
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 const json=v=>send(res,'application/json',JSON.stringify(v));
 const body=()=>new Promise(r=>{let t='';req.on('data',x=>t+=x);req.on('end',()=>{try{r(JSON.parse(t||'{}'))}catch{r({})}});});
 if(u.pathname==='/bundle.js')return send(res,'text/javascript; charset=utf-8',await readFile(new URL('dist/semantix-steimatzky.js',HERE)));
 if(u.pathname==='/api/site-config')return json({abTests:{semantix_takeover:{enabled:true,sticky:false,variants:[{id:'semantix',weight:/native=1/.test(req.headers.cookie||'')?0:100},{id:'native',weight:/native=1/.test(req.headers.cookie||'')?100:0,features:{shadowMode:true}}]}}});
 if(u.pathname==='/api/search'){const b=await body();seen.push({kind:'search',query:b.query});const p=find(String(b.query||''));return json({products:p,matches:p,metadata:{},pagination:{hasMore:false}});}
 if(u.pathname==='/api/autocomplete')return json([]);
 if(u.pathname==='/api/concierge/decide'){
  const b=await body(),shown=shownBooks(b.shown),q=String(b.query||'');seen.push({kind:'decide',query:q,repeats:b.repeats,session:b.session_id,shown:shown.length});
  const sold=soldOutNamed(q,shown,BOOKS.filter(x=>x.stockStatus==='outofstock'));
  const reason=sold.length?'out_of_stock':b.alternatives===true?'alternatives':b.repeats>=3?'repeated':worthClassifying(q,shown)&&/מתנה|ספר ל/.test(q)?'consultative':null;
  return json(reason?{open:true,trigger:{reason,query:q,product_ids:[]}}:{open:false});
 }
 if(u.pathname==='/api/concierge/chat'){
  const b=await body();seen.push({kind:'chat',reason:b.trigger?.reason,message:b.message});
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8'});
  const ev=(n,d)=>res.write(`event: ${n}\ndata: ${JSON.stringify(d)}\n\n`),wait=ms=>new Promise(r=>setTimeout(r,ms));
  ev('meta',{conversation_id:'cnv_standin',reason:b.trigger?.reason});ev('tool_start',{tool:'search_catalog',query:b.message||b.trigger?.query});await wait(500);ev('tool_end',{tool:'search_catalog',count:6});
  ev('tool_start',{tool:'present_products'});await wait(400);ev('tool_end',{tool:'present_products',products:[1,3].map(i=>{const x=BOOKS[i-1];return {product_id:x.id,name:x.title,price:x.price,regular_price:98,in_stock:true,url:x.url,image:'',match_reason:'מתאים לקריאה קלה'};})});
  for(const c of ['שני ספרים ','שיכולים ','להתאים לך: ','**הארי פוטר** למי שאוהב עולמות דמיון, ו**קיצור תולדות האנושות** למי שאוהב עיון.']){ev('text',{text:c});await wait(150);}
  ev('done',{});return res.end();
 }
 // Product pages as the store prints them: book 1 sold printed and digital (two forms with one id), the rest printed only.
 if(/^\/p\/\d+$/.test(u.pathname)){const id=u.pathname.split('/').pop(),form=(pid,layout)=>`<form class="start-product-view" action="/checkout/cart/add/product/${pid}" method="post" id="product_addtocart_form"><input type="hidden" name="product_layout" value="${layout}"><input type="hidden" name="product" value="${pid}"><input name="form_key" type="hidden" value="k"><input name="qty" value="1"><button type="submit" id="product-addtocart-button" class="action primary tocart">הוספה לסל</button></form>`,ed=(cls,pid,price)=>`<div class="${cls}"><div class="content"><span data-price-amount="${price}" data-price-type="finalPrice">${price} ₪</span><div class="addtocart">${form(pid,'digital')}</div></div></div>`;
  return send(res,'text/html; charset=utf-8',`<!doctype html><div class="product-info-main"><div class="options_book">${ed('regular_book',id+'00',68.89)}${id==='1'?ed('digital_book',id+'01',32):''}</div></div>`);}
 if(u.pathname.startsWith('/checkout/cart/add/')){const t=await new Promise(r=>{let x='';req.on('data',c=>x+=c);req.on('end',()=>r(x));});seen.push({kind:'cart_add',path:u.pathname,body:t});return json({});}
 if(u.pathname==='/seen')return json(seen);
 if(u.pathname.startsWith('/api/')){if(req.method==='POST'){const t=await new Promise(r=>{let x='';req.on('data',c=>x+=c);req.on('end',()=>r(x));});seen.push({kind:u.pathname,body:t.slice(0,20000)});}return res.writeHead(204).end();}
 send(res,'text/html; charset=utf-8',PAGE);
}).listen(PORT,'127.0.0.1',()=>console.log('concierge stand-in on http://localhost:'+PORT));
