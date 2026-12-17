// A tenant-only repair: broad thermal clothing gets useful category coverage; specific requests keep their intent.
export function rikushetIsThermalWear(product){
 const t=String(product.title||product.name||'').toLowerCase();
 return /חולצ|גופיי|מכנס|גטקס|גרב|מעיל|כובע|כפפ|בלקלאוו|חם צוואר|ביגוד/.test(t)&&/(^|[^א-תa-z])[תט]רמי(?:ת|ות|ים)?(?=$|[^א-תa-z])|תרמולייט|thermal|thermolite/i.test(t);
}
export function rikushetThermalVocabulary(product){
 if(!rikushetIsThermalWear(product))return product;
 const tags=Array.isArray(product.tags)?[...product.tags]:[],add=t=>{if(!tags.includes(t))tags.push(t);};
 for(const t of ['תרמי','תרמית','תרמיים','תרמיות','טרמי','ביגוד תרמי'])add(t);
 const title=String(product.title||product.name||'');
 if(/נשים|יוניסקס|יונסיקס|unisex/i.test(title))for(const t of ['נשים','לנשים'])add(t);
 if(/גברים|יוניסקס|יונסיקס|unisex/i.test(title))for(const t of ['גברים','לגברים'])add(t);
 return {...product,tags};
}
export function rikushetThermalOrder(matches,query){
 const q=String(query||'').toLowerCase().replace(/[׳״’'"`]/g,'').replace(/\s+/g,' ').trim();
 const thermal=/(^|\s)[תט]רמי(?:ת|ות|ים)?(?=$|\s)/.test(q);
 if(thermal){
  const shirt=/חולצ|גופיי/.test(q),pants=/מכנס|גטקס/.test(q),socks=/גרב/.test(q),bottle=/בקבוק/.test(q);
  if(shirt||pants||socks||bottle)matches=matches.filter(p=>{const t=String(p.title||p.name||'');return bottle&&/בקבוק/.test(t)||rikushetIsThermalWear(p)&&(shirt&&/חולצ|גופיי/.test(t)||pants&&/מכנס|גטקס/.test(t)||socks&&/גרב/.test(t));});
 }
 // Audience / clothing requests need an actual thermal garment. A backpack is not thermal wear (תרמיל ≠ תרמי).
 if(thermal&&/ביגוד|(^|\s)ל?נשים(?=$|\s)|(^|\s)ל?גברים(?=$|\s)/.test(q)&&!/בקבוק|תרמוס|טרמוס|כוס|מימיה|מימייה/.test(q))matches=matches.filter(rikushetIsThermalWear);
 const broad=q.replace(/(^|\s)ל?(?:נשים|גברים)(?=$|\s)/g,' ').replace(/\s+/g,' ').trim();
 if(!/^(?:ביגוד\s+)?[תט]רמי(?:ת|ות|ים)?$/.test(broad))return matches;
 const shirts=[],pants=[],socks=[],otherWear=[],other=[];
 for(const p of matches){
  const t=String(p.title||p.name||'');
  if(/חולצ|גופיי/.test(t)&&/[תט]רמי|תרמולייט|thermal|thermolite/i.test(t))shirts.push(p);
  else if(/מכנס|גטקס/.test(t)&&/[תט]רמי|תרמולייט|thermal|thermolite/i.test(t))pants.push(p);
  else if(/גרב/.test(t)&&/[תט]רמי|תרמולייט|thermal|thermolite/i.test(t))socks.push(p);
  else if(/כובע|כפפ|בלקלאוו|חם צוואר|ביגוד/.test(t)&&/[תט]רמי|תרמולייט|thermal|thermolite/i.test(t))otherWear.push(p);
  else other.push(p);
 }
 const first=[];
 for(let i=0;i<Math.max(shirts.length,pants.length,socks.length);i++)for(const list of [shirts,pants,socks])if(list[i])first.push(list[i]);
 return [...first,...otherWear,...other];
}
export function withRikushetSearchFix(profile,{at=new Date().toISOString()}={}){
 const next=structuredClone(profile);
 // Literal matches with adequate coverage answer from the index; sparse and complex requests retain expansion.
 next.pipeline={...next.pipeline,expansion:'sparse',expandBelow:8};
 next.hookData={...next.hookData,rikushetSearchRules:{...next.hookData?.rikushetSearchRules,thermalClothingFirst:true,fastLiteralSearch:true,version:'2026-11-19'}};
 const old=next.hooks.rerank.code;
 if(old.includes('function rikushetSearchBaseRerank('))throw Error('Repair already applied');
 next.hooks.rerank={...next.hooks.rerank,updatedAt:at,note:'תרמי כללי: גיוון ביגוד לפני מכלי שתייה; בקשת ביגוד תרמי אינה תרמיל או פליז',code:old.replace(/function\s+rerank\s*\(/,'function rikushetSearchBaseRerank(')+'\n'+rikushetIsThermalWear.toString()+'\n'+rikushetThermalOrder.toString()+'\nfunction rerank(matches, query, ctx) { const ids = rikushetSearchBaseRerank(matches, query, ctx); const byId = new Map(matches.map(p => [String(p.id), p])); return rikushetThermalOrder(ids.map(id => byId.get(String(id))).filter(Boolean), query).map(p => p.id); }'};
 const transform=next.hooks.transformProduct.code;
 next.hooks.transformProduct={...next.hooks.transformProduct,updatedAt:at,note:'מילות חיפוש תרמי/תרמית וקהל מפורש בכותרת, רק לביגוד תרמי אמיתי',code:transform.replace(/function\s+transformProduct\s*\(/,'function rikushetBaseTransformProduct(')+'\n'+rikushetIsThermalWear.toString()+'\n'+rikushetThermalVocabulary.toString()+'\nfunction transformProduct(product, ctx) { return rikushetThermalVocabulary(rikushetBaseTransformProduct(product, ctx)); }'};
 return next;
}
