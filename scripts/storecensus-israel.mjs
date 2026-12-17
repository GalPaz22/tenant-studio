// Israeli Shopify stores on any domain (.com included, which the co.il crawl misses), from StoreCensus's public
// country/category listings (robots.txt allows them). One page every 2 seconds; writes data/prospects/shopify-il.json.
//   node scripts/storecensus-israel.mjs [--max-pages 60]
import {readFile,writeFile} from 'node:fs/promises';

const OUT='data/prospects/shopify-il.json',MAX=Number(process.argv[process.argv.indexOf('--max-pages')+1])||60;
const CATEGORIES=['home-and-garden','fashion-and-apparel','jewelry-and-accessories','beauty-and-personal-care','baby-and-kids','toys-and-games',
 'health-and-wellness','food-and-beverage','pets','sports-and-outdoors','outdoor-and-survival-gear','hobbies-and-crafts','art-and-collectibles',
 'electronics-and-gadgets','diy-and-tools','books-and-media','office-supplies','party-and-events','travel-and-luggage','eco-friendly-and-sustainable',
 'luxury-goods','music-and-instruments','automotive','ethnic-and-cultural-goods'];
const prev=JSON.parse(await readFile(OUT,'utf8').catch(()=>'{"stores":{}}'));
const stores=prev.stores||{},wait=ms=>new Promise(r=>setTimeout(r,ms));
for(const cat of CATEGORIES){
 let added=0;
 for(let page=1;page<=MAX;page++){
  const url=`https://www.storecensus.com/stores/country/israel/category/${cat}${page>1?'?page='+page:''}`;
  let html='';try{const r=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (Macintosh)'},signal:AbortSignal.timeout(30000)});if(!r.ok)break;html=await r.text();}catch{break;}
  const found=[...new Set([...html.matchAll(/href="\/stores\/([a-z0-9][a-z0-9.-]+\.[a-z]{2,})"/gi)].map(m=>m[1].toLowerCase().replace(/^www\./,'')))];
  if(!found.length)break;
  let fresh=0;for(const h of found)if(!stores[h]){stores[h]={host:h,category:cat,page};fresh++;added++;}
  if(!fresh&&page>1)break;
  await wait(2000);
 }
 console.log(`${cat}: +${added} (${Object.keys(stores).length} בסך הכל)`);
 await writeFile(OUT,JSON.stringify({source:'storecensus.com',at:new Date().toISOString(),stores},null,1));
}
