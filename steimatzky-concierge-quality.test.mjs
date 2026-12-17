import {test} from 'node:test';import assert from 'node:assert/strict';
import {conciergeTurn,buildShopperPrompt} from './core/concierge.mjs';
import {steimatzkyTurnPolicy,steimatzkyCardAllowed} from './core/tenants/steimatzky/concierge-policy.mjs';
const make=()=>({id:'319319f4-d92b-442c-a3c5-20e27c8e2060',url:'https://www.steimatzky.co.il',name:'סטימצקי',concierge:{enabled:true,model:'gemini-3.5-flash-lite'},productCards:[
{id:'ocean',title:'אוקיינוס',stockStatus:'outofstock',categories:['ספרים'],description:'דיוויד אטנבורו וקולין באטפילד'},
{id:'other',title:'התנהגותם של בעלי החיים',stockStatus:'instock',categories:['ספרים'],description:'ספר טבע על בעלי חיים'},
{id:'berlin',title:'ברלין מדריך מטרופוליס',stockStatus:'instock',categories:['מדריכי טיולים'],description:'מדריך לעיר ברלין'},
{id:'tanzania',title:'טנזניה מדריך למטייל',stockStatus:'instock',categories:['מדריכי טיולים'],description:'טיול בטנזניה'},
{id:'book',title:'ילדי בית העץ 2',stockStatus:'instock',categories:['ספרי ילדים']},
{id:'game',title:'ילדי בית העץ המשחק',stockStatus:'instock',categories:['משחקים']},
{id:'hunger',title:'משחקי הרעב',stockStatus:'instock',categories:['ספרים']},
{id:'hidden',title:'כותר נסתר',stockStatus:'instock',hidden:true,categories:['ספרים']}
]});
const trigger={query:'אוקיינוס דיוויד אטנבורו קולין באטפילד',reason:'alternatives'};
test('exact-title restock refusal returns an honest text answer, no cards or model call',async()=>{
 let calls=0;const r=await conciergeTurn(make(),{message:'אני מחפש ספר מסוים ולא תחליף. מתי יהיה זמין?',trigger},async()=>{calls++;throw Error('must not call');});
 assert.equal(calls,0);assert.deepEqual(r.products,[]);assert.match(r.reply,/אין לי מידע מאומת/);assert.doesNotMatch(r.reply,/בעלי החיים/);
});
test('a refusal survives history; an explicit new request for alternatives releases it',()=>{
 const p=make(),history=[{role:'user',text:'אני לא רוצה חלופות'}];
 assert.equal(steimatzkyTurnPolicy(p,{history,message:'אז מה אפשר לעשות?',trigger}).alternativesAllowed,false);
 assert.equal(steimatzkyTurnPolicy(p,{history,message:'בעצם תציע חלופה',trigger}).alternativesAllowed,true);
 assert.equal(steimatzkyTurnPolicy(p,{message:'רק את הספר המקורי',trigger}).alternativesAllowed,false);
});
test('a travel destination and a requested game are preserved without confusing Hunger Games',()=>{
 const p=make(),trip=steimatzkyTurnPolicy(p,{message:'מדריך טיולים טנזניה'}),game=steimatzkyTurnPolicy(p,{message:'ילדי בית העץ משחק'});
 assert.equal(steimatzkyCardAllowed(p.productCards[2],trip),false);assert.equal(steimatzkyCardAllowed(p.productCards[3],trip),true);
 assert.equal(steimatzkyCardAllowed(p.productCards[4],game),false);assert.equal(steimatzkyCardAllowed(p.productCards[5],game),true);
 const hunger=steimatzkyTurnPolicy(p,{message:'משחקי הרעב'});assert.equal(hunger.game,false);assert.equal(steimatzkyCardAllowed(p.productCards[6],hunger),true);
});
test('unrelated candidates are not streamed as recommendations and final violations are corrected',async()=>{
 const p=make(),events=[];let n=0;
 const model=async()=>++n===1?{tools:[{name:'search_catalog',query:'מדריך טיולים'}]}:n===2?{message:'הנה ברלין',present:['berlin']}:{message:'לא מצאתי מדריך מתאים לטנזניה. תרצה ספר מסעות על האזור?',present:[]};
 const r=await conciergeTurn(p,{message:'מדריך טיולים טנזניה'},model,{search:async()=>({matches:[p.productCards[2]],total:1,metadata:{phase:'lexical'}}),onEvent:e=>events.push(e)});
 assert.equal(n,3);assert.deepEqual(r.products,[]);assert.equal(events.filter(e=>e.type==='products').length,0);
});
test('a final selected product must have been read in this turn, even when it exists in the catalog',async()=>{
 let n=0;const r=await conciergeTurn(make(),{message:'ספר על טבע'},async()=>++n===1?{message:'הנה ספר',present:['other']}:{message:'איזה נושא בטבע מעניין אותך?',present:[]});
 assert.equal(n,2);assert.deepEqual(r.products,[]);
});
test('an exact verified card is retained; hidden products cannot be recommended',async()=>{
 const p=make();let n=0;const r=await conciergeTurn(p,{message:'ילדי בית העץ משחק'},async()=>++n===1?{tools:[{name:'search_catalog',query:'ילדי בית העץ משחק'}]}:{message:'מצאתי את המשחק.',present:['game']},{search:async()=>({matches:[p.productCards[5],p.productCards[7]],total:2,metadata:{phase:'lexical'}})});
 assert.deepEqual(r.products.map(p=>p.id),['game']);
 assert.equal(steimatzkyCardAllowed(p.productCards[7],steimatzkyTurnPolicy(p,{message:'כותר נסתר'})),false);
});
test('the no-alternatives rule prevents the alternative tool, not just final cards',async()=>{
 let n=0,searchCalls=0;const p=make();const r=await conciergeTurn(p,{message:'לא רוצה חלופות',trigger},async()=>++n===1?{tools:[{name:'find_alternatives',query:'טבע'}]}:{message:'הבנתי. אמשיך רק עם הכותר המבוקש.',present:[]},{search:async()=>{searchCalls++;throw Error('must not run');}});
 assert.equal(searchCalls,0);assert.deepEqual(r.products,[]);
});
test('tenant rules do not alter another merchant and allow clarification without product padding',async()=>{
 const p=make();p.id='other-store';p.url='https://other.example';assert.equal(steimatzkyTurnPolicy(p,{message:'לא רוצה חלופות'}),null);
 assert.doesNotMatch(buildShopperPrompt(p),/כללי תשובה מחייבים — סטימצקי/);
 const q=make();let calls=0;const r=await conciergeTurn(q,{message:'תמרה יובל ג׳ונס'},async()=>{calls++;return {message:'מה שם הספר שחיפשת?',present:[]};});
 assert.equal(calls,1);assert.deepEqual(r.products,[]);assert.match(buildShopperPrompt(q),/שאל שאלה קצרה אחת/);
});
