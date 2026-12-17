// Source-based food identity: the requested item itself precedes foods that merely contain it.
// No product IDs or per-query selections are used. The vocabulary describes reusable product families.
export const carmellaRuleData={version:1,alwaysResults:true,plantBases:['סויה','שיבולת שועל','שקדים','אורז','קוקוס'],kinds:{
 oil:['שמן','שמנים'],vinegar:['חומץ'],juice:['מיץ','מיצים'],drink:['משקה','משקאות'],milk:['חלב'],cheese:['גבינה','גבינת','גבינות'],yogurt:['יוגורט','יוגורטים'],butter:['חמאה'],cream:['שמנת'],
 flour:['קמח','קמחים'],rice:['אורז'],pasta:['פסטה','פסטות','ספגטי','פטוציני','פנה','פוזילי','לינגוויני','ריגטוני'],noodles:['אטריות','אטריה','איטריות','נודלס'],couscous:['קוסקוס'],ptitim:['פתיתים'],lentils:['עדשים'],chickpeas:['גרגרי חומוס','גרגירי חומוס'],
 sauce:['רוטב','רטבים'],spread:['ממרח','ממרחים'],tahini:['טחינה'],honey:['דבש'],jam:['ריבה','ריבת','קונפיטורה','קונפיטורת'],sugar:['סוכר'],salt:['מלח'],coffee:['קפה'],tea:['תה'],
 bread:['לחם','לחמי','לחמים'],bun:['לחמניה','לחמנייה','לחמניות'],cookie:['עוגיות','עוגיה','עוגייה','עוגית','עוגיית','ביסקוויט','ביסקויט','ביסקוויטים','ביסקויטים'],cake:['עוגה','עוגת','עוגות','בחושה'],cracker:['קרקר','קרקרים','צנימים','ברוסקטה','גריסיני'],ricecake:['פריכיות','פריכית'],chocolate:['שוקולד'],
 tuna:['טונה'],salmon:['סלמון'],salami:['סלמי','סלאמי','סאלמי'],burger:['המבורגר','המבורגרים','בורגר','בורגרים'],tofu:['טופו'],egg:['ביצים','ביצה'],
 potato:['תפוח אדמה','תפוחי אדמה','תפוא'],apple:['תפוח עץ','תפוחי עץ','תפוח','תפוחים'],tomato:['עגבניות','עגבנייה','עגבניה','עגבניית','עגבנית'],cucumber:['מלפפון','מלפפונים'],pepper:['פלפל','פלפלים'],carrot:['גזר'],onion:['בצל','בצלים'],garlic:['שום'],celery:['שורש סלרי','עלי סלרי','סלרי'],olive:['זיתים','זית'],banana:['בננה','בננות'],avocado:['אבוקדו'],lemon:['לימון','לימונים'],orange:['תפוז','תפוזים'],mushroom:['פטריות','פטריה','פטרייה'],lettuce:['חסה','חסות'],strawberry:['תות שדה','תותים','תות'],date:['תמר','תמרים'],nuts:['אגוז','אגוזים'],almond:['שקד','שקדים'],
},qualifierAliases:{זיתים:'זית',תפוז:'תפוזים',עגבנייה:'עגבניות',עגבניה:'עגבניות'},rawKinds:['rice','pasta','flour','lentils'],features:{glutenfree:['ללא גלוטן','ללג','gluten free','gluten-free'],organic:['אורגני','אורגנית','אורגניים','אורגניות'],vegan:['טבעוני','טבעונית','טבעוניים','טבעוניות']}};

export function carmellaPolicy(ctx){
 const cfg=ctx.data.catalogSearchRules,n=s=>ctx.normalize(String(s||'')),uniq=xs=>[...new Set(xs)],hex=s=>Array.from(s).map(c=>c.charCodeAt(0).toString(16)).join(''),tag=(k,v)=>'sxguard0'+k+v;
 function canonical(s){let q=n(s).replace(/פירכיות/g,'פריכיות').replace(/פירכית/g,'פריכית');if(cfg.plantBases.some(b=>q.startsWith('חלב '+b+' ')||q==='חלב '+b))q=q.replace(/^חלב /,'משקה ');for(const [from,to]of Object.entries(cfg.queryAliases||{}))q=q.split(' ').map(w=>w===n(from)?n(to):w).join(' ');return q;}
 const vocabulary=Object.entries(cfg.kinds).flatMap(([kind,aliases])=>aliases.map(alias=>({kind,alias:n(alias)}))).sort((a,b)=>b.alias.length-a.alias.length);
 const head=s=>vocabulary.find(v=>s===v.alias||s.startsWith(v.alias+' '));
 const words=s=>n(s).replace(/[^\p{L}\p{N}\s]/gu,' ').split(' ').filter(Boolean);
 const term=s=>cfg.qualifierAliases[s]||s;
 function derive(p){
  const title=canonical(p.title||p.name),sourceTags=(p.tags||[]).filter(t=>!/^sxguard0|^קבוצת חיפוש:/.test(t));
  let body=title.replace(/^(?:(?:מארז|חבילת|חבילה|צמד|מיני|בייבי|תרסיס|ספריי)(?: של)?\s+)+/,'');
  let identity=head(body);
  // A fresh cultivar may precede the food name ("ג'ויה תפוח עץ"); fresh department + name is source evidence.
  if(!identity&&(p.categories||[]).some(c=>/^(פירות|ירקות|ירקות גינה|ירקות שורש|ירקות ופירות אורגניים)$/.test(n(c)))){
   const ws=body.split(' ');for(let i=1;i<Math.min(3,ws.length)&&!identity;i++){const found=head(ws.slice(i).join(' '));if(found){identity=found;body=ws.slice(i).join(' ');}}
  }
  const kind=identity?.kind||null,primary=body.split(/\s+(?:עם|בטעם|במילוי|בציפוי|להכנת|כולל|מכיל|מכילה)(?=\s|$)|\s+[|–—-]\s*|\s+\d/)[0];
  const mainWords=words(primary).slice(0,14).map(term),tags=kind?[tag('kind',kind)]:[];
  for(const w of mainWords)if(w.length>1)tags.push(tag('term',hex(w)));
  const evidence=n([title,...(p.categories||[]),...sourceTags,...Object.entries(p.specifications||{}).filter(([k])=>/^(dietary|diet|certifications|תזונה|תכונות|אורגני|ללא גלוטן)$/i.test(k)).flatMap(([,v])=>Array.isArray(v)?v:[String(v)])].join(' ')),features=[];
  for(const [f,aliases]of Object.entries(cfg.features))if(aliases.some(a=>(' '+evidence+' ').includes(' '+n(a)+' '))){features.push(f);tags.push(tag('feature',f));}
  const prepared=/\s(?:עם|להכנה מהירה|מוכן|מוכנה|מוכנים)(?=\s|$)/.test(title);tags.push(tag(prepared?'prepared':'raw','yes'));
  for(const [i,g]of (ctx.data.catalogGrowthRules||[]).entries())if((p.tags||[]).includes(g.tag))tags.push(tag('group',i));
  return {version:cfg.version,kind,primary,mainWords,features,prepared,tags:uniq(tags)};
 }
 function request(text){
  const q=canonical(text),required=[...(q.match(/\bsxguard0[a-z0-9]+\b/g)||[])],forbidden=(q.match(/\bsxavoid0[a-z0-9]+\b/g)||[]).map(t=>t.replace(/^sxavoid0/,'sxguard0'));
  const natural=q.replace(/\bsx(?:guard|avoid)0[a-z0-9]+\b/g,'').trim(),identity=head(natural),kind=identity?.kind||null;
  if(kind){required.push(tag('kind',kind));const rest=natural.slice(identity.alias.length).trim(),first=words(rest)[0];
   // The first requested subtype belongs to the main item, not a brand or a recipe elsewhere in the title.
   const skip=/^(של|עם|ללא|בלי|עד|מעל|לפחות|כשר|אורגני|אורגנית|אורגניים|אורגניות|טבעוני|טבעונית|טבעוניים|טבעוניות|סחוט|טרי|טרייה|טריה|טריים|טריות|חדש|חדשה)$/;
   if(first&&!skip.test(first)&&!/^\d/.test(first))required.push(tag('term',hex(term(first))));
   if(cfg.rawKinds.includes(kind)&&!/(?:^|\s)(?:עם|תערובת|מוכן|מוכנה|מהירה)(?:\s|$)/.test(rest))required.push(tag('raw','yes'));
  }
  for(const [feature,aliases]of Object.entries(cfg.features))if(aliases.some(a=>(' '+natural+' ').includes(' '+n(a)+' ')))required.push(tag('feature',feature));
  const groupText=' '+natural+' ';for(const [i,g]of (ctx.data.catalogGrowthRules||[]).entries())if(g.aliases.some(a=>groupText.includes(' '+canonical(a)+' ')))required.push(tag('group',i));
  return {q,natural,kind,required:uniq(required),forbidden:uniq(forbidden)};
 }
 function rewrite(query){const r=request(query),text=uniq([r.q,...r.required,...r.forbidden.map(t=>t.replace(/^sxguard0/,'sxavoid0'))]).join(' ');return text.length<=300?text:r.q;}
 const attrs=p=>p.specifications?.carmellaSearch||derive(p);
 const accept=(p,r)=>{const have=new Set(attrs(p).tags);return r.required.every(t=>have.has(t))&&r.forbidden.every(t=>!have.has(t));};
 function rerank(matches,query){const r=request(query),exact=matches.filter(p=>accept(p,r));if(exact.length)return exact;
  if(!cfg.alwaysResults)return [];const score=p=>{const have=new Set(attrs(p).tags);return r.required.reduce((s,t)=>s+(have.has(t)?0:t.includes('feature')?50:t.includes('kind')?20:10),0)+r.forbidden.filter(t=>have.has(t)).length*20;};return matches.map((p,i)=>({p,i,s:score(p)})).sort((a,b)=>a.s-b.s||a.i-b.i).slice(0,12).map(x=>x.p);
 }
 function transform(p){const a=derive(p);return {...p,tags:uniq([...(p.tags||[]).filter(t=>!/^sxguard0/.test(t)),...a.tags]),specifications:{...p.specifications,carmellaSearch:a}};}
 return {canonical,derive,request,rewrite,attrs,accept,rerank,transform};
}

export function withCarmellaSearchRules(profile){
 const next=structuredClone(profile),baseline=profile.hookData?.catalogSearchRulesBase||profile.hooks||{},data={...structuredClone(carmellaRuleData),queryAliases:{...profile.queryAliases}};
 next.hookData={...next.hookData,catalogSearchRules:data,catalogSearchRulesBase:structuredClone(baseline)};
 const helper=carmellaPolicy.toString(),wrap=(name,args,body)=>({description:'זיהוי המוצר המבוקש לפי שם ומאפייני מקור; התאמות מדויקות קודם וחלופות כשאין; ללא רשימות מזהים',code:`${helper}\nconst policy=carmellaPolicy(ctx);\nfunction ${name}(${args},ctx){${body}}`});
 const priorTransform=baseline.transformProduct?.code||'function transformProduct(product){return product;}',priorRewrite=baseline.rewriteQuery?.code||'function rewriteQuery(query){return query;}';
 next.hooks={...baseline,transformProduct:wrap('transformProduct','product',`const previous=()=>{${priorTransform};return transformProduct(product,ctx);};return policy.transform(previous());`),rewriteQuery:wrap('rewriteQuery','query',`const previous=()=>{${priorRewrite};return rewriteQuery(query,ctx);};return policy.rewrite(previous());`),rerank:wrap('rerank','matches,query','return policy.rerank(matches,query).map(p=>p.id);')};
 next.pipeline={...next.pipeline,lexicalFirst:true};return next;
}
