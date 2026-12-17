// Native search for the demo mirror: the site's own search responses (autocomplete JSON/HTML, results pages)
// keep their exact markup, but the product cards inside them become semantix results, in semantix order.
// Each card is harvested from the site itself by searching that product's SKU/key at the same endpoint,
// so price, stock, author and badges are the site's live values. Only the card region is spliced;
// every other byte of the response is left as the origin sent it.
import {parseDocument} from 'htmlparser2';

const PARAMS=['q','s','query','search','term','keyword','keywords','search_query','text'];
const COUNT_WORDS='פריטים|מוצרים|תוצאות|ספרים|results|items|products';
const ASSET=/\.(js|css|png|jpe?g|gif|webp|avif|svg|woff2?|ttf|ico|map|mp4)$/i;

export function searchParam(href){
 const u=new URL(href);if(ASSET.test(u.pathname))return null;
 const searchy=/search|suggest|autocomplete|find/i.test(u.pathname)||u.searchParams.has('s')&&(u.pathname==='/'||u.searchParams.get('post_type')==='product');
 if(!searchy)return null;
 for(const name of PARAMS){const value=u.searchParams.get(name);if(value&&value.trim())return {name,value:value.trim()};}
 return null;
}
const pageOf=u=>{const n=Number(u.searchParams.get('p')||u.searchParams.get('page'));return Number.isInteger(n)&&n>1&&n<500?n:1;};

export function pathKey(href,origin){
 if(typeof href!=='string'||!href||href.length>2000||/^(javascript|mailto|tel|data):/i.test(href))return null;
 try{
  const u=new URL(href.replace(/\\\//g,'/'),origin),o=new URL(origin);
  if(u.hostname.replace(/^www\./,'')!==o.hostname.replace(/^www\./,''))return null;
  let path=decodeURIComponent(u.pathname).replace(/\/+$/,'').toLowerCase();
  const i=path.indexOf('/products/');if(i>0)path=path.slice(i); // Shopify /collections/x/products/y
  return path||null;
 }catch{return null}
}
export function catalogLookup(products,origin){
 // Magento lists one product under several paths (/brands/x, /outlet/x, /x): a path we did not crawl still resolves
 // by its last segment, as long as that segment names exactly one product.
 const map=new Map(),bySlug=new Map(),slug=k=>k.split('/').at(-1);
 for(const p of products){const k=pathKey(p.url,origin);if(!k)continue;if(!map.has(k))map.set(k,p);const s=slug(k);bySlug.set(s,bySlug.has(s)&&bySlug.get(s)!==p?null:p);}
 return href=>{const k=pathKey(href,origin);return k&&(map.get(k)||bySlug.get(slug(k)))||null;};
}
// Keys the site's own search is likely to resolve to exactly this product.
// Search keys for harvesting a product's native card, each tagged with its kind. A slug that is the SKU in another
// case (Magento: /ch10022_050 for CH10022_050) is the same key, so the title still gets its turn.
export function searchKeys(p){
 const tail=s=>String(s||'').split(/[:/]/).filter(Boolean).at(-1)||'';
 let slug='';try{slug=decodeURIComponent(new URL(p.url).pathname.split('/').filter(Boolean).at(-1)||'');}catch{}
 const seen=new Set();
 return [['sku',p.sku],['slug',slug.length>=4?slug:''],['id',tail(p.id).length>=4&&/\d/.test(tail(p.id))?tail(p.id):''],['title',p.title]]
  .map(([kind,v])=>({kind,value:String(v||'').trim()})).filter(k=>k.value&&!seen.has(k.value.toLowerCase())&&seen.add(k.value.toLowerCase()));
}
export const productKeys=p=>searchKeys(p).map(k=>k.value);

// ---------- HTML ----------
const sigOf=n=>n&&n.type==='tag'?n.name+'.'+String(n.attribs?.class||'').trim().split(/\s+/).filter(Boolean).sort().join('.'):'#root';
function htmlCards(text,lookup,learned={}){
 const doc=parseDocument(text,{withStartIndices:true,withEndIndices:true}),refs=new Map(),links=[];
 const walk=n=>{if(n.type==='tag'&&n.name==='a'){const p=lookup(n.attribs?.href);if(p){links.push([n,p]);for(let x=n;x;x=x.parent){let s=refs.get(x);if(!s)refs.set(x,s=new Set());s.add(p.id);}}}for(const c of n.children||[])walk(c);};
 walk(doc);
 const cards=new Map();
 for(const [a,p] of links){
  let card=a,hit=null;
  // A card never spans a list element itself (a one-result page would otherwise grow the card to the whole <ul>).
  for(let n=a.parent;n&&n.type!=='root'&&!['body','html','head','main','ul','ol','table','tbody'].includes(n.name);n=n.parent){if(refs.get(n).size>1)break;card=n;if(learned.card&&sigOf(n)===learned.card){hit=n;break;}}
  if(learned.card&&!hit)continue; // known card shape: ignore stray links (menus, banners)
  cards.set(hit||card,p);
 }
 const groups=new Map();
 for(const [el,product] of cards){if(!groups.has(el.parent))groups.set(el.parent,[]);groups.get(el.parent).push({el,product,html:text.slice(el.startIndex,el.endIndex+1)});}
 return [...groups].map(([parent,cards])=>({kind:'html',parent,cards,sig:sigOf(parent)+'>'+sigOf(cards[0].el),card:sigOf(cards[0].el),start:Math.min(...cards.map(c=>c.el.startIndex)),end:Math.max(...cards.map(c=>c.el.endIndex))}));
}

// ---------- JSON ----------
function jsonCards(root,lookup,learned={}){
 const groups=[],htmlRefs=s=>new Set(htmlCards(s,lookup).flatMap(g=>g.cards.map(c=>c.product)));
 const refs=v=>{const out=new Set();const walk=x=>{if(typeof x==='string'){if(x.includes('<'))for(const p of htmlRefs(x))out.add(p);else{const p=lookup(x);if(p)out.add(p);}}else if(x&&typeof x==='object')for(const y of Object.values(x))walk(y);};walk(v);return out;};
 const visit=(node,path,parent,parentKey)=>{
  if(!node||typeof node!=='object')return;
  const entries=Array.isArray(node)?node.map((v,i)=>[i,v]):Object.entries(node),cards=[];
  for(const [key,value] of entries){if(!(value&&typeof value==='object')&&!(typeof value==='string'&&value.includes('<')))continue;const r=refs(value);if(r.size===1)cards.push({key,value,product:[...r][0]});}
  const sig='json:'+path.replace(/\/\d+/g,'/#');
  if(cards.length&&(!learned.sig||learned.sig===sig))groups.push({kind:'json',node,parent,parentKey,cards,sig,card:sig});
  for(const [key,value] of entries)visit(value,path+'/'+key,node,key);
 };
 visit(root,'',null,null);return groups;
}

function analyze(text,type,lookup,learned){
 if(/json/i.test(type)||/^\s*[[{]/.test(text)&&!/html/i.test(type)){try{return {kind:'json',root:JSON.parse(text),groups:null};}catch{}}
 return {kind:'html',text,groups:htmlCards(text,lookup,learned)};
}
function groupsOf(a,lookup,learned){if(!a.groups)a.groups=a.kind==='json'?jsonCards(a.root,lookup,learned):htmlCards(a.text,lookup,learned);return a.groups;}
// The results list: the learned shape if known, otherwise the largest repeating group.
// A shape confirmed by a product's own search is the results list: a page without it (a no-results page showing a
// recommendations widget) has no results list, rather than the widget standing in for one.
function pick(groups,learned){const pool=learned.sig?groups.filter(g=>g.sig===learned.sig):groups;if(learned.confirmed&&!pool.length)return null;return [...(pool.length?pool:groups)].sort((a,b)=>b.cards.length-a.cards.length||a.start-b.start)[0]||null;}

// ---------- text edits outside the card region ----------
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const variants=s=>[s,esc(s),esc(s).replace(/'/g,'&#039;'),encodeURIComponent(s),encodeURIComponent(s).replace(/%20/g,'+'),JSON.stringify(s).slice(1,-1)];
// One pass over every encoding of each pair, so a replacement is never itself replaced again.
export function swapAll(text,pairs){
 const map=new Map();
 for(const [from,to] of pairs){if(!from||to==null||from===to)continue;const f=variants(String(from)),t=variants(String(to));f.forEach((v,i)=>{if(v&&!map.has(v))map.set(v,t[i]);});}
 if(!map.size)return text;
 const re=new RegExp([...map.keys()].sort((a,b)=>b.length-a.length).map(reEsc).join('|'),'g');
 return text.replace(re,m=>map.get(m));
}
// The site may echo the query in another case (Magento shows 'ch10048_001' for CH10048_001).
export function replaceEcho(text,from,to){
 if(!from||to==null||from===to)return text;
 const f=variants(String(from)),t=variants(String(to)),map=new Map();f.forEach((v,i)=>{if(v&&!map.has(v.toLowerCase()))map.set(v.toLowerCase(),t[i]);});
 return text.replace(new RegExp([...map.keys()].sort((a,b)=>b.length-a.length).map(reEsc).join('|'),'gi'),m=>map.get(m.toLowerCase()));
}
// "54 מוצרים" / <span>54</span><span>פריטים</span>: the most repeated such number (ties: largest) is the original total,
// one equal to the cards shown is the page count; anything else ("60 ספרים" in a menu, a mini-cart) is left alone.
export function replaceCounts(texts,{total,shown,originalShown}){
 const words=`(?:${COUNT_WORDS})`,patterns=[new RegExp(`((?:>|\\s|^)\\s*\\(?)(\\d[\\d,]*)(\\)?\\s*${words})`,'gi'),new RegExp(`(>\\s*\\(?)(\\d[\\d,]*)(\\)?\\s*</(?:span|b|strong|em)>\\s*(?:<[^>]{0,120}>\\s*)?${words})`,'gi')];
 const num=n=>Number(String(n).replace(/,/g,'')),seen=texts.flatMap(t=>patterns.flatMap(re=>[...t.matchAll(re)].map(m=>num(m[2]))));
 // A total can never be below the number of cards the page showed (rules out "0 מוצרים" in a mini-cart).
 const freq=new Map();for(const n of seen)if(n>=(originalShown||0))freq.set(n,(freq.get(n)||0)+1);
 const originalTotal=[...freq].sort((a,b)=>b[1]-a[1]||b[0]-a[0])[0]?.[0]??originalShown??null;
 const fix=n=>{const v=num(n);return v===originalTotal?String(total):v===originalShown?String(shown):n;};
 return texts.map(t=>patterns.reduce((s,re)=>s.replace(re,(_,a,n,b)=>a+fix(n)+b),t));
}

// Fallback when the site's own search cannot surface a product: reuse another card, swapping identity fields.
function transplant(html,from,to){
 let out=swapAll(html,[[from.url,to.url],[from.title,to.title],[from.image,to.image]]);
 // An unknown price must not show the template product's price.
 out=out.replace(/(<[^>]+class="[^"]*price[^"]*"[^>]*>)([^<]*\d[^<]*)(<)/gi,(_,o,v,c)=>o+(Number.isFinite(to.price)?v.replace(/\d[\d,]*(?:\.\d+)?/,to.price.toFixed(2)):'')+c);
 return out.replace(/<img\b([^>]*?)\ssrc="[^"]*"/i,(_,a)=>`<img${a} src="${esc(to.image||'')}"`);
}

// A store that refuses the mirror its search (Konimbo answers some requests with a redirect stub) can carry
// nativeCards: {frame, template, pageSize?, cardId?, remove?, count?}. Every search then renders on a results page
// the mirror already holds (the served page when it is one, else `frame`), and each card is `template` filled from
// the semantix result, so the site is never asked for anything. Template fields: {{id}} {{url}} (path) {{title}}
// {{brand}} {{image}} {{price}} {{oldPrice}} (empty unless on sale) {{i}}.
const fillCard=(template,p,i)=>{
 let path='';try{const u=new URL(p.url);path=u.pathname+u.search;}catch{}
 const money=n=>Number.isFinite(n)?String(Math.round(n*100)/100):'';
 const values={id:p.id,url:path,title:p.title||p.name||'',brand:p.brand||'',image:p.image||'',price:money(p.price),oldPrice:p.regularPrice>p.price?money(p.regularPrice):'',i};
 return template.replace(/\{\{(\w+)\}\}/g,(m,k)=>k in values?esc(String(values[k])).replace(/'/g,'&#39;'):m); // card attributes may be single-quoted
};
function cardRegion(text,cardId){
 const doc=parseDocument(text,{withStartIndices:true,withEndIndices:true}),byParent=new Map();
 const walk=n=>{if(n.type==='tag'&&cardId.test(n.attribs?.id||'')){if(!byParent.has(n.parent))byParent.set(n.parent,[]);byParent.get(n.parent).push(n);return;}for(const c of n.children||[])walk(c);};
 walk(doc);
 const cards=[...byParent.values()].sort((a,b)=>b.length-a.length)[0];
 return cards?{start:cards[0].startIndex,end:cards.at(-1).endIndex,doc}:null;
}
function removeIds(text,ids){
 if(!ids?.length)return text;
 const doc=parseDocument(text,{withStartIndices:true,withEndIndices:true}),cut=[];
 const walk=n=>{if(n.type==='tag'&&ids.includes(n.attribs?.id)){cut.push([n.startIndex,n.endIndex]);return;}for(const c of n.children||[])walk(c);};
 walk(doc);
 return cut.sort((a,b)=>b[0]-a[0]).reduce((s,[a,b])=>s.slice(0,a)+s.slice(b+1),text);
}
// The store's own cards: {skeleton, cards:{id:{field:html}}} read from cfg.cardsFile (kept out of the project meta).
// A skeleton is the store's card markup with {{field}} holes; each product fills them with the fragments the store
// itself rendered for it. A product the file lacks gets fragments from cfg.fallback (templates of product fields).
const cardFiles=new Map();
async function storeCards(file){
 if(!file)return null;
 const {stat,readFile}=await import('node:fs/promises');
 try{const m=(await stat(file)).mtimeMs,c=cardFiles.get(file);if(c?.m===m)return c.v;const v=JSON.parse(await readFile(file,'utf8'));cardFiles.set(file,{m,v});return v;}catch{return null}
}
function storeCard(sheet,cfg,p,i){
 const own=sheet.cards?.[p.id];
 const values={};
 for(const [k,t] of Object.entries(cfg.fallback||{}))if(!own||!(k in own))values[k]=fillCard(t,p,i);
 Object.assign(values,own||{},{id:p.id,box:'box'+i});
 return sheet.skeleton.replace(/\{\{(\w+)\}\}/g,(m,k)=>k in values?String(values[k]):'');
}
// will_paginate markup (Rails stores): prev/next labels, inner window 4, outer window 1.
function railsPager(pager,page,pages,link){
 if(pages<2)return '<div class="pagination"></div>';
 const show=new Set();for(let n=1;n<=pages;n++)if(n<=2||n>pages-2||Math.abs(n-page)<=4)show.add(n);
 const parts=[page>1?`<a href="${link(page-1)}" class="prev_page" rel="prev">${pager.prev}</a>`:`<span class="disabled prev_page">${pager.prev}</span>`];
 let last=0;for(const n of [...show].sort((x,y)=>x-y)){if(n>last+1)parts.push('<span class="gap">&hellip;</span>');parts.push(n===page?`<span class="current">${n}</span>`:`<a href="${link(n)}"${n===page+1?' rel="next"':n===page-1?' rel="prev"':''}>${n}</a>`);last=n;}
 parts.push(page<pages?`<a href="${link(page+1)}" class="next_page" rel="next">${pager.next}</a>`:`<span class="disabled next_page">${pager.next}</span>`);
 return '<div class="pagination">'+parts.join(' ')+'</div>';
}
// The store's "found in categories" list, recounted over semantix's results (in the store's own category order).
function facetBlock(text,fc,counts,q){
 const doc=parseDocument(text,{withStartIndices:true,withEndIndices:true});let box=null;
 const walk=n=>{if(box)return;if(n.type==='tag'&&n.attribs?.id===fc.id){const inner=x=>{if(box)return;if(x.type==='tag'&&(x.attribs?.class||'').split(/\s+/).includes(fc.values)){box=x;return;}for(const c of x.children||[])inner(c);};inner(n);if(!box)box=n;return;}for(const c of n.children||[])walk(c);};
 walk(doc);if(!box)return text;
 const open=text.indexOf('>',box.startIndex)+1,close=text.lastIndexOf('</',box.endIndex);
 const titles=Object.keys(fc.links||{}).filter(t=>counts.get(t)).concat([...counts.keys()].filter(t=>!(fc.links||{})[t]&&fc.unlinked));
 const items=titles.map(t=>fc.item.replace(/\{\{(\w+)\}\}/g,(m,k)=>k==='href'?esc((fc.links[t]||'#')+'?q='+q):k==='title'?esc(t):k==='count'?String(counts.get(t)):m)).join('');
 return text.slice(0,open)+items+(fc.tail||'')+text.slice(close);
}
async function renderTemplate({cfg,url,text,param,fetchText,search}){
 const cardId=new RegExp(cfg.cardId||'^item_id_\\d+$');
 let base=text,echo=null,region=/<html[\s>]/i.test(text)?cardRegion(text,cardId):null;
 if(!region){
  const frameUrl=new URL(cfg.frame,url).href,f=await fetchText(frameUrl).catch(()=>null);
  region=f&&cardRegion(f.text,cardId);if(!region)return null;
  base=f.text;echo=searchParam(frameUrl)?.value||null;
 }
 const sheet=await storeCards(cfg.cardsFile);
 const pageSize=cfg.pageSize||24,page=pageOf(new URL(url)),offset=(page-1)*pageSize;
 const res=await search(param.value,cfg.facets?240:Math.min(offset+pageSize,240));
 const all=res.matches||[],results=all.slice(offset,offset+pageSize),total=res.total??all.length;
 let before=base.slice(0,region.start),after=base.slice(region.end+1);
 if(echo){before=replaceEcho(before,echo,param.value);after=replaceEcho(after,echo,param.value);}
 if(cfg.count){const re=new RegExp(cfg.count,'g');before=before.replace(re,(m,a)=>a+total);}
 if(cfg.facets&&sheet){const counts=new Map();for(const p of all){const t=sheet.cards?.[p.id]?.[cfg.facets.field||'cat'];if(t)counts.set(t,(counts.get(t)||0)+1);}before=facetBlock(before,cfg.facets,counts,param.value);}
 // The site's pager counts the site's results: ours get one sized to semantix's total.
 const pages=Math.max(1,Math.ceil(total/pageSize)),q=encodeURIComponent(param.value),link=n=>`/search?page=${n}&amp;q=${q}`;
 after=after.replace(/<div class="pagination">[\s\S]*?<\/div>/,()=>cfg.pager?railsPager(cfg.pager,page,pages,link):pages<2?'<div class="pagination"></div>':'<div class="pagination">'+Array.from({length:pages},(_,k)=>k+1).map(n=>n===page?`<span class="current">${n}</span>`:`<a href="${link(n)}">${n}</a>`).join(' ')+'</div>');
 const card=(p,i)=>sheet?.skeleton?storeCard(sheet,cfg,p,cfg.boxPerPage?i:offset+i):fillCard(cfg.template,p,offset+i);
 return removeIds(before,cfg.remove)+results.map(card).join('\n')+removeIds(after,cfg.remove);
}


// Sites rate-limit search. Harvest requests are budgeted per project (default 12/min); past that, cards are
// transplanted locally. Every card seen in any response is remembered, so the site is asked only for new ones.
export function createNativeSearch({concurrency=2,perMinute=12,now=Date.now}={}){
 const memory=new Map(); // per project+endpoint: learned card/group shape and page size
 const seen=new Map(); // per project+endpoint: product id → native card
 const spent=new Map(); // per project: harvest request timestamps (last minute)
 const allow=id=>{const t=now(),list=(spent.get(id)||[]).filter(x=>t-x<60000);if(list.length>=perMinute){spent.set(id,list);return false;}list.push(t);spent.set(id,list);return true;};
 const remember=(store,groups)=>{for(const g of groups)for(const c of g.cards)if(!store.has(c.product.id))store.set(c.product.id,{card:c,group:g});};
 async function pool(items,fn){const out=new Array(items.length);let i=0;await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{while(i<items.length){const j=i++;out[j]=await fn(items[j]).catch(()=>null);}}));return out;}
 const withQuery=(url,param,value)=>{const u=new URL(url);u.searchParams.set(param,value);u.searchParams.delete('p');u.searchParams.delete('page');return u.href;};

 // Returns the response text to serve, or null to serve the original untouched.
 // fetchText(url) → {text,type}|null from the origin (cached); search(query,limit) → {matches,total} from semantix.
 async function render({project,url,text,type,lookup,fetchText,search}){
  const target=new URL(url),param=searchParam(url);if(!param)return null;
  // Shopify themes also search articles/pages; those responses carry no products and are left alone.
  const kinds=target.searchParams.get('type');if(kinds&&!/product/i.test(kinds))return null;
  if(project.nativeCards?.template&&project.nativeCards?.frame)return renderTemplate({cfg:project.nativeCards,url,text,param,fetchText,search});
  // Theme sections (Shopify section_id) render different card markup on the same path.
  const key=project.id+':'+target.pathname+':'+(target.searchParams.get('section_id')||''),learned=memory.get(key)||{};
  if(!seen.has(key))seen.set(key,new Map());const cardsSeen=seen.get(key);
  const learn=g=>{if(!g||g.cards.length<2)return false;if(learned.confirmed&&g.sig!==learned.sig)return false;learned.sig=g.sig;learned.card=g.card;if(g.cards.length>=5)learned.pageSize=Math.max(learned.pageSize||0,g.cards.length);memory.set(key,learned);return true;};
  let original=analyze(text,type,lookup,learned),og=pick(groupsOf(original,lookup,learned),learned);
  learn(og);
  // A fragment/JSON answer with no product cards is ours to fill only on an endpoint already seen answering with
  // products (Magento's autocomplete says "no results" as an empty product list); a suggestions-only section is not.
  // An unknown JSON endpoint gets one chance to show product cards through harvesting; one that never does is left alone.
  if(!og&&!(original.kind==='html'&&/<html[\s>]/i.test(text))&&!learned.sig&&(original.kind!=='json'||learned.barren))return null;
  // A sparse original (2 hits) says nothing about page size: use what this endpoint showed before, or a default.
  const fallback=original.kind==='html'&&/<html[\s>]/i.test(text)?24:6;
  const pageSize=learned.pageSize||(og&&og.cards.length>=fallback?og.cards.length:fallback),page=pageOf(target),offset=(page-1)*pageSize;
  const res=await search(param.value,Math.min(offset+pageSize,240));
  const results=(res.matches||[]).slice(offset,offset+pageSize),total=res.total??res.matches?.length??0;
  // Card shape unknown and the original too sparse to show it: probe the site with queries likely to list several products.
  if(!learned.card&&results.length){
   const first=String(results[0].title||''),probes=[first,first.split(/\s+/).find(w=>w.length>=3)].filter(Boolean);
   for(const k of [...new Set(probes)]){if(!allow(project.id))break;const t=await fetchText(withQuery(url,param.name,k)).catch(()=>null);if(t&&learn(pick(groupsOf(analyze(t.text,t.type,lookup,{}),lookup,{}),{})))break;}
   if(learned.card){original=analyze(text,type,lookup,learned);og=pick(groupsOf(original,lookup,learned),learned);}
  }

  if(og&&learned.confirmed)remember(cardsSeen,groupsOf(original,lookup,learned).filter(g=>g.sig===learned.sig));
  // Each result's native card: already seen on this endpoint, else harvested from it (within the request budget).
  let tried=false;
  const harvest=async p=>{
   if(cardsSeen.has(p.id))return cardsSeen.get(p.id);
   // The key kind that last found a card on this endpoint goes first (a site that cannot search SKUs finds titles).
   const keys=searchKeys(p).sort((a,b)=>(b.kind===learned.keyKind)-(a.kind===learned.keyKind)).slice(0,2);
   for(const {kind,value:k} of keys){
    if(!allow(project.id))return null;
    const t=await fetchText(withQuery(url,param.name,k));tried=true;if(!t)continue;
    // Until a hit confirms the results list, a harvested page is read without the guessed shape, unless the page
    // being served itself lists several cards of that shape: a one-result answer would otherwise make its whole
    // page wrapper the "card" (a Konimbo search for a product id).
    const shape=learned.confirmed?learned:og&&og.cards.length>=2&&og.card===learned.card?{card:learned.card}:{},a=analyze(t.text,t.type,lookup,shape),groups=groupsOf(a,lookup,shape);
    // HTML: the first list holding it (a widget comes later); JSON: the deepest node (an outer wrapper holds it too).
    const hits=groups.map(g=>({g,c:g.cards.find(c=>c.product.id===p.id)})).filter(x=>x.c),depth=x=>x.g.sig.split('/').length;
    const hit=a.kind==='json'?hits.sort((x,y)=>depth(y)-depth(x))[0]:hits[0];
    if(hit&&!learned.confirmed){Object.assign(learned,{sig:hit.g.sig,card:hit.g.card,confirmed:true});if(hit.g.cards.length>=5)learned.pageSize=Math.max(learned.pageSize||0,hit.g.cards.length);
     remember(cardsSeen,groupsOf(analyze(text,type,lookup,{}),lookup,{}).filter(g=>g.sig===learned.sig));} // the original's own cards, now known to be results
    remember(cardsSeen,groups.filter(g=>learned.confirmed&&g.sig===learned.sig));
    if(hit){learned.keyKind=kind;if(hit.g.sig===learned.sig)learned.sample={text:t.text,type:t.type,query:k};memory.set(key,learned);return {card:hit.c,group:hit.g,analysis:a,query:k};}
   }
   return null;
  };
  // One at a time until a hit confirms the results list (so the original's cards are reused), then in parallel.
  const harvested=[];while(!learned.confirmed&&harvested.length<results.length)harvested.push(await harvest(results[harvested.length]).catch(()=>null));
  harvested.push(...await pool(results.slice(harvested.length),harvest));
  const good=harvested.filter(Boolean),fetched=good.filter(h=>h.analysis); // fetched ones carry a whole response usable as structure
  if(!og&&original.kind==='json'&&!learned.confirmed&&tried&&!good.length){learned.barren=true;memory.set(key,learned);}
  if(!og&&fetched.length&&!learned.sig){learned.sig=fetched[0].group.sig;learned.card=fetched[0].group.card;memory.set(key,learned);}

  // Structure: the original response, or (no original results) the response of our first harvested card.
  let base=original,group=og,echo=null;
  if(learned.confirmed&&group&&group.sig===learned.sig)learned.sample={text,type,query:param.value};
  // No results list here: borrow the structure of a harvested answer, or of the last answer of this endpoint that had one.
  if(!group||learned.sig&&group.sig!==learned.sig){const h=fetched[0];
   if(h){base=h.analysis;group=h.group;echo=h.query;}
   else{const sample=learned.sample,a=sample&&analyze(sample.text,sample.type,lookup,learned),g=a&&pick(groupsOf(a,lookup,learned),learned);if(!g)return results.length?null:text;base=a;group=g;echo=sample.query;}}
  const template=good[0]?.card||group.cards[0];
  const cards=results.map((p,i)=>harvested[i]?.card||(template&&{key:p.id,product:p,value:typeof template.value==='string'?transplant(template.value,template.product,p):template.value,html:template.html&&transplant(template.html,template.product,p)})).filter(Boolean);
  const counts={total,shown:cards.length,originalShown:group.cards.length};

  if(base.kind==='json'){
   const {node,parent}=group,keys=cards.map(c=>c.key);
   // Cards go in as placeholders so the query echo below never rewrites a product's own text ("Book" in a title).
   const mark=i=>'@@semantix-card-'+i+'@@';
   if(Array.isArray(node))node.splice(0,node.length,...cards.map((c,i)=>mark(i)));
   else{for(const c of group.cards)delete node[c.key];cards.forEach((c,i)=>{node[c.key]=mark(i);});}
   if(parent&&!Array.isArray(parent))for(const [k,v] of Object.entries(parent)){
    if(Array.isArray(v)&&v!==node&&v.length&&v.every(x=>group.cards.some(c=>String(c.key)===String(x))))parent[k]=keys.map(x=>typeof v[0]==='number'&&/^\d+$/.test(x)?Number(x):x);
    else if(typeof v==='number'&&/^(size|count|total|total_count|totalCount)$/i.test(k))parent[k]=total;
   }
   let out=JSON.stringify(base.root);if(echo)out=replaceEcho(out,echo,param.value);
   return out.replace(/"@@semantix-card-(\d+)@@"/g,(_,i)=>JSON.stringify(cards[i].value));
  }
  let before=base.text.slice(0,group.start),after=base.text.slice(group.end+1);
  if(echo){before=replaceEcho(before,echo,param.value);after=replaceEcho(after,echo,param.value);}
  [before,after]=replaceCounts([before,after],counts);
  return before+cards.map(c=>c.html).join('\n')+after;
 }
 return {render};
}
