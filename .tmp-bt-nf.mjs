import {readFile} from 'node:fs/promises';
import {createHookRunner} from './core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from './core/search-index.mjs';
import {applyRanking} from './core/ranking.mjs';
export const MARK='/*title-first-1207b*/';
export function patch(code){
 if(code.includes(MARK))return code;
 const m=code.match(/\n  function __rerankBase\(([\s\S]*)\n\}$/);if(m)code=('function rerank('+m[1]).replace(/\n  /g,'\n');
 const helper=`
${MARK}
  function __titleFirst(ids, items, query) {
    function norm(s) { return String(s || '').toLowerCase().replace(/[\\u05f3\\u05f4'"’״׳()\\[\\]\\-–_.,:;!?\\/]+/g, ' ').replace(/\\s+/g, ' ').trim(); }
    var words = norm(query).split(' ').filter(function (w) { return w.length >= 2; });
    if (/(^|[\\s\u05d1\u05d5\u05d4\u05dc])(\u05d0\u05d3\u05d5\u05dd|\u05d5\u05e8\u05d5\u05d3|\u05e9\u05d7\u05d5\u05e8|\u05dc\u05d1\u05df|\u05db\u05d7\u05d5\u05dc|\u05d9\u05e8\u05d5\u05e7|\u05e6\u05d4\u05d5\u05d1|\u05e1\u05d2\u05d5\u05dc|\u05db\u05ea\u05d5\u05dd|\u05d7\u05d5\u05dd|\u05d0\u05e4\u05d5\u05e8|\u05d6\u05d4\u05d1|\u05db\u05e1\u05e3|\u05e0\u05d9\u05d5\u05d3|\u05e0\u05d5\u05d3|\u05d1\u05d5\u05e8\u05d3\u05d5|\u05ea\u05db\u05dc\u05ea|\u05d8\u05d5\u05e8\u05e7\u05d9\u05d6|\u05e7\u05d5\u05e8\u05dc|\u05e4\u05d5\u05e7\u05e1\u05d9\u05d4|\u05d1\u05d6|\u05e9\u05e7\u05d5\u05e3|\u05d7\u05dc\u05d1\u05d9|\u05de\u05e0\u05e6\u05e0\u05e5|\u05e6\u05d1\u05e2|\u05d2\u05d5\u05d5\u05df)|\\b(red|pink|black|white|blue|green|yellow|purple|orange|brown|gr[ae]y|gold|silver|nude|clear|glitter|color|colour)\\b/.test(norm(query))) return ids;
    if (words.length < 2 || !words.some(function (w) { return /[a-z\\u05d0-\\u05ea]{3,}/.test(w); })) return ids;
    var byId = {};
    for (var k = 0; k < items.length; k++) byId[String(items[k].id)] = items[k];
    var hit = [], rest = [];
    for (var j = 0; j < ids.length; j++) {
      var it = byId[String(ids[j])], t = ' ' + norm(it && it.title) + ' ';
      var all = words.every(function (w, wi) { return t.indexOf(' ' + w + ' ') !== -1 || wi === words.length - 1 && /^[a-z\\u05d0-\\u05ea]{2,}$/.test(w) && new RegExp(' [והבלמשכ]?' + w).test(t) || /^[\\u05d0-\\u05ea]{3,}$/.test(w) && new RegExp(' [והבלמשכ]' + w + ' ').test(t); });
      (all ? hit : rest).push(ids[j]);
    }
    return hit.length && rest.length ? hit.concat(rest) : ids;
  }
`;
 // wrap: rename original, add wrapper that reorders its result
 const renamed=code.replace(/^function rerank\(/,'function __rerankBase(');
 return `function rerank(matches, query, ctx) {
  var out = __rerankBase(matches, query, ctx);
  return __titleFirst((out || []).map(function (x) { return x && x.id != null ? x.id : x; }), matches, query);
${helper}
  ${renamed.replace(/\n/g,'\n  ')}
}`;
}
export async function setup(profile){
 const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));
 profile=profile||p.revisions.at(-1).profile;
 const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:p.id});
 const products=profile.hooks.transformProduct?await hooks.transformProducts(p.productCards.map(c=>({...c}))):p.productCards.map(c=>({...c}));
 const index=buildSearchIndex(products,'diag'),get=createIndexRetriever(products,{...profile},index);
 const byId=new Map(products.map(x=>[String(x.id),x]));
 async function run(q){const rq=await hooks.rewriteQuery(q),r=get(rq),ranked=applyRanking(r.matches,profile.rankingRules,rq);const ids=await hooks.rerank(ranked.matches,rq);const list=ids.map(x=>byId.get(String(x.id??x))).filter(Boolean);return {q,rq,total:r.total,plan:r.plan,list};}
 return {p,profile,hooks,run};
}
if(process.argv[2]){
 const A=await setup();const prof=structuredClone(A.profile);prof.hooks.rerank.code=patch(prof.hooks.rerank.code);const B=await setup(prof);
 let changed=0;
 for(const q of process.argv.slice(2)){const a=await A.run(q),b=await B.run(q);const ta=a.list.slice(0,5).map(x=>x.title),tb=b.list.slice(0,5).map(x=>x.title);
  if(ta.join()!==tb.join()){changed++;console.log(`\n## ${q} (${a.total}/${b.total}) CHANGED\n old:`,ta.map(s=>s.slice(0,50)),'\n new:',tb.map(s=>s.slice(0,50)));}
  else console.log(`== ${q} same`);}
 console.log('changed',changed);A.hooks.close();B.hooks.close();
}
