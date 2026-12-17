import assert from 'node:assert/strict';
import {normalize as normalizeCollection} from '../core/core.mjs';
// Shipi's versioned tenant policy. Rules inspect source attributes, never product IDs.
export const shipiRuleData={version:3,alwaysResults:true,brands:{
 apple:['apple','אפל','iphone','אייפון','ipad','אייפד','airpods','איירפודס'],
 samsung:['samsung','סמסונג','סאמסונג','galaxy','גלקסי','גלאקסי'],
 xiaomi:['xiaomi','שיאומי','שיומי'],redmi:['redmi','רדמי'],poco:['poco','פוקו','פוקופון','pocophone'],
 jbl:['jbl','גי בי אל'],marshall:['marshall','מרשל','מארשל','marshal'],bose:['bose','בוס'],sony:['sony','סוני'],
 otterbox:['otterbox','אוטרבוקס','אוטר בוקס'],garmin:['garmin','גרמין','גארמין'],
 nordic:['nordic','נורדיק'],target:['target','טרגט','traget'],toiko:['toiko','טויקו'],
 zagg:['zagg'],puregear:['puregear','pure gear'],nanox:['nanox','ננוקס'],skech:['skech'],
 miracase:['miracase','מירקייס'],ugreen:['ugreen'],hoco:['hoco','הוקו'],yesido:['yesido','יסידו'],
 anker:['anker','אנקר','soundcore','סאונדקור'],logitech:['logitech','לוגיטק','לוג׳יטק'],
},equivalents:[['airpods','איירפודס'],['airtag','איירטאג'],['buds','באדס'],['pencil','פנסיל'],['iphone','אייפון'],['ipad','אייפד'],['galaxy','גלקסי'],['samsung','סמסונג'],['apple','אפל'],['pro','פרו'],['max','מקס'],['plus','פלוס'],['ultra','אולטרה'],['mini','מיני'],['air','אייר'],['fold','פולד'],['flip','פליפ'],['pixel','פיקסל'],['google','גוגל'],['duo','דואו'],['led','לד'],['watch','ווטש']],familyBrands:{xiaomi:['xiaomi','redmi','poco']},colorPhrases:['אדום יין','ירוק זית','ורוד זהב','כחול כהה','כחול בהיר','אפור כהה','אפור בהיר','ירוק כהה','ירוק בהיר'],colors:{black:['שחור','black'],white:['לבן','white'],blue:['כחול','blue'],red:['אדום','red'],green:['ירוק','green'],pink:['ורוד','pink'],orange:['כתום','orange'],purple:['סגול','purple'],yellow:['צהוב','yellow'],grey:['אפור','gray','grey'],clear:['שקוף','clear','transparent'],gold:['זהב','gold'],silver:['כסוף','silver']}};

// This helper is embedded in the tenant's three isolated hooks. Keep it self-contained and under the hook size limit.
export function shipiPolicy(ctx){
 const cfg=ctx.data.shipiSearchRules,vocab=cfg.vocabulary||{},n=s=>ctx.normalize(String(s||'')),uniq=xs=>[...new Set(xs)],tag=(k,v)=>'sxguard0'+k+String(v).replace(/[^a-z0-9]/g,''),spec=p=>p.specifications||{};
 const matchers=new Map();
 const boundary=(text,word)=>{if(!matchers.has(word))matchers.set(word,new RegExp('(^|[^a-zא-ת0-9])(?:ל|ב|ו|ה)?'+word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^a-zא-ת0-9])','i'));return matchers.get(word).test(text);};
 function brands(text){const t=n(text);return Object.keys(cfg.brands).filter(b=>cfg.brands[b].some(w=>boundary(t,n(w))));}
 function brandWords(text){let q=text;for(const [b,aliases]of Object.entries(cfg.brands))for(const a of aliases){if(['אייפון','iphone','אייפד','ipad','גלקסי','galaxy','airpods','איירפודס'].includes(a))continue;q=q.replace(new RegExp('(^|\\s)(ל)?'+a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=\\s|$)','gi'),'$1$2'+b);}return q;}
 function canonical(text){
  let q=n(text).replace(/מ[א]?ג\s*ס[י]?י?ף|מגנסייף|מאגספיי/gu,'magsafe').replace(/פאוור\s*ב[א]?נק|power\s*bank/gi,'סוללת גיבוי');
  q=q.replace(/א[י]+פ[וו]?ן/g,'אייפון').replace(/ג[א]?ל[א]?קסי/g,'גלקסי').replace(/סאמסונג|סמסומג|סמסונד/g,'סמסונג').replace(/כסויים/g,'כיסויים').replace(/כסוי/g,'כיסוי');
  q=q.replace(/\bglaxy\b|\bgalaxi\b/gi,'galaxy');
  // A one-letter Hebrew prefix glued to a model/number ("ל18", "לs26") and a number glued to a Hebrew word ("11פרו") are split.
  q=q.replace(/(^|\s)[לבוה](?=\d|[a-z])/g,'$1').replace(/(\d)(?=[א-ת])/g,'$1 ');
  q=q.replace(/\b([sa]\d{1,2})\+(?=[\s/]|$)/gi,'$1 plus');
  q=q.replace(/\busb\s*(?:type\s*)?c\b|\btype\s*c\b|טייפ\s*סי|טיפ\s*סי/gi,'usb c').replace(/\blightning\b|לייטנינג/gi,'lightning');
  // Correct a two-word color only if each word is at most one substitution/insertion/deletion away.
  const near=(a,b)=>{if(a===b)return true;if(Math.abs(a.length-b.length)>1)return false;let i=0,j=0,e=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;}else{if(++e>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}}return e+a.length-i+b.length-j<=1;};
  const words=q.split(' ');for(let i=0;i<words.length-1;i++){const candidates=cfg.colorPhrases.filter(c=>{const w=c.split(' ');return near(words[i],w[0])&&near(words[i+1],w[1]);});if(candidates.length===1){const w=candidates[0].split(' ');words[i]=w[0];words[i+1]=w[1];}}
  q=words.join(' ');for(const r of vocab.phrases||[])q=q.replace(new RegExp(r.pattern,'gi'),r.to);return q.split(/\s+/).map(w=>vocab.words?.[w]||(/^[לבוה]/.test(w)&&vocab.words?.[w.slice(1)])||w).join(' ').trim();
 }
 function models(text){
  const t=canonical(text),out=[],add=(family,num,v='')=>out.push(family+num+v.replace(/\s/g,'')),variant=v=>({'פרומקס':'promax','פרו':'pro','פלוס':'plus','אולטרה':'ultra','מיני':'mini','אייר':'air','אדג':'edge'}[String(v||'').replace(/\s/g,'')]||String(v||'').replace(/\s/g,''));
  const suff='(?:פרו\\s*מקס|pro\\s*max|פרו|pro|פלוס|plus|אולטרה|ultra|מיני|mini|אייר|air|אדג|edge|fe|lite)';
  const ip=new RegExp('(?:אייפון|iphone)\\s*(\\d{1,2}|xs|xr|se|x)(e)?(?:\\s*('+suff+'))?(?![a-z0-9])','gi');
  if(/(?:אייפון|iphone)\s*(?:אייר|air)(?:\s|$)/.test(t))out.push('iphoneair');
  for(const m of t.matchAll(ip)){
   const num=m[1],v=variant(m[3]||m[2]);add('iphone',num,v);
   const tail=t.slice(m.index+m[0].length);const range=tail.match(/^(?:\s*עד\s*|\s*–\s*)(\d{1,2})(?!\d)/);if(range&&Number(range[1])>=Number(num)&&Number(range[1])-Number(num)<=8)for(let k=Number(num)+1;k<=Number(range[1]);k++)add('iphone',k,v);
   const more=tail.match(new RegExp('^(?:\\s*/\\s*(?:(?:אייפון|iphone)\\s*)?(?:\\d{1,2}(?:e)?(?:\\s*'+suff+')?|'+suff+'))+','i'));
   if(more)for(const s of more[0].split('/').slice(1)){const x=s.trim().replace(/^(?:אייפון|iphone)\s*/,'').match(new RegExp('^(\\d{1,2})?(e)?\\s*('+suff+')?$','i'));if(x)add('iphone',x[1]||num,variant(x[3]||x[2]||(!x[1]?v:'')));}
  }
  for(const m of t.matchAll(/\b(galaxy|apple) watch(?: (series|ultra|se)(?=\s|$))?(?: (\d{1,2})(?![a-z0-9]))?/g))add(m[1]+'watch',m[3]||'',m[2]||'');
  const galaxy=new RegExp('(?:^|[^a-z0-9])([sa]\\s?\\d{1,2})(?:\\s*('+suff+'|\\+))?(?![a-z0-9])','gi');
  if(!/אייפד|ipad|galaxy tab|גלקסי טאב|(?<![א-ת])[בלה]?טאב(?![א-ת])|\btab\b/.test(t))for(const m of t.matchAll(galaxy))add('galaxy',m[1].replace(/\s/g,''),m[2]==='+'?'plus':variant(m[2]));
  for(const m of t.matchAll(/(?:(?:galaxy\s*)?tab|(?:גלקסי\s*)?(?<![א-ת])[בלה]?טאב(?![א-ת]))\s*([as]\d{1,2})(?:\s*(fe|פלוס|plus|\+|lite|לייט|ultra|אולטרה))?/gi))add('galaxytab',m[1],variant(m[2]==='+'?'plus':m[2]));
  if(/(?:galaxy|samsung)\s*tab|(?:גלקסי|סמסונג)\s*טאב|(?<![א-ת])[בלה]?טאב(?![א-ת])|\btab\b/.test(t))for(const m of t.matchAll(/(?:^|[^a-z0-9])([as]\d{1,2})(?:\s*(fe|פלוס|plus|\+|lite|לייט|ultra|אולטרה))?(?![a-z0-9])/gi))add('galaxytab',m[1],variant(m[2]==='+'?'plus':m[2]));
  for(const m of t.matchAll(/(?:z\s*)?(fold|flip|פולד|פליפ|note|נוט)\s*(\d{1,2})(?:\s*(ultra|אולטרה|plus|פלוס))?/gi))add('galaxy',({'פולד':'fold','פליפ':'flip','נוט':'note'}[m[1]]||m[1])+m[2],variant(m[3]));
  if(/אייפד|ipad/.test(t)){
   const family=/אייר|\bair\b/.test(t)?'air':/מיני|\bmini\b/.test(t)?'mini':/פרו|\bpro\b/.test(t)?'pro':'standard';out.push('ipadfamily'+family,'ipadany');
   for(const m of t.matchAll(/(?:אייפד|ipad)(?:\s*(?:אייר|air|מיני|mini|פרו|pro))?\s*(\d{1,2}(?:\.\d)?)(?!\d)/g))add('ipad'+family,m[1].replace('.','p'));
   for(const m of t.matchAll(/\ba(\d{2})(?!\d)/g))add('ipada',m[1]);
   for(const m of t.matchAll(/\bm([1-9])(?:\s*\/\s*([1-9]))?(?:\s*\/\s*([1-9]))?(?:\s*\/\s*([1-9]))?\b/g))for(const v of m.slice(1).filter(Boolean))add('ipadm',v);
  }
  return uniq(out);
 }
 function numeric(text){
  const t=n(text),out=[],push=(k,x)=>out.push(tag(k,Math.round(x*1000)));
  for(const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s*(מטר(?:ים)?|meters?|metres?|m|סמ|cm|ממ|mm)(?=$|[^\p{L}])/giu))push('length',Number(m[1].replace(',','.'))*(/^(סמ|cm)$/.test(m[2])?.01:/^(ממ|mm)$/.test(m[2])?.001:1));
  for(const m of t.replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').matchAll(/(\d+(?:\.\d+)?)\s*(mah|מיליאמפר(?:\s*שעה)?|wh|וואט\s*שעה|tb|טרה(?:בייט)?|gb|גיגה(?:בייט)?|w|וואט|ואט)(?=$|[^\p{L}])/giu)){
   const u=m[2],x=Number(m[1]);if(/mah|מיליאמפר/.test(u))push('capacitymah',x);else if(/wh|שעה/.test(u))push('energywh',x);else if(/tb|טרה/.test(u))push('storagegb',x*1024);else if(/gb|גיגה/.test(u))push('storagegb',x);else push('powerw',x);
  }
  return uniq(out);
 }
 function evidence(p,keys){return Object.entries(spec(p)).filter(([k])=>keys.test(k)).flatMap(([,v])=>Array.isArray(v)?v.map(String):typeof v==='string'||typeof v==='number'?[String(v)]:[]).join(' ');}
 function numericFields(p){
  const out=[];for(const [key,value]of Object.entries(spec(p))){if(typeof value!=='string'&&typeof value!=='number')continue;const k=n(key).replace(/_/g,' '),v=String(value);if(!/^\d+(?:\.\d+)?$/.test(v))continue;
   const units=/length.*cm|אורך.*סמ/.test(k)?'cm':/length.*mm|אורך.*ממ/.test(k)?'mm':/length.*(?:meter|metre|\bm\b)|אורך.*מטר/.test(k)?'m':/mah/.test(k)?'mah':/storage.*gb|נפח.*גיגה/.test(k)?'gb':/power.*w|הספק.*וואט/.test(k)?'w':null;
   if(units)out.push(...numeric(v+units));
  }return out;
 }
 function derive(p){
  const title=canonical(p.title||p.name),attrs=spec(p),modelText=title+' '+evidence(p,/^(compatibleModels|compatible_models|תאימות|דגמים תואמים|model|דגם)$/i);
  const inferred=cfg.typeTitleAliases?.find(a=>title===a.term||title.startsWith(a.term+' '))?.type;
  const kind=/^(?:טלפון(?: סלולרי| נייד)?|סמארטפון|אייפון|iphone|apple iphone)\b/i.test(title)||/^(טלפון|סמארטפון|אייפון)/.test(title)?'phone':/^מגן(?: מלא)?(?! (?:ל)?מסך)(?: \S+){0,3} (?:ל)?(?:מצלמ|עדש)/.test(n(p.title||p.name))||/^מגן(?: מלא)? (?:ל)?(?:מצלמ|עדש)/.test(title)?'camera-protector':/^מגן(?: מלא)? (?:ל)?מסך/.test(title)?'screen-protector':inferred||p.productType||'';
  const found=brands(title),declared=brands((typeof p.brand==='string'?p.brand:'')+' '+evidence(p,/^(manufacturer|brand|יצרן|מותג)$/i)),suffix=brands(title.split('|').at(-1));
  const ownSuffix=title.includes('|')?suffix.filter(b=>!['apple','samsung','xiaomi','redmi','poco'].includes(b)):[];
  let makers=ownSuffix.length?ownSuffix:declared.length?declared:suffix.length&&title.includes('|')?suffix:kind==='phone'?found:[];
  if(kind==='phone')makers=found.filter(b=>['apple','samsung','xiaomi','redmi','poco'].includes(b));
  if(!makers.length&&/^(כבל|מטען|ראש מטען|כיסוי|אוזני)/.test(title)&&/מקורי|מקוריות/.test(title))makers=found;
  if(!declared.length&&!(suffix.length&&title.includes('|'))&&makers.length>1){const third=makers.filter(b=>!['apple','samsung','xiaomi','redmi','poco'].includes(b));if(third.length)makers=third;}
  const physical=new Set([...found,...brands(evidence(p,/^(compatibleBrands|compatible_brands|compatibleWith|מותגים תואמים)$/i))]),mods=models(modelText),tags=[];
  // 13" and 12.9" exist only as Pro or Air: "אייפד 13" without either asks for both (09.12.2026).
  for(const m of mods){tags.push(tag('model',m));const size=m.match(/^ipad(?:pro|air)(13|12p9)$/);if(size)tags.push(tag('model','ipadstandard'+size[1]));if(m.startsWith('iphone')||m.startsWith('ipad'))physical.add('apple');if(m.startsWith('galaxy'))physical.add('samsung');}
  const families=uniq(mods.map(m=>m.match(/^(iphone\d+|galaxy[sa]\d+|galaxywatch|applewatch)/)?.[1]).filter(Boolean));for(const f of families)tags.push(tag('family',f));
  for(const b of physical)tags.push(tag('brand',b));for(const b of makers)tags.push(tag('maker',b));
  // A parent brand includes its declared sub-brands; a sub-brand search keeps that sub-brand's own scope.
  for(const [b,children] of Object.entries(cfg.familyBrands)){if(children.some(c=>physical.has(c))){tags.push(tag('brand',b));physical.add(b);}if(children.some(c=>makers.includes(c)))tags.push(tag('maker',b));}
  const features=[];
  if(/ארנק|wallet|folio|מקום (?:ל)?כרטיס|אחסון (?:ל)?כרטיס|תא (?:ל)?כרטיס/.test(title+' '+evidence(p,/^(caseStyle|סוג כיסוי)$/i)))features.push('wallet');
  if((/מקלדת|keyboard/.test(title)&&!/ללא מקלדת|בלי מקלדת|למקלדת|without keyboard|keyboard holder|keyboard stand/.test(title))||attrs.hasKeyboard===true)features.push('keyboard');
  if(/רצוע/.test(title)&&/שעון|ווטש|watch/.test(title)||attrs.accessoryTarget==='watch'&&/רצוע/.test(title))features.push('watchstrap');
  if((/(?:^|[^\p{L}])(?:מקורי(?:ות|ת)?|original)(?=$|[^\p{L}])/iu.test(title)&&!/(?:לא|אינו|אינה|non|not)\s*(?:מקורי|original)/.test(title))||attrs.original===true)features.push('original');
  if(/\bmagsafe\b/i.test(title+' '+evidence(p,/^(magsafe|wirelessCharging|טעינה אלחוטית)$/i))||attrs.magsafe===true)features.push('magsafe');
  for(const f of features)tags.push(tag('feature',f));
  const colorText=title+' '+evidence(p,/^(color|colour|colors|צבע|גוון)$/i);
  for(const [c,words] of Object.entries(cfg.colors))if(words.some(w=>boundary(colorText,w)))tags.push(tag('color',c));
  for(const c of cfg.colorPhrases)if(colorText.includes(c))tags.push(tag('shade',cfg.colorPhrases.indexOf(c)));
  const nums=uniq([...numeric(title+' '+evidence(p,/אורך|length|capacity|קיבולת|הספק|power|storage|אחסון|נפח/i)),...numericFields(p)]);tags.push(...nums);
  if(features.includes('watchstrap'))for(const m of title.matchAll(/(?:מידה\s*)?(\d{2}(?:\s*\/\s*\d{2})+)(?:\s*ממ|\s*mm|\s|$)/g))for(const size of m[1].split('/'))tags.push(tag('length',Number(size)*1));
  if(/כבל|כבלים/.test(kind)||/^כבל/.test(title))tags.push(...numeric(title).filter(t=>t.startsWith(tag('length',''))));
  const type=cfg.typeKeys?.[kind]||(cfg.typeIds[kind]!==undefined?kind:null)||p.productType||null;if(type&&cfg.typeIds[type]!==undefined)tags.push(tag('type',cfg.typeIds[type]));
  for(const [i,g]of (ctx.data.catalogGrowthRules||[]).entries())if((p.tags||[]).includes(g.tag))tags.push(tag('group',i));
  for(const c of [...(p.categories||[]),...(p.collections||[])])for(const id of vocab.collections?.[n(c)]||[])tags.push(tag('collection',id));
  return {version:cfg.version,kind,type,models:mods,families,brands:[...physical],makers,features,numeric:nums,tags:uniq(tags)};
 }
 function request(text){
  const q=canonical(text),collection=vocab.queries?.[q.replace(/[^\p{L}\p{N}\s+/.]/gu,' ').replace(/\s+/g,' ').trim()]||q.match(/^sxguard0collection([a-f0-9]+)$/)?.[1];if(collection)return {q,collection,model:null,family:null,brands:[],phoneBrands:[],accessory:false,features:[],required:[tag('collection',collection)],forbidden:[]};
  const accessory=/כיסוי|כיסויים|קייס|מגן|נרתיק|כבל|מטען|מעמד|רצוע|מתאם|מקלדת|חצוב|שרוך/.test(q),required=[...(q.match(/\bsxguard0[a-z0-9]+\b/g)||[])];
  const tabletChip=/מקלדת|keyboard|סטיילוס|stylus/.test(q)&&/\ba\d{2}\b/.test(q)&&!/סמסונג|samsung|גלקסי|galaxy/.test(q),wanted=models(q+(tabletChip?' ipad':''));
  const typeMatches=cfg.typeAliases.map(a=>({...a,at:(' '+q+' ').indexOf(' '+a.term+' ')})).filter(a=>a.at>=0).sort((a,b)=>a.at-b.at||b.term.length-a.term.length);
  if(typeMatches.length)required.push(tag('type',cfg.typeIds[typeMatches[0].type]));
  const groupText=' '+brandWords(q)+' ';for(const [i,g]of (ctx.data.catalogGrowthRules||[]).entries())if(g.aliases.some(a=>groupText.includes(' '+brandWords(canonical(a))+' ')))required.push(tag('group',i));
  let bareModel=null;
  // A bare accessory model number: 11–19 iPhone (no Samsung named), 20–26 Galaxy S; units are not models.
  if(!wanted.length&&accessory&&!/אי?פד|ipad|טאב|tab|שעון|watch|ווטש|pixel|פיקסל|מקבוק|macbook|אייר|air/.test(q)&&!brands(q).some(b=>/xiaomi|redmi|poco|garmin/.test(b))){const g=/גלקסי|סמסונג|galaxy|samsung/.test(q),m=q.match(/(?:^|\s)(1[1-9]|2[0-6])(?!\s*(?:ו?ואט|w|מטר|ממ|סמ|cm|mm|mah|gb|גיגה|אינץ|%))(?=\s|$)/);
   if(m&&(m[1]>19||!g)){const ip=m[1]<20;wanted.push(...models((ip?'iphone ':'s')+q.slice(m.index).trim()));bareModel={num:m[1],words:(ip?'אייפון ':'גלקסי s')+m[1]};}}
  // A general iPad family is implied by a specific iPad model, so it is not an additional constraint.
  // A bare "iPad" names any iPad, not only the base model.
  const specific=wanted.filter(m=>!m.startsWith('ipadfamily')&&m!=='ipadany'),fam=wanted.find(m=>m.startsWith('ipadfamily'));const model=specific.length===1?specific[0]:fam?(fam==='ipadfamilystandard'?'ipadany':fam):wanted.length===1?wanted[0]:null;
  const family=model&&/^(iphone\d+|galaxy[sa]\d+|galaxywatch|applewatch)$/.test(model)&&!/(?:^|\s)(?:ה?רגיל|standard|base)(?=\s|$)/.test(q)?model:null;
  if(model)required.push(tag(family?'family':'model',model));
  const bs=brands(q),phoneBrands=bs.filter(b=>['apple','samsung','xiaomi','redmi','poco'].includes(b));
  if(bs.length===1)required.push(tag('brand',bs[0]));
  const feats=[],forbidden=(q.match(/\bsxavoid0[a-z0-9]+\b/g)||[]).map(t=>t.replace(/^sxavoid0/,'sxguard0'));if(/ארנק|wallet/.test(q))feats.push('wallet');if(/מקלדת|keyboard/.test(q))feats.push('keyboard');if(/רצוע/.test(q)&&/אפל|apple|ווטש|watch/.test(q))feats.push('watchstrap');if(/מקורי|מקוריות|\boriginal\b/.test(q))feats.push('original');if(/magsafe/.test(q))feats.push('magsafe');
  for(const [f,words]of Object.entries({keyboard:'מקלדת|keyboard',wallet:'ארנק|wallet',original:'מקורי|מקוריות|original',magsafe:'magsafe'}))if(new RegExp('(?:בלי|ללא|not|without|no)\\s+(?:'+words+')').test(q)){const i=feats.indexOf(f);if(i>=0)feats.splice(i,1);forbidden.push(tag('feature',f));}
  for(const f of feats)required.push(tag('feature',f));
  if(feats.includes('original')){
   const nonFamily=bs.filter(b=>!['apple','samsung','xiaomi','redmi','poco'].includes(b));const maker=nonFamily.length===1?nonFamily[0]:bs.length===1?bs[0]:model?.startsWith('iphone')?'apple':model?.startsWith('galaxy')?'samsung':null;
   if(maker)required.push(tag('maker',maker));
  }
  const nums=numeric(q).filter(t=>!t.startsWith(tag('length',''))||/כבל|כבלים|רצוע|חצוב/.test(q));required.push(...nums);
  for(const [c,words] of Object.entries(cfg.colors))if(words.some(w=>boundary(q,w)))required.push(tag('color',c));
  for(const c of cfg.colorPhrases)if(q.includes(c))required.push(tag('shade',cfg.colorPhrases.indexOf(c)));
  if(model&&model.startsWith('iphone')&&!nums.some(t=>t.startsWith(tag('storagegb','')))){
   const storage=q.match(/(?:^|\s)(64|128|256|512|1024)(?=\s|$)/);if(storage)required.push(tag('storagegb',Number(storage[1])*1000));
  }
  return {q,model,family,brands:bs,phoneBrands,accessory,features:feats,required:uniq(required),forbidden,bareModel};
 }
 function transform(p){
  const a=derive(p),old=(p.tags||[]).filter(t=>!/^sxguard0/.test(t)),words=[];
  for(const b of a.brands)words.push(b);for(const f of a.features)if(f==='wallet')words.push('ארנק');else if(f==='keyboard')words.push('מקלדת');
  for(const m of a.models){if(m.startsWith('iphone')){words.push('אייפון','לאייפון','iphone');const v=m.slice(6).match(/^(\d+|xs|xr|se|x)(.*)$/);if(v){words.push(v[1]);const s={pro:['פרו','pro'],promax:['פרו','מקס','pro','max'],plus:['פלוס','plus'],mini:['מיני','mini'],air:['אייר','air']}[v[2]];if(s)words.push(...s);}}
   if(m.startsWith('galaxy')){words.push('גלקסי','לגלקסי','galaxy');const v=m.slice(6).replace(/^tab/,'').match(/^([sa]\d+)(.*)$/);if(m.startsWith('galaxytab'))words.push('tab','טאב');if(v){words.push(v[1],v[1]+v[2]);const s={ultra:['אולטרה','ultra'],plus:['פלוס','plus'],fe:['fe'],feplus:['fe','פלוס','plus']}[v[2]];if(s)words.push(...s);}}
   if(m.startsWith('ipad')){words.push('אייפד','לאייפד','ipad');if(/^ipad[am]\d+$/.test(m))words.push(m.slice(4));}}
  // An attached number+unit and its spaced spelling resolve to the same source-derived evidence.
  for(const t of a.numeric){const m=t.match(/^sxguard0(storagegb|capacitymah|energywh|powerw)(\d+)$/);if(m){const value=Number(m[2])/1000,u={storagegb:'gb',capacitymah:'mah',energywh:'wh',powerw:'w'}[m[1]];words.push(String(value),String(value)+u,u);if(u==='gb')words.push('גיגה');if(u==='w')words.push('וואט');}}
  return {...p,...(a.type&&{productType:a.type}),tags:uniq([...a.tags,...old,...words]),specifications:{...spec(p),...(vocab.words&&{shipiCanonicalTitle:canonical(p.title)}),shipiSearch:a}};
 }
 function rewrite(q){
  // A bare current-flagship number with a Galaxy-only variant ("מגן מצלמה 26 אולטרה") means that Galaxy S model.
  const cur=String(ctx.data.currentModels?.galaxy||'').match(/^s(\d{2})$/i);
  if(cur)q=String(q).replace(new RegExp('(^|\\s)'+cur[1]+'(?=\\s+(?:אולטרה|ultra|פלוס|plus)(?:\\s|$))','gi'),(m,pre,at,all)=>/(?:אייפון|iphone|אייפד|ipad|טאב|tab|גלקסי|galaxy)\\s*$/i.test(all.slice(0,at))?m:pre+'גלקסי S'+cur[1]);
  const r=request(q);if(r.collection)return tag('collection',r.collection);let natural=brandWords(r.q);
  if(r.bareModel)natural=natural.replace(new RegExp('(^|\\s)'+r.bareModel.num+'(?=\\s|$)'),'$1'+r.bareModel.words);
  if(r.model&&!r.family)natural=natural.replace(/(^|\s)(?:ה?רגיל|standard|base)(?=\s|$)/g,'$1');
  if(r.features.includes('wallet'))natural=natural.replace(/ארנק|wallet/g,'');
  if(r.features.includes('keyboard'))natural=natural.replace(/מקלדת|keyboard/g,'');
  // Canonical tokens supply exact units/attached model names while the readable request stays available to the model.
  if(r.required.some(t=>t.startsWith(tag('length',''))))natural=natural.replace(/\d+(?:[.,]\d+)?\s*(?:מטר(?:ים)?|meters?|metres?|cm|סמ|mm|ממ|m)(?=$|[^\p{L}])/giu,'');
  const final=uniq([...natural.trim().split(/\s+/).filter(Boolean),...r.required,...r.forbidden.map(t=>t.replace(/^sxguard0/,'sxavoid0'))]).join(' ');return final.length<=300?final:r.q;
 }
 function accept(p,q,parsed){const r=parsed||request(q),a=spec(p).shipiSearch||derive(p),tags=a.tags;return r.required.every(t=>tags.includes(t))&&r.forbidden.every(t=>!tags.includes(t));}
 return {canonical,models,numeric,derive,request,transform,rewrite,accept};
}

// Relevance tiers, best first (a query naming only a brand uses just the first two): a requested device or brand's devices before accessories; the exact model before sibling models;
// a title that names every query word; the product itself before things made for it (case, cable, strap) unless the
// query asks for an accessory or names only a brand; a title that names the query near its start. Order inside a tier is left to later steps.
export const TIERS=String.raw`const R=ctx.data.shipiSearchRules,acc=new Set(R.accessoryTypes||[]),eq=R.equivalents||[],split=s=>String(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);const stop=new Set(['עם','של','את','for','the','and','with']);const qs=r.collection?Object.keys(R.vocabulary?.queries||{}).filter(k=>R.vocabulary.queries[k]===r.collection):[query];const phrases=qs.map(k=>split(policy.canonical(k).replace(/\bsx(?:guard|avoid)0[a-z0-9]+\b/g,' ')).filter(w=>w.length>1&&!stop.has(w))).filter(x=>x.length);const stem=w=>w.length<=3?w:w.slice(0,w.length-2),pre=w=>/^[לבהוש]/.test(w)&&w.length>3?[w,w.slice(1)]:[w];const vars=w=>[...new Set(pre(w).flatMap(v=>eq.find(g=>g.includes(v))||[v]))];const hit=(w,t)=>t===w||(/^\d/.test(w)?t.startsWith(w)&&/^(mah|w|gb|tb|mm|cm|m|hz)?$/.test(t.slice(w.length)):w.length>2&&t.length>2&&(t.startsWith(stem(w))||w.startsWith(stem(t))));const pos=(vs,T)=>T.findIndex(t=>pre(t).some(x=>vs.some(v=>hit(v,x))));const qv=phrases.map(ws=>ws.map(vars));const own=new Set(Object.entries(R.brands).flatMap(([b,a])=>['apple','samsung'].includes(b)?[b,a[1]]:[b,...a]).map(w=>policy.canonical(w))),named=phrases.some(ws=>ws.some(w=>!own.has(w))),typed=r.required.some(t=>/^sxguard0type/.test(t)),dev=r.collection||!r.accessory&&(r.model||r.brands.length);const tier=p=>{const a=attrs(p),T=split(p.specifications.shipiCanonicalTitle||ctx.normalize(p.title||''));let best=9;for(const ws of named?qv:[]){const ix=ws.map(vs=>pos(vs,T));if(ix.every(i=>i>=0))best=Math.min(best,Math.min(...ix)<=2?0:1);}const device=(a.kind==='phone'||R.deviceTypes.includes(a.type))&&!/(?:^|\s)(?:כיסוי|מגן|קייס|נרתיק|כבל|מטען)/.test(T.slice(0,4).join(' '));const mk=a.makers.length?a.makers:a.brands;return (dev&&!(device&&(r.model||r.collection||(named?best<9:r.brands.some(b=>mk.includes(b)))))?16:0)+(r.family&&!a.models.includes(r.model)?8:0)+(!named?0:(best<9?0:4)+(!r.accessory&&!typed&&!r.model&&(acc.has(a.type)||/protector/.test(a.kind))?2:0)+(best===0?0:1));};const tiers=new Map(list.map(p=>[p,tier(p)]));list=list.map((p,i)=>({p,i})).sort((a,b)=>tiers.get(a.p)-tiers.get(b.p)||a.i-b.i).map(x=>x.p);`;

export function withShipiSearchRules(profile,vocabulary=profile.hookData?.shipiSearchRules?.vocabulary){
 const next=structuredClone(profile);const data=structuredClone(shipiRuleData);if(vocabulary)data.vocabulary=structuredClone(vocabulary);data.typeKeys={'camera-protector':Object.keys(profile.productTypes).find(k=>/מגני מצלמה/.test(k)),'screen-protector':Object.keys(profile.productTypes).find(k=>/מגני מסך/.test(k)),phone:Object.keys(profile.productTypes).find(k=>profile.productTypes[k].queryAliases?.includes('סמארטפון'))};
 data.typeIds=Object.fromEntries(Object.keys(profile.productTypes).map((t,i)=>[t,i]));data.typeTitleAliases=Object.entries(profile.productTypes).flatMap(([type,r])=>[...r.queryAliases,...(r.titleAliases||[])].map(term=>({type,term:term.toLowerCase().trim()}))).sort((a,b)=>b.term.length-a.term.length);data.typeAliases=Object.entries(profile.productTypes).flatMap(([type,r])=>r.queryAliases.map(term=>({type,term})));
 const speakers=Object.keys(profile.productTypes).find(k=>profile.productTypes[k].queryAliases.includes('רמקול'));if(speakers){for(const term of ['מקרן קול','סאונדבר','soundbar'])data.typeTitleAliases.push({type:speakers,term});data.typeTitleAliases.sort((a,b)=>b.term.length-a.term.length);}
 const canon=shipiPolicy({normalize:normalizeCollection,data:{shipiSearchRules:data}}).canonical;for(const list of [data.typeAliases,data.typeTitleAliases])for(const a of list)a.term=canon(a.term);data.deviceTypes=Object.keys(profile.productTypes).filter(t=>profile.productTypes[t].queryAliases.some(a=>['שעון חכם','טאבלט','סמארטפון'].includes(a)));
 // Products made for another product (its case, strap, cable…) rank after the product itself when the shopper names only the product.
 data.accessoryTypes=Object.keys(profile.productTypes).filter(t=>/^(כיסויים|מגני מסך|מגני מצלמה|רצועות|מדבקות|כבלים|מטענים|מתאמים ומפצלים)$/.test(t));
 // Spellings that name the same thing in a title (Hebrew/English); a brand's own aliases are one group, except the multi-product Apple/Samsung lists.
 data.equivalents=[...data.equivalents,...Object.entries(data.brands).filter(([b])=>!['apple','samsung'].includes(b)).map(([,a])=>a.map(w=>canon(w)).filter(w=>!/\s/.test(w)))].filter(g=>g.length>1);
 const baseline=profile.hookData?.shipiSearchRulesBase||profile.hooks;next.hookData={...next.hookData,shipiSearchRules:data,shipiSearchRulesBase:structuredClone(baseline)};
 const helper=shipiPolicy.toString().split('\n').filter(l=>!l.trimStart().startsWith('//')).map(l=>l.trim()).join('\n');
 const previous=baseline||{};
 // Each hook embeds only the helper functions it calls, to stay under the hook size limit.
 const without=(src,names)=>names.reduce((s,name)=>{const at=s.indexOf('\nfunction '+name+'(');assert.ok(at>=0,'helper function not found: '+name);const ends=['\nfunction ','\nreturn {canonical'].map(x=>s.indexOf(x,at+1)).filter(i=>i>0);return s.slice(0,at)+'\nfunction '+name+'(){return {required:[],forbidden:[]};}'+s.slice(Math.min(...ends));},src);
 const parts={transformProduct:['request','rewrite'],rewriteQuery:['derive','transform','accept','evidence','numericFields'],rerank:['transform','rewrite']};
 const wrap=(name,body)=>({description:'כללי שיפי חוזרים: דגם ותאימות, מאפייני אביזר, מידות ויצרן; ללא מזהי מוצרים',code:`${without(helper,parts[name])}\nconst shipi=shipiPolicy(ctx);\nfunction ${name}(${name==='transformProduct'?'product':name==='rerank'?'matches, query':'query'}, ctx) {\n${body}\n}`});
 next.hooks={...previous,
  transformProduct:wrap('transformProduct',`const previous=()=>{${previous.transformProduct.code}\nreturn transformProduct(product,ctx);};const out=shipi.transform(previous());const code=String(product.sku||'').replace(/\\D/g,'');if(/^\\d{8,14}$/.test(String(product.sku||'').trim())){const tags=Array.isArray(out.tags)?out.tags.slice():[];for(let n=4;n<=Math.min(8,code.length-1);n++)tags.push(code.slice(-n));out.tags=tags;}return out;`),
  rewriteQuery:wrap('rewriteQuery',`if(shipi.request(query).collection)return shipi.rewrite(query);const previous=()=>{${previous.rewriteQuery.code}\nreturn rewriteQuery(query,ctx);};return shipi.rewrite(previous());`),
  rerank:wrap('rerank',`const policy=shipi;const r=policy.request(query);let list=matches.filter(p=>policy.accept(p,query,r));const attrs=p=>p.specifications.shipiSearch||policy.derive(p);const groups=ctx.data.catalogGrowthRules||[];const text=' '+ctx.normalize(query)+' ',active=groups.filter(g=>g.aliases.some(a=>text.includes(' '+ctx.normalize(a)+' ')));if(active.length)list=list.filter(p=>active.every(g=>(p.tags||[]).includes(g.tag)));if(!list.length&&ctx.data.shipiSearchRules.alwaysResults){const score=p=>{const tags=new Set(attrs(p).tags);return r.required.reduce((s,t)=>s+(tags.has(t)?0:/type/.test(t)?20:/model|family/.test(t)?10:/brand/.test(t)?8:4),0)+r.forbidden.filter(t=>tags.has(t)).length*20;};list=matches.map((p,i)=>({p,i,s:score(p)})).sort((a,b)=>a.s-b.s||a.i-b.i).map(x=>x.p).slice(0,12);}${TIERS}return list.map(p=>p.id);`),
 };
 // Exact matches remain first; when none exist, source-ranked alternatives keep the result set nonempty.
 return next;
}
