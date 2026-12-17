// Read-only native HTML pagination audit for purchased products missing from page one.
import {readFile,writeFile} from 'node:fs/promises';
import * as cheerio from 'cheerio';
const dir=new URL('../reports/yasha-purchase-2026-11-25/relevance/',import.meta.url);
const initial=JSON.parse(await readFile(new URL('initial-native-pages.json',dir),'utf8'));
const paid=JSON.parse(await readFile(new URL('../7d/data.json',dir),'utf8'));
const jobs=[];
for(const row of initial){
 row.page=1;const count=Math.max(1,...row.pages.map(p=>Number(p.label)||0));row.totalPages=count;
 for(let page=2;page<=count;page++){const template=row.pages.find(p=>Number(p.label)>1)?.href;if(!template)throw Error('Missing page template');const url=new URL(template);url.pathname=url.pathname.replace(/\/page\/\d+\/?$/,`/page/${page}`);jobs.push({query:row.query,page,url:url.href});}
}
const pages=[...initial],errors=[];let next=0;
async function worker(){for(;;){const j=jobs[next++];if(!j)return;try{const r=await fetch(j.url,{headers:{'User-Agent':'Semantix-ReadOnly-Report/1.0','X-Semantix-Preview':'dashboard'},signal:AbortSignal.timeout(30000)}),$=cheerio.load(await r.text());$('script,style,noscript').remove();if(r.status!==200||!$('title').text().includes(j.query))throw Error('Invalid native page');const products=$('.shop-products-row .product-col').map((_,el)=>({id:$(el).find('[data-product_id]').attr('data-product_id')||$(el).find('[data-id]').attr('data-id')||/\bpost-(\d+)\b/.exec($(el).find('.product').attr('class')||$(el).attr('class')||'')?.[1],title:$(el).find('.product-name,.woocommerce-loop-product__title').first().text().trim()})).get();if(!products.length||products.some(p=>!p.id))throw Error('Unidentified native products');pages.push({...j,status:r.status,checkedAt:new Date().toISOString(),products});}catch(e){errors.push({...j,error:e.message});}}}
await Promise.all([worker(),worker(),worker()]);
const results=initial.map(row=>{const term=paid.terms.find(t=>t.query===row.query),mine=pages.filter(p=>p.query===row.query).sort((a,b)=>a.page-b.page),all=mine.flatMap(p=>p.products.map((product,i)=>({...product,page:p.page,rank:(p.page-1)*24+i+1})));return {query:row.query,totalNativePages:row.totalPages,checkedPages:mine.map(p=>p.page),complete:mine.length===row.totalPages&&!errors.some(e=>e.query===row.query),nativeProductsChecked:all.length,recordedPaidValue:term.reportedItemValue,recordedPaidOrders:term.orders,targets:term.products.map(product=>{const found=all.find(p=>p.id===product.id);return {...product,nativePage:found?.page||null,nativeRank:found?.rank||null,classification:found?'below-first-page':'not-in-current-native-results'};}),nativeFirstPage:row.products};});
const report={generatedAt:new Date().toISOString(),scope:'Current native HTML replay for actual recorded purchases, not a historical snapshot or proof of incremental revenue.',complete:errors.length===0,results,errors,pages};await writeFile(new URL('pagination-audit.json',dir),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,pages:undefined},null,2));
