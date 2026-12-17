import {normalize} from '../core/core.mjs';
import {withShipiSearchRules,shipiPolicy,shipiRuleData} from './shipi-search-rules.mjs';
const key=s=>normalize(s).replace(/[^\p{L}\p{N}\s+/.]/gu,' ').replace(/\s+/g,' ').trim();
const medial=s=>s.replace(/[ךםןףץ]/g,c=>({'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'}[c]));
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16);};
export function collectionVocabulary(profile,cards){
 const names=[...new Set(cards.flatMap(p=>[...(p.categories||[]),...(p.collections||[])].filter(c=>typeof c==='string'&&c.trim())))];
 const heads=Object.entries(profile.productTypes||{}).flatMap(([t,r])=>[t,...(r.queryAliases||[]),...(r.titleAliases||[])]).flatMap(s=>key(s).split(' ')).filter(w=>/^[א-ת]{3,}$/.test(w));
 const inputs=[...new Set([...heads,...names.flatMap(s=>key(s).split(' '))])],words=Object.fromEntries(inputs.filter(w=>w.length>=3).map(w=>[w,w]));
 for(const word of inputs){const w=medial(word),possible=[...new Set(heads.filter(base=>{const b=medial(base);return base!==word&&b.length>=3&&w.startsWith(b)&&/^(ים|ות|י)$/.test(w.slice(b.length));}))];if(possible.length===1)words[word]=possible[0];}
 Object.assign(words,{קריוקי:'קריוקי',karaoke:'קריוקי',מיקרפון:'מיקרופון',מיקרפונים:'מיקרופון',מקרופון:'מיקרופון',ווטש:'watch',וואטש:'watch',וואץ:'watch',ווטצ:'watch',watch:'watch',galaxy:'galaxy',apple:'apple'});
 const phrases=[{pattern:'(^|\\s)[לבוה]?(?:ג[אל]*קסי|galaxy)\\s*(?:ווטש|וואטש|וואץ|ווטצ|watch)\\s*(?=\\d|\\s|$)',to:'$1galaxy watch '},{pattern:'(^|\\s)[לבוה]?(?:אפל|apple)\\s*(?:ווטש|וואטש|וואץ|ווטצ|watch)\\s*(?=\\d|\\s|$)',to:'$1apple watch '},{pattern:'\\b(watch)\\s*(\\d+)',to:'$1 $2'}];
 const vocabulary={version:1,words,phrases,collections:{},queries:{},labels:{}};
 const canonical=shipiPolicy({normalize,data:{shipiSearchRules:{...shipiRuleData,vocabulary}}}).canonical;
 const collisions=new Map();
 for(const name of names){const variants=[name,...name.split('|')];for(const text of [...variants]){variants.push(text.replace(/אייפון/g,'iphone').replace(/גלקסי/g,'galaxy').replace(/אייפד/g,'ipad'));variants.push(text.replace(/iphone/gi,'אייפון').replace(/galaxy/gi,'גלקסי').replace(/ipad/gi,'אייפד'));}const aliases=variants.map(s=>key(canonical(key(s)))).filter(s=>s.length>=2);const ids=[];
  for(const alias of new Set(aliases)){const id=hash(alias);if(collisions.has(id)&&collisions.get(id)!==alias)throw Error('Collection hash collision');collisions.set(id,alias);vocabulary.queries[alias]=id;vocabulary.labels[id]=alias;ids.push(id);}
  vocabulary.collections[normalize(name)]=ids;
 }
 const semanticProfile=withShipiSearchRules(profile,{...vocabulary,queries:{}}),policy=shipiPolicy({normalize,data:semanticProfile.hookData}),types=new Set(semanticProfile.hookData.shipiSearchRules.typeAliases.map(a=>a.term));
 vocabulary.preferPolicy={};for(const alias of Object.keys(vocabulary.queries)){const r=policy.request(alias),group=(profile.hookData?.catalogGrowthRules||[]).some(g=>g.aliases.some(a=>policy.canonical(a)===alias));if(r.model||r.brands.length||types.has(alias)||group){vocabulary.preferPolicy[alias]=r.model?'model-family':r.brands.length?'brand':types.has(alias)?'product-type':'existing-product-group';delete vocabulary.queries[alias];}}
 const routed=new Set(Object.values(vocabulary.queries));for(const [name,ids]of Object.entries(vocabulary.collections)){const keep=ids.filter(id=>routed.has(id));if(keep.length)vocabulary.collections[name]=keep;else delete vocabulary.collections[name];}
 return vocabulary;
}
export function withShipiCollectionRules(profile,cards){return withShipiSearchRules(profile,collectionVocabulary(profile,cards));}
