// Data-only migration: these predicates travel in each merchant's existing transformProduct hook.
// No product IDs are retained in the executable rules.
import {validateProfile} from '../model.mjs';

const rx=(field,pattern)=>({field,pattern});
const exact=(field,values)=>({field,values});
const all=(...items)=>({all:items});
const any=(...items)=>({any:items});
const not=item=>({not:item});
const title=pattern=>rx('title',pattern);
const cats=(...values)=>exact('categories',values);
const rule=(tag,aliases,definition,where)=>({tag,aliases,definition,where});
const glutenFree=any(cats('ללא גלוטן'),exact('tags',['ללא גלוטן','ללג','gluten free','gluten-free']),title('(^| )(ללא גלוטן|ללג)( |$)'));
// The merchant's mixed department also contains sweeteners and spreads. Its name alone is insufficient evidence.
const spiceName='^(תבלין|תערובת (תבלינים|תיבול|חמשת התבלינים|גראם מסלה|גארם מסלה|טיקה|טקסס|קארי)|אבקת (תיבול|פלפל|שום|קארי)|אגוז מוסקט|פלפל|פפריקה|מלח|שום|פטרוזיליה|עלי (כוסברה|דפנה|זעתר|מרווה|קפיר)|בזיליקום|רוזמרין|טימין|אורגנו|זעתר|קצח|סומק|חוויאג|כוסברה|כורכום|מקלות קינמון|קינמון|כמון|זנגביל|בהרט|ציפורן|שמיר|זעפרן|לימון פרסי|למון גראס|שורש גלנגל|גינגר|חרדל|כוכב אניס|זרעי (כוסברה|חרדל)|גרגירי חרדל|קימל|שומר|הל|לואיזה|לימונית|בבונג|בצל יבש|בצל מטוגן)( |$)';
const driedFruit="תפוח|תפוחי עץ|אגס|אפרסק|משמש|בננה|מנגו|אננס|פפאיה|קיווי|תות|תותים|ליצ.?י|דובדבן|דובדבנים|אוכמניות|חמוציות|צימוק|צימוקים|גוג.?י|תאנ|תמר|שזיף|שזיפים|רימון|קוקוס";

export const policies={
 shipi:[
  rule('קבוצת חיפוש: רינג תאורה',['רינג תאורה'],'רינג לייט/תאורה/פלאש המופיע בשם המוצר; ללא טבעות אחיזה או אביזרים שרק מתאימים לרינג.',
   title('^(רינג ?(לייט|תאורה|פלאש)|ring ?light|מעמד רינגלייט)')),
  rule('קבוצת חיפוש: מעמד לטאבלט',['מעמד לטאבלט'],'מעמד, סטנד, תושבת או זרוע ששמם מציין טאבלט או אייפד; לא תחנת עגינה למחשב שרק מזכירה טאבלט בתיאור.',
   all(title('^(מעמד|סטנד|תושבת|זרוע)( |$)'),title('(טאבלט|אייפד|tablet|ipad)'))),
  rule('קבוצת חיפוש: כבל סמסונג',['כבל סמסונג'],'כבל בפני עצמו שמקורו בסמסונג לפי שם המוצר או מותג המקור; לא ראש מטען או ערכה הכוללת כבל.',
   all(title('^(כבל|כבלים)( |$)'),any(title('(^| )(סמסונג|samsung)( |$)'),exact('specifications.brand',['Samsung','סמסונג']),exact('specifications.שם ספק',['Samsung','סמסונג'])),not(title('(תואם|תחליפי|compatible|for samsung|לסמסונג)')))),
 ],
 carmella:[
  rule('קבוצת חיפוש: עוגיות דבש',['עוגיות דבש'],'עוגיות עם ציון דבש בשם או בתגית מקור מפורשת; לא עוגת דבש או ניחוש לפי שם מותג.',
   all(any(title('^(עוגי[יתו]|ביסקו|ביסקוויט)'),rx('tags','(^| )(עוגית|עוגיית|עוגיות) דבש( |$)')),any(title('(^| )דבש( |$)'),rx('tags','(^| )(עוגית|עוגיית|עוגיות) דבש( |$)')))),
  rule('קבוצת חיפוש: קמח ללא גלוטן',['קמח ללא גלוטן','קמח ללג'],'קמח או תערובת קמחים עם הצהרת ללא גלוטן בשם, בקטגוריה או בתגית מקור. לא פסטה, לחם או ביסקוויט המכילים קמח.',
   all(title('^(קמח|קמחים|תערובת קמחים)( |$)'),glutenFree)),
  rule('קבוצת חיפוש: עוגיות ללא גלוטן',['עוגיות ללא גלוטן','עוגיות ללג'],'עוגיות או ביסקוויטים עם הצהרת ללא גלוטן בשם, בקטגוריה או בתגית מקור. לא דגני בוקר או פריכיות בטעם עוגיות.',
   all(title('^(עוגיות|עוגיית|עוגית|ביסקוויט|ביסקויט|ביסקוויטים)( |$)'),glutenFree)),
  rule('קבוצת חיפוש: תבלינים',['תבלינים'],'תבלין בקטגוריית תבלינים, או תבלין ששמו מתאר אותו במפורש; לא כלי תבלינים, סוכר או ממתיקים בקטגוריה מעורבת.',
   all(any(cats('תבלינים'),title('^תבלין( |$)'),all(cats('תבלינים, סוכר וממתיקים'),title(spiceName))),not(title('^(מטחנ|מכתש|עלי ומכתש|כלי|צנצנת ריקה|מארז צנצנות)')))),
  rule('קבוצת חיפוש: סלרי',['סלרי'],'סלרי טרי, עלים או שורש לפי שם המוצר; לא תבלין סלרי, מלח סלרי, מיץ או מוצר מורכב שמכיל אותו.',
   all(title('^(סלרי|שורש סלרי|עלי סלרי|מקלות סלרי|צמד סלרי)([ /]|$)'),not(title('(מלח|אבקה|מיובש|מיץ|תבלין)')))),
  rule('קבוצת חיפוש: מיץ תפוזים',['מיץ תפוזים'],'משקה מיץ תפוזים לפי שם המוצר, כולל תערובות מיץ; לא מסחטה, תרכיז או משקה בטעם תפוזים בלבד.',
   title('^מיץ תפוזים( |$)')),
  rule('קבוצת חיפוש: ירקות למרק',['ירקות למרק'],'ירקות, לקט או פטריות שהשם מציין למרק; לא ציר, אבקת מרק או מרק מוכן.',
   all(title('(^| )למרק( |$)'),any(cats('ירקות','ירקות מוקפאים','פטריות','ירקות גינה','ירקות שורש'),title('^(לקט|ירקות|מארז ירקות|תערובת ירקות|פטריות|פולי אפונה)( |$)')),not(title('^(ציר|אבקת|מרק)( |$)')))),
  // The store's own department (it also holds nuts and almonds), plus dried fruit sold elsewhere: freeze-dried fruit
  // snacks and fruit strips. Dried mushrooms, tomatoes, herbs and peppers are not fruit.
  rule('קבוצת חיפוש: פירות יבשים',['פירות יבשים','פירות מיובשים','פרי יבש','פרי מיובש'],'מוצר במחלקת פירות יבשים של החנות, או פרי מיובש לפי שם המוצר (כולל חטיפי פרי מיובש בהקפאה ורצועות פרי); לא פטריות, עגבניות, תבלינים או פלפלים מיובשים.',
   any(cats('פירות יבשים'),title('^רצועות פרי( |$)'),all(title(`^(חטיף )?(${driedFruit})`),title('(^| )(מיובש|מיובשת|מיובשים|מיובשות)( |$)')))),
 ],
};

// The previous transform is kept intact inside the wrapper, so existing phone typing and other tenant work survives.
export function growthTransform(previous=''){
 const prior=previous?previous.replace(/function\s+transformProduct\s*\(/,'function previousTransformProduct('):'function previousTransformProduct(product) { return product; }';
 return `function transformProduct(product, ctx) {
 ${prior}
 const p = previousTransformProduct(product, ctx);
 const rules = ctx.data.catalogGrowthRules || [];
 const managed = rules.map(r => r.tag);
 const tags = (p.tags || []).filter(t => !managed.includes(t));
 function values(field) {
  const v = field === 'tags' ? tags : field.startsWith('specifications.') ? (p.specifications || {})[field.slice(15)] : p[field];
  return (Array.isArray(v) ? v : v == null ? [] : [v]).map(v => ctx.normalize(String(v)));
 }
 function match(test) {
  if (test.all) return test.all.every(match);
  if (test.any) return test.any.some(match);
  if (test.not) return !match(test.not);
  const have = values(test.field);
  if (test.values) return have.some(v => test.values.some(w => v === ctx.normalize(w)));
  return have.some(v => new RegExp(test.pattern, 'i').test(v));
 }
 for (const r of rules) if (match(r.where)) tags.push(r.tag);
 return {...p, tags: [...new Set(tags)]};
}`;
}

// The final predicate also guards semantic/alternative search paths, which may propose untagged candidates.
export function growthRerank(previous=''){
 const prior=previous?previous.replace(/function\s+rerank\s*\(/,'function previousRerank('):'function previousRerank(matches) { return matches.map(p => p.id); }';
 return `function rerank(matches, query, ctx) {
 ${prior}
 const ordered = previousRerank(matches, query, ctx);
 const q = ' ' + ctx.normalize(query) + ' ';
 const required = (ctx.data.catalogGrowthRules || []).filter(r => r.aliases.some(a => q.includes(' ' + ctx.normalize(a) + ' ')));
 if (!required.length) return ordered;
 return ordered.filter(id => {
  const p = matches.find(p => String(p.id) === String(id));
  return p && required.every(r => (p.tags || []).includes(r.tag));
 });
}`;
}

export function migrateProfile(profile,slug,at=new Date().toISOString()){
 const rules=policies[slug];if(!rules)throw Error('Unknown tenant');
 const next=structuredClone(profile),aliases=new Set(rules.flatMap(r=>r.aliases));
 const removed=(next.scopedAliases||[]).filter(r=>aliases.has(r.term));
 next.scopedAliases=(next.scopedAliases||[]).filter(r=>!aliases.has(r.term));
 // Re-running is idempotent and does not wrap the existing transform again.
 if(!next.hookData?.catalogGrowthRules){
  const old=next.hooks?.transformProduct;
  const oldRank=next.hooks?.rerank;
  next.hooks={...next.hooks,transformProduct:{code:growthTransform(old?.code),note:[old?.note,'כללי קבוצות לפי מאפייני מוצר, כולל מוצרים עתידיים; ללא רשימות מזהים'].filter(Boolean).join(' · '),updatedAt:at}};
  next.hooks.rerank={code:growthRerank(oldRank?.code),note:[oldRank?.note,'סינון קבוצת המוצר המבוקשת גם בתוצאות סמנטיות וחלופות'].filter(Boolean).join(' · '),updatedAt:at};
 }
 next.hookData={...next.hookData,catalogGrowthRules:structuredClone(rules)};
 next.tagDefinitions={...next.tagDefinitions};
 for(const r of rules)next.tagDefinitions[r.tag]={definition:r.definition,queryAliases:r.aliases};
 validateProfile(next);
 return {profile:next,removed:removed.map(r=>({id:r.id,term:r.term,products:r.productIds.length})),rules:rules.length};
}
