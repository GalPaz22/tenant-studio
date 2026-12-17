// Writes the Studio project's connected plugin source (head revision) into ./semantix-beautics.
import fs from 'node:fs/promises';
import {createStore} from '../../store.mjs';
import {pluginHead} from '../../core/plugin-workspace.mjs';
const store=createStore(new URL('../../data/',import.meta.url).pathname),p=await store.read('b553bbf7-58f9-4412-b0d9-9a11fad0697b'),head=pluginHead(p);
for(const f of head.files){const out=new URL('./'+f.path,import.meta.url);await fs.mkdir(new URL('.',out),{recursive:true});await fs.writeFile(out,f.encoding==='base64'?Buffer.from(f.content,'base64'):f.content);}
console.log(JSON.stringify({revision:head.number,files:head.files.length}));
