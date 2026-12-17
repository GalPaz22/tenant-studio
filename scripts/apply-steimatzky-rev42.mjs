// Steimatzky rev 42: the remaining "no way to find it with plain search" demand from
// reports/steimatzky-unfindable-searches-2026-11-22.md.
//   node scripts/apply-steimatzky-rev42.mjs            dry run, writes reports/steimatzky-rev42/verification.json
//   node scripts/apply-steimatzky-rev42.mjs --apply    saves revision 42 locally and publishes it (ask the user first)
import 'dotenv/config';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='319319f4-d92b-442c-a3c5-20e27c8e2060';
const file=resolve(root,'data',id+'.json'),out=resolve(root,'reports/steimatzky-rev42');
const engine=resolve(process.env.STEIMATZKY_TENANT_ROOT||resolve(root,'../dashboard-server/tenants/steimatzky'))+'/';
const {createDraftRuntime}=await import(engine+'engine/runtime.mjs');
const {createHookRunner}=await import(engine+'engine/core/tenant-hooks.mjs');
const {buildSearchIndex,createIndexRetriever}=await import(engine+'engine/core/search-index.mjs');
const {applyRanking}=await import(engine+'engine/core/ranking.mjs');
const {hash}=await import(engine+'engine/core/hash.mjs');

const norm=s=>String(s||'').toLowerCase().replace(/[֑-ׇ"'׳״’”“`]/g,'').replace(/\s+/g,' ').trim();

// ---- typo / spelling / transliteration: the query is rewritten before search ----
const queryAliases={
 'קאטן':'קטאן','catan':'קטאן','קטן משחק':'קטאן',
 'jjk':'jujutsu kaisen','וואן פיס':'one piece',
 'מייקל גקסון':'michael jackson','מייקל ג׳קסון':'michael jackson','מייקל ג\'קסון':'michael jackson',
 'steven king':'סטיבן קינג','stephen king':'סטיבן קינג','סטיבן קינג':'סטיבן קינג',
 'nitzche':'ניטשה','nietzsche':'ניטשה','plato':'אפלטון',
 'כארמל':'כראמל','כרמאל':'כראמל','כארמל משחק':'כראמל','טפיתי':'טפיטי',
 'המטפלת השקטה':'המטופלת השקטה','הכבש השישה עשר':'הכבש הששה עשר',
 'איזודורה מון':'איזדורה מון',
 'אבישג צרלי':'אבישג צ׳רחי','אבישג צרלי':'אבישג צ׳רחי',
 'ארבעת ההסכמות':'ארבע ההסכמות','4 הסכמות':'ארבע ההסכמות',
  'better then the movies':'יותר טוב מהסרטים',
 'קרל יונג':'קרל גוסטב יונג','קארל יונג':'קרל גוסטב יונג',
 'frida mcfadden':'freida mcfadden','פרידה מקפאדן':'freida mcfadden',

};

// ---- explicit alternatives: [terms, mode, selector] ----
// selector: {ids:[], aliasOf:'existing term', title:RegExp, author:RegExp, tag:RegExp, limit:n}
const T=(r)=>new RegExp(r,'i');
const spec=[
 // -- games the store does not sell: word / party games, classic board games --
 {terms:['קלפים נגד האנושות','cards against humanity','scrabble','סקראבל','תשבץ','תפזורת','פנטומימה','שעשועון מילים'],mode:'only',pick:{aliasOf:'אליאס',title:T('היטסטר|HITSTER|בננהגרמס|חרטטוני'),limit:22}},
 {terms:['רמיקוב','rummikub','rummy','רמי קוב'],mode:'add',pick:{title:T('רמיקוב|טאקי|מונופול קלאסי|שחמט|שש בש|דמקה|דומינו|יניב|סקראבל'),limit:14}},
 {terms:['קטאן','catan','קאטן','settlers of catan'],mode:'only',pick:{title:T('קטאן'),aliasOf:'ספלנדור',limit:14}},
 {terms:['קלפי כדורגל','קלפי אספנות','panini','פאניני','קלפי פיפא','אלבום מדבקות כדורגל'],mode:'add',pick:{aliasOf:'ספר ילדים על כדורגל',title:T('גול מאסטר|קלפים.*כדורגל|כדורגל.*קלפים'),limit:16}},
 {terms:['חדר בריחה','escape room'],mode:'add',pick:{title:T('חדר בריחה|EXIT'),limit:8}},
 // -- manga and anime the store does not carry --
 {terms:['black clover','בלאק קלובר','gachiakuta','גצ׳יאקוטה','jojo','jojos','jojos bizarre adventure','jojo bizarre adventure','jojo\'s bizarre adventure','steel ball run','witch hat atelier','my dress up darling','אנימה','anime','מנגות','מנגה אנימה',],mode:'only',pick:{aliasOf:'death note'}},
 {terms:['tokyo ghoul','טוקיו גול'],mode:'add',pick:{aliasOf:'death note'}},
 // -- products the store does not sell: closest in-stock thing --
 {terms:['lenovo','אוזניות lenovo','אוזניות לנובו','לנובו'],mode:'only',pick:{title:T('^אוזניות|אוזניות קשת'),limit:8}},
 {terms:['boox','בוקס קורא','קורא ספרים אלקטרוני','קורא אלקטרוני','ereader','e-reader','e reader'],mode:'only',pick:{title:T('^קינדל'),limit:6}},
 // -- music artists the store does not carry: records and music books --
 {terms:['michael jackson','מייקל ג׳קסון','lana del rey','לנה דל ריי','billie eilish','בילי אייליש','sabrina carpenter','סברינה קרפנטר','the weeknd','ד וויקנד','olivia rodrigo','אוליביה רודריגו','taylor swift','טיילור סוויפט'],mode:'only',pick:{tag:T('^תקליטים$'),latin:true,limit:14}},
 {terms:['אביתר בנאי','עמיר בניון','שלמה ארצי','ישראל תקליטים','תקליטים ישראלים'],mode:'only',pick:{tag:T('^תקליטים$'),hebrewAuthor:true,limit:14}},
 // -- authors with no book in the store: nearest genre --
 {terms:['freida mcfadden','frida mcfadden','פרידה מקפאדן','פריידה מקפאדן','riley sager','ריילי סייגר'],mode:'only',pick:{tag:T('^(מתח צעיר|מתח ישראלי|מתח ואקשן|מותחן רומנטי)$'),limit:16}},
 {terms:['ted chiang','טד ציאנג','טד צ׳יאנג'],mode:'only',pick:{tag:T('מדע פופולארי|מדע בדיוני'),limit:12}},
 {terms:['robin hobb','רובין הוב'],mode:'only',pick:{author:T('הוב|HOBB'),limit:16}},
 {terms:['david goggins','דייוויד גוגינס','דויד גוגינס'],mode:'only',pick:{author:T('גוגינס|GOGGINS'),limit:6}},
 {terms:['carley fortune','קרלי פורצן','קארלי פורצ׳ן'],mode:'only',pick:{author:T('פורצ’ן|FORTUNE'),limit:8}},
 // -- books not in the store: the series or genre around them --
 {terms:['sunrise on the reaping','sunrise on reaping'],mode:'only',pick:{title:T('משחקי הרעב|HUNGER GAMES'),limit:14}},
 {terms:['caraval','zodiac academy','the calamity club','calamity club','the prison healer','prison healer','dungeon crawler carl','dungeon crawler','romantasy','רומנטזי','פנטזיה רומנטית'],mode:'only',pick:{aliasOf:'onyx storm',title:T('חצר של|FOURTH WING|IRON FLAME|ONYX|האגף הרביעי|להבת הברזל|COURT OF'),tag:T('^פנטזיה רומנטית$'),limit:20}},
 {terms:['dune messiah'],mode:'only',pick:{title:T('משיח חולית|^חולית|DUNE'),limit:14}},
 {terms:['הסילמריליון','silmarillion','the silmarillion','tolkien','טולקין'],mode:'only',pick:{title:T('טולקין|TOLKIEN|שר הטבעות|ההוביט|HOBBIT|LORD OF THE RINGS|TWO TOWERS|RETURN OF THE KING'),limit:14}},
 {terms:['העכביש העסוק','the busy spider','אריק קארל','eric carle'],mode:'add',pick:{title:T('העכביש|זחל הרעב'),limit:8}},
 {terms:['הילד החפרפרת השועל והסוס','הילד החפרפרת','the boy the mole the fox and the horse','charlie mackesy','צ׳רלי מקסי'],mode:'only',pick:{title:T('נסיך הקטן|צב על הגב|יומן הכרם|עוף החול'),tag:T('^רעיונות לספרי מתנה$'),limit:10}},
 {terms:['חלף עם הרוח','gone with the wind'],mode:'only',pick:{tag:T('^רומנטיקה היסטורית$'),limit:10}},
 // -- English name of a book the store sells in Hebrew (or only some editions) --
 {terms:['הקומדיה האלוהית','divine comedy'],mode:'only',pick:{title:T('שבח דאנטה'),limit:4}},
 {terms:['gone girl','gillian flynn','גיליאן פלין'],mode:'only',pick:{author:T('גיליאן פלין|FLYNN, GILLIAN'),limit:8}},
 {terms:['sarah j mass','sarah mass','sarah j. mass'],mode:'only',pick:{author:T('MAAS|מאס'),limit:40}},
 {terms:['the love hypothesis','love hypothesis','ההיפותזה של האהבה','היפותזת האהבה'],mode:'only',pick:{title:T('ההיפותזה של האהבה|LOVE HYPOTHESIS'),limit:6}},
 {terms:['once upon a broken heart','once upon broken heart'],mode:'only',pick:{title:T('מעשה בלב שבור|ONCE UPON A BROKEN'),limit:8}},
 {terms:['the midnight library','midnight library'],mode:'only',pick:{title:T('ספריית חצות|MIDNIGHT LIBRARY'),limit:4}},
 {terms:['the song of achilles','song of achilles'],mode:'only',pick:{title:T('שירו של אכילס|SONG OF ACHILLES'),limit:6}},
 {terms:['the bell jar','bell jar'],mode:'only',pick:{title:T('פעמון הזכוכית|BELL JAR'),limit:4}},
 {terms:['tuesdays with morrie'],mode:'only',pick:{title:T('ימי שלישי עם מורי|TUESDAYS WITH MORRIE'),limit:4}},
 {terms:['the picture of dorian gray','dorian gray','picture of dorian gray'],mode:'only',pick:{title:T('דוריאן גריי|DORIAN GRAY'),limit:6}},
 {terms:['the four agreements','four agreements'],mode:'only',pick:{title:T('ארבע ההסכמות|FOUR AGREEMENTS'),limit:8}},
 {terms:['lord of the rings','the lord of the rings','lotr'],mode:'only',pick:{title:T('שר הטבעות|LORD OF (THE )?RINGS|TWO TOWERS|RETURN OF THE KING|FELLOWSHIP'),limit:12}},
 {terms:['the perks of being a wallflower','perks of being a wallflower'],mode:'only',pick:{title:T('פרח קיר|WALLFLOWER'),limit:4}},
 {terms:['the inheritance games','inheritance games','משחקי הירושה'],mode:'only',pick:{title:T('מורשת הותורן|משחקי הירושה|INHERITANCE GAMES|HAWTHORNE'),limit:8}},
 {terms:['the fourth wing'],mode:'only',pick:{title:T('האגף הרביעי|FOURTH WING|IRON FLAME|ONYX|להבת הברזל'),limit:10}},
 {terms:['thinking fast and slow','thinking, fast and slow'],mode:'only',pick:{title:T('לחשוב מהר|THINKING,? FAST'),limit:4}},
 {terms:['the psychology of money','psychology of money','פסיכולוגיה של כסף','הפסיכולוגיה של כסף'],mode:'only',pick:{title:T('פסיכולוגיה של הכסף|PSYCHOLOGY OF MONEY'),limit:4}},
 {terms:['call me by your name'],mode:'only',pick:{title:T('קרא לי בשמך|CALL ME BY YOUR NAME'),limit:4}},
 {terms:['the giver','giver','המעניק'],mode:'only',pick:{title:T('המעניק|GIVER'),limit:6}},
 {terms:['the maze runner','maze runner'],mode:'only',pick:{title:T('הרץ במבוך|MAZE RUNNER'),limit:6}},
 {terms:['the little prince','little prince'],mode:'only',pick:{title:T('הנסיך הקטן|LITTLE PRINCE'),limit:10}},
 {terms:['white nights'],mode:'only',pick:{title:T('לילות לבנים|WHITE NIGHTS'),limit:6}},
 {terms:['the witcher','witcher'],mode:'only',pick:{title:T('^המכשף \\d|המשאלה האחרונה|WITCHER'),author:T('סאפקובסקי|SAPKOWSKI'),limit:10}},
 {terms:['lolita','לוליטה'],mode:'only',pick:{title:T('לוליטה|LOLITA'),limit:5}},
 {terms:['the naturals','naturals','bad blood'],mode:'only',pick:{title:T('NATURALS|דם רע'),limit:10}},
 {terms:['the way of kings','way of kings'],mode:'only',pick:{title:T('דרך המלכים|WAY OF KINGS'),limit:4}},
 // -- category / intent words with a clear tag in the catalog --
 {terms:['רוחניות','ספרי רוחניות','התפתחות רוחנית'],mode:'only',pick:{tag:T('^(רוחניות|מורים רוחניים)$'),limit:30}},
 {terms:['קלאסיקות','ספרי קלאסיקה','קלאסיקה','ספרות קלאסית','classics'],mode:'only',pick:{tag:T('^(קלאסיקה|קלאסיקה עולמית|קלאסיקה ישראלית)$'),limit:40}},
 {terms:['ספרי שירה','ספר שירה'],mode:'only',pick:{tag:T('^שירה$'),limit:30}},
 {terms:['אלבומים','ויניל','vinyl'],mode:'only',pick:{tag:T('^תקליטים$'),limit:50}},
 {terms:['מבוא לפסיכולוגיה','ספרי פסיכולוגיה'],mode:'only',pick:{tag:T('^(פסיכולוגיה|פסיכולוגיה חברתית)$'),limit:40}},
 {terms:['ספרי מתנה','רעיונות למתנה','מתנה לספרים'],mode:'only',pick:{tag:T('^רעיונות לספרי מתנה$'),limit:30}},
];
// not mapped on purpose: מדפסת, חול קינטי, סריגה, עטים, סימניות, כרטיסי ברכה, gift card — nothing comparable in the catalog.

async function resolver(){
 const p=JSON.parse(await readFile(file,'utf8')),base=p.revisions.at(-1);
 const cards=p.productCards.filter(c=>!c.hidden);
 const existing=new Map(base.profile.scopedAliases.map(a=>[norm(a.term),a]));
 const pop=c=>(c.popularity||0);
 const select=pick=>{
  const ids=[];
  if(pick.aliasOf){const a=existing.get(norm(pick.aliasOf));assert.ok(a,'missing alias '+pick.aliasOf);ids.push(...a.productIds);}
  const hits=cards.filter(c=>{
   if(pick.title&&pick.title.test(c.title))return true;
   if(pick.author&&pick.author.test(c.specifications?.author||''))return true;
   if(pick.tag&&(c.tags||[]).some(t=>pick.tag.test(t))){
    if(pick.latin&&!/[a-z]/i.test(c.title))return false;
    if(pick.hebrewAuthor&&!/[א-ת]/.test(c.specifications?.author||''))return false;
    return true;}
   return false;
  }).sort((a,b)=>pop(b)-pop(a));
  for(const c of hits){if(!ids.includes(c.id))ids.push(c.id);}
  return pick.limit?ids.slice(0,Math.max(pick.limit,pick.aliasOf?existing.get(norm(pick.aliasOf)).productIds.length:0)):ids;
 };
 return {p,base,existing,select};
}

function buildProfile(base,existing,select){
 const profile=structuredClone(base.profile);
 const taken=new Set(profile.scopedAliases.map(a=>norm(a.term)));
 const skipped=[],added=[];
 for(const s of spec){
  const ids=select(s.pick);
  for(const term of s.terms){
   const key=norm(term);
   if(taken.has(key)){skipped.push(term);continue;}
   if(!ids.length){skipped.push(term+' (empty)');continue;}
   taken.add(key);
   const entry={id:'alias-rev42-'+hash(key).slice(0,12),term,mode:s.mode,productIds:ids};
   profile.scopedAliases.push(entry);added.push({term,mode:s.mode,count:ids.length});
  }
 }
 const qa={...profile.queryAliases};
 for(const [k,v] of Object.entries(queryAliases)){if(norm(k)===norm(v))continue;if(!(k in qa))qa[k]=v;}
 profile.queryAliases=qa;
 return {profile,added,skipped};
}

async function prepared(cards,profile,p,number){
 const runtime=createDraftRuntime({id,url:p.url,platform:p.platform,productCards:cards,productCardsProfileHash:hash(profile),catalog:{products:[]},storeContext:p.storeContext},{number,profile});
 const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
 const products=profile.hooks?.transformProduct?await hooks.transformProducts(runtime.products):runtime.products;
 const full={...runtime.profile},index=buildSearchIndex(products,'rev42'),retrieve=createIndexRetriever(products,full,index);
 const search=async query=>{const q=await hooks.rewriteQuery(query),r=await retrieve(q),rank=applyRanking(r.matches,full.rankingRules,q);return {...r,query,rewritten:q,matches:await hooks.rerank(rank.matches,q)};};
 return {products,profile:full,index,hooks,search};
}
const brief=m=>({id:m.id,title:m.title,stockStatus:m.stockStatus});

async function main(){
 await mkdir(out,{recursive:true});
 const source=await readFile(file,'utf8');
 const {p,base,existing,select}=await resolver();
 assert.equal(base.number,41,'Base revision changed');
 const {profile,added,skipped}=buildProfile(base,existing,select);
 const before=await prepared(p.productCards,base.profile,p,41),after=await prepared(p.productCards,profile,p,42);
 const checks=[];
 for(const s of spec)for(const term of s.terms){
  const a=await after.search(term),b=await before.search(term);
  const aliasId=profile.scopedAliases.find(x=>norm(x.term)===norm(term));
  checks.push({term,mode:s.mode,mapped:!!aliasId&&aliasId.id.startsWith('alias-rev42-'),before:b.matches.length,after:a.matches.length,rewritten:a.rewritten,beforeTop:b.matches.slice(0,4).map(m=>m.title),afterTop:a.matches.slice(0,6).map(m=>m.title)});
 }
 for(const [k,v] of Object.entries(queryAliases)){const a=await after.search(k);checks.push({term:k,aliasTo:v,after:a.matches.length,afterTop:a.matches.slice(0,5).map(m=>m.title)});}
 // Head queries must not change.
 const rows=JSON.parse(await readFile(process.env.REV42_QUERIES||resolve(root,'reports/steimatzky-rev42/head-queries.json'),'utf8')).slice(0,300);
 const regressions=[];
 for(const q of rows){const b=await before.search(q.q),a=await after.search(q.q);const same=b.matches.length===a.matches.length&&b.matches.every((m,i)=>m.id===a.matches[i].id);if(!same)regressions.push({q:q.q,v:q.v,before:b.matches.length,after:a.matches.length,beforeTop:b.matches.slice(0,3).map(m=>m.title),afterTop:a.matches.slice(0,3).map(m=>m.title)});}
 const approved=[],approvedBroken=[];for(const e of p.learning?.examples||[]){if(e.status!=='confirmed')continue;const a=await after.search(e.query),b=await before.search(e.query),ai=new Set(a.matches.map(m=>m.id)),bi=new Set(b.matches.map(m=>m.id));let okB=true,okA=true;for(const w of e.includeIds||[]){if(!bi.has(w))okB=false;if(!ai.has(w))okA=false;}for(const u of e.excludeIds||[]){if(bi.has(u))okB=false;if(ai.has(u))okA=false;}if(okB&&!okA)approvedBroken.push(e.query);else approved.push(e.query);}
 assert.equal(approvedBroken.length,0,'Approved examples broken by rev 42: '+approvedBroken.join(', '));
 const empty=checks.filter(c=>c.mapped&&!c.after);
 const report={at:new Date().toISOString(),baseRevision:41,profileHash:hash(profile),added:added.length,skipped,checks,regressions,approved:approved.length,empty:empty.map(c=>c.term)};
 await writeFile(resolve(out,'verification.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({added:added.length,skipped:skipped.length,checks:checks.length,empty:report.empty,regressions:regressions.length,approved:approved.length}));
 assert.equal(empty.length,0,'Mapped terms returned nothing');
 if(process.argv.includes('--apply')){
  assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed during verification');
  const all=await prepared(p.productCards,profile,p,42);assert.equal(all.products.length,p.productCards.length);all.hooks.close();
  const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
  try{await c.connect();
   const head=await c.db('steimatzky').collection('semantix_module').findOne({_id:'steimatzky:head'});
   assert.equal(head.revision,41,'Published revision is not 41');
   const published=await readPublished(p,'steimatzky',{client:c});assert.equal(published.digest,head.digest);
   const backup=resolve(root,'data/backups',id+'.before-rev42-'+Date.now()+'.json');await copyFile(file,backup);
   const at=new Date().toISOString();
   p.revisions.push({number:42,profile,createdAt:at,note:'חלופות לביקוש שהקטלוג לא מכיל (מנגה, משחקי מילים, מוצרים ואמנים), שמות אנגליים לספרים שנמכרים בעברית, ותיקוני איות',changes:['scopedAliases','queryAliases']});
   p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;
   p.events??=[];p.events.push({at,text:'גרסה 42: '+added.length+' חלופות וניסוחים נוספו לפי דוח החיפושים שאי אפשר למצוא'});
   await createStore(resolve(root,'data')).save(p);
   const pub=await publishModule(p,'steimatzky',{client:c});assert.equal((await readPublished(p,'steimatzky',{client:c})).digest,pub.digest);
   console.log(JSON.stringify({published:pub,backup}));
  }finally{await c.close();}
 }
 before.hooks.close();after.hooks.close();
}
await main();
