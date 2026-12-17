import {load} from 'cheerio';
import {normalizeRecord} from '../catalog.mjs';

export const TOYLAND_ORIGIN='https://www.toyland.co.il';
const amount=value=>{const m=String(value||'').replace(/,/g,'').match(/\d+(?:\.\d+)?/);return m?Number(m[0]):null;};

// Parse only the main all-products grid, never recommendations or footer cards.
// Unknown inventory stays unknown; an empty price stays empty.
export function parseToylandListing(html,url,{metadata={}}={}){
 const $=load(html),rows=[],errors=[];
 const total=amount($('.results').first().text());
 const cards=$('#bg_middle .layout_list_item[id^="item_id_"]');
 cards.each((_,element)=>{
  const el=$(element),id=el.attr('id').replace(/^item_id_/,''),name=el.find('h3.title,h4.title').first().text().replace(/\s+/g,' ').trim();
  const href=el.find('a[href*="/items/"]').first().attr('href')?.trim(),img=el.find('img').first();
  const image=img.attr('data-original')||img.attr('data-src')||img.attr('src'),price=amount(el.find('p.price').first().text()),regularPrice=amount(el.find('p.origin_price').first().text());
  if(!/^\d+$/.test(id)||!name||!href){errors.push({id,reason:'missing-identity-or-name'});return;}
  const productUrl=new URL(href,TOYLAND_ORIGIN);productUrl.search='';
  if(productUrl.origin!==TOYLAND_ORIGIN||!productUrl.pathname.startsWith('/items/')){errors.push({id,reason:'foreign-product-url'});return;}
  let brand=el.attr('data-brand-title')||metadata[id]?.brand_title||'';
  try{brand||=JSON.parse(el.find('.brand_json').first().text()).title||'';}catch{}
  const category=el.attr('data-category-title')||metadata[id]?.category_title||'';
  const raw={id,name,url:productUrl.href,image:image&&!image.startsWith('data:')?new URL(image,TOYLAND_ORIGIN).href:null,
   price,regularPrice,currency:'ILS',sku:el.attr('data-item-code')||metadata[id]?.code||'',brand,categories:category?[category]:[],
   images:el.find('.images').toArray().map(e=>$(e).text().trim()).filter(s=>s.startsWith('https://')),
   stockStatus:'unknown',description:name};
  try{rows.push(normalizeRecord(raw,'custom',TOYLAND_ORIGIN,url));}catch(e){errors.push({id,reason:e.message});}
 });
 let next=null;
 const nextHref=$('.pagination a.next_page,.pagination a[rel="next"]').first().attr('href');
 if(nextHref){const u=new URL(nextHref,TOYLAND_ORIGIN);if(u.origin===TOYLAND_ORIGIN&&u.searchParams.get('items')==='all')next=u.href;}
 return {total,cardCount:cards.length,rows,errors,next};
}
