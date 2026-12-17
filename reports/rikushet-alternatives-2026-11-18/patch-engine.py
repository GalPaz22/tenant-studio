from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
needle='  const visible=products.filter('
assert s.count(needle)==1
s=s.replace(needle,"  const strictAlternatives=client.hookData?.rikushetSearchRules?.strictAlternatives===true;\n"+needle)
needle='const wantAlternatives=!fillTo&&!literal.matches.length;'
assert s.count(needle)==1
s=s.replace(needle,'const wantAlternatives=!strictAlternatives&&!fillTo&&!literal.matches.length;')
needle='  async function closest(query, previous, useModel=true, ready=null){'
assert s.count(needle)==1
s=s.replace(needle,needle+"\n    if(strictAlternatives)return {...previous,matches:[],total:0,message:'לא נמצאו מוצרים התואמים לחיפוש.',metadata:{...previous.metadata,phase:'no-related-products',exactMatch:false,fullMatch:false,closestFallback:false,alternativesDeclined:true,strictAlternatives:true}};")
needle='    return save(key,result);'
assert s.count(needle)==1
s=s.replace(needle,"""    // Rikushet serves verified matches; no catalog filler after an empty or failed search.
    if(strictAlternatives){
      const matches=result.matches.filter(p=>p.matchQuality!=='alternative'&&!p.semanticFill);
      result={...result,matches,...(!matches.length&&result.status==='matched'?{status:'empty',message:'לא נמצאו מוצרים התואמים לחיפוש.'}:{}),metadata:{...result.metadata,strictAlternatives:true,...(!matches.length?{exactMatch:false,fullMatch:false}: {})}};
    }
"""+needle)
p.write_text(s)
