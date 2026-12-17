// Builds the harness fixtures: studio revision results for a few queries (results.json) and, for every product in
// them, the store's real card cut from the live site's own search page for that product's title (cards.json).
import 'dotenv/config';
import {readFile,writeFile} from 'node:fs/promises';
import {load} from 'cheerio';
import {createStudioSearch} from '../../core/studio-agent.mjs';
const p=JSON.parse(await readFile(new URL('../../data/3f506890-504c-4878-93e8-6d832c4b3fb4.json',import.meta.url),'utf8'));
const run=createStudioSearch(p,p.revisions.at(-1).profile),queries=process.argv.slice(2).length?process.argv.slice(2):['מיטה','שרפרף','מגדל למידה'];
const results={};
for(const q of queries){const r=await run(q,24);results[q]=r.matches.map(m=>({id:m.id,name:m.title,url:m.url,image:m.image,price:m.price,regularPrice:m.regularPrice,stockStatus:m.stockStatus,badges:m.badges||[]}));}
const cards={};let missing=[];
const ids=[...new Set(Object.values(results).flat().map(x=>x.id))],byId=new Map(Object.values(results).flat().map(x=>[x.id,x]));
const queue=[...ids];
// The native search misses some full titles (quotes, dashes), so shorter phrases of the title are tried too.
const phrases=title=>{const words=title.replace(/[“”"–\-()+]/g,' ').split(/\s+/).filter(Boolean);return [title,words.slice(0,3).join(' '),words.slice(0,2).join(' '),words[0]].filter((x,i,a)=>x&&a.indexOf(x)===i);};
await Promise.all([1,2,3].map(async()=>{while(queue.length){const id=queue.shift(),title=byId.get(id).name;
 for(const q of phrases(title)){for(const page of [1,2]){
  const r=await fetch('https://yashas-wood.co.il/'+(page>1?'page/'+page+'/':'')+'?s='+encodeURIComponent(q)+'&post_type=product',{headers:{'User-Agent':'Mozilla/5.0 (Macintosh) Chrome/130'}});const $=load(await r.text());
  const card=$('div.product-col').filter((_,e)=>$(e).find('.post-'+id).length>0).first();
  if(card.length){cards[id]=$.html(card);break;}}
  if(cards[id])break;}
 if(!cards[id])missing.push(id);}}));
await writeFile(new URL('./fixtures/results.json',import.meta.url),JSON.stringify(results,null,1));
await writeFile(new URL('./fixtures/cards.json',import.meta.url),JSON.stringify(cards));
console.log(JSON.stringify({queries:Object.fromEntries(Object.entries(results).map(([q,r])=>[q,r.length])),cards:Object.keys(cards).length,missing}));
process.exit(0);
