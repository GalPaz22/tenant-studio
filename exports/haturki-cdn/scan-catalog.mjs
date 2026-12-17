// Scans haturki.com (Next.js + Youleap) into a fresh catalog: sitemap -> every /product/ page -> JSON-LD + breadcrumb.
//   node exports/haturki-cdn/scan-catalog.mjs [out.json]
import {writeFile} from 'node:fs/promises';
const BASE='https://www.haturki.com',UA={'user-agent':'Mozilla/5.0'};
const get=async(u,n=3)=>{for(let i=0;i<n;i++){try{const r=await fetch(u,{headers:UA});if(r.status===404)return null;if(r.ok)return await r.text();}catch{}await new Promise(r=>setTimeout(r,500*(i+1)));}return undefined;};
const urls=new Set();
for(let p=1;p<=30;p++){const x=await get(`${BASE}/sitemap.xml?page=${p}`);if(!x)break;for(const m of x.matchAll(/<loc>([^<]+)<\/loc>/g))if(/\/product\/[^/]+\/?$/.test(m[1]))urls.add(m[1]);}
console.log('product urls',urls.size);
const ld=h=>[...h.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map(m=>{try{return JSON.parse(m[1]);}catch{}}).filter(Boolean);
const out=[],failed=[],list=[...urls];let i=0;
async function one(u){
 const h=await get(u);if(h===null)return;if(!h){failed.push(u);return;}
 const j=ld(h),pr=j.find(x=>x['@type']==='Product'),bc=j.find(x=>x['@type']==='BreadcrumbList');
 if(!pr)return;
 const cats=(bc?.itemListElement||[]).slice(1,-1).map(x=>x.name).filter(Boolean);
 const idm=([].concat(pr.image||[])[0]||'').match(/\/product\/(prod_[A-Z0-9]{26})\//)?.[1]||(h.match(/prod_[A-Z0-9]{26}/)||[])[0];if(!idm)return;const id=Buffer.from(idm).toString();
 const o=Array.isArray(pr.offers)?pr.offers[0]:pr.offers||{};
 const price=o.price!=null?String(o.price):'';
 out.push(JSON.parse(JSON.stringify({id,name:pr.name,description:pr.description||'',categories:cats,tags:[],specifications:pr.brand?.name?{brand:pr.brand.name}:{},sku:pr.sku||'',url:decodeURI(u),image:[].concat(pr.image||[])[0]||'',price,regularPrice:price,stockStatus:/InStock/.test(o.availability||'')?'instock':'outofstock',status:'ACTIVE',hidden:'False'})));
}
await Promise.all(Array.from({length:8},async()=>{while(i<list.length){const u=list[i++];await one(u);if(i%400===0)console.log(i,out.length);}}));
for(const u of failed.splice(0))await one(u);
await writeFile(process.argv[2]||new URL('catalog.json',import.meta.url),JSON.stringify(out));
console.log('done',out.length,'failed',failed.length,'instock',out.filter(p=>p.stockStatus==='instock').length);
