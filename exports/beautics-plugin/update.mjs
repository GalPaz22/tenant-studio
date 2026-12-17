// Saves ./semantix-beautics as a new revision of the Studio project's connected plugin and writes the release ZIP here.
// Run dump.mjs first when the Studio copy may be newer than this folder. Usage: node update.mjs "<note>" [new files…]
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createStore} from '../../store.mjs';
import {pluginHead,updatePlugin,releasePlugin} from '../../core/plugin-workspace.mjs';
const note=process.argv[2]||'עדכון תוסף',store=createStore(new URL('../../data/',import.meta.url).pathname),p=await store.read('b553bbf7-58f9-4412-b0d9-9a11fad0697b'),head=pluginHead(p),edits=[];
for(const f of head.files){
 if(f.encoding==='base64')continue;
 // A file deleted from the folder is removed from the Studio copy.
 const content=await fs.readFile(new URL('./'+f.path,import.meta.url),'utf8').catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(content===null){edits.push({path:f.path,expectedHash:f.hash,remove:true});continue;}
 if(content!==f.content)edits.push({path:f.path,expectedHash:f.hash,content});
}
// New text files are named after the note: node update.mjs "<note>" semantix-beautics/new-file.php … (the folder also
// holds local-only files, e.g. STAGING-QA.md, that the Studio copy deliberately does not carry).
const known=new Set(head.files.map(f=>f.path));
for(const rel of process.argv.slice(3))if(!known.has(rel))edits.push({path:rel,expectedHash:null,content:await fs.readFile(new URL('./'+rel,import.meta.url),'utf8')});
if(!edits.length){console.log('no changes');process.exit(0);}
updatePlugin(p,{expectedRevision:head.number,edits,note});
const result=releasePlugin(p,{expectedRevision:pluginHead(p).number,note:note+' · local harness QA, not deployed'});
await store.save(p);
const version=/Version:\s*([\d.]+)/.exec(pluginHead(p).files.find(f=>f.path.endsWith('semantix-beautics.php')).content)[1],zip=`semantix-beautics-${version}.zip`;
await fs.writeFile(new URL('./'+zip,import.meta.url),result.zip);
console.log(JSON.stringify({revision:pluginHead(p).number,changed:edits.map(e=>e.path),validation:result.release.validation,zip,sha1:createHash('sha1').update(result.zip).digest('hex')}));
