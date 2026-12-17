// Fox Home vocabulary refers to source collections/categories, never product ids.
export const foxhomeGroups=[];
const add=(id,root,field,values,aliases)=>foxhomeGroups.push({id,root,field,values:values.split('|'),aliases:aliases.split('|')});
const c=(id,root,values,aliases)=>add(id,root,'collections',values,aliases);
const k=(id,root,values,aliases)=>add(id,root,'categories',values,aliases);
c('cups','cups','כוסות שתייה קלה|כוסות יין ואלכוהול|מאגים וספלים','כוסות|כוס|כוסי|כוסות לשתייה|כןס');
c('mugs','cups','מאגים וספלים','מאגים וספלים|מאג|מאגים|ספל|ספלים|כוסות לשתייה חמה|כוסות לשתיה חמה|כוסות שתיה חמה|כוסות שתייה חמה|כוסות חמות|כוס חמה');
c('coldcups','cups','כוסות שתייה קלה','כוסות שתייה קלה|כוסות לשתיה קלה|כוסות לשתייה קלה|כוס שתיה קלה|כוס לשתייה קלה|כוס לשתיה קלה|כוסות שתיה קלה|שתיה קלה|שתייה קלה');
k('measuringcups','cups','כוסות מדידה','כוסות מדידה|כוס מדידה');
k('plates','plates','צלחת הגשה|צלחת קינוח|צלחת ראשונה מזכוכית|צלחת עיקרית מזכוכית|צלחת ראשונה מקרמיקה|צלחת עיקרית מקרמיקה|צלחת ראשונה ממלמין|צלחת עיקרית ממלמין|צלחת ראשונה מפורצלן|צלחת עיקרית מפורצלן|סדרת צלחות מזכוכית|סדרת צלחות מקרמיקה|סדרת צלחות ממלמין|סדרת צלחות מפורצלן|Home & Garden > Kitchen & Dining > Tableware > Dinnerware > Plates','צלחות|צלחת|צלוחית|צלוחיות');
c('platemain','plates','צלחת עיקרית','צלחת עיקרית|צלחות עיקריות');
c('platestarter','plates','צלחת ראשונה','צלחת ראשונה|צלחות ראשונות');
c('plateserve','plates','צלחות הגשה','צלחות הגשה|צלחת הגשה');
k('platesets','plates','צלחת ראשונה מקרמיקה|צלחת עיקרית מקרמיקה|סדרת צלחות מקרמיקה|סדרת צלחות מזכוכית|סדרת צלחות מפורצלן|Home & Garden > Kitchen & Dining > Tableware > Dinnerware > Dinnerware Sets','סט צלחות|סטים צלחות|סדרת צלחות|סט כלי אוכל');
c('bowls','bowls','קערות וקעריות|קערות מרק|קערות ערבוב','קערות|קערה|קעריות|קערית|קערת');
k('servingbowls','bowls','קערת הגשה|קערית','קערות הגשה|קערת הגשה');
c('soupbowls','bowls','קערות מרק','קערות מרק|קערת מרק');
c('mixingbowls','bowls','קערות ערבוב','קערות ערבוב|קערת ערבוב');
c('trays','trays','מגשים','מגש|מגשים|מגשי|מגש הגשה|מגשי הגשה');
c('dinnerware','dinnerware','צלחת ראשונה|צלחת עיקרית|קערות מרק|סדרות צלחות','כלי אוכל');
c('serving','serving','כלי הגשה','כלי הגשה|הגשה');
c('cutlery','cutlery','סכו"ם|סט סכו"ם','סכו"ם|סכום|סכו ם|סט סכו"ם|סט סכום');
c('rugs','rugs','שטיחים|שטיחי אמבטיה|שטיחי מטבח','שטיח|שטיחים|שטיחים לבית|שטיח לבית|שטיחון|שטיחונים');
c('bathrugs','rugs','שטיחי אמבטיה','שטיח אמבטיה|שטיח אמבט|שטיח לאמבטיה|שטיחי אמבטיה|שטיחים לאמבטיה|שטיחון אמבטיה');
c('kitchenrugs','rugs','שטיחי מטבח','שטיח מטבח|שטיח למטבח|שטיחי מטבח|שטיחים למטבח');
c('livingrugs','rugs','שטיחים לסלון','שטיח לסלון|שטיחים לסלון');
c('bedrugs','rugs','שטיחים לחדר שינה|שטיחי צד','שטיח לחדר שינה|שטיחים לחדר שינה|שטיח צד');
c('decor','decor','נוי ועיצוב הבית','אביזרי נוי|אביזר נוי|נוי|נוי לבית|נוי ועיצוב הבית|אקססוריז לבית|עיצוב הבית');
k('vases','vases','אגרטל','אגרטל|אגרטלים|ואזה|ואזות|ווזה');
k('plants','vases','עציץ נוי','עציץ|עציצים|עציץ נוי');
k('branches','branches','ענף דקורטיבי','ענף|ענפים|פרחים|פרח|פרחי נוי');
c('pillows','pillows','כריות נוי|כריות שינה|כריות מושב','כרית|כריות');
c('decorpillows','pillows','כריות נוי','כריות נוי|כרית נוי|כרית ארוכה');
c('sleeppillows','pillows','כריות שינה','כרית שינה|כריות שינה|כרית לישון');
c('seatpillows','pillows','כריות מושב','כרית מושב|כריות מושב|כרית לכיסא');
k('laundry','laundry','סל כביסה|סלים וסלסלות','סל כביסה|סלי כביסה');
c('baskets','baskets','סלסלאות|אחסון וארגון','סלסלה|סלסלות|סלסלאות|סלים|סל אחסון|סלי אחסון');
c('blankets','blankets','שמיכות חורף|כירבוליות|שמיכות פוך|שמיכות קיץ','שמיכה|שמיכות|שמיכת');
c('throws','blankets','כירבוליות','כרבולית|כירבולית|כרבוליות|כירבוליות|שמיכת טלוויזיה');
c('duvets','blankets','שמיכות פוך','פוך|שמיכת פוך|שמיכות פוך');
c('winterblankets','blankets','שמיכות חורף|כירבוליות','שמיכת חורף|שמיכות חורף');
c('summerblankets','blankets','שמיכות קיץ','שמיכת קיץ|שמיכות קיץ|שמיכת מעבר');
c('bedding','bedding','מצעים','מצעים|מצעי|מצעים למיטה');
c('beddingsets','bedding','סט מצעים|סדרות מצעים','סט מצעים|סט מצעי|סטים מצעים|סט מצעים זוגי');
c('sheets','bedding','סדינים','סדין|סדינים|סדיני');
c('duvetcovers','bedding','ציפות','ציפה|ציפות|ציפת');
c('pillowcases','bedding','ציפיות לכריות','ציפית|ציפיות|ציפית לכרית|ציפיות לכרית|ציפיות לכריות');
c('percale','bedding','מצעי פרקל','פרקל|מצעי פרקל');
c('satin','bedding','מצעי סאטן','סאטן|מצעי סאטן|סאטן כותנה');
c('jersey','bedding',"מצעי ג'רסי",'גרסי|ג׳רסי|ג’רסי|ג\'רסי|ג’רסי|מצעי ג׳רסי|מצעי ג\'רסי');
c('childbedding','bedding','מצעים לילדים','מצעים לילדים|מצעי ילדים|מצעים ילדים');
c('bedcovers','bedcovers','כיסוי מיטה','כיסוי מיטה|כיסויי מיטה');
c('mattresscovers','mattresscovers','מגני מזרן','מגן מזרן|מגני מזרן|מגן מזרון|מגני מזרון');
c('tabletextile','tabletextile','מפות שולחן','מפה|מפות|מפת שולחן|מפות שולחן|מפת|מפות לשולחן');
c('roundtablecloth','tabletextile','מפות שולחן עגולות','מפה עגולה|מפת שולחן עגולה|מפות עגולות');
c('runners','runners','ראנרים','ראנר|ראנרים|רנר|ראנר לשולחן');
c('placemats','placemats','פלייסמטים','פלייסמט|פלייסמטים|פלייסמנט|פלייסמנטים|פליסמט');
c('napkins','napkins','מפיות|מפיות בד','מפיות|מפית|מפיות בד');
c('napkinrings','napkinrings','חבקים למפיות','חבק|חבקים|חבק מפיות|חבקים למפיות');
c('jars','jars','צנצנות אחסון','צנצנת|צנצנות|צנצנת אחסון|צנצנות אחסון');
c('storage','storage','אחסון וארגון המטבח','אחסון|איחסון|אחסון למטבח|אחסונית|כלי אחסון|קופסא|קופסה|קופסאות|קופסת אחסון|קופסאות אחסון|אחסון מזון');
c('lunchboxes','storage','קופסאות אוכל','קופסת אוכל|קופסאות אוכל|קופסאות לאוכל');
c('fridgeboxes','storage','ארגוניות למקרר','ארגונית|ארגוניות|ארגונית למקרר|ארגוניות למקרר');
c('lights','lights','מנורות ועששיות|מנורות שולחן','מנורה|מנורות|מנורת|תאורה');
c('tablelights','lights','מנורות שולחן','מנורת שולחן|מנורות שולחן|מנורת לילה|מנורות לילה');
k('lanterns','lights','עששית','עששית|עששיות');
k('candles','candles','נרות|נר ריחני','נר|נרות|נר ריחני|נרות ריחניים');
k('candleholders','candleholders','פמוטים','פמוט|פמוטים|פמוטי');
k('hanukkah','hanukkah','חנוכיה','חנוכיה|חנוכייה|חנוכיות|חנוכיות');
c('pitchers','pitchers','קנקנים וקארפים','קנקן|קנקנים|קנקני|קארף|קראף');
k('teapots','pitchers','קנקן לשתייה חמה','קנקן תה|קנקן לתה|קנקני תה|קנקן חליטה');
c('towels','towels','מגבות','מגבת|מגבות');
c('bathtowels','towels','מגבות רחצה','מגבת רחצה|מגבות רחצה|מגבות גוף|מגבת גוף');
c('facetowels','towels','מגבות פנים','מגבת פנים|מגבות פנים');
c('handtowels','towels','מגבות ידיים','מגבת ידיים|מגבות ידיים');
c('kitchentowels','towels','מגבות מטבח','מגבות מטבח|מגבת מטבח|מגבת למטבח');
c('dispensers','dispensers','דיספנסרים','דיספנסר|דיספנסרים|דיספנסר לסבון|דיספנסר למטבח|מתקן סבון|מתקן לסבון');
k('soapdishes','soapdishes','סבוניה','סבוניה|סבוניות');
c('curtains','curtains','וילונות אמבטיה','וילון|וילונות|וילון אמבטיה|וילון לאמבטיה|וילונות אמבטיה');
c('bathrobes','bathrobes','חלוקי בית','חלוק|חלוקים|חלוק רחצה|חלוקי רחצה');
c('slippers','slippers','נעלי בית וכפכפים','נעלי בית|נעל בית|נעלי|כפכפים');
c('trash','trash','פחי אשפה','פח|פחים|פח אשפה|פחי אשפה');
c('boards','boards','קרשי חיתוך','קרש|קרשים|קרש חיתוך|קרשי חיתוך');
c('pans','pans','מחבתות','מחבת|מחבתות');
c('pots','pots','סירים','סיר|סירים');
c('baking','baking','תבניות אפייה','תבנית|תבניות|תבנית אפייה|תבניות אפייה|תבנית אפיה|תבניות אפיה');
c('knives','knives','סכינים','סכין|סכינים|סט סכינים');
c('cooking','cooking','כלי מטבח','כלי בישול|כלי מטבח|ששת|כלי בישול וששת');
c('bakeaccessories','bakeaccessories','אביזרי אפייה','אביזרי אפייה|אביזרי אפיה');
c('servingspoons','servingspoons','כפות הגשה','כף הגשה|כפות הגשה');
c('aprons','aprons','סינרים וכפפות','סינר|סינרים|כפפות|כפפת תנור|כפפות לתנור|כפפה');
c('tables','tables','שולחנות צד','שולחן|שולחנות|שולחן צד|שולחנות צד');
c('mirrors','mirrors','מראות','מראה|מראות');
c('pictures','pictures','תמונות לבית','תמונה|תמונות|מסגרת|מסגרות|תמונת קיר');
c('scents','scents','מפיצי ריח ודיפיוזרים','מפיץ ריח|מפיצי ריח|מבשם|מבשמים|מפיץ|דיפיוזר|מטהר אוויר|מטהר אויר|מטהרי אוויר|מטהרי אויר|מטהר ריח|מבשמי חדרים|מבשם חדרים|מבשם לבית|ריח לבית|מפיצי ריח');
c('melamine','melamine','מלמין','מלמין|מלאמין');
c('gifts','gifts','מארזי מתנה','מארז|מארזים|מארז מתנה|מארזי מתנה');
c('mickey','mickey','קולקציית מיקי מאוס','מיקי מאוס|מיקי');
c('disney','disney','Disney|קולקציית מיקי מאוס','דיסני|disney');
k('toothcups','cups','כוס למברשות שיניים|סט אביזרי אמבטיה','כוס למברשות שיניים|כוסות למברשות שיניים|כוסות למברשות|כוס למברשת שיניים');
k('bathbrushes','bathbrushes','מברשת אסלה','מברשת אסלה|מברשות אסלה');
k('salt','salt','מלחיות ופלפליות','מלח|מלחיה|מלחייה|מלחיות|מלח פלפל|מלח ופלפל|מלחיות ופלפליות');
k('warmingbottles','warmingbottles','בקבוק חם','בקבוק חם|בקבוקי חימום|בקבוק חימום');
k('kettles','kettles','קומקום חשמלי','קומקום|קומקומים');
k('lunchbags','lunchbags','תיק|צידנית','תיק אוכל|תיק לאוכל|תיק צידנית');

export function withFoxhomeSearchRules(original,normalize){
 const profile=structuredClone(original);profile.hookData.catalogSearchRules={...profile.hookData.catalogSearchRules,alwaysResults:true,llmOnEmpty:true};const groups=structuredClone(foxhomeGroups),exact=new Map();
 for(const g of groups)for(const a of g.aliases)exact.set(normalize(a),g);
 // Replace overlapping type and id-list routes with current source membership.
 const covered=s=>exact.has(normalize(s));
 const containsFamily=s=>[...exact.keys()].some(a=>(' '+normalize(s)+' ').includes(' '+a+' '));
 profile.scopedAliases=(profile.scopedAliases||[]).filter(r=>r.mode==='only'||!containsFamily(r.term));
 profile.semanticAliases=Object.fromEntries(Object.entries(profile.semanticAliases||{}).filter(([s])=>!containsFamily(s)));
 profile.queryAliases=Object.fromEntries(Object.entries(profile.queryAliases||{}).filter(([f,t])=>!covered(f)&&!covered(t)));
 profile.taxonomyAliases=(profile.taxonomyAliases||[]).filter(r=>!covered(r.term));
 for(const g of groups)profile.taxonomyAliases.push({term:normalize(g.aliases[0]),field:g.field,values:g.values});
 // Only complete an unfinished known phrase when its possible groups share one family.
 // A real source word/alias is never replaced by a prefix of a different phrase.
 const prefixes=new Map();
 for(const [term,g]of exact)for(let n=3;n<term.length;n++){
  const prefix=term.slice(0,n).trimEnd();if(prefix.length<3||exact.has(prefix))continue;
  if(!prefixes.has(prefix))prefixes.set(prefix,new Map());prefixes.get(prefix).set(g.id,g);
 }
 const completion={};
 for(const [prefix,map]of prefixes){const possible=[...map.values()];if(new Set(possible.map(g=>g.root)).size!==1)continue;
  const chosen=possible.length===1?possible[0]:groups.find(g=>g.id===possible[0].root);
  if(chosen)completion[prefix]=chosen.aliases[0];
 }
 const phraseAliases=[...exact].map(([term,g])=>[term,normalize(g.aliases[0]),normalize((groups.find(x=>x.id===g.root)||g).aliases[0])]).sort((a,b)=>b[0].length-a[0].length);
 profile.hookData.foxhomeSearchRules={version:2,phraseAliases};
 const oldRewrite=profile.hooks.rewriteQuery.code;
 profile.hooks.rewriteQuery.code=oldRewrite.replace('return q.trim();',`const rules=ctx.data.foxhomeSearchRules;
  const normalized=ctx.normalize(q);
  const exact=rules.phraseAliases.find(r=>r[0]===normalized);
  if(exact)return exact[1];
  if(normalized.length>=3 && !['מגב','סבון','שמן','קרח','כיס','ריח'].includes(normalized)) {
    const possible=rules.phraseAliases.filter(r=>r[0].startsWith(normalized));
    const roots=[...new Set(possible.map(r=>r[2]))], names=[...new Set(possible.map(r=>r[1]))];
    if(roots.length===1)return names.length===1?names[0]:roots[0];
  }
  let padded=' '+normalized+' ';
  for (const r of rules.phraseAliases) {
    const token=' '+r[0]+' ';
    if (padded.includes(token)) return padded.replace(token,' '+r[1]+' ').trim();
  }
  return q.trim();`);
 profile.hooks.rewriteQuery.note+='; השלמת מונחי משפחות מוצר מתוך אוצר מילים של הקטלוג';
 const attributeCode=`
  // Attributes come from the product's own title/source field, not surrounding copy.
  const word = (text, value) => (' ' + ctx.normalize(text) + ' ').includes(' ' + ctx.normalize(value) + ' ');
  const colorText = String(product.title || '') + ' ' + String((product.specifications || {})['צבע'] || '') + ' ' + String((product.specifications || {})['גוון'] || '');
  const colors = Object.keys(ctx.data.foxhomeSearchRules.colors).filter(c => ctx.data.foxhomeSearchRules.colors[c].some(w => word(colorText,w)));
  const finishes = Object.keys(ctx.data.foxhomeSearchRules.finishes).filter(f => ctx.data.foxhomeSearchRules.finishes[f].some(w => word(product.title,w)));
`;
 profile.hookData.foxhomeSearchRules.colors=profile.colors;
 profile.hookData.foxhomeSearchRules.finishes=Object.fromEntries(Object.entries(profile.finishes).map(([k,r])=>[k,r.queryAliases]));
 profile.hookData.materials={...profile.hookData.materials,'עשוי מעץ':['עץ','במבוק'],'עשוי ממתכת':['מתכת','נירוסטה','אלומיניום'],'עשוי מפלסטיק':['פלסטיק','אקריל'],'עשוי מכותנה':['כותנה'],'עשוי מסיליקון':['סיליקון'],'עשוי מקש':['קש']};
 profile.hooks.transformProduct.code=profile.hooks.transformProduct.code.replace('return { ...product, tags: tags.concat(found) };',attributeCode+'  return { ...product, colors: colors.length ? colors : product.colors, finishes: finishes.length ? finishes : product.finishes, tags: tags.concat(found) };');
 profile.hooks.rerank={code:`function rerank(matches,query,ctx) {
  const q=ctx.normalize(query);
  const contains = s => (' '+q+' ').includes(' '+ctx.normalize(s)+' ');
  const drinkCup=(p)=>(p.categories||[]).some(c=>['כוס לשתייה קלה','כוס וויסקי','כוס אספרסו','כוסות יין ואלכוהול','מאגים וספלים'].includes(c))||/^(?:כוס|כוסות|מאג|ספל|גביע)(?: |$)/.test(ctx.normalize(p.title))&&!/מדידה|מברש/.test(p.title);
  if((contains('כוסות')||contains('כוס')||contains('מאגים וספלים'))&&!contains('כוסות מדידה')&&!contains('כוס למברשות שיניים'))matches=matches.filter(drinkCup);
  if(contains('אביזרי נוי'))matches=[...matches].sort((a,b)=>Number((b.categories||[]).some(c=>/^(?:אגרטל|עציץ|ענף|פמוט|נר|חנוכ|קערת נוי|עששית|מבשם|מפיץ)/.test(c)))-Number((a.categories||[]).some(c=>/^(?:אגרטל|עציץ|ענף|פמוט|נר|חנוכ|קערת נוי|עששית|מבשם|מפיץ)/.test(c))));
  if (contains('סל כביסה')) matches=matches.filter(p=>/כביסה/.test(p.title)||(p.categories||[]).includes('סל כביסה'));
  if (/(?:^| )(?:שטיח|שטיחים|שטיחי|שטיחון)(?: |$)/.test(q)) matches=matches.filter(p=>/^שטיח/.test(ctx.normalize(p.title))||(p.categories||[]).some(c=>/^שטיח/.test(c)));
  if (contains('מראה')) matches=matches.filter(p=>/^(?:מראה|מראת|מראות)(?: |$)/.test(ctx.normalize(p.title)));
  if (contains('צלחות')||contains('צלחת')||contains('צלחות הגשה')||contains('סט צלחות')) matches=matches.filter(p=>/צלח/.test(p.title)||(p.categories||[]).some(c=>/^(?:צלחת|סדרת צלחות)/.test(c)));
  if (contains('סט צלחות')) matches=matches.filter(p=>/(?:^| )(?:סט|סדרת)(?: |$)/.test(ctx.normalize(p.title)));
  if (contains('סכו"ם')) matches=matches.filter(p=>(p.categories||[]).some(c=>/^(?:סט סכו|סכו|מקלות אכילה)/.test(c)));
  // No clocks, drying racks or thermoses are implied by descriptive mentions.
  const unavailable=[['מגב','מגב'],['שעון','שעון'],['שעון קיר','שעון'],['פעמון','פעמון'],['הדום','הדום'],['שידה','שידה'],['תרמוס','תרמוס'],['כוס תרמית','(?:כוס|מאג|ספל).*תרמי(?:ת|ים)?'],['בקבוק תרמי','בקבוק.*תרמי'],['בקבוק מים','בקבוק(?:י)? (?:מים|שתייה|לשתייה|למים)'],['מייבש כלים','(?:מייבש|מתקן לייבוש כלים)'],['מתקן לייבוש כלים','(?:מייבש|מתקן לייבוש כלים)']];
  for(const r of unavailable)if(contains(r[0]))matches=matches.filter(p=>new RegExp('^(?:'+r[1]+')(?: |$)').test(ctx.normalize(p.title)));
  if (/(?:^| )(?:בירה|יין)(?: |$)/.test(q) && /(?:^| )(?:כוס|כוסות|גביע|גביעי)(?: |$)/.test(q)) {
    const drink=q.includes('בירה') ? 'בירה' : 'יין';
    return matches.filter(p => ctx.normalize(p.title).includes(drink)).map(p => p.id);
  }
  if (!['כוס','כוסות','כוסי','כןס'].includes(ctx.normalize(query))) return matches.map(p => p.id);
  const groups=[[],[],[],[]];
  for (const p of matches) {
    const c=p.collections || [];
    const bucket=c.includes('מאגים וספלים') ? 0 : c.includes('כוסות שתייה קלה') ? 1 : c.includes('כוסות יין ואלכוהול') ? 2 : 3;
    groups[bucket].push(p.id);
  }
  const out=[];while(groups.some(g=>g.length))for(const g of groups)if(g.length)out.push(g.shift());return out;
}`,note:'בחיפוש כוסות כללי מוצגים מאגים, כוסות שתייה קלה וכוסות יין כבר בעמוד הראשון לפי שיוך המקור'};
 profile.pipeline={...profile.pipeline,partialWords:true};
 return {profile,groups,completion};
}
