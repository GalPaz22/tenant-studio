import {readFile,writeFile} from 'node:fs/promises';
import * as cheerio from 'cheerio';
const A=JSON.parse(await readFile('analysis.json','utf8')).semantix;
const bought=[...new Set(A.purchased.map(o=>o.q))];
const allQ=[...new Set(A.searchKeys.map(s=>s.q))].filter(q=>!bought.includes(q));
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const sample=allQ.map(q=>[rnd(),q]).sort((a,b)=>a[0]-b[0]).slice(0,400).map(x=>x[1]);
const jobs=[...bought.map(q=>({q,kind:'bought'})),...sample.map(q=>({q,kind:'sample'}))];
const parse=html=>{const $=cheerio.load(html);$('script,style,noscript').remove();const body=$('body').text().replace(/\s+/g,' ');const cards=$('.products .product, .product-col');
 const ids=[...new Set(cards.map((_,e)=>$(e).find('[data-product_id]').attr('data-product_id')||/\bpost-(\d+)\b/.exec($(e).attr('class')||'')?.[1]).get().filter(Boolean))];
 return {title:$('title').text(),zero:/לא נמצאו מוצרים/.test(body)&&cards.length===0,cards:cards.length,ids};};
const out=[];let i=0;
async function w(){for(;;){const j=jobs[i++];if(!j)return;const u=new URL('https://shipi.co.il/');u.searchParams.set('s',j.q);u.searchParams.set('post_type','product');
 try{const r=await fetch(u,{headers:{'User-Agent':'Semantix-ReadOnly-Report/1.0','X-Semantix-Preview':'dashboard'},signal:AbortSignal.timeout(30000)});const p=parse(await r.text());out.push({...j,status:r.status,...p,valid:r.status===200&&(p.zero||p.cards>0)});}catch(e){out.push({...j,valid:false,err:e.name});}
 if(out.length%100===0)console.log(out.length,'/',jobs.length);}}
await Promise.all([w(),w(),w()]);
await writeFile('native.json',JSON.stringify(out,null,1));
for(const k of ['bought','sample']){const r=out.filter(x=>x.kind===k);const v=r.filter(x=>x.valid);console.log(k,r.length,'valid',v.length,'zero',v.filter(x=>x.zero).length);}
