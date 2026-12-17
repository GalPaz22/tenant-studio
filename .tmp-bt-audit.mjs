import {readFile} from 'node:fs/promises';import {createDraftRuntime} from './runtime.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const r=p.revisions.at(-1);
const A=createDraftRuntime(p,r);
const rows=JSON.parse(await readFile(process.env.F,'utf8'));
const norm=s=>String(s||'').toLowerCase().replace(/[׳״'"’()\[\]\-–_.,:;!?\/|]+/g,' ').replace(/\s+/g,' ').trim();
const cnt=new Map();for(const x of rows){const k=norm(x.query);if(!k)continue;cnt.set(k,(cnt.get(k)||0)+1);}
const only=process.env.LATIN?[...cnt].filter(([k])=>/[a-z]/.test(k)):[...cnt];
let bad=0;
for(const [q,n] of only.sort((a,b)=>b[1]-a[1])){
 const res=await A.search({query:q,limit:12});const t=(res.matches||[]).map(m=>m.title);
 const words=q.split(' ').filter(w=>w.length>=3&&!/^\d+$/.test(w));
 const top=t.slice(0,5).map(norm);
 const ok=!words.length||top.some(s=>words.some(w=>s.includes(w)));
 if(!ok){bad++;console.log(n,'|',q,'|',(res.plan?.strategy||''),'|',t.slice(0,4).map(s=>s.slice(0,40)).join(' / '));}
}
console.log('flagged',bad,'of',only.length);process.exit(0);
