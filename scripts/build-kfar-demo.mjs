// Kfar HaShaashuim (kfar.co.il, Konimbo) search demo from a sample of public listing pages.
// The catalog was read in a browser (the store blocks server requests); this script makes no requests to the store.
// Input: tmp/kfar-pages/kfar-catalog.json. Does not publish a module or touch production.
import 'dotenv/config';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {createStore} from '../store.mjs';
import {normalizeRecord,hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
import {createDraftRuntime} from '../runtime.mjs';

const origin='https://www.kfar.co.il',dataDir=resolve(process.env.STUDIO_DATA_DIR||'data');
// The store links /items/<id>-<name and brand, punctuation as dashes>: the same address lets the native results mode find its cards.
const kfarUrl=p=>origin+'/items/'+p.id+'-'+[p.name,p.brand].filter(Boolean).join(' ').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'');
const store=createStore(dataDir),reportDir=resolve('reports/kfar-demo');
await mkdir(reportDir,{recursive:true});
const input=JSON.parse(await readFile(resolve(process.argv[2]||'tmp/kfar-pages/kfar-catalog.json'),'utf8'));
const existing=(await store.metas()).find(p=>{try{return new URL(p.url).hostname==='www.kfar.co.il'}catch{return false}});
const project=existing?await store.read(existing.id):{id:randomUUID(),url:origin+'/',platform:'custom',name:'כפר השעשועים',status:'created',events:[],messages:[],revisions:[]};
const observedAt=new Date().toISOString(),products=new Map();
for(const p of input.products){
 if(!p.id||!p.name||p.price==null)continue;
 const raw={id:p.id,name:p.name,url:kfarUrl(p),image:p.image||undefined,price:p.price,regularPrice:p.regularPrice,currency:'ILS',sku:'',brand:p.brand||'',categories:p.categories,
  // Listing cards mark sellable items; they do not certify branch stock or age suitability.
  stockStatus:p.inStock?'instock':'unknown',description:[p.name,p.brand,...(p.categories||[])].filter(Boolean).join(' | ')};
 products.set(p.id,normalizeRecord(raw,'custom',origin,origin+'/',observedAt));
}
if(products.size<30)throw Error('Insufficient source products for a useful demo');
// Subjective shopper phrases (gifts, audiences) get fixed product lists so the demo answers the same way every time.
const pick=(re,max=40)=>[...products.values()].filter(p=>re.test(p.name||p.title||'')).map(p=>p.id).slice(0,max);
const scopedSpec=[
 ['מתנה לילד',/לגו|פליימוביל|על שלט|נרף|רובה חצים|ערכת מדע|רחפן|טובוט|מסלול מרוצים|הוט ווילס|קלפי כדורגל|מיינקראפט/],
 ['מתנה לילדה',/ברבי|בובת|בית הבובות של גבי|ערכת יצירה|מטבח לילדים|דוכן גלידה|איפור|פרנדס|Princess Magic|קופה רושמת/],
 ['מתנה לתינוק',/מארז חליפה|מובייל|קשת צעצועים|נשכן|משטח פעילות|טאבלט אורקולי|שמיכת תינוק|ספר החרוזים|אורגנית|משולש פעילות|ברווזים מגומי/],
 ['מתנה ליום הולדת',/לגו|פליימוביל|על שלט|ברבי|בית הבובות של גבי|ערכת יצירה|ערכת מדע|מארז מתנה|משחק קופסא|בלונים/],
 ['יום הולדת',/בלונים|יום הולדת|מסיבה|קונפטי|מסיבות/],
 ['מוצץ',/^(?!.*בובת).*(מוצץ|מוצצים)/],
 ['משחק לכל המשפחה',/לכל המשפחה|משחק חברה|משחק קופסא|משחק קלפים|דאבל|קטאן|ספלנדור|דיקסיט|רמי/],
];
const scopedAliases=[];
for(const [term,re] of scopedSpec){const ids=pick(re);if(ids.length>=4)scopedAliases.push({id:'kfar-'+hash(term).slice(0,12),term,productIds:ids,mode:'only'});}
for(const [alt,term] of [['מתנה לבן','מתנה לילד'],['מתנה לבת','מתנה לילדה'],['מתנה לפעוט','מתנה לתינוק'],['מתנה ללידה','מתנה לתינוק'],['משחקים לכל המשפחה','משחק לכל המשפחה'],['מתנות ליום הולדת','מתנה ליום הולדת']]){const r=scopedAliases.find(x=>x.term===term);if(r)scopedAliases.push({...r,id:'kfar-'+hash(alt).slice(0,12),term:alt});}
const taxonomyAliases=[
 {term:'צעצוע לתינוק',field:'categories',values:['צעצועי התפתחות ומוטוריקה']},
 {term:'צעצועים לתינוקות',field:'categories',values:['צעצועי התפתחות ומוטוריקה']},
 {term:'צעצועים לתינוק',field:'categories',values:['צעצועי התפתחות ומוטוריקה']},
 {term:'משחק התפתחותי',field:'categories',values:['צעצועי התפתחות ומוטוריקה']},
 {term:'מתנה לחנוכה',field:'categories',values:['מבצעי חנוכה','מוצרים לפי חג']},
 {term:'מתנות לחנוכה',field:'categories',values:['מבצעי חנוכה','מוצרים לפי חג']},
 {term:'מבצעי חנוכה',field:'categories',values:['מבצעי חנוכה']},
 {term:'מבצעים',field:'categories',values:['מבצעים']},
 {term:'מבצע',field:'categories',values:['מבצעים']},
];
const ageAliases=Object.fromEntries([2,3,4,5,6,7,8,9,10].flatMap(n=>[['לילד בן '+n,'לילד'],['לילדה בת '+n,'לילדה']]));
const priceAliases=Object.fromEntries([50,100,150,200,300,500].flatMap(n=>[['מתחת ל'+n,'עד '+n],['פחות מ'+n,'עד '+n]]));
const profile=validateProfile({scopedAliases,taxonomyAliases,name:'כפר השעשועים',domain:'צעצועים, משחקים, כלי רכיבה ומוצרי תינוקות',
 productTypes:{},colors:{},finishes:{},badgeCandidates:{categories:[],tags:[]},badgeRules:[],tagDefinitions:{},
 queryAliases:{'פישר פרייס':'Fisher Price','קורקינטים':'קורקינט','בימבות':'בימבה','אופנים':'אופניים','פאזלים':'פאזל','קטן':'קטאן','קאטאן':'קטאן','היטסטר':'Hitster','מוצצים':'מוצץ','קסדות':'קסדה','בריכות':'בריכה','תחפושות':'תחפושת','barbie':'ברבי','Barbie':'ברבי','hot wheels':'הוט ווילס','Hot Wheels':'הוט ווילס','nerf':'נרף','NERF':'נרף','play doh':'פליידו','פליי דו':'פליידו','frozen':'פרוזן','pokemon':'פוקימון','חנוכיה':'חנוכייה','חנוכיות':'חנוכייה','עגלות':'עגלה','סלקלים':'סלקל','מתחת ל':'עד','פחות מ':'עד','בפחות מ':'עד',...priceAliases,...ageAliases,'מכונית על שלט':'רכב על שלט','מכוניות על שלט':'רכב על שלט'},
 semanticAliases:{'משחקי עץ':['מעץ'],'צעצועי עץ':['מעץ'],'משחקי הרכבה':['הרכבה'],'משחקי קופסה':['משחק קופסא','משחק חברה','משחק קלפים','משחק אסטרטגיה'],'משחק קופסא':['משחק חברה','משחק קלפים','משחק אסטרטגיה'],'סדינים':['סדין','מצעים'],'מצעים לתינוק':['סט מצעים','סדינים'],'פאו פטרול':['מפרץ ההרפתקאות'],'עגלה':['עגלת','טיולון','עגלול'],'עגלה לתינוק':['עגלת','טיולון'],'בקבוק':['בקבוק שתייה','בקבוק האכלה','כוס אימון'],'פאזל לפעוטות':['פאזל עץ','פאזל 9 חלקים','פאזל משחק התאמה','פאזל צ\'אנקי','פאזלי סיפור'],'צעצועי אמבטיה':['צעצוע אמבט','מדבקות אמבטיה','באמבטיה'],'פאזל 1000':['פאזל'],'paw patrol':['מפרץ ההרפתקאות'],'קסדה':['קסדת ילדים','קסדה לילדים','קסדה לפעוטות'],'צעצועי מים':['בריכה','מזרן ים','רובי מים'],'פורים':['תחפושת','פאה'],'לים':['מזרן ים','גלגל ים','מצופים']},
 pipeline:{maxCandidates:100,selectCandidates:40,lightweightRouter:true,lexicalFirst:true,outOfStock:'show',expansion:'sparse',expandBelow:4,pageSize:24},
 indexFields:['name','id','categories','tags','price','stockStatus']});
project.catalog={products:[...products.values()],complete:false,count:products.size,source:'public-listing-demo-sample',fetchedAt:observedAt};
project.revisions=[{number:1,profile,createdAt:observedAt,note:'דמו על מדגם מוצרים אמיתי מדפי הקטגוריות הציבוריים'}];
delete project.productCards;delete project.searchIndex;delete project.productCardsProfileHash;
project.storeContext={name:'כפר השעשועים',domain:profile.domain,sourceUrl:origin+'/',summary:`דמו חיפוש על מדגם של ${products.size} מוצרים מ-8 קטגוריות באתר כפר השעשועים. המדגם אינו הקטלוג המלא (כ-9,000 מוצרים). מחירים נצפו בזמן האיסוף; זמינות בסניפים והתאמה לגיל לא אומתו.`,businessFacts:[],policies:[],vocabulary:[],shoppingQuestions:[],guidanceStatus:'derived'};
const runtime=createDraftRuntime(project,project.revisions[0]);
project.productCards=runtime.products;project.productCardsProfileHash=hash(profile);project.searchIndex=runtime.index;
// Results in the store's own page and cards (demo mode native): Konimbo answers some mirror requests with a
// redirect stub, so cards are rendered from this copy of the store's card on a results page already cached.
// Native mode: the store's own results page (a cached לגו page as the frame) with the store's own cards. Each card is
// the store's card skeleton filled with the fragments the store rendered for that product (scripts/build-kfar-cards.mjs);
// a product without them gets the fallback fragments. "Found in categories" and the pager are recounted for semantix.
project.nativeCards={frame:'/search?q=%D7%9C%D7%92%D7%95',pageSize:12,cardId:'^item_id_\\d+$',count:'(תוצאות:\\s*<b>)\\d[\\d,]*',
 cardsFile:'reports/kfar-demo/store-cards.json',boxPerPage:true,pager:{prev:'הקודם',next:'הבא'},
 facets:{id:'group-subcategories',values:'group_values',field:'cat',links:{"מכוניות, רכבים וצעצועים על שלט":"/734816-מכוניות-רכבים-וצעצועים-על-שלט","דמויות ומוצרי אספנות":"/743511-דמויות-ומוצרי-אספנות","צעצועי התפתחות ומוטוריקה":"/734821-צעצועי-התפתחות-ומוטוריקה","רובים, חצים ומשחקי ירי":"/734822-רובים-חצים-ומשחקי-ירי","כלי נגינה ומוסיקה":"/734823-כלי-נגינה-ומוסיקה","צעצועי אמבטיה":"/734824-צעצועי-אמבטיה","משחקי תפקידים ודמיון":"/734825-משחקי-תפקידים-ודמיון","בובות ואבזרים":"/743810-בובות-ואבזרים","מטבחים ואביזרים":"/734827-מטבחים-ואביזרים","דמויות משחק וסטים":"/738738-דמויות-משחק-וסטים","ערכות מדע ולמידה":"/734817-ערכות-מדע-ולמידה","ספרי ילדים":"/734819-ספרי-ילדים","ערכות יצירה":"/734820-ערכות-יצירה","בצק, פלסטלינה וחול קינטי":"/741306-בצק-פלסטלינה-וחול-קינטי","מגנטים והרכבה":"/741307-מגנטים-והרכבה","כלי ציור וכתיבה":"/741308-כלי-ציור-וכתיבה","PLAYMOBILE":"/746002-PLAYMOBILE","LEGO":"/803999-LEGO","מתקני חצר ומגלשות":"/741313-מתקני-חצר-ומגלשות","בריכות לילדים":"/741314-בריכות-לילדים","ציוד לים ולבריכה":"/741311-ציוד-לים-ולבריכה","משחקי חצר וספורט":"/741312-משחקי-חצר-וספורט","מתנפחים ומשחקי מים":"/741315-מתנפחים-ומשחקי-מים","משחקי חברה וחשיבה":"/741316-משחקי-חברה-וחשיבה","פאזלים לפעוטות":"/741317-פאזלים-לפעוטות","משחקי אלקטרוניקה לילדים":"/741318-משחקי-אלקטרוניקה-לילדים","פאזלים לפי מספר חלקים":"/741319-פאזלים-לפי-מספר-חלקים","קלפי משחק ואספנות":"/741320-קלפי-משחק-ואספנות","אופניים":"/741321-אופניים","קורקינטים":"/741322-קורקינטים","רולר בליידס וסקטים":"/741323-רולר-בליידס-וסקטים","אופני איזון ותלת אופן":"/741324-אופני-איזון-ותלת-אופן","רכבים ממונעים לילדים":"/741325-רכבים-ממונעים-לילדים","בימבות וטרקטורים":"/741326-בימבות-וטרקטורים","קסדות ואביזרים":"/741327-קסדות-ואביזרים","תחפושות ואביזרים":"/741328-תחפושות-ואביזרים","ציוד ומתנות לימי הולדת":"/741329-ציוד-ומתנות-לימי-הולדת","ציוד לבית הספר":"/741330-ציוד-לבית-הספר","אביזרים לגן ולפעוטון":"/741331-אביזרים-לגן-ולפעוטון","מוצרים לפי חג":"/741332-מוצרים-לפי-חג","טיפול, היגיינה וגמילה":"/741334-טיפול-היגיינה-וגמילה","מוצצים והאכלה":"/741335-מוצצים-והאכלה","כסאות בטיחות וסלקלים":"/741336-כסאות-בטיחות-וסלקלים","בוסטרים ומושבי הגבהה":"/741337-בוסטרים-ומושבי-הגבהה","עגלות וטיולונים":"/741338-עגלות-וטיולונים","כסאות אוכל וטרמפולינות":"/741339-כסאות-אוכל-וטרמפולינות","ריהוט ועיצוב חדרי ילדים":"/741340-ריהוט-ועיצוב-חדרי-ילדים","טקסטיל, מצעים וביגוד":"/741341-טקסטיל-מצעים-וביגוד","ביגוד לתינוקות ופעוטות":"/741342-ביגוד-לתינוקות-ופעוטות","אחסנה ופינות ישיבה":"/741343-אחסנה-ופינות-ישיבה","בטיחות בבית ומוניטורים":"/743510-בטיחות-בבית-ומוניטורים"},
  item:'\n\t\t\t\t\t\t  <span class="float_right">\n\t\t\t\t\t\t    <a href="{{href}}" class="blue_link">{{title}}</a>\n\t\t\t\t\t\t    <span class="matching_categories_count"> ({{count}})</span>\n\t\t\t\t\t\t  </span>\n\t\t\t\t\t\t  <div class="clear"></div>',tail:'\n\t\t\t\t\t  '},
 fallback:{cat:'',brandt:'{{brand}}',code:'',icons:'<div class="index_icons ">  </div>',img:'<img class="img-responsive " src="{{image}}" alt="{{title}}">',title:' {{title}} ',bjson:'',
  price:'<p class="price  text-left"> <span class="items_show_price_text" style="display: none;">מחיר</span> {{price}} ₪ </p>',old:'<p class="origin_price line-through text-right"> {{oldPrice}} </p>',href:'  {{url}}\n'},
 template:String.raw`<div id="item_id_{{id}}" data-category-title="" data-brand-title="" data-item-code="" class="layout_list_item item center-price-in-grid-new grid-item-img-zoom box box{{i}}  col-xs-6 col-sm-6 col-md-4 ">
 <div class="grid clearfix border_grid_4_1_1 border-radius_grid_4_1_1 background-color_grid_4_1_1">
 <div class="group1_wrapper groups col-xs-12 "><div class="wrap ">
 <a href='{{url}}' > <div class='img_wrapper'><img class='img-responsive ' src='{{image}}' alt='{{title}}'/></div> </a><div class='index_icons '></div>
 <a href='{{url}}' > <h4 class='title text-center'> {{title}} </h4> </a>
 <a href='{{url}}' > <span class='list_item_content text-center'><span class="itemOnlyContact hidden">false</span><div class="show_free_shipping hidden"></div></span> </a>
 </div></div>
 <div class="group2_wrapper groups col-xs-6 "><div class="wrap ">
 <a href='{{url}}' > <p class='price  text-left'> <span class='items_show_price_text' style='display: none;'>מחיר</span> {{price}} ₪ </p> </a>
 </div></div>
 <div class="group3_wrapper groups col-xs-6 "><div class="wrap ">
 <a href='{{url}}' > <p class='origin_price line-through text-right'> {{oldPrice}} </p> </a>
 </div></div>
 <div class="group4_wrapper groups "><div class="wrap ">
 <a href='{{url}}' > <p class='extra_button max-width-responsive_button_4_1_1 text-center'>קנה עכשיו </p> </a>
 </div></div>
 </div>
</div>`};
project.status='draft';project.updatedAt=new Date().toISOString();
project.demoSample={complete:false,source:'public-listing-cards (browser)',count:products.size,inventoryVerified:false,scopeNote:'מדגם להדגמה: 10 עמודים ראשונים בכל קטגוריה ראשית, כל המבצעים, ועמוד-שניים מכ-20 תת-קטגוריות ומותגים (LEGO, פליימוביל, רכבים, בובות, רובים, עגלות, סלקלים, חנוכה)'};
project.onboarding={status:'ready',finishedAt:project.updatedAt,notes:['האתר חוסם בקשות שרת; המדגם נקרא בדפדפן מדפי הקטגוריות. לא בוצעה סריקה מלאה.']};
project.messages=[{role:'user',text:'בנה דמו לחיפוש של כפר השעשועים'},{role:'assistant',text:`הדמו מוכן עם ${products.size} מוצרים אמיתיים מ-8 קטגוריות. זהו מדגם להדגמה ולא הקטלוג המלא. זמינות המלאי לא אומתה. אפשר לחפש, למשל: קטאן, קורקינט לילד, בריכה מתנפחת, מוצץ, משחק לכל המשפחה, תחפושת לפורים.`}];
await store.save(project);
await writeFile(resolve(reportDir,'catalog.json'),JSON.stringify([...products.values()],null,2));
await writeFile(resolve(reportDir,'project.json'),JSON.stringify({id:project.id,products:products.size,demoUrl:`http://${project.id}.demo.localhost:4320/?__semantix_mode=overlay`,studioUrl:`http://127.0.0.1:4320/?tenant=${project.id}`},null,2));
console.log(JSON.stringify({id:project.id,products:products.size,cards:runtime.products?.length}));
