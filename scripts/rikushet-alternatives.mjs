// Tenant-only identity checks: candidate IDs are never pinned or blocked.
export function rikushetAccept(product,query){
 const q=String(query||'').toLowerCase().replace(/[׳״’'"`]/g,'').replace(/\s+/g,' ').trim();
 const title=String(product.title||product.name||'').toLowerCase();
 const brand=String(product.brand||'').toLowerCase();
 if (/(שקי[תו]|שקיות|כרית|כריות|שק|פד|פדים|מחממי|מחמם|warmer|warmers)/.test(q)&&/חימ|חמום|חימום|ידיים|רגליים|hand.?warm|foot.?warm|heat.?pack/.test(q)) {
  if (!/שקית|שקיות|כרית|כריות|פד|מחמ[םי]|warmer|heat.?pack/.test(title)||!/חימ|חימום|חמום|ידיים|רגליים|warm|heat/.test(title)) return false;
 }
 if (/(^|\s)(דרגה|דרגות)(\s|$)/.test(q)&&!/(^|\s)(דרגה|דרגות)(\s|$)|rank insignia|rank badge/.test(title)) return false;
 if (/^(צופים|מדים לצופים|מדי צופים|חולצת צופים|מכנסי צופים)$/.test(q)&&!(/צופ/.test(title)||/חאקי/.test(title)&&/חולצ|מכנס|מדים|מדי /.test(title))) return false;
 if (/(^|\s)(lowa|לואה)(\s|$)/.test(q)&&!/תיק|תרמיל/.test(q)&&!(/lowa|לואה/.test(brand+' '+title)&&/נעל|מגף|boot|shoe/.test(title))) return false;
 return true;
}
export function withRikushetAlternatives(profile){
 // Re-running verification on an already protected revision must not wrap the same function recursively.
 if(profile.hooks?.rerank?.code?.includes('function rikushetAccept('))return structuredClone(profile);
 const next=structuredClone(profile),at=new Date().toISOString(),old=next.hooks.rerank.code;
 next.hookData={...next.hookData,rikushetSearchRules:{...next.hookData?.rikushetSearchRules,strictAlternatives:true,version:'2026-11-18'}};
 next.hooks.rerank={...next.hooks.rerank,updatedAt:at,note:'אין מילוי מחוץ לסוג המוצר: שקיות חימום, דרגות, מדי צופים ונעלי LOWA; שאר סדר התוצאות נשמר',code:old.replace('function rerank(matches, query, ctx)', 'function previousRerank(matches, query, ctx)')+'\n'+rikushetAccept.toString()+'\nfunction rerank(matches, query, ctx) { return previousRerank(matches.filter(p => rikushetAccept(p, query)), query, ctx); }'};
 return next;
}
