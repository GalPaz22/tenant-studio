// GET only. Parse server-rendered original search; no JS, cookies, or analytics POSTs.
import {readFile,writeFile} from 'node:fs/promises';
import * as cheerio from 'cheerio';
const reportDate=process.env.YASHA_REPORT_DATE||'2026-11-25';
if(!/^\d{4}-\d{2}-\d{2}$/.test(reportDate))throw Error('Invalid report date');
const dir=new URL(`../reports/yasha-purchase-${reportDate}/cumulative/`,import.meta.url);
const report=JSON.parse(await readFile(new URL('data.json',dir),'utf8'));
const results=[];let next=0;
const parse=(html)=>{
 const $=cheerio.load(html);$('script,style,noscript').remove();
 const body=$('body').text().replace(/\s+/g,' ').trim();
 const cards=$('.products .product, .product-col');
 const ids=[...new Set(cards.map((_,e)=>$(e).find('[data-product_id]').attr('data-product_id')||$(e).find('[data-id]').attr('data-id')||/\bpost-(\d+)\b/.exec($(e).attr('class')||'')?.[1]).get().filter(Boolean))];
 const zero=/לא נמצאו מוצרים התואמים|לא נמצאו מוצרים/.test(body)&&cards.length===0;
 return {title:$('title').text().slice(0,200),nativeZero:zero,firstPageProducts:ids,cardCount:cards.length,zeroMessage:zero?body.slice(Math.max(0,body.indexOf('לא נמצאו מוצרים')-50),body.indexOf('לא נמצאו מוצרים')+130):null,pagination:$('.woocommerce-pagination,.pagination').text().trim().slice(0,150)};
};
async function worker(){for(;;){const n=next++;if(n>=report.terms.length)return;const term=report.terms[n],url=new URL('https://yashas-wood.co.il/');url.searchParams.set('s',term.query);url.searchParams.set('post_type','product');
 let row;try{const response=await fetch(url,{headers:{'User-Agent':'Semantix-ReadOnly-Report/1.0','X-Semantix-Preview':'dashboard'},signal:AbortSignal.timeout(30000)});const parsed=parse(await response.text());row={query:term.query,checkedAt:new Date().toISOString(),url:url.href,status:response.status,...parsed};row.valid=response.status===200&&parsed.title.includes('חיפוש עבור')&&(parsed.nativeZero||parsed.cardCount>0);row.purchasedProductsOnFirstPage=term.products.filter(p=>parsed.firstPageProducts.includes(p.id)).map(p=>p.id);}catch(e){row={query:term.query,url:url.href,valid:false,error:e.name};}
 results.push(row);await writeFile(new URL('native-scan.json',dir),JSON.stringify({startedFromSnapshot:report.generatedAt,checkedTerms:results.length,totalTerms:report.terms.length,complete:results.length===report.terms.length,method:'Current WordPress HTML search before JavaScript injection; an original-search replay today, not a historical snapshot or randomized counterfactual. Only explicit zero-result pages qualify as native zero. Missing purchased products from the first page do not qualify as absent from all results.',results},null,2));
 if(results.length%10===0||results.length===report.terms.length)console.log(JSON.stringify({done:results.length,total:report.terms.length,zero:results.filter(r=>r.valid&&r.nativeZero).length,unavailable:results.filter(r=>!r.valid).length}));
}}
await Promise.all([worker(),worker(),worker()]);
const final={startedFromSnapshot:report.generatedAt,checkedTerms:results.length,totalTerms:report.terms.length,complete:results.length===report.terms.length,method:'Current native WordPress HTML search before JavaScript; not a historical snapshot or randomized counterfactual. Only explicit zero-product responses count.',results};
await writeFile(new URL('native-scan.json',dir),JSON.stringify(final,null,2));
const week=JSON.parse(await readFile(new URL('../7d/data.json',dir),'utf8'));const terms=new Set(week.terms.map(t=>t.query));const weekResults=results.filter(r=>terms.has(r.query));if(weekResults.length!==terms.size)throw Error('Weekly query scan is not fully covered');await writeFile(new URL('../7d/native-scan.json',dir),JSON.stringify({...final,startedFromSnapshot:week.generatedAt,checkedTerms:weekResults.length,totalTerms:terms.size,complete:true,results:weekResults},null,2));
