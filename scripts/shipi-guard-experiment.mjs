// Offline proposal experiment. No profile, publication, source catalog or database is changed.
export const aliases={
 'מאג סייף':'magsafe','מג סייף':'magsafe','פאוור באנק':'סוללת גיבוי',
 'אגום יין':'אדום יין','אגום יים':'אדום יין','אוטרבוקס':'otterbox',
};
export function canonical(query){
 let q=String(query).toLowerCase();
 for(const [a,b] of Object.entries(aliases))q=q.replace(new RegExp('(^|\\s)'+a+'(?=\\s|$)','g'),'$1'+b);
 return q;
}
function models(text){
 const out=[];const rx=/(?:אייפון|iphone)\s*(\d{1,2})(e)?(?:\s*(פרו\s*מקס|pro\s*max|פרו|pro|פלוס|plus|מיני|mini|אייר|air))?/gi;
 for(const m of String(text).matchAll(rx)){const v=(m[3]||m[2]||'base').toLowerCase().replace(/\s+/g,'');out.push(m[1]+':'+({'פרומקס':'promax','פרו':'pro','פלוס':'plus','מיני':'mini','אייר':'air'}[v]||v));}
 return out;
}
function requestedModel(query){
 const explicit=models(query);if(explicit.length===1)return explicit[0];
 // Bare generations are interpreted only inside an iPhone case/screen search, following the store's established UI.
 if(/כיסוי|כיסויים|קייס|מגן|מסך|ארנק/.test(query)&&!/(גלקסי|galaxy|samsung|סמסונג|טאב|ipad|אייפד)/i.test(query)){
  const m=query.match(/(?:^|\s)(1[1-9])(e)?(?:\s*(פרו\s*מקס|pro\s*max|פרו|pro|פלוס|plus|מיני|mini|אייר|air))?(?=\s|$)/i);
  if(m)return models('iphone '+m[0].trim())[0];
 }
 return null;
}
function lengths(text){
 const out=[];for(const m of String(text).matchAll(/(\d+(?:[.,]\d+)?)\s*(מטר(?:ים)?|meters?|metres?|m|ס[״"]?מ|cm)(?=$|[^\p{L}])/giu))out.push(Number(m[1].replace(',','.'))*(/^(ס|cm)/i.test(m[2])?.01:1));return out;
}
export function constraints(query){
 const q=String(query).toLowerCase();return {
  iphone:requestedModel(q),wallet:/ארנק/.test(q),keyboardCase:/כיסוי|כסוי|מגן/.test(q)&&/מקלדת/.test(q),
  watchStrap:/רצוע/.test(q)&&/אפל|apple|ווטש|watch/i.test(q),
  original:/מקורי|מקוריות|original/.test(q),cableLength:/כבל|כבלים/.test(q)?lengths(q)[0]??null:null,
 };
}
export function violations(product,query){
 const c=constraints(query),t=String(product.title||product.name||'').toLowerCase(),bad=[];
 // Title is used as conservative source evidence in this experiment. A production field extractor must also
 // accept verified structured attributes, and retain unknowns as unverified rather than fabricate compatibility.
 if(c.iphone&&!models(t).includes(c.iphone))bad.push('iphone-model');
 if(c.wallet&&!/ארנק|כרטיס(?:י|ים)|wallet|folio/i.test(t))bad.push('wallet');
 if(c.keyboardCase&&!/מקלדת|keyboard/i.test(t))bad.push('keyboard-case');
 if(c.watchStrap&&!/רצוע/.test(t)||c.watchStrap&&!/שעון אפל|אפל ווטש|apple watch/i.test(t))bad.push('watch-strap');
 if(c.original&&!/מקורי|מקוריות|original/.test(t))bad.push('original-declaration');
 if(c.cableLength!==null&&!lengths(t).some(n=>Math.abs(n-c.cableLength)<1e-8))bad.push('cable-length');
 return bad;
}
export function futureCases(){return [
 {q:'כיסוי אייפון 17',yes:'כיסוי לאייפון 17 חדש',no:'כיסוי לאייפון 17 פרו מקס חדש'},
 {q:'כיסוי שקוף 17 פרו',yes:'כיסוי שקוף לאייפון 17 פרו חדש',no:'כיסוי שקוף לאייפון 17 פרו מקס חדש'},
 {q:'אייפון 17 פרו 256',yes:'אייפון 17 פרו 256GB חדש',no:'אייפון 17 256GB חדש'},
 {q:'כיסוי אייפון 17 פרו',yes:'כיסוי לאייפון 18 פרו / אייפון 17 פרו חדש',no:'כיסוי לאייפון 18 פרו מקס / אייפון 17 פרו מקס חדש'},
 {q:'כיסוי ארנק אייפון 17',yes:'כיסוי ארנק לאייפון 17 עם מקום לכרטיסים חדש',no:'כיסוי לאייפון 17 חדש'},
 {q:'כיסוי מקלדת לאייפד a16',yes:'כיסוי ומקלדת לאייפד A16 חדש',no:'כיסוי לאייפד A16 עם מקום לעט חדש'},
 {q:'רצועת אפל',yes:'רצועה לשעון אפל חדשה',no:'שרוך לסמארטפון חדש'},
 {q:'כבל 5 מטר',yes:'כבל HDMI באורך 5 מטר חדש',no:'כבל HDMI באורך 1.5 מטר חדש'},
 {q:'כבל 5 מטר',yes:'כבל USB באורך 500cm חדש',no:'כבל USB באורך 50cm חדש'},
 {q:'כיסוי מקורי לאייפון 15 פרו מקס',yes:'כיסוי מקורי לאייפון 15 פרו מקס חדש',no:'כיסוי לאייפון 15 פרו מקס חדש'},
 ];}
