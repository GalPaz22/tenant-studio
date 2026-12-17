import {readFile,writeFile} from 'node:fs/promises';
import {createDraftRuntime} from '../rikushet-alternatives-2026-11-18/module/engine/runtime.mjs';
import {createHookRunner} from '../rikushet-alternatives-2026-11-18/module/engine/core/tenant-hooks.mjs';
import {hash} from '../../core/hash.mjs';
const read=p=>readFile(new URL(p,import.meta.url),'utf8').then(JSON.parse);
const audit=await read('./audit.json'),input=await read('../rikushet-search-fix-2026-11-19/input.json'),verified=await read('../rikushet-search-fix-2026-11-19/verification.json');
const line=audit.lines.find(l=>l.query==='the north face'&&l.resultProof==='sku-not-found-in-logged-delivered-ids');
if(!line)throw Error('No incomplete-prefix case');
const profile=verified.profile,project={id:'5abfb35b-d727-4424-a8b1-ad3dc1940a59',platform:'magento',url:'https://www.rikushet.co.il/',storeContext:input.edition.snapshot.storeContext,productCards:input.cards,productCardsProfileHash:hash(profile)};
try{
 const runtime=createDraftRuntime(project,{number:10,profile});await runtime.search.ready?.();
 const result=await runtime.search({query:line.queryLogs[0].query,limit:50});
 const ids=result.matches.map(p=>String(p.id).toLowerCase()),logged=line.queryLogs[0].deliveredIds.map(v=>String(v).toLowerCase());
 const out={at:new Date().toISOString(),query:line.query,revision:10,snapshotAt:input.at,targetSku:line.sku,rank:ids.indexOf(line.sku)+1,loggedPrefixLength:logged.length,first20ExactMatch:JSON.stringify(ids.slice(0,20))===JSON.stringify(logged),inFirst24:ids.slice(0,24).includes(line.sku),total:result.total,llmUsed:result.metadata?.llmUsed,phase:result.metadata?.phase,
  limitation:'A replay from the saved publish-time catalog is corroboration, not a saved historical response or DOM snapshot.'};
 await writeFile(new URL('./replay-prefix.json',import.meta.url),JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));
}finally{createHookRunner(profile.hooks,profile.hookData,{tenant:project.id})?.close();}
process.exit(0);
