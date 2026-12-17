// Builds the one file Mano Vino's page loads for the sale popup: dist/semantix-manovino-foryou.js = foryou.css + foryou.js.
//   node exports/manovino-foryou/build-bundle.mjs
// Independent of the concierge bundle and of the store's tracking script; one extra tag in the theme or GTM:
//   <script async src="https://<cdn>/manovino/foryou.js"></script>
// data-key / data-api / data-delay on the tag win over the defaults below.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const KEY=process.env.MANOVINO_SITE_KEY||'semantix_688736e523c0352ad78525fe_1753691812345';
const API=process.env.PROMO_API||'https://promotion-engine-nnsk.onrender.com';
const CHAT=process.env.MANOVINO_CHAT_API||'https://api.semantix-ai.com';
const DELAY=Number(process.env.MANOVINO_FORYOU_DELAY)||3500;
const HERE=new URL('./',import.meta.url);
const inline=v=>JSON.stringify(v).replace(/</g,'\\u003c');
const js=(await readFile(new URL('foryou.js',HERE),'utf8')).split('\n').filter(l=>!l.startsWith('//')).join('\n').trim();
if(!js.startsWith('function semantixManoVinoForYou(S){'))throw Error('foryou script not found');
const css=(await readFile(new URL('foryou.css',HERE),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*\n\s*/g,'').trim();
const version=createHash('sha256').update(js).update(css).update(KEY).update(API).update(CHAT).update(String(DELAY)).digest('hex').slice(0,12);
const out=`/*! Semantix sale popup · manovino.co.il · ${version} · built ${new Date().toISOString()} */
(function(){
if(window.__semantix_mv_foryou)return;window.__semantix_mv_foryou=true;
var me=document.currentScript;
var S={apiBase:((me&&me.getAttribute('data-api'))||${inline(API)}).replace(/\\/+$/,''),apiKey:(me&&me.getAttribute('data-key'))||${inline(KEY)},delay:me&&me.getAttribute('data-delay')?Number(me.getAttribute('data-delay')):${DELAY},chatBase:((me&&me.getAttribute('data-chat'))||${inline(CHAT)}).replace(/\\/+$/,''),anyPage:!!(me&&me.getAttribute('data-any-page')),version:${inline(version)}};
try{var th=document.createElement('style');th.id='semantix-manovino-foryou';th.textContent=${inline(css)};document.head.appendChild(th);}catch(e){}
${js}
try{semantixManoVinoForYou(S);}catch(e){}
})();
`;
await mkdir(new URL('dist/',HERE),{recursive:true});
await writeFile(new URL('dist/semantix-manovino-foryou.js',HERE),out);
console.log('dist/semantix-manovino-foryou.js',(out.length/1024).toFixed(1)+' KB','version',version);
