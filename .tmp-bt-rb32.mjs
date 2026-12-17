import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
import {createHookRunner} from './core/tenant-hooks.mjs';import {createDraftRuntime} from './runtime.mjs';import {hash} from './core/hash.mjs';
export const MARK='/*audit-1212*/';
const BLOCK=String.raw`  /*audit-1212*/
  var kb = { q: '/', w: "'", e: 'ק', r: 'ר', t: 'א', y: 'ט', u: 'ו', i: 'ן', o: 'ם', p: 'פ', a: 'ש', s: 'ד', d: 'ג', f: 'כ', g: 'ע', h: 'י', j: 'ח', k: 'ל', l: 'ך', ';': 'ף', z: 'ז', x: 'ס', c: 'ב', v: 'ה', b: 'נ', n: 'מ', m: 'צ', ',': 'ת', '.': 'ץ' };
  var heWords = { 'מסיר': 1, 'שעווה': 1, 'לק': 1, "ג'ל": 1, 'בייס': 1, 'טופ': 1, 'מנורה': 1, 'מנורת': 1, 'ייבוש': 1, 'פצירה': 1, 'פצירות': 1, 'צבתית': 1, 'מכונת': 1, 'שיוף': 1, 'ראש': 1, 'ראשי': 1, 'מספריים': 1, 'מספרי': 1, 'בנייה': 1, 'בניה': 1, 'אציטון': 1, 'פריימר': 1, 'טיפסים': 1, 'מברשת': 1, 'מכחול': 1, 'שמן': 1, 'קרם': 1, 'באפר': 1, 'פוליג\'ל': 1, 'עיקור': 1, 'מסכה': 1, 'מסכות': 1, 'קוטיקולה': 1, 'דוחף': 1, 'עור': 1, 'סט': 1, 'ערכה': 1, 'ערכת': 1, 'שואב': 1, 'אבק': 1, 'כסא': 1, 'כיסא': 1, 'שולחן': 1, 'מיטה': 1, 'פדיקור': 1, 'מניקור': 1, 'רולים': 1, 'לייבוש': 1, 'להסרה': 1, 'הסרה': 1, 'נוזל': 1, 'דבק': 1, 'ריסים': 1 };
  if (/^\s[a-z;,.' ]+\s$/.test(q)) {
    var flip = q.trim().split(/\s+/).map(function (w) { return w.split('').map(function (ch) { return kb[ch] || ch; }).join('').replace(/ך(?=.)/g, 'כ').replace(/ם(?=.)/g, 'מ').replace(/ן(?=.)/g, 'נ').replace(/ף(?=.)/g, 'פ').replace(/ץ(?=.)/g, 'צ'); });
    var finals = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
    flip = flip.map(function (w) { var last = w.slice(-1); return finals[last] ? w.slice(0, -1) + finals[last] : w; });
    if (flip.every(function (w) { return heWords[w] === 1; })) q = ' ' + flip.join(' ') + ' ';
  }
  q = q.replace(/(\s)(לק\s+)?ג[׳']?ל(?=\s)/g, function (m, sp, lak) { return lak ? sp + "לק ג'ל" : m; });
  q = q.replace(/(\s)לק ג'ל\s+(?:מספר|מס['׳.]?)\s+(?=\d)/g, "$1לק ג'ל ");
  q = q.replace(/(\s)ראבר\s+בייס\s+(?:בצבע|בצבעים|צבעוני|צבעים)(?=\s)/g, '$1בייס גומי בצבעים');
  q = q.replace(/(\s)(?:ראש\s+(?:גומי\s+)?)?(?:מחליק|מחליק\s+ה?בייס|להחלקה|החלקה|לגימור\s+והחלקה|גימור\s+והחלקה|להחלקת\s+בייס)(?:\s+ה?בייס)?(?=\s)/g, function (m, sp) { return /מחליק|החלק/.test(m) && (/בייס/.test(m) || /ראש/.test(m) || /גימור/.test(m)) ? sp + 'ראש להחלקת הבייס' : m; });
  var fix = { 'צבט': 'צבתית', 'צבתי': 'צבתית', 'צבטית': 'צבתית', 'צבתות': 'צבתית', 'צבטות': 'צבתית', 'stalke': 'staleks', 'stalek': 'staleks', 'stalex': 'staleks', 'staley': 'staleks', 'staleck': 'staleks', 'staliks': 'staleks', 'stalecks': 'staleks', 'סטלקס': 'staleks' };
  q = q.replace(/(\s)([^\s]+)(?=\s)/g, function (m, sp, w) { return typeof fix[w] === 'string' ? sp + fix[w] : m; });
  q = q.replace(/(\s)(?:עין|עיני)\s+ה?חתול(?=\s)/g, '$1cat eye');
`;
export function patchRewrite(code){
  assert.ok(code.includes('/*russian-1209*/')&&!code.includes(MARK));
  const anchor="  return q.trim();\n}";assert.equal(code.split(anchor).length,2);
  return code.replace(anchor, BLOCK+anchor);
}
if(import.meta.url===`file://${process.argv[1]}`){
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const base=p.revisions.at(-1);
const profile=structuredClone(base.profile);profile.hooks.rewriteQuery={...profile.hooks.rewriteQuery,code:patchRewrite(profile.hooks.rewriteQuery.code)};
const h=createHookRunner(profile.hooks,profile.hookData,{tenant:p.id});
for(const q of ['ראבר בייס בצבע','ראבר בייס','מחליק בייס','ראש לגימור והחלקה','ראש מחליק','החלקה','צבט','צבתי','צבע','Stalke','stalex exclusive','עין החתול','עיני חתול','לק גל מספר 2','לק ג׳ל מס 02','ג\'ל בנייה','nxhr aguuv','shemax','primer','ראשן בייס','sun2','olaplex','gel'])console.log(JSON.stringify(q),'→',JSON.stringify(await h.rewriteQuery(q)));
h.close?.();
if(process.argv.length>2){const rev={...base,number:32,profile};p.revisions.push(rev);p.productCardsProfileHash=hash(profile);
const A=createDraftRuntime(p,rev);await A.search.ready?.();
for(const q of process.argv.slice(2)){const res=await A.search({query:q,limit:10});const m=res.matches||res.products||[];console.log('##',q,'|',res.metadata?.phase,m.length,'|',m.slice(0,4).map(x=>x.title).join(' || '));}}
process.exit(0);}
