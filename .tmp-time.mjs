import {readFileSync} from 'node:fs';
import {createStudioSearch} from './core/studio-agent.mjs';
const p=JSON.parse(readFileSync('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));
const profile=p.revisions.at(-1).profile;
const qs=['לק ג\'ל אדום','מה מתאים למתחילות שרוצות לבנות ציפורניים בבית','בייס שלא מתקלף לציפורניים חלשות','מכונת שיוף שקטה עד 300 שקל'];
for(const level of (process.argv[2]||'medium,low,minimal').split(',')){process.env.STUDIO_SEARCH_THINKING=level;
 for(const q of qs){const run=createStudioSearch(p,profile),t0=Date.now();try{const r=await run(q,12);console.log(level.padEnd(8),String(Date.now()-t0).padStart(6)+'ms',(r.metadata?.phase||'').padEnd(14),'llm:'+(r.metadata?.llmCalls||0),'total:'+r.total,'|',q,'|',r.matches.slice(0,3).map(m=>m.title.slice(0,28)).join(' ; '));}catch(e){console.log(level,'ERR',Date.now()-t0,q,e.message.slice(0,120));}}}
process.exit(0);
