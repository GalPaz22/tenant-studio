import {fetchPublic} from '../discover.mjs';
import {normalizeRecord} from './catalog.mjs';
import {hash} from './hash.mjs';

const FIELDS='id,name,permalink,sku,description,short_description,price,regular_price,sale_price,prices,stock_status,is_in_stock,is_on_backorder,status,catalog_visibility,on_sale,images,categories,tags,attributes,variations,brands,total_sales,featured,dimensions,weight';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// A full, bounded traversal, never a sample. No writes occur until every page
// and the inventory check have succeeded. Keys go only to the configured origin.
export async function fetchWooCatalog({url,key,secret},{fetchSource=(url,options)=>fetchPublic(url,0,options),sleep=pause,onProgress=async()=>{},concurrency=3,max=100000}={}){
 const origin=new URL(url).origin;
 if(new URL(url).protocol!=='https:'||new URL(url).username||new URL(url).password)throw Error('נדרשת כתובת חנות HTTPS');
 const authorized=!!(key&&secret),headers=authorized?{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64')}:{};
 const source=authorized?'woocommerce-rest':'woocommerce-public-verified';
 const page=async(path,n,fields)=>{
  const u=new URL(path,origin);u.search=new URLSearchParams({per_page:'100',page:String(n),orderby:'id',order:'asc',_fields:fields,...(authorized&&path.includes('/wc/v3/')?{status:'publish'}:{})}).toString();
  for(let attempt=0;;attempt++){
   try{
    const r=await fetchSource(u.href,{headers,maxBytes:16*1024*1024,includeResponse:true});
    const rows=JSON.parse(r.body),total=Number(r.headers['x-wp-total']),pages=Number(r.headers['x-wp-totalpages']);
    if(!Array.isArray(rows)||!Number.isInteger(total)||total<0||total>max||!Number.isInteger(pages)||pages<0||pages!==Math.ceil(total/100))throw Error('מקור המוצרים אינו מספק ספירה מלאה ואמינה');
    return {rows,total,pages};
   }catch(error){if(attempt>=3||!/HTTP (429|5\d\d)|timeout|ECONNRESET|ETIMEDOUT/i.test(error.message))throw error;await sleep(1000*2**attempt);}
  }
 };
 const traverse=async(path,fields,phase)=>{
  const first=await page(path,1,fields),all=[...first.rows];
  await onProgress({phase,fetched:all.length,total:first.total});
  for(let start=2;start<=first.pages;start+=concurrency){
   const results=await Promise.all(Array.from({length:Math.min(concurrency,first.pages-start+1)},(_,i)=>page(path,start+i,fields)));
   for(const result of results){if(result.total!==first.total||result.pages!==first.pages)throw Error('הקטלוג השתנה בזמן הקריאה; הריצה תנסה שוב');all.push(...result.rows);}
   await onProgress({phase,fetched:all.length,total:first.total});
  }
  const ids=new Set(all.map(row=>String(row.id)));
  if(ids.size!==first.total||all.length!==first.total||ids.has('undefined'))throw Error('קריאת הקטלוג אינה מלאה או כוללת מזהים כפולים');
  const last=await page(path,1,'id');
  if(last.total!==first.total||JSON.stringify(last.rows.map(r=>r.id))!==JSON.stringify(first.rows.map(r=>r.id)))throw Error('רשימת המוצרים השתנתה בזמן הקריאה; הריצה תנסה שוב');
  return all;
 };
 const rows=await traverse(authorized?'/wp-json/wc/v3/products':'/wp-json/wc/store/v1/products',FIELDS,'fetching');
 if(!authorized){
  // Store API may hide sold-out/hidden products. Compare the complete published
  // WordPress ID set, not just its count; refuse to call a filtered feed full.
  const published=await traverse('/wp-json/wp/v2/product','id','verifying'),ids=new Set(rows.map(r=>String(r.id)));
  if(published.length!==ids.size||published.some(r=>!ids.has(String(r.id))))throw Error('הפיד הציבורי מסתיר חלק מהקטלוג. יש לחבר מפתחות WooCommerce עם הרשאת קריאה לסנכרון מלא');
 }
 const at=new Date().toISOString();
 const products=rows.map(row=>{
  const p=normalizeRecord(row,'woocommerce',origin,source,at);
  if(row.is_on_backorder===true||row.stock_status==='onbackorder')p.stockStatus='onbackorder';
  const sourceContentHash=hash([p.name,p.description,p.sku,p.tags,p.specifications,p.brand,p.variants]);
  return {...p,sourceContentHash,catalog_visibility:row.catalog_visibility||'visible',onSale:row.on_sale===true,...(row.total_sales!==undefined?{total_sales:Number(row.total_sales)||0}:{})};
 });
 return {products,source,scope:'all-published-products',complete:true};
}

export const wooId=id=>String(id??'').replace(/^woo_product_/,'').split(':').pop();
export const CATALOG_SOURCE_FIELDS=['name','title','numericId','sku','url','image','images','price','regularPrice','regular_price','currency','stockStatus','stock_status','status','catalog_visibility','description','categories','tags','specifications','brand','variants','onSale','notInStore','sourceContentHash','total_sales'];
// Preserve document IDs, manual visibility/boosts, AI fields and external keys.
// Only source-owned fields are replaced; unchanged products need no write.
export function catalogChanges(existing,products,{at=new Date(),runId}={}){
 const byId=new Map(),seen=new Set(),writes=[],counts={fetched:products.length,added:0,updated:0,unchanged:0,removed:0};
 for(const d of existing){const id=wooId(d.numericId||d.id);if(byId.has(id))throw Error('קיימים מזהי מוצר כפולים במסד; נדרש איחוד לפני הסנכרון');byId.set(id,d);}
 const prefixed=existing.filter(d=>String(d.id).startsWith('woo_product_')).length>existing.length/2;
 for(const p of products){
  const id=wooId(p.id),old=byId.get(id);seen.add(id);
  const fields={name:p.name,title:p.name,numericId:id,sku:p.sku,url:p.url,image:p.image||null,images:p.images.map(src=>({src})),price:p.price,regularPrice:p.regularPrice,regular_price:p.regularPrice,currency:p.currency,stockStatus:p.stockStatus,stock_status:p.stockStatus,status:p.status,catalog_visibility:p.catalog_visibility,description:p.description,categories:p.categories,tags:p.tags,specifications:p.specifications,brand:p.brand,variants:p.variants,onSale:p.onSale,notInStore:false,sourceContentHash:p.sourceContentHash,...(p.total_sales!==undefined?{total_sales:p.total_sales}:{})};
  const digest=hash(fields);
  const current=old&&Object.fromEntries(Object.keys(fields).map(k=>[k,old[k]]));
  if(old?.catalogSyncHash===digest&&hash(current)===digest){counts.unchanged++;continue;}
  const nativeId=old?.id??(prefixed?'woo_product_'+id:Number(id));
  writes.push({updateOne:{filter:old?{_id:old._id}:{id:nativeId},update:{$set:{...fields,catalogSyncHash:digest,catalogSyncRunId:runId,fetchedAt:at,catalogSyncedAt:at},$unset:{pageCheck:''},...(!old?{$setOnInsert:{id:nativeId,source:'catalog-sync'}}:{})},upsert:!old}});
  counts[old?'updated':'added']++;
 }
 for(const old of existing)if(!seen.has(wooId(old.numericId||old.id))&&old.notInStore!==true){
  writes.push({updateOne:{filter:{_id:old._id},update:{$set:{notInStore:true,catalogSyncedAt:at,catalogSyncRunId:runId}}}});counts.removed++;
 }
 return {writes,counts};
}
