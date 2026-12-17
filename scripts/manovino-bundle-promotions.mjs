import {load} from 'cheerio';
import {mkdir,writeFile} from 'node:fs/promises';
const root='https://www.manovino.co.il',dir='reports/manovino-missed-bundles-2026-11-21';
const specs=[{id:'3850',path:'/shop/sales/3-for-129',quantity:3,price:129.9},{id:'3851',path:'/shop/sales/3-for-109',quantity:3,price:109.9},{id:'3852',path:'/shop/sales/2-for-149',quantity:2,price:149.9},{id:'7737',path:'/shop/sales/2-for-209',quantity:2,price:219},{id:'4035',path:'/shop/sales/2-for-110',quantity:2,price:109.9}];
const products=new Map(),offers=new Map(),categories=[];
const parseLabel=s=>{const text=s.replace(/\s+/g,' ').trim();const m=text.match(/(\d+)\s*ב\s*[-–]?\s*(\d+(?:\.\d+)?)/)||text.match(/(?:^|\|)\s*(\d+)\s*[-–]\s*(\d+(?:\.\d+)?)/);return m?{quantity:Number(m[1]),price:Number(m[2]),label:text}:null;};
await mkdir(dir+'/public-pages',{recursive:true});
let index=0;
async function worker(){while(index<specs.length){const spec=specs[index++],seen=new Set(),pages=[];let complete=false;
 for(let page=1;page<=20;page++){
  const url=root+spec.path+(page>1?'?pageNum='+page:'');let html;
  for(let attempt=0;attempt<2;attempt++){try{const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);html=await r.text();break;}catch(e){if(attempt===1)throw e;}}
  await writeFile(`${dir}/public-pages/category-${spec.id}-page-${page}.html`,html);
  const $=load(html),cards=$('[item-id]');let fresh=0;
  cards.each((_,el)=>{const x=$(el),id=x.attr('item-id');if(!id)return;if(!seen.has(id)){seen.add(id);fresh++;}
   const previous=products.get(id),p=previous||{id,name:x.find('.itemTitle').first().text().trim(),price:Number(x.find('.finalPrice').first().attr('data-price'))||null,url:new URL(x.find('a.item-image').attr('href')||'',root).href,categories:[],offers:[]};
   if(!p.categories.includes(spec.id))p.categories.push(spec.id);
   x.find('.productLabelImg').each((_,label)=>{const l=$(label),parsed=parseLabel(l.find('img').attr('alt')||''),offerId=(l.attr('class')||'').match(/offer-(\d+)/)?.[1];if(!parsed||!offerId||parsed.quantity<2)return;
    const o=offers.get(offerId)||{id:offerId,...parsed,productIds:[]};if(!o.productIds.includes(id))o.productIds.push(id);offers.set(offerId,o);if(!p.offers.includes(offerId))p.offers.push(offerId);
   });products.set(id,p);
  });
  pages.push({page,url,cards:cards.length,fresh,hasMore:$('.loadMoreItems').length>0,title:$('h1').first().text().trim()});
  if(!$('.loadMoreItems').length){complete=true;break;}if(!fresh)throw Error('Repeated pagination '+spec.id+' page '+page);
 }
 if(!complete)throw Error('Incomplete category '+spec.id);
 categories.push({...spec,title:pages[0].title,pages,productIds:[...seen],complete});console.log(JSON.stringify({category:spec.id,title:pages[0].title,products:seen.size,pages:pages.length,complete}));
}}
await Promise.all(Array.from({length:3},worker));
const data={checkedAt:new Date().toISOString(),base:root,categories,offers:[...offers.values()],products:[...products.values()],historicalValidity:'Current public category membership and labels; no dated promotion history is assumed.'};
await writeFile(dir+'/live-promotions.json',JSON.stringify(data,null,2));console.log(JSON.stringify({complete:true,products:products.size,offers:data.offers.map(o=>({...o,productIds:o.productIds.length}))},null,2));
