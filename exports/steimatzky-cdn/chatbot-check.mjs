// Does Steimatzky's chatbot (Async widget) take over the search box? Read only, static checks.
//   node exports/steimatzky-cdn/chatbot-check.mjs
// Static: the widget tag is on the home page, nothing carries data-async-search, and widget.js / app.js did not change
// (a changed hash = they shipped a new version, look at it). The runtime selector (window.AsyncChat.searchSelector, from
// their server config) is not visible here: the daily task reads it in the browser pane.
import fs from 'node:fs';import crypto from 'node:crypto';
const UA='Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36',get=async u=>(await fetch(u,{headers:{'user-agent':UA}})).text();
const hash=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,12);
const home=await get('https://www.steimatzky.co.il/'),[widget,app]=await Promise.all([get('https://cdn.async.co.il/widget.js'),get('https://cdn.async.co.il/app.js')]);
const now={at:new Date().toISOString(),widgetTag:/cdn\.async\.co\.il\/widget\.js/.test(home),taggedSearchElements:(home.match(/data-async-search/g)||[]).length,widgetHash:hash(widget),appHash:hash(app),appBytes:app.length};
const file=new URL('../../reports/steimatzky/chatbot.jsonl',import.meta.url).pathname;
fs.mkdirSync(new URL('../../reports/steimatzky/',import.meta.url).pathname,{recursive:true});
const prev=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').trim().split('\n').pop()):null;
fs.appendFileSync(file,JSON.stringify(now)+'\n');
const alerts=[];
if(!now.widgetTag)alerts.push('widget tag no longer on the home page');
if(now.taggedSearchElements)alerts.push(`${now.taggedSearchElements} elements carry data-async-search: the chatbot can take over search`);
if(prev&&prev.widgetHash!==now.widgetHash)alerts.push('widget.js changed since last check');
if(prev&&prev.appHash!==now.appHash)alerts.push('app.js changed since last check (new chatbot version)');
console.log(JSON.stringify(now));console.log(alerts.length?'ALERT: '+alerts.join('; '):'ok: no search takeover signs, widget unchanged'+(prev?'':' (first run, baseline saved)'));
