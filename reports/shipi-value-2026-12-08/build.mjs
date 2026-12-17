import {readFile,writeFile} from 'node:fs/promises';
const R=JSON.parse(await readFile('analysis.json','utf8'));const N=R.native,S=R.semantix;
const ST=JSON.parse(await readFile('strict.json','utf8'));const EX=JSON.parse(await readFile('extra.json','utf8'));
const NV=JSON.parse(await readFile('native.json','utf8'));
const code=await readFile('build.mjs','utf8');
const zeroQ=new Set(NV.filter(x=>x.kind==='bought'&&x.valid&&x.zero).map(x=>x.q));
const resc=ST.strictTerms.filter(t=>zeroQ.has(t.q)).map(t=>({q:t.q,total:t.value,items:t.items.map(n=>({name:n}))}));
const sample=NV.filter(x=>x.kind==='sample'&&x.valid);
const r2=v=>Math.round(v*100)/100;
const meta=[{label:'build.mjs',value:code,type:'code',lang:'javascript'},{label:'Input',value:'Mongo db shipi (queries, product_clicks, cart, checkout_events), replay of shipi.co.il/?s= on '+new Date().toISOString().slice(0,10)}];
const summary=[{from:S.from,to:S.to,days:r2(S.days),searches:S.searches,searchers:S.searchers,siteOrders:S.siteOrders,siteRevenue:r2(S.siteRevenue),searchOrders:S.searchOrders,searchRevenue:r2(S.searchRevenue),searchRevShare:r2(S.searchRevenue/S.siteRevenue*1000)/1000,strictOrders:ST.strictOrders,strictValue:r2(ST.strictValue),rescuedOrders:resc.length,rescuedValue:r2(resc.reduce((a,o)=>a+o.total,0)),rescuedTerms:zeroQ.size,rescuedOrdersAll:S.purchased.filter(o=>zeroQ.has(o.q)).length,rescuedValueAll:r2(S.purchased.filter(o=>zeroQ.has(o.q)).reduce((a,o)=>a+o.total,0)),boughtTermsChecked:NV.filter(x=>x.kind==='bought'&&x.valid).length,zeroNativeOct:r2(N.zeroRate*1000)/1000,zeroNativeNow:sample.length?Math.round(sample.filter(x=>x.zero).length/sample.length*1000)/1000:null,zeroNativeSample:sample.length,zeroSemantix:Math.round(S.zeroRate*10000)/10000,p50ms:EX.latency.p50,p90ms:EX.latency.p90}];
const compare=[
 {key:'zero',label:'חיפושים בלי אף תוצאה',native:N.zeroRate,semantix:S.zeroRate,format:'pct',lowerBetter:'true'},
 {key:'click',label:'חיפושים עם לחיצה על מוצר',native:N.clickRate,semantix:S.clickRate,format:'pct',lowerBetter:'false'},
 {key:'cart',label:'חיפושים עם הוספה לסל',native:N.cartRate,semantix:S.cartRate,format:'pct',lowerBetter:'false'},
 {key:'buy',label:'חיפושים שהסתיימו בהזמנה',native:N.purchaseRate,semantix:S.purchaseRate,format:'pct',lowerBetter:'false'},
 {key:'searcherBuy',label:'מחפשים שהפכו לקונים',native:N.searcherBuy,semantix:S.searcherBuy,format:'pct',lowerBetter:'false'},
 {key:'aov',label:'סל ממוצע בהזמנה אחרי חיפוש',native:r2(N.aov),semantix:r2(S.aov),format:'ils',lowerBetter:'false'}
].map(r=>({...r,native:typeof r.native==='number'&&r.format!=='ils'?Math.round(r.native*10000)/10000:r.native,semantix:typeof r.semantix==='number'&&r.format!=='ils'?Math.round(r.semantix*10000)/10000:r.semantix}));
const weekly=Object.entries(EX.weeks).map(([w,v])=>({week:w.slice(8,10)+'.'+w.slice(5,7),orders:v.orders,revenue:r2(v.rev)}));
const by={};for(const o of resc){(by[o.q]??={query:o.q,value:0,orders:0,product:o.items[0]?.name||''}).value+=o.total;by[o.q].orders++;}
const rescued=Object.values(by).sort((a,b)=>b.value-a.value).slice(0,40).map(r=>({...r,value:r2(r.value),product:r.product.length>90?r.product.slice(0,88)+'…':r.product}));
const ML={text:'התאמת טקסט חכמה',llm:'הבנת שאלה במודל',spelling:'תיקון כתיב','llm-lexical':'תרגום/ניסוח מחדש'};
const bymode=Object.entries(ST.modes).map(([k,v])=>({method:ML[k]||k,value:r2(v)})).sort((a,b)=>b.value-a.value);
for(const [n,rows] of Object.entries({summary,compare,weekly,rescued,bymode}))await writeFile(`out/${n}.json`,JSON.stringify({rows,meta}));
console.log(JSON.stringify({summary,compare,weekly,bymode,rescuedTop:rescued.slice(0,8)},null,1));
