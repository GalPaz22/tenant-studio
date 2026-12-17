import {normalize,sellable} from './core.mjs';

// Membership comes from the merchant's product records, never from a model's guess.
export function taxonomySummary(products,{field,contains='',offset=0,limit=50,profile={}}={}){
 if(field!==undefined&&!['categories','collections'].includes(field))throw Error('יש לבחור categories או collections');
 if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>100)throw Error('טווח לא תקין');
 const counts=new Map(),coverage={categories:0,collections:0};
 for(const p of products){for(const key of ['categories','collections']){
  const values=new Set((p[key]||[]).filter(v=>typeof v==='string'&&v.trim()));if(values.size)coverage[key]++;
  for(const value of values){if(field&&field!==key)continue;const id=key+'\0'+value;
   let group=counts.get(id);if(!group){group={field:key,value,products:0,visible:0,sample:[]};counts.set(id,group);}
   group.products++;if(sellable(p,profile))group.visible++;
   if(group.sample.length<3)group.sample.push({id:p.id,title:p.title||p.name});
  }
 }}
 const q=normalize(contains),all=[...counts.values()].filter(g=>!q||normalize(g.value).includes(q)).sort((a,b)=>b.products-a.products||a.field.localeCompare(b.field)||a.value.localeCompare(b.value));
 return {total:all.length,offset,nextOffset:offset+limit<all.length?offset+limit:null,groups:all.slice(offset,offset+limit),coverage:{products:products.length,...coverage},source:'merchant-product-membership',notice:'רק שיוכים שסופקו במקור הנתונים; אין הסקת קולקציות מתגיות או משמות מוצרים'};
}
