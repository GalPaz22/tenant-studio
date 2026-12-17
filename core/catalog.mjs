import {load} from 'cheerio';
import {createHash} from 'node:crypto';
import {fetchPublic,PAGE_BYTES} from '../discover.mjs';
import {authorizedPage} from './connectors.mjs';
import {validateSpec,extractWithSpec,productKey,rx} from './scraper-builder.mjs';
import {robotsRules,robotsAllows} from './site-crawler.mjs';
import {pageLinks} from './onboard.mjs';

import {hash} from './hash.mjs';
export {hash};
export function clean(value) {
  const $=load(String(value??''));$('script,style,noscript').remove();
  return $.root().text().replace(/\s+/g,' ').trim();
}
const strings=v=>Array.isArray(v)?[...new Set(v.map(x=>clean(x&&typeof x==='object'?x.name||x.title||x.label:x)).filter(Boolean))]:typeof v==='string'?v.split(',').map(x=>x.trim()).filter(Boolean):[];
const amount=v=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null;
export function normalizeRecord(raw,platform,origin,sourceUrl,at=new Date().toISOString()) {
  let p;
  if(platform==='woocommerce') {
    const unit=10**(raw.prices?.currency_minor_unit??2);
    p={id:String(raw.id??''),name:clean(raw.name),url:raw.permalink,sku:raw.sku||'',
      image:raw.images?.[0]?.src,images:(raw.images||[]).map(i=>i.src),
      price:raw.prices?(amount(raw.prices.price)===null?null:amount(raw.prices.price)/unit):amount(raw.price),
      regularPrice:raw.prices?(amount(raw.prices.regular_price)===null?null:amount(raw.prices.regular_price)/unit):amount(raw.regular_price),
      currency:raw.prices?.currency_code||raw.currency||null,stockStatus:typeof raw.is_in_stock==='boolean'?(raw.is_in_stock?'instock':'outofstock'):raw.stock_status||'unknown',
      categories:strings(raw.categories),tags:strings(raw.tags),description:clean(raw.description||raw.short_description),
      sourceAttributes:raw.attributes||[],variants:raw.variantDetails||(raw.variations||[]).map(v=>typeof v==='object'?{...v,detailStatus:'partial'}:{id:String(v),detailStatus:'not-provided'}),brand:strings(raw.brands)[0]||raw.brand||'',
      specifications:raw.specifications||{}};
    // The authorized REST API (wc/v3, no `prices` object) also gives the short description, shipping measures and stock count.
    if(!raw.prices&&raw.regular_price!==undefined){
      const short=clean(raw.short_description);if(short&&raw.description&&!p.description.includes(short))p.description=short+'\n'+p.description;
      const specs={...p.specifications},dims=raw.dimensions||{};if(raw.weight)specs['משקל']=String(raw.weight);
      const size=[dims.length,dims.width,dims.height].filter(Boolean);if(size.length)specs['מידות']=size.join(' × ');p.specifications=specs;
      if(Number.isInteger(raw.stock_quantity))p.stockQuantity=raw.stock_quantity;if(raw.on_sale===true)p.onSale=true;if(raw.catalog_visibility==='hidden')p.hidden=true;
    }
  } else if(platform==='shopify') {
    const variants=(raw.variants||[]).map(v=>({id:String(v.id),sku:v.sku||'',title:v.title,price:amount(v.price),regularPrice:amount(v.compare_at_price),stockStatus:typeof v.available==='boolean'?(v.available?'instock':'outofstock'):'unknown',options:[v.option1,v.option2,v.option3].filter(Boolean),gtin:v.barcode||''}));
    const priced=variants.filter(v=>v.stockStatus==='instock'&&v.price!==null).sort((a,b)=>a.price-b.price),selected=priced[0]||variants[0];
    p={id:String(raw.id??''),name:clean(raw.title),url:origin+'/products/'+raw.handle,sku:raw.sku||'',image:raw.images?.[0]?.src,
      images:(raw.images||[]).map(i=>i.src),price:selected?.price??null,regularPrice:selected?.regularPrice??null,priceRange:priced.length?{min:priced[0].price,max:priced.at(-1).price}:null,currency:raw.currency||null,
      stockStatus:variants.some(v=>v.stockStatus==='instock')?'instock':variants.every(v=>v.stockStatus==='outofstock')&&variants.length?'outofstock':'unknown',
      categories:[...new Set([...strings(raw.product_type),...strings(raw.categories)])],tags:strings(raw.tags),description:clean(raw.body_html),brand:raw.vendor||'',variants,specifications:{}};
  } else {
    const offer=Array.isArray(raw.offers)?raw.offers[0]:raw.offers;
    p={...raw,id:String(raw.id??raw.productID??raw.sku??raw['@id']??''),name:clean(raw.name||raw.title),
      url:raw.url||sourceUrl,sku:raw.sku||'',image:Array.isArray(raw.image)?raw.image[0]:raw.image,
      images:raw.images||[],price:amount(raw.price??offer?.price),regularPrice:amount(raw.regularPrice),currency:raw.currency||offer?.priceCurrency||null,
      stockStatus:raw.stockStatus||(/(^|\/)InStock$/i.test(offer?.availability||'')?'instock':/(^|\/)OutOfStock$/i.test(offer?.availability||'')?'outofstock':'unknown'),
      categories:strings(raw.categories||raw.category),tags:strings(raw.tags),description:clean(raw.description),
      brand:typeof raw.brand==='object'?raw.brand.name:raw.brand||'',variants:raw.variants||[],specifications:raw.specifications||{}};
  }
  let collections=raw.collections;if(typeof collections==='string'&&collections.trim().startsWith('[')){try{collections=JSON.parse(collections)}catch{throw Error('קולקציות לא תקינות: '+p.id)}}
  p.collections=strings(collections);
  if(!p.id.trim()||!p.name)throw Error('רשומת מוצר ללא מזהה יציב או שם');
  try {p.url=new URL(p.url,origin).href;if(!['https:','http:'].includes(new URL(p.url).protocol))throw Error();}catch{throw Error('כתובת מוצר לא תקינה: '+p.id)}
  if(typeof p.specifications==='string'){try{p.specifications=JSON.parse(p.specifications)}catch{throw Error('מפרטים לא תקינים: '+p.id)}}
  if(!p.specifications||typeof p.specifications!=='object'||Array.isArray(p.specifications))throw Error('מפרטים לא תקינים: '+p.id);
  const specs=Object.assign(Object.create(null),p.specifications),$=load(raw.description||raw.body_html||'');
  $('tr').each((_,tr)=>{const cells=$(tr).find('th,td').toArray().map(c=>clean($(c).html()));if(cells.length===2&&cells[0]&&cells[1])specs[cells[0]]=cells[1]});
  for(const a of raw.attributes||[]){if(a.name){const values=strings(a.terms||a.options||a.values||[a.value].filter(Boolean));if(values.length)specs[clean(a.name)]=values.join(' · ')}}
  for(const a of raw.additionalProperty||[])if(a.name&&a.value!==undefined)specs[clean(a.name)]=clean(a.value);
  for(const key of Object.keys(specs))if(['__proto__','constructor','prototype'].includes(key))delete specs[key];
  if(typeof p.variants==='string'){try{p.variants=JSON.parse(p.variants)}catch{throw Error('וריאציות לא תקינות: '+p.id)}}
  if(!Array.isArray(p.variants))throw Error('וריאציות לא תקינות: '+p.id);
  p.variants=p.variants.map(v=>{if(!v||typeof v!=='object'||v.id===undefined)throw Error('וריאציה ללא מזהה: '+p.id);return {...v,id:String(v.id)};});
  p.description=p.description.slice(0,18000);p.specifications=specs;p.model=String(raw.model||specs.Model||specs['דגם']||'');p.mpn=String(raw.mpn||'');p.gtin=String(raw.gtin||raw.gtin13||raw.gtin14||'');
  p.status=raw.status||'ACTIVE';p.fetchedAt=at;p.sourceUrl=sourceUrl;
  p.contentHash=hash({...p,fetchedAt:undefined,contentHash:undefined});
  p.evidence=[{id:hash([p.id,sourceUrl,p.contentHash]).slice(0,24),sourceUrl,kind:'merchant',observedAt:at,
    fields:['name','description','specifications','categories','collections','tags','price','stockStatus'],quote:[p.name,p.description,...p.categories,...p.collections,...Object.entries(specs).map(([k,v])=>k+': '+v)].join('\n')}];
  return p;
}
export function jsonProducts(html) {
  const $=load(html),products=[];
  // Product types, plus any named item that is sold (e.g. a Book with offers).
  const sold=n=>[n['@type']].flat().some(t=>/^(Product|ProductGroup|IndividualProduct|ProductModel)$/.test(t))||n.name&&n.offers&&typeof n.offers==='object';
  const walk=n=>{if(!n||typeof n!=='object')return;if(sold(n))products.push(n);for(const v of Object.values(n))if(v&&typeof v==='object'){if(Array.isArray(v))v.forEach(walk);else walk(v)}};
  $('script[type="application/ld+json"]').each((_,el)=>{try{walk(JSON.parse($(el).html()))}catch{}});return products;
}
// A spec extraction as a custom-source record (store-specific fields become specifications).
export function specRecord(r){
  const specifications={...r.extra};for(const k of ['author','publisher','isbn'])if(r[k])specifications[k]=String(r[k]);
  return {id:r.key||r.sku,sku:r.sku||'',name:r.name,url:r.url,image:r.image,description:r.description,price:r.price,currency:r.currency,stockStatus:r.stockStatus,
    categories:r.extra?.category?[r.extra.category]:[],brand:r.extra?.brand||'',specifications};
}
export function parseCsv(text) {
  const rows=[];let row=[],cell='',quoted=false;
  const delimiter=text.split('\n')[0].includes('\t')?'\t':',';
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===delimiter&&!quoted){row.push(cell);cell='';}else if(c==='\n'&&!quoted){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=c;}
  if(quoted)throw Error('פיד CSV לא תקין');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}
  const headers=rows.shift()?.map(h=>h.trim().replace(/^\uFEFF/,''))||[];
  return rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])));
}

// Checkpoints contain only pointers; raw pages live in the run's durable assets.
export async function collectCatalog(project,options,state,{fetchSource=fetchPublic,asset,checkpoint,control,report}) {
  const origin=new URL(project.url).origin;
  state.page??=1;state.pageSize??=25;state.pages??=[];state.errors??=[];state.urls??=[];
  const mode=options.sourceType;
  // Page-based sources read the store's own pages: a dedicated spec (when the build asks for it) or JSON-LD.
  const spec=options.scraper&&project.scraper?.spec?validateSpec(project.scraper.spec):null;
  const pause=()=>options.politeMs?new Promise(r=>setTimeout(r,options.politeMs)):null;
  const pageRows=(html,url)=>{
    if(spec){if(!productKey(url,spec))return [];const r=extractWithSpec(html,url,spec);return r?[specRecord(r)]:[];}
    const found=jsonProducts(html);
    // Listing pages carry many Product objects; only the page's own product is taken (others are read on their pages).
    return (found.length===1?found:found.filter(r=>{try{return new URL(r.url,url).href===url}catch{return false}})).map(r=>({...r,id:r.id??r.productID??r.sku??r['@id']??new URL(url).pathname}));
  };
  if(mode==='authorized'){
    while(!state.complete){await control();const result=await authorizedPage(project,state,fetchSource);const pageHash=hash(result.rows.map(r=>r.id));if(result.rows.length&&state.lastPageHash===pageHash)throw Error('המחבר המורשה החזיר עמוד חוזר');
      const key='catalog-authorized-'+state.page;await asset(key,result);state.pages.push(key);state.count=(state.count||0)+result.rows.length;state.lastPageHash=pageHash;state.apiCursor=result.nextCursor;state.complete=result.complete;state.page++;await checkpoint();await report(`נקראו ${state.count} מוצרים מהמחבר המורשה`);}
    return {...state,scope:'authorized-'+project.platform+'-catalog',coverage:'authoritative'};
  }
  if(mode==='feed') {
    state.feedUrl??=options.feedUrl;state.seenFeedUrls??=[];
    while(!state.complete){await control();if(state.seenFeedUrls.includes(state.feedUrl))throw Error('פיד מחזיר קישור לעמוד חוזר');const text=await fetchSource(state.feedUrl,{maxBytes:64*1024*1024});let rows,next;
      try{const data=JSON.parse(text);rows=Array.isArray(data)?data:data.products;next=Array.isArray(data)?null:data.nextUrl;}catch{rows=parseCsv(text)}
      if(!Array.isArray(rows))throw Error('הפיד צריך להכיל מערך מוצרים או products');
      const key='catalog-feed-'+state.page;await asset(key,{rows,platform:'custom',sourceUrl:state.feedUrl});state.pages.push(key);state.seenFeedUrls.push(state.feedUrl);state.complete=!next;state.count=(state.count||0)+rows.length;state.page++;
      if(next)state.feedUrl=new URL(next,state.feedUrl).href;await checkpoint();await report(`נקראו ${state.count} מוצרים מהפיד`);}
    return {...state,scope:'provided-feed',coverage:options.authoritative?'authoritative':'source-only'};
  }
  if(mode==='sitemap') {
    state.sitemaps??=[options.sitemapUrl];state.seenSitemaps??=[];
    while(state.sitemaps.length){await control();const url=state.sitemaps[0];
      // Some stores serve a different sitemap per backend behind the load balancer; sitemapPasses re-reads it and keeps the union.
      let nested=[],urls=[];for(let pass=0;pass<(options.sitemapPasses||1);pass++){const xml=await fetchSource(url,{maxBytes:64*1024*1024}),$=load(xml,{xmlMode:true});
        nested.push(...$('sitemap > loc').toArray().map(n=>$(n).text().trim()));urls.push(...$('url > loc').toArray().map(n=>$(n).text().trim()));}
      nested=[...new Set(nested)];
      // A product filter (e.g. "product") keeps only product sitemaps when the index has any.
      if(options.sitemapFilter&&nested.some(u=>rx(options.sitemapFilter).test(u)))nested=nested.filter(u=>rx(options.sitemapFilter).test(u));
      urls=[...new Set(urls)].filter(u=>{try{return new URL(u).origin===origin&&(!spec||productKey(u,spec))}catch{return false}});
      state.urls=[...new Set([...state.urls,...urls])];state.seenSitemaps.push(url);state.sitemaps.shift();
      for(const child of nested)if(new URL(child).origin===origin&&!state.seenSitemaps.includes(child)&&!state.sitemaps.includes(child))state.sitemaps.push(child);
      await checkpoint();await report(`התגלו ${state.urls.length} עמודים במפת האתר`);
    }
    state.urlCursor??=0;state.missing??=[];
    // A page the store answers 404/410 is gone from the store, not unread: it is reported but does not leave the source unfinished.
    const read=async(url,i)=>{try{const html=await fetchSource(url,{maxBytes:PAGE_BYTES});const rows=pageRows(html,url);if(rows.length){const key='catalog-url-'+i;await asset(key,{rows,platform:'custom',sourceUrl:url});if(!state.pages.includes(key)){state.pages.push(key);state.count=(state.count||0)+rows.length;}}}
      catch(e){if(e.status)throw e;(/HTTP 4(04|10)\b/.test(e.message)?state.missing:state.errors).push({url,error:e.message});}};
    while(state.urlCursor<state.urls.length){await control();await read(state.urls[state.urlCursor],state.urlCursor);
      state.urlCursor++;await checkpoint();await report(`נקראו ${state.urlCursor} מתוך ${state.urls.length} עמודים`);await pause();
    }
    // A repair of a finished crawl rereads only the pages that failed, not the whole sitemap.
    while(state.retry?.length){await control();const url=state.retry[0];await read(url,state.urls.indexOf(url));state.retry.shift();await checkpoint();await report(`נקראו מחדש עמודים שנכשלו · נותרו ${state.retry.length}`);await pause();}
    const at=key=>Number(key.slice('catalog-url-'.length));state.pages.sort((a,b)=>at(a)-at(b));
    state.complete=state.errors.length===0;return {...state,scope:'sitemap-public-products',coverage:'source-only'};
  }
  if(mode==='crawl') {
    // Follows the store's own links from the homepage (robots.txt obeyed, bounded frontier); product pages are
    // recognized by the dedicated spec's URL rule, or by a single Product JSON-LD object.
    state.frontier??=[project.url];state.cursor??=0;state.productIds??=[];
    if(!state.robots){state.robots=robotsRules(await fetchSource(origin+'/robots.txt').catch(e=>{if(e.status)throw e;return ''}));await checkpoint();}
    const seen=new Set(state.frontier),ids=new Set(state.productIds),maxPages=options.maxPages||20000;
    while(state.cursor<state.frontier.length&&state.cursor<maxPages){await control();const url=state.frontier[state.cursor];
      try{const html=await fetchSource(url,{maxBytes:PAGE_BYTES});
        const rows=pageRows(html,url).filter(r=>{const id=String(r.id);if(ids.has(id))return false;ids.add(id);state.productIds.push(id);return true;});
        if(rows.length){const key='catalog-crawl-'+state.cursor;await asset(key,{rows,platform:'custom',sourceUrl:url});state.pages.push(key);state.count=(state.count||0)+rows.length;}
        for(const link of pageLinks(html,url,origin))if(!seen.has(link)&&state.frontier.length<100000&&robotsAllows(state.robots,link)){seen.add(link);state.frontier.push(link);}
      }catch(e){if(e.status)throw e;if(state.errors.length<200)state.errors.push({url,error:e.message});}
      state.cursor++;if(state.cursor%10===0||state.cursor>=state.frontier.length)await checkpoint();
      await report(`נסרקו ${state.cursor} דפים מתוך ${state.frontier.length} שהתגלו · ${state.count||0} מוצרים`);await pause();
    }
    // Unreachable links are normal on a live site; only a frontier cut short by the page limit is incomplete.
    state.complete=state.cursor>=state.frontier.length;await checkpoint();
    return {...state,frontier:undefined,productIds:undefined,pagesDiscovered:state.frontier.length,scope:'crawled-public-products',coverage:'source-only'};
  }
  if(!['woocommerce','shopify'].includes(project.platform))throw Error('לסריקה מלאה של חנות זו יש לחבר פיד או sitemap');
  while(!state.complete) {
    await control();
    const path=project.platform==='woocommerce'?`/wp-json/wc/store/v1/products?per_page=${state.pageSize}&page=${state.page}`:`/products.json?limit=${state.pageSize}&page=${state.page}`;
    const url=origin+path;let rows;
    try{const data=JSON.parse(await fetchSource(url));rows=project.platform==='shopify'?data.products:data;if(!Array.isArray(rows))throw Error('מבנה קטלוג לא נתמך');}
    catch(e){if(e.message==='Source exceeds 3 MB'&&state.pageSize>5){state.pageSize=state.pageSize===25?10:5;state.page=1;state.pages=[];state.count=0;await checkpoint();continue;}throw e;}
    const key='catalog-'+state.pageSize+'-'+state.page;
    // A repeated page signals a broken public endpoint, never successful exhaustion.
    const pageHash=hash(rows.map(r=>r.id));
    if(rows.length&&state.lastPageHash===pageHash)throw Error('המקור החזיר עמוד חוזר; לא ניתן להוכיח השלמת קטלוג');
    await asset(key,{rows,platform:project.platform,sourceUrl:url});state.pages.push(key);state.lastPageHash=pageHash;
    state.count=(state.count||0)+rows.length;state.page++;state.complete=rows.length<state.pageSize;
    await checkpoint();await report(`נקראו ${state.count} מוצרים מהמקור`);
  }
  return {...state,scope:'public-platform-endpoint',coverage:'source-only'};
}
