function carmellaPolicy(ctx){
 const cfg=ctx.data.catalogSearchRules,n=s=>ctx.normalize(String(s||'')),uniq=xs=>[...new Set(xs)],hex=s=>Array.from(s).map(c=>c.charCodeAt(0).toString(16)).join(''),tag=(k,v)=>'sxguard0'+k+v;
 function canonical(s){let q=n(s).replace(/פירכיות/g,'פריכיות').replace(/פירכית/g,'פריכית');if(cfg.plantBases.some(b=>q.startsWith('חלב '+b+' ')||q==='חלב '+b))q=q.replace(/^חלב /,'משקה ');for(const [from,to]of Object.entries(cfg.queryAliases||{}))q=q.split(' ').map(w=>w===n(from)?n(to):w).join(' ');return q;}
 const vocabulary=Object.entries(cfg.kinds).flatMap(([kind,aliases])=>aliases.map(alias=>({kind,alias:n(alias)}))).sort((a,b)=>b.alias.length-a.alias.length);
 const head=s=>vocabulary.find(v=>s===v.alias||s.startsWith(v.alias+' '));
 // Another form of a type's main word read as it ("ביצה", "ביצי" → "ביצים"; not "ספגטי" → "פסטה"): in product names, and in requests whose first word is no type ("תחליף ביצה").
 const main=new Map(Object.values(cfg.kinds).flatMap(a=>{const m=n(a[0]),fm=forms(m);return a.map(n).filter(x=>x!==m&&!x.includes(' ')&&forms(x).some(f=>fm.includes(f))).map(x=>[x,m]);}));
 const words=s=>n(s).replace(/[^\p{L}\p{N}\s]/gu,' ').split(' ').filter(Boolean);
 const term=s=>cfg.qualifierAliases[s]||s;
 function derive(p){
  const title=canonical(p.title||p.name),sourceTags=(p.tags||[]).filter(t=>!/^sxguard0|^קבוצת חיפוש:/.test(t));
  let body=title.replace(/[\/\\]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:(?:מארז|חבילת|חבילה|צמד|מיני|בייבי|תרסיס|ספריי)(?: של)?\s+)+/,'');
  let identity=head(body);
  // A fresh cultivar may precede the food name ("ג'ויה תפוח עץ"); fresh department + name is source evidence.
  if(!identity&&(p.categories||[]).some(c=>/^(פירות|ירקות|ירקות גינה|ירקות שורש|ירקות ופירות אורגניים)$/.test(n(c)))&&!(p.categories||[]).some(c=>/(משקאות|שתיה|שתייה|מיצים)/.test(n(c)))){
   const ws=body.split(' ');for(let i=1;i<Math.min(3,ws.length)&&!identity;i++){const rest=ws.slice(i).join(' '),found=head(rest);if(found&&rest!==found.alias){identity=found;body=ws.slice(i).join(' ');}}
  }
  const kind=identity?.kind||null,primary=body.split(/\s+(?:עם|בטעם|במילוי|בציפוי|מצופה|מצופים|מצופות|מצופי|בסגנון|בתוספת|להכנת|כולל|מכיל|מכילה)(?=\s|$)|\s+[|–—-]\s*|\s+\d/)[0];
  const mainWords=words(primary).slice(0,14).map(term),tags=kind?[tag('kind',kind)]:[];
  for(const w of mainWords)if(w.length>1)tags.push(tag('term',hex(w)));
  const evidence=n([title,...(p.categories||[]),...sourceTags,...Object.entries(p.specifications||{}).filter(([k])=>/^(dietary|diet|certifications|תזונה|תכונות|אורגני|ללא גלוטן)$/i.test(k)).flatMap(([,v])=>Array.isArray(v)?v:[String(v)])].join(' ')),features=[];
  for(const [f,aliases]of Object.entries(cfg.features))if(aliases.some(a=>(' '+evidence+' ').includes(' '+n(a)+' '))){features.push(f);tags.push(tag('feature',f));}
  const prepared=/\s(?:עם|להכנה מהירה|מוכן|מוכנה|מוכנים)(?=\s|$)/.test(title);tags.push(tag(prepared?'prepared':'raw','yes'));
  for(const [i,g]of (ctx.data.catalogGrowthRules||[]).entries())if((p.tags||[]).includes(g.tag))tags.push(tag('group',i));
  // The WooCommerce name (specifications.wooName) also names the product: the storefront shows title_txt, but its own search
  // reads the Woo name ("ליים פרסי" is shown as "לימון פרסי").
  // Substitutes ("משקה שקדים" for milk, "גבינה טבעונית", "תחליף טונה"): the words of what they stand for, by department and
  // name (cfg.subs), by name ("בסגנון", "כמו") or, for a plant version, its own name; never the plant it is made of.
  const cats=(p.categories||[]).map(n),of=cfg.subs.filter(([,c,t])=>cats.some(x=>x.includes(c))&&new RegExp(t).test(body)).flatMap(x=>words(x[0])),
   plain=title.replace(/(ללא|בלי|נטול\S*) \S+/g,' ').replace('שוקולד חלב','שוקולד'),
   sub=cats.some(c=>cfg.nonFood.includes(c))?null:of.length||cats.some(c=>/תחליפי/.test(c))&&!/טופו|קציצות|תבשיל/.test(title)||/(^| )(טבעונ\S*|תחליף|צמחית?|מן הצומח|מהצומח|ללא ביצים)( |$)/.test(title)?uniq([...of,...words(plain.split(/ (?:עם|במילוי|בציפוי|מצופ\S*|בתוספת) | [|–—-] /)[0]).filter(w=>!cfg.ingredients.includes(w))]):null;
  return {version:cfg.version,kind,...(sub?{sub}:{}),primary,mainWords,features,prepared,tags:uniq(tags),titleWords:uniq([...(sub?['תחליף',...of]:[]),...words(title),...words(canonical(p.specifications?.wooName||''))].flatMap(w=>[w,...(main.has(w)?words(main.get(w)):[])])),primaryWords:words(primary)};
 }
 // The store's query spellings and English grocery words, read before any rule (phrases first: "אגוזי מלך").
 const requestAliases=Object.entries(cfg.requestAliases||{}).map(([k,v])=>[n(k),n(v)]).filter(([k])=>k).sort((a,b)=>b[0].length-a[0].length);
 function english(s){let t=' '+n(String(s||'').replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g,'')).replace(/\s+/g,' ').trim()+' ';
  for(const [k,v]of requestAliases)while(t.includes(' '+k+' '))t=t.replace(' '+k+' ',' '+v+' ');
  t=t.replace(/^ (?:צרור|אגודת) (?=\S)/,' ');
  // "גבינה טבעונית", "שמנת צמחית": the substitutes of the word.
  const [w,...v]=t.trim().split(' ');return /^(טבעונ\S*|צמחי\S*|מהצומח|מן הצומח)$/.test(v.join(' '))&&cfg.subs.some(x=>forms(x[0]).includes(w))?'תחליף '+w:t.trim();}
 function request(text){
  const q0=canonical(english(text)),tokens=q0.match(/\bsx(?:guard|avoid)0[a-z0-9]+\b/g)||[],required=tokens.filter(t=>t.startsWith('sxguard0')),forbidden=tokens.filter(t=>t.startsWith('sxavoid0')).map(t=>t.replace(/^sxavoid0/,'sxguard0'));
  // Singular and plural name one product ("שקד"/"שקדים", "גזרים"): the type word is searched in one form, so both give the same results.
  const natural=lemma(q0.replace(/\bsx(?:guard|avoid)0[a-z0-9]+\b/g,' ').replace(/\s+/g,' ').trim()),q=[natural,...tokens].join(' ').trim(),identity=head(natural),kind=identity?.kind||null;
  if(kind){required.push(tag('kind',kind));const rest=natural.slice(identity.alias.length).trim(),first=words(rest)[0];
   // The first requested subtype belongs to the main item, not a brand or a recipe elsewhere in the title.
   const skip=/^(של|עם|ללא|בלי|נטול|נטולת|נטולי|נטולות|דל|דלת|מופחת|עד|מעל|לפחות|כשר|אורגני|אורגנית|אורגניים|אורגניות|טבעוני|טבעונית|טבעוניים|טבעוניות|סחוט|טרי|טרייה|טריה|טריים|טריות|חדש|חדשה)$/;
   if(first&&!skip.test(first)&&!/^\d/.test(first))required.push(tag('term',hex(term(first))));
   if(cfg.rawKinds.includes(kind)&&!/(?:^|\s)(?:עם|תערובת|מוכן|מוכנה|מהירה)(?:\s|$)/.test(rest))required.push(tag('raw','yes'));
  }
  const consumed=[];for(const [feature,aliases]of Object.entries(cfg.features))for(const a of aliases)if((' '+natural+' ').includes(' '+n(a)+' ')){required.push(tag('feature',feature));consumed.push(n(a));}
  const groupText=' '+natural+' ';let exclusive=false;for(const [i,g]of (ctx.data.catalogGrowthRules||[]).entries())for(const a of g.aliases)if(g.whole?natural===a:groupText.includes(' '+canonical(a)+' ')){required.push(tag('group',i));consumed.push(canonical(a));if(g.exclusive)exclusive=g.whole?2:1;}
  // A group that defines the request ("קוטג'", "מתנה") stands for it: its members need not share a product type.
  if(exclusive)return {q,natural,kind:null,required:uniq(required.filter(t=>!/^sxguard0(kind|term|raw)/.test(t))),forbidden:uniq(forbidden),exclusive,consumed};
  return {q,natural,kind,required:uniq(required),forbidden:uniq(forbidden),consumed};
 }

 function bare(r){const v=r.kind&&vocabulary.find(v=>v.kind===r.kind&&(r.natural===v.alias||r.natural.startsWith(v.alias+' ')));return !!v&&r.required.every(t=>/^sxguard0(kind|raw|term)/.test(t))&&!r.forbidden.length;}
 function forms(w){const out=[w];if(/ה$/.test(w))out.push(w.slice(0,-1)+'ת',w.slice(0,-1)+'ות');if(/ית$/.test(w))out.push(w.slice(0,-1)+'ות');if(w.length>4&&/(ים|ות)$/.test(w)){const s=w.slice(0,-2);out.push(s.replace(/[כמנפצ]$/,c=>'ךםןףץ'['כמנפצ'.indexOf(c)]),s+'ה',s+'ת');if(/ים$/.test(w))out.push(s+'י');}else if(w.length>=2&&!/[הת]$/.test(w)){const s=w.replace(/[ךםןףץ]$/,c=>'כמנפצ'['ךםןףץ'.indexOf(c)]);out.push(s+'ים',s+'ות');}return out;}
 function lemma(natural){let v=head(natural),rest;
  if(v)rest=natural.slice(v.alias.length);else{const [w,...more]=natural.split(' ');if(!w)return natural;
   // A one-word query in the other form of a group's word ("חטיף" for "חטיפים") is that group.
   if(!more.length){const g=(ctx.data.catalogGrowthRules||[]).flatMap(g=>g.aliases).map(canonical).find(x=>!x.includes(' ')&&forms(w).includes(x));if(g)return g;}for(const f of forms(w).slice(1)){const t=[f,...more].join(' ');v=head(t);if(v&&!v.alias.includes(' ')){rest=t.slice(v.alias.length);break;}v=null;}if(!v){if(!more.length)return natural;rest=natural;}}
  // Other words in the singular ("שקדים מולבנים" = "שקד מולבן"), except words a feature or group rule names.
  const a=v?.alias,fa=v&&forms(a),c=v?cfg.kinds[v.kind].map(n).find(x=>x===a||fa.includes(x)||forms(x).includes(a))||a:'';
  const kept=new Set([...Object.values(cfg.features).flat(),...(ctx.data.catalogGrowthRules||[]).flatMap(g=>g.aliases)].flatMap(x=>words(x)));
  return [c,...rest.split(' ').filter(Boolean).map(w=>(!v&&main.get(w))||(w.length>4&&/ים$/.test(w)&&!kept.has(w)?forms(w)[1]:w))].join(' ').trim();}
 const seen=new Map();function cached(t){let v=seen.get(t);if(!v){if(seen.size>20000)seen.clear();v=words(canonical(t));seen.set(t,v);}return v;}
 function names(p,r,text){const t=attrs(p).titleWords||cached(p.title||p.name),tw=text===undefined?t:text===null?t.concat(...(p.categories||[]).map(cached)):cached(text);
  const qf=r.qf||(r.qf=words(r.natural).map(forms));return qf.every(fs=>fs.some(f=>tw.some(t=>t===f||t.endsWith(f)&&/^[והבכלמש]{1,3}$/.test(t.slice(0,t.length-f.length)))));}
 function rewrite(query){const r=request(query);if(bare(r))return r.q;
  // Words a feature or group rule already stands for are not searched as text: the index would require them in every
  // product ("ללא סוכר" is a tag, not a phrase), and negation words send the search to the model. A defining group
  // ("קוטג'", "חטיפים") is searched by its tags alone.
  let words=r.q;if(r.exclusive)words=r.exclusive>1?r.natural:'';else for(const a of [...r.consumed].sort((x,y)=>y.length-x.length))words=(' '+words+' ').replace(' '+a+' ',' ').trim();
  words=words.replace(/\bsx(?:guard|avoid)0[a-z0-9]+\b/g,'').replace(/\s+/g,' ').trim();
  const text=uniq([...(words?[words]:[]),...r.required,...r.forbidden.map(t=>t.replace(/^sxguard0/,'sxavoid0'))]).join(' ');return text.length<=300?text:r.q;}
 // Every product passes transformProduct first; the rerank copy leaves derive out to stay under the size cap.
 const attrs=p=>p.specifications?.carmellaSearch||(typeof derive==='function'?derive(p):{tags:[]});
 const accept=(p,r)=>{const have=new Set(attrs(p).tags);return r.required.every(t=>have.has(t))&&r.forbidden.every(t=>!have.has(t));};
 // Another product type that carries the word as a flavour or coating: its own type ("עוגיות חמאה"), the word only after
 // a coating ("בייגלה מצופה בשוקולד חלב"), or right after another type's name ("מטבעות שוקולד חלב").
 function otherKind(p,r){const a=attrs(p);if(a.kind&&a.kind!==r.kind)return true;const pw=a.primaryWords||words(a.primary||''),qw=r.qw||(r.qw=words(r.natural));
  // "מחלב בקר", "בחמאה": made from / in it.
  const at=pw.findIndex(w=>qw.includes(w)||qw.some(q=>w.endsWith(q)&&/^[והלשכ]{1,2}$/.test(w.slice(0,w.length-q.length))));if(at<0)return true;
  const after=pw.slice(at).join(' ')+' ';if(vocabulary.some(v=>v.kind!==r.kind&&v.alias.includes(' ')&&after.startsWith(v.alias+' ')))return true;
  const bw=pw.slice(0,at);if(!bw.length)return false;const w=bw.at(-1),lasts=[w,...[1,2].filter(i=>w.length>i+1&&/^[והבכלמש]+$/.test(w.slice(0,i))).map(i=>w.slice(i))],before=bw.join(' ');
  return vocabulary.some(v=>v.kind!==r.kind&&(before===v.alias||before.endsWith(' '+v.alias)||lasts.includes(v.alias)));}
// The name before a brand, size or flavour ("גרנולה - 'שקד תבור'", "פופקורן בטעם חמאה" are not almonds or butter).
 function skipDish(p,r){const a=attrs(p),tw=a.primaryWords||cached(a.primary||p.title||p.name),t=' '+tw.join(' ')+' ',q=words(r.natural),f=r.qf.flat().filter(w=>q.includes(w)||!/[ךםןףץ]$/.test(w));
  // A final-letter stem is no word of its own ("ביץ'" is not "ביצים").
  return !f.some(w=>tw.some(x=>x===w||x.endsWith(w)&&/^[והבכלש]{1,3}$/.test(x.slice(0,x.length-w.length))))||cfg.phrases.some(v=>t.includes(' '+v+' ')&&words(v).some(w=>f.includes(w)))||f.some(w=>/ (ללא|בלי|נטול|נטולת|נטולי|נטולות) $/.test(t.split(' '+w+' ')[0]+' ')&&t.includes(' '+w+' '))||vocabulary.some(v=>v.kind!==r.kind&&v.alias.includes(' ')&&t.includes(' '+v.alias+' ')&&words(v.alias).some(w=>f.includes(w)));}
 const other=p=>(p.categories||[]).some(c=>cfg.nonFood.includes(c));
 // The product stands for the request without being it ("משקה שקדים" for "חלב").
 function stands(p,r){const b=attrs(p).sub;return !!b&&r.qf.every(fs=>fs.some(f=>b.includes(f)));}
 // The name opens with the request, after words such as "גבינת" or "עלי"; in the fresh departments anywhere in the name.
 function opens(p,r){const w=attrs(p).primaryWords||cached(p.title||p.name);let i=0;while(cfg.leads.includes(w[i])&&!r.qf[0].includes(w[i]))i++;
  return r.qf.every((fs,k)=>fs.includes(w[i+k]))?2:(p.categories||[]).some(c=>cfg.fresh.includes(c))?1:0;}
 // One order for every product: the product itself, its flavoured versions, its substitutes, then what is made with it.
 // Past three quarters of a page of the product, a few substitutes, salads and spreads still show on the first page.
 function order(own,rest,r){names({title:''},r);const isSub=p=>stands(p,r),many=own.filter(p=>!isSub(p)).length<3,main=many?own:own.filter(p=>!isSub(p)),s=new Set(main);
  const flavoured=p=>/ (בטעם|עם|בתוספת|במילוי|בניחוח) /.test(n(p.title||p.name)),late=p=>opens(p,r)===1&&!(r.kind&&attrs(p).kind===r.kind),
   head=[...main.filter(p=>!flavoured(p)&&!late(p)),...main.filter(p=>!flavoured(p)&&late(p)),...main.filter(flavoured)];
  const subs=[...own,...rest].filter(p=>!s.has(p)&&isSub(p)),left=rest.filter(p=>!s.has(p)&&!subs.includes(p)),dish=left.filter(p=>/^(סלט|ממרח) /.test(n(p.title||p.name)));
  if(head.length<=18)return [...new Set([...head,...subs,...dish,...left])];
  const first=subs.slice(0,Math.max(3,6-dish.length)),lift=[...first,...dish.slice(0,6-first.length)];
  return [...new Set([...head.slice(0,18),...lift,...head.slice(18),...subs,...left])];}
 function rerank(matches,query){const r=request(query),exact=matches.filter(p=>accept(p,r));
  if(exact.length){
   // A bare product word ("חמאה") also shows products named with it, but not another product type that only carries it
   // as a flavour or coating ("שוקולד חלב" for "חלב", "חומץ בן יין" for "יין").
   if(bare(r)){const s=new Set(exact),cc=new Map(),cats=new Set(),wide=matches.filter(p=>!s.has(p)&&names(p,r)&&!otherKind(p,r)),near=p=>(p.categories||[]).some(c=>cats.has(c));
    // The type's own department: categories most of its products share, other than collections ("ראש השנה").
    for(const p of exact)for(const c of new Set(p.categories||[])){const k=(cc.get(c)||0)+1;cc.set(c,k);if(k*2>=exact.length&&!cfg.collections.includes(c))cats.add(c);}
    // With enough of the type itself, products elsewhere in the store that only mention it go: the store's boosts would lift
    // them first. Under 6 the engine would fill with unrelated alternatives, so they stay.
    const base=[...exact,...wide.filter(near),...(exact.length>=(cfg.namedEnough||3)&&exact.length+wide.filter(near).length>=6?[]:wide.filter(p=>!near(p)))],b=new Set(base);
    // Then dishes and substitutes named with it ("סלט טונה", "תחליף ביצה", "ממרח טונה"), as the store's own search shows them;
    // not "ללא ביצים", and not another type's name that holds the word ("תפוחי אדמה" for "תפוח").
    // Those with no other known type (salads, substitutes) before other types made with it ("אטריות ביצים").
    // A longer request ("פלפל אדום") with under a page of its own does better with the store's nearest products.
    const subs=matches.filter(p=>!b.has(p)&&stands(p,r));
    if(base.length<6&&words(r.natural).length>1&&!subs.length)return base;
    const more=matches.filter(p=>!b.has(p)&&names(p,r)&&!skipDish(p,r)&&!other(p));const own=[...exact,...base.filter(p=>!s.has(p)&&opens(p,r))];return order(own,[...new Set([...base,...subs,...more.filter(p=>!attrs(p).kind),...more.filter(p=>attrs(p).kind)])],r);}
   // No rule recognises the words: products whose names hold them are the answer; text found only in a description
   // (hydroponic herbs for "מים") goes, since the store's boosts would otherwise lift it above the named products.
   if(!r.required.length&&!r.forbidden.length){const all=exact.filter(p=>names(p,r,null)),t=new Set(all.filter(p=>names(p,r)));
    // Named in the title before named only by a department ("תחליף ביצה" before cheese substitutes in "תחליפי גבינות, ביצים").
    // A request that is a department's name ("דגים") starts with that department, then products named with it ("רוטב דגים").
    const d=all.filter(p=>(p.categories||[]).some(c=>n(c)===r.natural&&!cfg.cuisines.includes(c))),tl=[...t],inside=p=>cfg.phrases.some(v=>!r.natural.includes(v)&&words(v).some(w=>words(r.natural).includes(w))&&n(p.title||p.name).includes(v)),food=tl.filter(p=>!other(p)&&!inside(p)),mix=food.length*2>tl.length?food:tl,own=mix.filter(p=>opens(p,r));
    // Products only their department names ("קטשופ" in "מיונז וחרדל") show when few are named so themselves.
    const named=[...new Set([...d,...(d.length?t:order(own,mix.filter(p=>!own.includes(p)),r)),...t,...(t.size>=12?[]:all)])];if(named.length>=(cfg.namedEnough||3))return named;if(named.length){const s=new Set(named);return [...named,...exact.filter(p=>!s.has(p))];}}
   // A group for one whole request ("חלב") is ordered like a product word: itself, then its substitutes.
   // "החלב החדש" (Remilk) stands with the regular milk.
   if(r.exclusive>1){const own=exact.filter(p=>names(p,r)&&(opens(p,r)||/^החלב /.test(p.title)));if(own.length)return order(own,exact.filter(p=>!own.includes(p)),r);}
   return exact;
  }
  if(!cfg.alwaysResults)return [];const score=p=>{const have=new Set(attrs(p).tags);return r.required.reduce((s,t)=>s+(have.has(t)?0:t.includes('feature')?50:t.includes('kind')?20:10),0)+r.forbidden.filter(t=>have.has(t)).length*20;};return matches.map((p,i)=>({p,i,s:score(p)})).sort((a,b)=>a.s-b.s||a.i-b.i).slice(0,12).map(x=>x.p);
 }
 // searchWords: the name's words for the index, which reads a word glued to a slash ("בזיליקום/ ריחן") as another word.
 // A typed product is also indexed under its type's main word ("ביצי חופש YOLK" is found by "ביצים חופש").
 function transform(p){const a=derive(p);return {...p,tags:uniq([...(p.tags||[]).filter(t=>!/^sxguard0/.test(t)),...a.tags]),specifications:{...p.specifications,carmellaSearch:a,searchWords:uniq([...a.titleWords,...(a.kind?words(cfg.kinds[a.kind][0]):[])]).join(' ')}};}
 return {canonical,derive,request,rewrite,attrs,accept,rerank,transform};
}