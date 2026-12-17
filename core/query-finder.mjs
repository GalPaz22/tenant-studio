// Finds the searches to quote in a pitch: real things this store's shoppers type that its search gets wrong.
// No typos, keyboard-layout tricks or nonsense words: a store owner dismisses those. What convinces is a plain search
// for something the store sells that comes back empty or irrelevant, best of all next to a near-identical wording that
// works ("מעיל פרווה" finds 12 coats, "מעילי פרווה" finds nothing).
// The model proposes candidates, every candidate is searched on the store's own results page, and only verified
// failures are kept. What Gal keeps, drops or adds is remembered and shown to the model next time.
import {navTerms,catalogSample,junkQuery,norm,judge,titleMatches} from './prospect.mjs';

const clean=s=>String(s||'').replace(/\s+/g,' ').trim();

export function finderPrompt({title,host,nav,products,known=[],learned={},limit=18}){
 const liked=(learned.liked||[]).slice(-25),rejected=(learned.rejected||[]).slice(-25);
 return `You help a search company show an Israeli online store that its on-site search loses sales.
Propose searches this store's real shoppers would type, that a good search must answer, and that a weak keyword search
(exact word match, no morphology, no synonyms) is likely to get wrong.

Store: ${title} (${host})
Menu: ${nav.join(' | ')||'—'}
Products seen on the site: ${products.slice(0,70).map(p=>[p.title,p.type,p.brand].filter(Boolean).join(' · ')).join('\n')||'—'}
${known.length?`Searches already tried on this store and what came back:\n${known.map(k=>`- "${k.q}": ${k.count===0?'0 results':`${k.count} results`}${k.pass===false?' (bad)':k.pass?' (good)':''}`).join('\n')}`:''}

Write ${limit} candidates. Each must be about something this store clearly sells (it appears in the menu or products above).
Good kinds of candidates:
- the other number of the store's own wording: plural ↔ singular, construct form ("מעיל פרווה" ↔ "מעילי פרווה", "ספל" ↔ "ספלים", "כרית נוי" ↔ "כריות נוי")
- the everyday word shoppers use instead of the catalog word ("כוס" for "ספל", "שידה" for "קומודה", "סניקרס" for "נעלי ספורט")
- product type + one attribute shoppers care about ("שמלה שחורה ארוכה", "סיר נירוסטה גדול", "מזוודה קלה")
- a brand or model written the way Israelis type it, in Hebrew letters or in English
- a short need ("מתנה לבייבי שאוור", "צעצוע לגיל שנתיים") when the store sells for it
Never: spelling mistakes, keyboard-layout gibberish, a ה/ו/ב/ל prefix glued on, nonsense words, SKUs, the store's own name, anything the store does not sell.
Hebrew mostly, 1-4 words, written exactly as a shopper types (no quotes, no punctuation).
For each, "base" is the store's own wording of the same thing (the menu or product word it varies), or "" if none.
${liked.length?`Gal (the founder) picked searches like these before — aim for this style:\n${liked.map(x=>`- ${x.q}${x.store?` (${x.store})`:''}`).join('\n')}`:''}
${rejected.length?`Gal threw away searches like these — avoid this style:\n${rejected.map(x=>`- ${x.q}`).join('\n')}`:''}
Return JSON only: {"queries":[{"q":"...","base":"...","why":"one short Hebrew line: why a shopper types this"}]}`;
}

// Titles that show up for most different searches are page furniture (a mega-menu, "best sellers"), not results.
export function dropFurniture(reads){
 const lists=reads.filter(r=>r.measurable&&r.count>0);if(lists.length<4)return reads;
 const seen=new Map();for(const r of lists)for(const t of new Set(r.titles))seen.set(t,(seen.get(t)||0)+1);
 const furniture=new Set([...seen].filter(([,n])=>n/lists.length>0.5).map(([t])=>t));
 if(!furniture.size)return reads;
 return reads.map(r=>{
  if(!r.measurable||!r.count)return r;const titles=r.titles.filter(t=>!furniture.has(t));
  // Nothing left but furniture and no "no results" message: we cannot tell what the shopper saw.
  return titles.length?{...r,titles,count:Math.min(r.count,titles.length)}:{...r,measurable:false,furnitureOnly:true};
 });
}

// How strong a failure is as proof, 0 = not a failure.
//   100: the store says "no results" while its own wording of the same thing finds products
//    80: "no results" for something the store sells
//    60: results, but the model judged them unrelated
export function strength(r,base){
 if(!r.measurable||r.pass!==false)return 0;
 if(r.count===0)return base?.measurable&&base.count>0?100:r.emptyMessage?80:70;
 // Irrelevance is claimed only on the model's verdict, never on the word-match fallback.
 return r.relevant==null?0:r.relevant===0?60:r.relevant<=1?45:0;
}

export async function findQueries(audit,{ask,get,read,learned={},want=4,onEvent=()=>{}}={}){
 if(!ask)throw Error('צריך מפתח Gemini כדי להציע שאילתות');
 const origin=audit.origin||`https://${audit.host}/`;
 let nav=[],products=[];
 try{const home=await get(origin);if(home.status===200)nav=navTerms(home.text);}catch{}
 try{products=await catalogSample(origin,audit.platform,get);}catch{}
 // Product titles the audit already saw are catalog evidence too.
 if(products.length<20)for(const r of audit.results||[])if(r.pass)for(const t of (r.titles||[]).slice(0,5))products.push({title:t,type:'',brand:''});
 const known=(audit.results||[]).filter(r=>['head','product','brand','synonym','natural','translit'].includes(r.kind)&&r.measurable).map(r=>({q:r.q,count:r.count,pass:r.pass}));
 onEvent({type:'plan'});
 const j=await ask(finderPrompt({title:audit.title||audit.host,host:audit.host,nav,products,known,learned}));
 const seen=new Set((learned.rejected||[]).filter(x=>x.host===audit.host).map(x=>norm(x.q)));
 const cands=(j?.queries||[]).map(x=>({q:clean(x.q).slice(0,50),base:clean(x.base).slice(0,50),why:clean(x.why).slice(0,120)}))
  .filter(x=>x.q&&x.q.split(' ').length<=5&&!junkQuery(x.q)&&!/\d{4,}/.test(x.q)&&!(norm(audit.title||'').includes(norm(x.q))&&norm(x.q).length>2))
  .filter(x=>!seen.has(norm(x.q))&&seen.add(norm(x.q))).slice(0,18);
 if(!cands.length)throw Error('המודל לא הציע שאילתות');
 // Each base wording is searched too: it shows the store does sell the thing.
 const bases=[...new Set(cands.map(c=>c.base).filter(b=>b&&!cands.some(c=>norm(c.q)===norm(b))))].slice(0,8);
 onEvent({type:'search',count:cands.length+bases.length});
 const reads=dropFurniture(await read([...cands.map(c=>c.q),...bases]));
 const byQ=new Map(reads.map(r=>[r.q,r]));
 const measured=reads.filter(r=>r.measurable);
 if(measured.length<Math.min(5,reads.length/2))return {queries:[],tried:reads.length,note:'דף התוצאות לא נקרא בצורה אמינה'};
 const knownText=[...nav,...products.map(p=>[p.title,p.type,p.brand].join(' '))].join(' | ');
 const judged=await judge(cands.map(c=>({...byQ.get(c.q),q:c.q,intent:c.why,kind:'natural'})),{ask});
 const out=judged.map((r,i)=>{
  const c=cands[i],b=c.base?byQ.get(c.base)||byQ.get(cands.find(x=>norm(x.q)===norm(c.base))?.q):null;
  // A zero only proves something when the store sells the thing: its own wording finds products, or the words show up
  // in its menu or products. "סקייטבורד" on a shoe store returning nothing is not a search failure.
  const proven=b?.measurable&&b.count>0,sold=proven||titleMatches(c.q,knownText);
  if(r.measurable&&r.count===0&&!sold)return {q:c.q,score:0};
  return {q:c.q,why:c.why,base:c.base||null,baseCount:b?.measurable?b.count:null,count:r.measurable?r.count:null,
   emptyMessage:!!r.emptyMessage,relevant:r.relevant??null,reason:r.reason||null,titles:(r.titles||[]).slice(0,3),score:strength(r,b)};
 }).filter(x=>x.score>0);
 // Strongest first; one query per base wording so the examples do not repeat themselves.
 out.sort((a,b)=>b.score-a.score);
 const picked=[],bases2=new Set();
 for(const x of out){const k=norm(x.base||x.q);if(bases2.has(k))continue;bases2.add(k);picked.push(x);if(picked.length>=want)break;}
 return {queries:picked,tried:reads.length,failed:out.length};
}

// The proof line Gal sees next to each suggestion.
export function proofLine(x){
 if(x.count===0&&x.baseCount>0)return `0 תוצאות, אבל "${x.base}" מחזיר ${x.baseCount}`;
 if(x.count===0)return x.emptyMessage?'האתר אומר "לא נמצאו תוצאות"':'0 תוצאות';
 return `${x.count} תוצאות לא קשורות${x.titles?.length?`: ${x.titles.slice(0,2).join(' · ')}`:''}`;
}

// Learning from Gal: suggestions he kept or added are good examples, suggestions he deleted are bad ones.
export function learnFrom(learned,{host,title,suggested=[],submitted=[]}){
 const s=new Set(suggested.map(norm)),u=new Set(submitted.map(norm)),at=new Date().toISOString();
 const liked=[...(learned.liked||[]),...submitted.map(q=>({q,store:title||host,host,at,own:!s.has(norm(q))}))];
 const rejected=[...(learned.rejected||[]),...suggested.filter(q=>!u.has(norm(q))).map(q=>({q,store:title||host,host,at}))];
 const uniq=a=>{const k=new Set();return a.reverse().filter(x=>!k.has(norm(x.q))&&k.add(norm(x.q))).reverse();};
 return {liked:uniq(liked).slice(-60),rejected:uniq(rejected).slice(-60)};
}
