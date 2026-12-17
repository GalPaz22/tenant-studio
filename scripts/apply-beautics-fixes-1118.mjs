// Beautics 18.11: "טופ" returns build-up/oil, "טופ מתפשט" misses the splash gel, "ראש הסרה קרבייט" leads with ceramic
// heads, "מק״ט 9219" finds nothing. Dry run prints before/after; --apply saves a revision and publishes (ask first).
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='b553bbf7-58f9-4412-b0d9-9a11fad0697b',file=resolve(root,'data',id+'.json');
export const REWRITE_MARK='/*fixes-1118*/',RERANK_MARK='/*fixes-1118*/';
// Runs first in rewriteQuery: a leading catalog-number word is dropped before a code ("מק״ט 9219" → "9219"); "טופ מתפשט"
// is the Tres Jolie splash gel, which is titled "ג'ל מתפשט … (splash gel)".
const REWRITE_PRE=`${REWRITE_MARK}
  query = String(query || '');
  query = query.replace(/^\\s*(?:מק["\\u05f4'\\u05f3]?ט|מקט|sku|מס(?:פר)?['\\u05f3.]?\\s*קטלוגי|קוד\\s*(?:מוצר|פריט)?)\\s*[:#.\\-]?\\s*(?=[a-z0-9\\-]*\\d)/i, '');
  query = query.replace(/(^|\\s)טופ\\s+(?:מתפשט|ספלאש|splash)(?=\\s|$)/gi, "$1ג'ל מתפשט");
`;
// Runs first in rerank: a bare "טופ" lists top coats only; a carbide query puts carbide-titled heads first and heads whose
// title says ceramic (and not carbide) last — the store files the same heads under both categories.
const RERANK_PRE=`${RERANK_MARK}
  var qq = (query || '').toLowerCase();
  var topWord = /(^|[^a-z\\u05d0-\\u05ea])(טופ|top)(?![a-z\\u05d0-\\u05ea])/;
  function isTopCoat(item) {
    var t = (item.title || '').toLowerCase();
    var cats = (item.categories || []).join('|').toLowerCase();
    if (/טופ\\s*ני+יל|top\\s*nail|טופ\\s*ספא|top[\\s-]*spa|top[\\s-]*it/.test(t) || /טופ ספא/.test(cats)) return false;
    if (/צבעים/.test(cats)) return false;
    var inTitle = topWord.test(t);
    if (!inTitle && /בייס|base|build up|בילד אפ|basic|בייסיק|primer|פריימר/.test(t)) return false;
    return inTitle || /(^|\\|)(טופים|טופים מנצנצים)(\\||$)/.test(cats);
  }
  if (topWord.test(qq) && !/\\d/.test(qq)) {
    var tops = [], restTop = [];
    for (var a = 0; a < matches.length; a++) (isTopCoat(matches[a]) ? tops : restTop).push(matches[a].id);
    if (tops.length >= 5) {
      var bare = /^\\s*(?:ה?טופ|טופים|top|top coat|טופ קואט)\\s*$/.test(qq);
      return bare ? tops : tops.concat(restTop);
    }
  }
  if (/קרביי[טד]|carbide/.test(qq) && !/קרמי|ceramic/.test(qq)) {
    var wantsRemoval = /הסר/.test(qq);
    var scored = matches.map(function (m, i) {
      var t = (m.title || '').toLowerCase(), carb = /קרביי[טד]|carbide/.test(t), ceramic = /קרמי|ceramic/.test(t);
      var s = (carb ? 2 : 0) + (wantsRemoval && /הסר/.test(t) ? 1 : 0) - (ceramic && !carb ? 5 : 0);
      return {id: m.id, s: s, i: i};
    });
    scored.sort(function (x, y) { return y.s - x.s || x.i - y.i; });
    return scored.map(function (x) { return x.id; });
  }
`;
export function withFixes(profile){
 const p=structuredClone(profile);
 const addAfterBrace=(src,pre,mark)=>src.includes(mark)?src:src.replace(/^(function\s+\w+\s*\([^)]*\)\s*\{)/,m=>m+'\n'+pre);
 p.hooks.rewriteQuery.code=addAfterBrace(p.hooks.rewriteQuery.code,REWRITE_PRE,REWRITE_MARK);
 p.hooks.rewriteQuery.updatedAt=new Date().toISOString();
 p.hooks.rerank.code=addAfterBrace(p.hooks.rerank.code,RERANK_PRE,RERANK_MARK);
 p.hooks.rerank.updatedAt=new Date().toISOString();
 p.hooks.rerank.note+='; טופ בלבד מציג טופים, ראש הסרה קרבייט מקדים כותרת קרבייט ומאחר כותרת קרמי';
 p.hooks.rewriteQuery.note+='; מק״ט/מקט לפני מספר מוסר; טופ מתפשט = ג׳ל מתפשט';
 const alias={id:'alias-'+hash('טופ מתפשט').slice(0,16),term:'טופ מתפשט',productIds:['woo_product_210892'],mode:'only'};
 p.scopedAliases=[...(p.scopedAliases||[]).filter(r=>r.term!==alias.term),alias];
 return p;
}
const QUERIES=['טופ','top','טופ ללא נטרול','טופ מתפשט','מתפשט','ראש הסרה קרבייט','ראש קרבייט','ראש קרמי','מק״ט 9219','מקט 9219','מק"ט CP-10','מק״ט cp10','9219','cp10','build up 24','לק סגול','base 50','טופ it','מסיר לק'];
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
// Live rows keep the SKU under raw.sku; the studio cards have none, so give the test index the catalog's.
const rawSku=new Map(JSON.parse(await readFile(resolve(root,'reports/beautics-search-2026-11-18/catalog.json'),'utf8')).map(r=>[String(r.id),r.raw?.sku]));
const run=async(profile)=>{
 validateHooks(profile.hooks,profile.hookData);const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
 const products=p.productCards.map(c=>({...c,sku:c.sku||rawSku.get(String(c.id))||''}));
 const index=buildSearchIndex(products,'b'),get=createIndexRetriever(products,{...profile},index),out={};
 for(const q of QUERIES){const rq=await hooks.rewriteQuery(q);const r=get(rq);const by=new Map(r.matches.map(m=>[m.id,m]));const list=(await hooks.rerank(r.matches,rq)).map(x=>typeof x==='string'?by.get(x):x);out[q]={rq,n:list.length,top:list.slice(0,+process.env.TOPN||5).map(x=>(x?.title||'').slice(0,48))};}
 hooks.close();return {out};
};
const before=await run(base.profile),profile=withFixes(base.profile),after=await run(profile);
for(const q of QUERIES){console.log('\n'+q);console.log('  before n='+before.out[q].n,JSON.stringify(before.out[q].top.slice(0,3)));console.log('  after  n='+after.out[q].n,after.out[q].rq!==q?'('+after.out[q].rq+')':'',JSON.stringify(after.out[q].top));}
if(!process.argv.includes('--apply')){console.log('\ndry run ok');process.exit(0);}
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'tenant-b553bbf7',{client:c});console.log('head',head.digest,head.revision);
 if(hash(await readFile(file,'utf8'))!==hash(source))throw Error('Project changed');
 const backup=resolve(root,'data/backups',id+'.before-fixes-1118-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'תיקוני חיפוש 18.11: טופ, טופ מתפשט, ראש הסרה קרבייט, מק״ט',changes:['hooks','scopedAliases']});
 p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;
 p.events??=[];p.events.push({at,text:'תיקוני חיפוש 18.11 (טופ, טופ מתפשט, קרבייט, מק״ט)'});
 await createStore(resolve(root,'data')).save(p);
 const pub=await publishModule(p,'tenant-b553bbf7',{client:c});console.log(JSON.stringify({pub,backup,number}));
}finally{await c.close();}
