// A representative public-catalog demo using the existing Semantix runtime.
// This does not publish a module or install anything on the merchant's store.
import 'dotenv/config';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {load} from 'cheerio';
import {createStore} from '../store.mjs';
import {normalizeRecord,hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
import {createDraftRuntime} from '../runtime.mjs';
import {createMirror} from '../core/site-mirror.mjs';
import {robotsRules,robotsAllows} from '../core/site-crawler.mjs';

const origin='https://www.toyland.co.il',dataDir=resolve(process.env.STUDIO_DATA_DIR||'data');
const store=createStore(dataDir),reportDir=resolve('reports/toyland-demo');
await mkdir(reportDir,{recursive:true});
const existing=(await store.metas()).find(p=>new URL(p.url).hostname==='www.toyland.co.il');
const project=existing?await store.read(existing.id):{id:randomUUID(),url:origin+'/',platform:'custom',name:'טוילנד',status:'created',events:[],messages:[],revisions:[]};
const mirror=createMirror({dataDir});
const home=(await mirror.fetchText(project,origin+'/')).text;
const robots=(await mirror.fetchText(project,origin+'/robots.txt')).text;
const rules=robotsRules(robots),delay=Math.max(10000,(rules.delay||0)*1000);
const $home=load(home),pages=[{url:origin+'/',label:'מוצרים נבחרים בדף הבית',html:home}];
const labels=['כסאות בטיחות','טיולון לתינוק','מטבח לילדים','פאזלים','אופניים','צעצועי התפתחות','בובות, בתי בובות ואביזרים','משחקי קופסא'];
const picked=[];
for(const label of labels){
 const a=$home('a[href]').toArray().find(a=>$home(a).text().replace(/\s+/g,' ').trim()===label);
 if(!a)continue;
 const url=new URL($home(a).attr('href').trim(),origin).href;
 if(!robotsAllows(rules,url)||picked.some(p=>p.url===url))continue;
 picked.push({url,label});
}
for(const page of picked){
 if(!process.argv.includes('--cached'))await new Promise(r=>setTimeout(r,delay));
 try{const result=await mirror.fetchText(project,page.url);if(!result)throw Error('No readable HTML');pages.push({...page,html:result.text});console.log('Read',page.label);}catch(e){console.log('Skipped',page.label,e.message);}
}
const products=new Map(),sources=[];
const number=text=>{const m=String(text).replace(/,/g,'').match(/\d+(?:\.\d+)?/);return m?Number(m[0]):null;};
for(const {url,label,html} of pages){
 const $=load(html);let count=0;
 $('.layout_list_item[id^="item_id_"]').each((_,element)=>{
  const el=$(element),id=el.attr('id').replace('item_id_',''),name=el.find('h3.title,h4.title').first().text().replace(/\s+/g,' ').trim();
  const href=el.find('a[href*="/items/"]').first().attr('href')?.trim();
  const img=el.find('img').first(),image=img.attr('data-original')||img.attr('data-src')||img.attr('src');
  const price=number(el.find('p.price').first().text()),regularPrice=number(el.find('p.origin_price').first().text());
  if(!name||!href||!image||image.startsWith('data:')||price===null)return;
  const productUrl=new URL(href,origin);productUrl.search='';
  const categories=[el.attr('data-category-title')||(url!==origin+'/'?label:null)].filter(Boolean);
  let brand=el.attr('data-brand-title')||'';try{brand||=JSON.parse(el.find('.brand_json').first().text()).title||'';}catch{}
  const raw={id,name,url:productUrl.href,image,price,regularPrice,currency:'ILS',sku:el.attr('data-item-code')||'',brand,categories,
   // Listing cards do not certify current inventory or age suitability.
   stockStatus:'unknown',description:name,sourcePageLabel:label};
  if(!products.has(id)){products.set(id,normalizeRecord(raw,'custom',origin,url));count++;}
 });
 sources.push({url,label,addedProducts:count,observedAt:new Date().toISOString(),contentHash:hash(html)});
}
if(products.size<30)throw Error('Insufficient source products for a useful demo');
const profile=validateProfile({name:'טוילנד',domain:'מוצרי תינוקות, צעצועים ומשחקים לילדים',
 productTypes:{},colors:{},finishes:{},badgeCandidates:{categories:[],tags:[]},badgeRules:[],tagDefinitions:{},
 queryAliases:{'לגו':'LEGO','פישר פרייס':'Fisher Price','טייני לאב':'Tiny Love','קורקינטים':'קורקינט','טיולונים':'טיולון','פאזלים':'פאזל','אופנים':'אופניים','אופנייים':'אופניים','בימבות':'בימבה','מטבחים':'מטבח','בוסטרים':'בוסטר'},
 semanticAliases:{'משחקי עץ':['מעץ'],'צעצועי עץ':['מעץ'],'משחקי הרכבה':['הרכבה'],'משחקי קופסה':['משחקי קופסא'],'עגלות לבובות':['עגלה לבובה','עגלת בובה'],'פאזל לילדים':['פאזל'],'קסדה לילד':['קסדה']},
 pipeline:{maxCandidates:100,selectCandidates:40,lightweightRouter:true,lexicalFirst:true,outOfStock:'show',expansion:'sparse',expandBelow:4,pageSize:24},
 indexFields:['name','id','categories','tags','price','stockStatus']});
project.catalog={products:[...products.values()],complete:false,count:products.size,source:'public-listing-demo-sample',fetchedAt:new Date().toISOString()};
project.revisions=[{number:1,profile,createdAt:new Date().toISOString(),note:'דמו על מדגם מוצרים אמיתי מהאתר הציבורי'}];
delete project.productCards;delete project.searchIndex;delete project.productCardsProfileHash;
project.storeContext={name:'טוילנד',domain:profile.domain,sourceUrl:origin+'/',summary:'דמו חיפוש על מדגם מוצרים מהאתר הציבורי של טוילנד. המדגם אינו הקטלוג המלא. מחירים נצפו בזמן האיסוף; זמינות במלאי והתאמה לגיל לא אומתו.',businessFacts:[],policies:[],vocabulary:[],shoppingQuestions:[],guidanceStatus:'derived'};
const runtime=createDraftRuntime(project,project.revisions[0]);
project.productCards=runtime.products;project.productCardsProfileHash=hash(profile);project.searchIndex=runtime.index;
project.status='draft';project.updatedAt=new Date().toISOString();
project.demoSample={complete:false,source:'public-listing-cards',count:products.size,sources,inventoryVerified:false,scopeNote:'מדגם להדגמה, לא קטלוג מלא'};
project.onboarding={status:'ready',finishedAt:project.updatedAt,notes:['מדגם להדגמה מדפי קטגוריה ודף הבית; לא בוצעה סריקה מלאה.']};
project.messages=[{role:'user',text:'בנה דמו לחיפוש שלנו באתר טוילנד'},{role:'assistant',text:`הדמו מוכן עם ${products.size} מוצרים אמיתיים מתוך ${pages.length} דפים ציבוריים. זהו מדגם להדגמה ולא קטלוג מלא. זמינות המלאי לא אומתה. אפשר לחפש, למשל: קורקינט, פאזל, מטבח, משחקי עץ וכסא בטיחות.`}];
await store.save(project);
await writeFile(resolve(reportDir,'catalog.json'),JSON.stringify([...products.values()],null,2));
await writeFile(resolve(reportDir,'sources.json'),JSON.stringify(project.demoSample,null,2));
await writeFile(resolve(reportDir,'project.json'),JSON.stringify({id:project.id,products:products.size,demoUrl:`http://${project.id}.demo.localhost:4320/?__semantix_mode=overlay`,studioUrl:`http://127.0.0.1:4320/?tenant=${project.id}`},null,2));
console.log(JSON.stringify({id:project.id,products:products.size,pages:pages.length}));
