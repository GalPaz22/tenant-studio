import {setup} from './.tmp-shipi-diag.mjs';
const s=await setup();
const pink=s.products.find(p=>String(p.id)==='422262');
console.log('pink kind',pink.specifications?.shipiSearch,pink.productType,pink.stockStatus);
let r=await s.run('hoco y101');console.log('studio:',r.rq,r.total,r.list.map(x=>x.id));
s.hooks.close();
