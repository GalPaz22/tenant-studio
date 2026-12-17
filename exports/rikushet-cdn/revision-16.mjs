// Revision 16 (studio only): three products the store sells that search could not show (sync check 02.12).
// 1. "תיק נסיעות | צ׳ימידן": the store writes צ׳ימידן with a geresh, so "צימידן" never matched it as text → spelling tags.
// 2. "כירת גז ניידת" (new 02.12): revision 14 rewrote every כירת גז query to גזייה, so the product was unreachable by its own
//    name. The rewrite is removed; גזייה products carry the כירת גז phrasings as tags instead, so both kinds come up.
// 3. "שק שינה איכותי" ₪319: one card per title hid a different product with the same title (₪279). Cards with the store's
//    own numeric codes and different prices are now separate products; colour variants (CODE_colour) still collapse.
const ROOT='/Users/galpaz/Desktop/tenant-studio',ID='5abfb35b-d727-4424-a8b1-ad3dc1940a59';
const {createStore}=await import(ROOT+'/store.mjs'),{validateHooks,createHookRunner}=await import(ROOT+'/core/tenant-hooks.mjs');
const store=createStore(ROOT+'/data'),p=await store.read(ID);
if(String(p.revisions.at(-1).note||'').startsWith('שלושה מוצרים'))p.revisions.pop();
const prev=p.revisions.at(-1),at=new Date().toISOString(),profile=structuredClone(prev.profile),h=profile.hooks;
const swap=(code,from,to,what)=>{if(!code.includes(from))throw Error('unexpected '+what+' shape');return code.replace(from,to);};

// 2. rewriteQuery: drop the כירת גז → גזייה rule (revision 14).
const rw=h.rewriteQuery.code,start=rw.indexOf('  // Gas camping stove'),end=rw.indexOf("return 'גזייה';",start);
if(start<0||end<0)throw Error('gas rule not found');
h.rewriteQuery={...h.rewriteQuery,code:rw.slice(0,start)+rw.slice(end+"return 'גזייה';".length).replace(/^\n/,''),note:h.rewriteQuery.note.replace('; כירת גז / כיריים גז → גזייה',''),updatedAt:at};

// 1 + 2. transformProduct: spelling and phrasing tags.
h.transformProduct={...h.transformProduct,updatedAt:at,note:h.transformProduct.note+'; צ׳ימידן/צימידן, גזייה ↔ כירת גז',code:swap(h.transformProduct.code,
 "    [/north face/i, ['northface', 'the north face', 'נורת׳ פייס']]\n  ];",
 "    [/north face/i, ['northface', 'the north face', 'נורת׳ פייס']],\n"+
 "    // The store writes צ׳ימידן with a geresh; shoppers type צימידן (sync check 02.12).\n"+
 "    [/צ[׳'’]?י?ימידן|צימידן/, ['צימידן', 'צ׳ימידן', 'ציימידן']],\n"+
 "    // Camping gas stoves: the store says גזייה, shoppers also say כירת גז (and a product is titled so).\n"+
 "    [/גזיי?ה|גזיות|כיר(ת|ה|יים) ?ל?גז/, ['גזייה', 'גזיה', 'כירת גז', 'כיריים גז', 'כירה', 'כירת גז ניידת', 'כירה ניידת', 'גז נייד', 'גז לקמפינג']]\n  ];",'transformProduct')};

// 3. rerank: same title collapses only for colour variants or the same price.
h.rerank={...h.rerank,updatedAt:at,note:h.rerank.note+'; מוצרים שונים עם אותה כותרת (קוד מספרי, מחיר אחר) מוצגים בנפרד',code:swap(h.rerank.code,
 "  const seen = new Set(), ids = [];\n  for (const m of order) {\n    const t = String(m.title || '').replace(/\\s+/g, ' ').trim().toLowerCase();\n    if (t && seen.has(t)) continue;\n    seen.add(t);\n    ids.push(m.id);\n  }",
 "  // A store code without a colour suffix is its own product: same title at another price is a different product.\n"+
 "  const seen = new Map(), ids = [];\n  for (const m of order) {\n    const t = String(m.title || '').replace(/\\s+/g, ' ').trim().toLowerCase();\n"+
 "    const own = !String(m.id).includes('_'), price = Number(m.price);\n"+
 "    const shown = t ? seen.get(t) || [] : [];\n"+
 "    if (shown.some(s => (!own && !s.own) || s.price === price)) continue;\n"+
 "    if (t) seen.set(t, [...shown, { own, price }]);\n    ids.push(m.id);\n  }",'rerank')};

// 1. Type: search keeps the type it reads from the query, so a צ׳ימידן titled "תיק נסיעות" (type תיק) was filtered out of צימידן.
h.transformProduct.code=swap(h.transformProduct.code,
 "function transformProduct(product, ctx) { return rikushetThermalVocabulary(rikushetBaseTransformProduct(product, ctx)); }",
 "function rikushetDuffelType(product) { return /צ[׳'’]?י?ימידן|צימידן/.test(String(product.title || '')) ? { ...product, productType: 'צימידן' } : product; }\n"+
 "function transformProduct(product, ctx) { return rikushetDuffelType(rikushetThermalVocabulary(rikushetBaseTransformProduct(product, ctx))); }",'transformProduct entry');
// Filler rule (revision 8) named the luggage scale with a leading zero; production's id is 1800000001.
h.rerank.code=swap(h.rerank.code,"'01800000001', '10101800001'","'01800000001', '1800000001', '10101800001'",'filler');
// The luggage scale was in the studio twice (01800000001 and 1800000001, same page); production holds one product.
const dupe=p.productCards.findIndex(c=>c.id==='01800000001');
if(dupe>=0&&p.productCards.some(c=>c.id==='1800000001'))p.productCards.splice(dupe,1);

validateHooks(profile.hooks,profile.hookData);
p.revisions.push({number:prev.number+1,profile,note:'שלושה מוצרים שלא הופיעו בחיפוש: צ׳ימידן, כירת גז ניידת, שני מוצרים עם אותה כותרת',changes:['hooks'],createdAt:at});
p.events.push({text:`גרסה ${prev.number+1}: צ׳ימידן, כירת גז ניידת, מוצרים שונים עם אותה כותרת`,at});p.events=p.events.slice(-100);p.updatedAt=at;
await store.save(p);console.log('revision',prev.number+1,'saved');
const r=createHookRunner(profile.hooks,profile.hookData,{tenant:ID});
try{
 for(const q of ['כירת גז','כיריים גז','כירת גז ניידת','גזיה','גז פלפל','מזרון שטח'])console.log(JSON.stringify(q),'→',JSON.stringify(await r.rewriteQuery(q)));
 const titles=['תיק נסיעות | צ׳ימידן','גזייה | volcano','כירת גז ניידת','שק שינה'],out=await r.transformProducts(titles.map((title,i)=>({id:'x'+i,title,tags:[]})));
 out.forEach((x,i)=>console.log(titles[i],'→',x.tags.join(', ')));
}finally{r.close();}
