import {load} from 'cheerio';
const qs=process.argv.slice(2);
for(const q of qs){const u='https://shipi.co.il/?s='+encodeURIComponent(q)+'&post_type=product';
 try{const r=await fetch(u,{headers:{'user-agent':'Mozilla/5.0 (Macintosh) Chrome/140 semantix-audit'}});const h=await r.text();const $=load(h);
 const names=$('.product-col .product-name, li.product .woocommerce-loop-product__title').map((_,n)=>$(n).text().trim()).get();
 const single=$('body').hasClass('single-product')?'(redirect to product: '+$('h1').first().text().trim().slice(0,60)+')':'';
 const count=$('.woocommerce-result-count').text().trim();
 console.log(`\n## ${q} -> ${names.length} ${count} ${single} ${r.url!==u?'URL '+decodeURIComponent(r.url).slice(0,90):''}`);names.slice(0,6).forEach(n=>console.log('  - '+n.slice(0,90)));}catch(e){console.log(q,'ERR',e.message)}
 await new Promise(r=>setTimeout(r,700));}
