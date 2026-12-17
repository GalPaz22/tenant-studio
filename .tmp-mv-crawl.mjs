import 'dotenv/config';
import {writeFileSync} from 'node:fs';
import {MongoClient} from 'mongodb';
const base='https://www.manovino.co.il';
const sections=['/shop','/shop/wines','/shop/alcohol','/shop/boxes-gifts','/shop/salegroup','/shop/sales','/shop/Coffeevino'];
const found=new Map();
const get=async u=>{for(let i=0;i<3;i++){try{const r=await fetch(u,{headers:{'User-Agent':'Mozilla/5.0'}});if(r.ok)return r.text();}catch{}await new Promise(r=>setTimeout(r,1500));}return '';};
for(const s of sections){let added=0;
  for(let p=1;p<200;p++){const h=await get(base+s+'?pageNum='+p);
    const boxes=[...h.matchAll(/item-id="(\d+)"[\s\S]*?href="([^"]+)"/g)];
    if(!boxes.length)break;
    for(const [,id,href] of boxes){if(!found.has(id)){found.set(id,new URL(href,base).href);added++;}}
    await new Promise(r=>setTimeout(r,150));}
  console.log(s,'total',found.size,'+',added);}
const c=await new MongoClient(process.env.MONGODB_URI).connect();
const rows=await c.db('manoVino').collection('products').find({},{projection:{id:1,hidden:1,hiddenReason:1,notInStore:1,stockStatus:1}}).toArray();
const byId=new Map(rows.map(r=>[String(r.id),r]));
const missing=[...found].filter(([id])=>!byId.has(id));
const hiddenOnSite=[...found].filter(([id])=>byId.get(id)?.hidden===true||byId.get(id)?.notInStore===true).map(([id,u])=>({id,u,...byId.get(id)}));
console.log('on site',found.size,'missing from db',missing.length,'hidden/notInStore but listed on site',hiddenOnSite.length);
console.log(missing.slice(0,30));
writeFileSync('/private/tmp/claude-501/s/489205505379/scratchpad/crawl.json',JSON.stringify({found:[...found],missing,hiddenOnSite},null,1));
await c.close();
