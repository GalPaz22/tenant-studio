import {normalize} from '../../core/core.mjs';
// Data changes of revision 25 (Carmella client report, 07.12.2026). General vocabulary only: no product ids.
export const english={milk:'חלב',water:'מים',bread:'לחם',cheese:'גבינה',butter:'חמאה',egg:'ביצים',eggs:'ביצים',coffee:'קפה',tea:'תה',wine:'יין',
 chocolate:'שוקולד',rice:'אורז',pasta:'פסטה',oil:'שמן',sugar:'סוכר',salt:'מלח',flour:'קמח',honey:'דבש',juice:'מיץ',yogurt:'יוגורט',yoghurt:'יוגורט',
 cream:'שמנת',apple:'תפוחים',apples:'תפוחים',banana:'בננה',bananas:'בננה',tomato:'עגבניות',tomatoes:'עגבניות',potato:'תפוח אדמה',potatoes:'תפוח אדמה',
 cucumber:'מלפפון',cucumbers:'מלפפון',onion:'בצל',onions:'בצל',garlic:'שום',lemon:'לימון',lemons:'לימון',orange:'תפוזים',oranges:'תפוזים',avocado:'אבוקדו',
 tuna:'טונה',salmon:'סלמון',chicken:'עוף',beef:'בקר',fish:'דגים',cookies:'עוגיות',cookie:'עוגיות',cake:'עוגה',snacks:'חטיפים',snack:'חטיפים',nuts:'אגוזים',
 almonds:'שקדים',tahini:'טחינה',hummus:'חומוס',olives:'זיתים',flowers:'פרחים',beer:'בירה',vinegar:'חומץ',jam:'ריבה',cereal:'דגני בוקר',
 lettuce:'חסה',carrot:'גזר',carrots:'גזר',strawberries:'תותים',mushrooms:'פטריות',tofu:'טופו',gift:'מתנה',gifts:'מתנה',
 'שוקלד':'שוקולד','שוקלט':'שוקולד','שקולד':'שוקולד','שוקולאד':'שוקולד'};
// Spellings shoppers typed live (13–15.12.2026) that found nothing of the product they meant.
export const spellings={"סטרצ׳לה":"סטרצ'טלה","סטרצ'לה":"סטרצ'טלה",'סטרצלה':"סטרצ'טלה","סטרטצ׳לה":"סטרצ'טלה","סטרטצ'לה":"סטרצ'טלה",'סטרטצלה':"סטרצ'טלה",
 'זתר':'זעתר','מלפוף':'מלפפון','פומל':'פומלה','פרסימון':'אפרסמון','פרי שרון':'אפרסמון','קוםקום':'קומקום','נייר אלו':'רדיד אלומיניום','נייר אלומיניום':'רדיד אלומיניום','נייר כסף':'רדיד אלומיניום',
 'אודן':'אודון',nishiki:'נישיקי',
 // 21.12 client: the store's openers are corkscrews.
 
 // 21.12 client: substitutes, in every way they are asked for.
 'תחליפי':'תחליף','תחליפים':'תחליף',
 // 22-26.12 live queries.
 'גמבה אדומה':'פלפל אדום','אפונת שלג':'אפונה סינית',
 // The engine reads "פומל" as English typed on a Hebrew keyboard ("punk") before these aliases run; the only punk product, a beer, is hidden.
 punk:'פומלה','גמבה':'פלפל אדום','בצל יבש':'בצל','בצל לבן':'בצל','קלמנטינה אור':'קלמנטינה','סלרי עלים':'עלי סלרי','גבעולי סלרי':'סלרי אמריקאי','גבעול סלרי':'סלרי אמריקאי','סלרי גבעול':'סלרי אמריקאי','ברוקלי':'ברוקולי','פרכיות':'פריכיות','מוטי':'mutti',"ניג'לה":'קצח','ניג׳לה':'קצח','ניגלה':'קצח'};
export default function(p){
 const c=p.hookData.catalogSearchRules;
 c.version=2;
 c.kinds={...c.kinds,wine:['יין','יינות']};
 // 15.12 live queries: "פטרית" (one yod) is a mushroom; peanut butter is its own type, so peanut-butter cookies and
 // snacks no longer push the jars down ("חמאת בוטנים").
 c.kinds.mushroom=[...new Set([...c.kinds.mushroom,'פטרית'])];c.kinds.peanutbutter=['חמאת בוטנים','חמאת בוטן','ממרח בוטנים'];
 // 21.12 client: construct forms name the type too ("ביצי חופש", "ביצי שליו", "ביצות עלומות מהצומח").
 c.kinds.egg=[...new Set([...c.kinds.egg,'ביצי','ביצות'])];
 c.kinds.roe=['ביצי דגים','ביצי דגי','ביצי דג','ביצי סלמון','ביצי בורי','קוויאר','טוביקו','בוטרגה','איקרה'];
 // A copy of the hooks before revision 19, never read: the profile is capped at 40,000 characters.
 delete p.hookData.catalogSearchRulesBase;
 c.features={...c.features,
  lactosefree:['ללא לקטוז','נטול לקטוז','נטולת לקטוז','נטולי לקטוז','נטולות לקטוז','lactose free'],
  sugarfree:['ללא סוכר','ללא תוספת סוכר','נטול סוכר','ללא סוכר מוסף','sugar free']};
 c.requestAliases={...Object.fromEntries(Object.entries(p.queryAliases).filter(([k,v])=>!v.startsWith(k+' '))),...english,...spellings};c.namedEnough=3;
 // Seasonal, promotional and diet collections cut across departments: sharing one does not make a product the same type.
 c.collections=['חדש ומבצעים','מבצעי החודש','חדש בכרמלה','חזרה לבית הספר','ראש השנה','סימנים לשנה טובה','המזווה של החג','לקפה של אחרי','מרימים לחיים','עורכים שולחן','האוכל של אמא','אורגני','ללא גלוטן','טבעוני','סוגי תזונה','קידס','לגן ולכיתה','ירקות ופירות לקופסת האוכל','פרחים ומתנות','מעדניית לוינסקי','בסטה עולמית'];
 // Misspellings also corrected in product names (some titles carry "שוקלד").
 p.queryAliases={...p.queryAliases,'שוקלד':'שוקולד','שוקלט':'שוקולד','שקולד':'שוקולד','שוקולאד':'שוקולד'};
 c.queryAliases={...c.queryAliases,'שוקלד':'שוקולד','שוקלט':'שוקולד','שקולד':'שוקולד','שוקולאד':'שוקולד'};
 // Substitutes whose names do not say what they replace: [words, department contains, name].
 c.subs=[['חלב','תחליפי חלב','^(משקה (סויה|שיבולת|שקד|אורז|אגוזי|כוסמין|קוקוס)|החלב)'],['שמנת','תחליפי','^(תערובת לבישול|רוטב שמנת)'],['גבינה','תחליפי גבינ','גבינ|קוטג|לאבנה|מוצרלה|פרמז|צהובה|קרמאמה'],
  ['יוגורט','תחליפי','יוגורט'],['חמאה','תחליפי','חמאה|חמאת שמן'],['ביצים','תחליפי','^(תחליף ביצ|ביצ|תערובת להכנת חביתה)'],['בשר','תחליפי בשר','בשר|סטייק|בורגר|קבב|טחון|שווארמה|נקניק|סלמי|פסטרמה'],['עוף','תחליפי בשר','עוף|שניצל|נאגטס|כנפיים'],['סוכר','','^(סטיביה|אריתריטול|קסיליטול|ממתיק)']];
 c.ingredients=['סויה','שיבולת','שועל','שקד','שקדים','אורז','קוקוס','קשיו','אגוז','אגוזים','אגוזי','קינואה','עדשים','חומוס','טופו','כוסמין','אפונה','כרובית','כמהין','שום','בצל','זיתים','זעתר'];
 // The word inside another product's name.
 c.phrases=['שוקולד חלב','שוקו חלב','נץ חלב','עגל חלב'];
 // Departments named after a country are not the food of the same name (turkey).
 c.cuisines=['הודו'];
 c.nonFood=['למטבח ולבית','פרחים ומתנות','פארם וטיפוח','חברים על ארבע'];
 c.fresh=['פירות','ירקות','ירקות גינה','ירקות שורש','ירקות ופירות אורגניים','ירק ועשבי תיבול','חסות נבטים ועלי מיקרו','הקצביה'];
 c.leads=['גבינה','גבינת','עלי','שורש','כדור','כדורי','משולש','פרוסות','קוביות','נתח','נתחי','גושי','אגוזי','פניני','חזה','שוקי','כנפי','פילה','דג','דגי','אבקת','תבלין','בשר','פולי','גרעיני','מחית'];
 // Spellings the policy's own aliases already read are not kept twice.
 for(const [k,v]of Object.entries(c.queryAliases))if(c.requestAliases[k]===v)delete c.requestAliases[k];
 // Nor are spellings the search reads as one ("סטרצ'לה", "סטרצ׳לה").
 {const seen=new Set();for(const k of Object.keys(c.requestAliases)){const n=normalize(k);if(seen.has(n))delete c.requestAliases[k];else seen.add(n);}}
 const g=p.hookData.catalogGrowthRules;
 g.push({tag:'קבוצת חיפוש: מארזי מתנה',exclusive:true,aliases:['מתנה','מתנות','מארז מתנה','מארזי מתנה','סל מתנה','סלסלת מתנה','סלסלות מתנה','שי','מארזי שי'],
  definition:'מארזים וסלי מתנה מהמחלקות מארזים ומתנות / מארזים ודברים טובים; לא תרומות, גיפט קארד, כלים או משחקים.',
  where:{all:[{any:[{field:'title',pattern:'^(מארז|סל|סלסלת|סלסלה|משלוח מנות|בונבוניירת)( .*)? מתנה( |$)'},{all:[{field:'categories',values:['מארזים ומתנות','מארזים ודברים טובים']},{field:'title',pattern:'^(מארז|סל|סלסלת|סלסלה|משלוח מנות|בונבוניירת)( |$)'}]}]},{not:{field:'title',pattern:'(תרומה|גיפט|הגדה|צלחת|משחק|צנצנת ההישגים|סכיני|מוצר מתנה|להכנה|להכנת|מסדרים לכם|בימים|נמכר)'}}]}});
 // Openers, and while the store has none on its shelves, what stands next to them.
 g.push({tag:'קבוצת חיפוש: פותחנים',exclusive:true,aliases:['פותחן','חולץ'],
  where:{field:'title',pattern:'^(חולץ|פותחן|דקנטר|.*כוסות יין)'}});
 // "חלב" alone is milk to drink and its substitutes. The typing list looks at the first names holding the word only, and
 // chocolates fill it. Longer requests ("ריבת חלב") are not this group (whole).
 g.push({tag:'קבוצת חיפוש: חלב',exclusive:true,whole:true,aliases:['חלב'],
  where:{any:[{field:'title',pattern:'^חלב '},{all:[{field:'categories',values:['תחליפי חלב']},{field:'title',pattern:'^(משקה|החלב)'}]}]}});
 g.push({tag:'קבוצת חיפוש: לילדים',aliases:['לילדים','ילדים','לילד','לגן','לתינוקות','לתינוק'],
  definition:'מוצרים לילדים: מחלקות ילדים / חזרה לבית הספר, או ילדים ותינוקות בשם המוצר.',
  where:{any:[{field:'categories',values:['ילדים','חזרה לבית הספר']},{field:'title',pattern:'(ילדים|לילדים|תינוקות|לתינוקות|kids|baby)'}]}});
 g.push({tag:'קבוצת חיפוש: חטיפים',exclusive:true,aliases:['חטיפים','נשנושים','נשנוש'],
  definition:'חטיפים לפי שם המוצר, או מוצרי מחלקות החטיפים; לא לחם, לחמניות, דגני בוקר, ממרחים או קמח.',
  where:{all:[{any:[{field:'title',pattern:'^(חטיף|חטיפי|חטיפים|חטיפון|חטיפוני)( |$)'},{field:'categories',values:['חטיפים מלוחים','חטיפי בריאות וחלבון','חטיפי חלבון']},
   {all:[{field:'categories',values:['חטיפים ומתוקים']},{field:'title',pattern:'(חטיף|פופקורן|צ.יפס|בייגלה|במבה|ביסלי|וופל|ופל|גומי|סוכריות|מקלות|כדורי|קרקר|פריכיות|רצועות|ליש|אצבעות|שוקולד)'}]}]},
   {not:{field:'title',pattern:'(^| )(לחם|לחמניות|לחמניה|דגני בוקר|קורנפלקס|קורנפלס|ממרח|קמח|גרנולה)( |$)'}}]}});
 g.push({tag:'קבוצת חיפוש: גבינות לבנות',exclusive:true,aliases:["קוטג'",'קוטג','קוטג׳','גבינה לבנה','גבינות לבנות','גבינה רכה','גבינות רכות'],
  definition:'גבינות לבנות ורכות למריחה (שמנת, לאבנה, ריקוטה, קרם פרש) ומוצרים בסגנון קוטג\'; לא פטה, בולגרית, צפתית או רטבים.',
  where:{any:[{field:'title',pattern:'קוטג'},{all:[{field:'categories',values:['גבינות רכות ומלוחות','חלב וביצים']},{field:'title',pattern:'^(גבינה|גבינת|קרם פרש|לאבנה|כדורי לאבנה|כדורי לבנה|ריקוטה)( |$)'},{field:'title',pattern:'(שמנת|לאבנה|לבנה|ריקוטה|קרם פרש|גבינת קדם|למריחה|ניו יורק)'},{not:{field:'title',pattern:'(רוטב|פטה|בולגרית|צפתית|עוגה|עוגת|שמנת לבישול|שמנת להקצפה|שמנת חמוצה|שמנת מתוקה)'}}]}]}});
 p.rankingRules.push(
  {id:'rank-rosh_hashana_gifts',name:'rosh_hashana_gifts',action:'boost',field:'categories',values:['ראש השנה'],terms:['ראש השנה','לראש השנה'],match:'any',weight:15},
  {id:'rank-white_cheese_dairy_first',name:'white_cheese_dairy_first',action:'boost',field:'categories',values:['גבינות רכות ומלוחות'],terms:["קוטג'",'קוטג','גבינה לבנה','גבינות לבנות'],match:'any',weight:15});
 // The groups' written definitions are for people; the profile has a size cap.
 for(const r of g)delete r.definition;
 // Two rules lift the fresh departments by 5 each; one says the same in 190 characters less ("ירקות שורש" is an empty department).
 {const [a,b]=['ירקות,פירות,ירקות גינה,פירות הדר,ירקות ופירות אורגניים','ירקות,פירות,ירקות גינה,פירות הדר,ירקות ופירות אורגניים,ירקות שורש'].map(v=>p.rankingRules.findIndex(r=>r.action==='boost'&&r.weight===5&&!r.terms.length&&r.values.join()===v));
  if(a<0||b<0)throw Error('fresh rules changed');p.rankingRules[b]={...p.rankingRules[b],weight:10};p.rankingRules.splice(a,1);}
 // Ranking rules are named; their ids only have to differ.
 p.rankingRules.forEach((r,i)=>{r.id=r.name='r'+i;});
}
