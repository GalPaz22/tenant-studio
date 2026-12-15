// Builds dist/semantix-manovino-scan.js = bottle-scan.css + bottle-scan.js, the bottle-scan pilot for manovino.co.il.
//   node exports/manovino-cdn/build-scan.mjs
// Loaded by the store's worker script (manoVino.js) on every page; draws nothing outside the pilot (?semantix_scan=1,
// or a visitor id in MANOVINO_SCAN_VISITORS, comma separated). The search key is the one the concierge uses.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const SEARCH_KEY=process.env.MANOVINO_SITE_KEY||'semantix_688736e523c0352ad78525fe_1753691812345';
const VISITORS=(process.env.MANOVINO_SCAN_VISITORS||'').split(',').map(s=>s.trim()).filter(Boolean);
const HERE=new URL('./',import.meta.url);
const inline=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(new RegExp('\\u2028','g'),'\\u2028').replace(new RegExp('\\u2029','g'),'\\u2029');
const js=(await readFile(new URL('bottle-scan.js',HERE),'utf8')).split('\n').filter(l=>!l.startsWith('//')).join('\n').trim();
if(!js.startsWith('function semantixManoVinoScan(S){'))throw Error('scan script not found in bottle-scan.js');
const css=(await readFile(new URL('bottle-scan.css',HERE),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*\n\s*/g,'').trim();
const version=createHash('sha256').update(js).update(css).update(SEARCH_KEY).update(VISITORS.join(',')).digest('hex').slice(0,12);
const out=`/*! Semantix bottle scan · manovino.co.il · ${version} · built ${new Date().toISOString()} */
(function(){
if(window.__semantix_mv_scan)return;window.__semantix_mv_scan=true;
var me=document.currentScript;
var S={apiBase:((me&&me.getAttribute('data-api'))||'https://api.semantix-ai.com').replace(/\\/+$/,''),apiKey:(me&&me.getAttribute('data-key'))||${inline(SEARCH_KEY)},visitors:${inline(VISITORS)},version:${inline(version)}};
try{var th=document.createElement('style');th.id='semantix-manovino-scan';th.textContent=${inline(css)};document.head.appendChild(th);}catch(e){}
${js}
try{semantixManoVinoScan(S);}catch(e){}
})();
`;
await mkdir(new URL('dist/',HERE),{recursive:true});
await writeFile(new URL('dist/semantix-manovino-scan.js',HERE),out);
console.log('dist/semantix-manovino-scan.js',(out.length/1024).toFixed(1)+' KB','version',version);
