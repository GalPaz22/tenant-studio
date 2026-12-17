// Read-only original Magento HTML. No JavaScript execution or analytics POSTs.
import {readFile,writeFile} from 'node:fs/promises';
import * as cheerio from 'cheerio';
const folder=new URL('./',import.meta.url);
const audit=JSON.parse(await readFile(new URL('audit.json',folder)));
const queries=[...new Set(audit.lines.map(l=>l.query))];
const results=[];let next=0;
async function worker(){for(;;){const i=next++;if(i>=queries.length)return;const query=queries[i],url=new URL('https://www.rikushet.co.il/catalogsearch/result/');url.searchParams.set('q',query);
 let row;try{const r=await fetch(url,{headers:{'User-Agent':'Semantix-ReadOnly-Report/1.0'},signal:AbortSignal.timeout(30000)}),html=await r.text(),$=cheerio.load(html);$('script,style,noscript').remove();
 const cards=$('ul.product-items li.product-item'),messages=$('.message').map((_,e)=>$(e).text().replace(/\s+/g,' ').trim()).get();
 const title=$('title').text().trim(),zero=cards.length===0&&messages.some(s=>/לא נמצאו תוצאות לחיפוש/.test(s));
 const products=cards.map((_,e)=>({name:$(e).find('.product-category-name a,.product-item-link').text().trim(),url:$(e).find('.product-category-name a,.product-item-link').attr('href')})).get();
 row={query,checkedAt:new Date().toISOString(),url:url.href,finalUrl:r.url,status:r.status,title,cards:cards.length,messages,nativeZero:zero,valid:r.status===200&&title.includes('תוצאות חיפוש עבור')&&(zero||cards.length>0),products};
 }catch(e){row={query,url:url.href,valid:false,error:e.name};}results.push(row);console.log(JSON.stringify({query,zero:row.nativeZero,valid:row.valid,cards:row.cards}));
 }}
await Promise.all([worker(),worker()]);
await writeFile(new URL('native-scan.json',folder),JSON.stringify({at:new Date().toISOString(),complete:results.length===queries.length,queries:queries.length,method:'Original Magento server-rendered search HTML before any Semantix JavaScript runs; only explicit native zero-results messages with zero product cards qualify. A replay today is not historical behavior or causal proof.',results},null,2));
