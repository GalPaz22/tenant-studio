// Kfar HaShaashuim: a demo page of only the searches the store's own search gets wrong.
// The store side is what www.kfar.co.il/search returned on 07.12.2026 (read in the browser, saved in
// reports/kfar-demo/store-search-2026-12-07.json); the Semantix side runs the demo project's search now.
// Writes public/kfar-showcase.html (served by the studio at /kfar-showcase.html). Makes no store requests.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createStore} from '../store.mjs';
import {createDraftRuntime} from '../runtime.mjs';

const id='bb437671-a0bd-4a2d-ba1e-13206f4ab746',demo=`http://${id}.demo.localhost:4320`;
const photos='https://d3m9l0v76dty0.cloudfront.net/system/photos/';
const storeRows=JSON.parse(readFileSync(resolve('reports/kfar-demo/store-search-2026-12-07.json'),'utf8'));
const why={
 'לגו':'701 תוצאות, ואף אחת מהראשונות אינה לגו',
 'ליגו':'שגיאת כתיב: האתר לא מבין שהכוונה ללגו',
 'פלימוביל':'כתיב בלי י׳: אפס תוצאות',
 'פאו פטרול':'שם הסדרה: אפס תוצאות (המוצרים רשומים כ"מפרץ ההרפתקאות")',
 'הוט ווילס':'מברשות שיניים במקום מכוניות',
 'רכב על שלט':'רכבת מגנטית, קורקינטים וכיסא בטיחות',
 'אקדח מים':'ערכת צביעה ופליימוביל לפני אקדחי המים',
 'אקדח חצים':'אקדח גנגסטר וערכת צביעה',
 'עגלה':'אביזרים לעגלה במקום עגלות',
 'סלקל':'חיתולי טטרה במקום סלקל',
 'כיסא אוכל':'בית בובות במקום הראשון',
 'בקבוק':'תיקי בית ספר (בגלל "תא בקבוק")',
 'קסדה':'אופניים ודמויות לפני הקסדות',
 'מטבח לילדים':'קרוואן ובית בובות לפני המטבחים',
 'שעון חכם לילדים':'משחק מילים ומטבח עץ לפני השעונים',
 'מתנה ליום הולדת':'בגדי גוף לתינוק',
 'מתנה לילד בן 5':'ערכות יהלומים: האתר לא מבין כוונה',
 'מתחת ל-50 שקל':'האתר לא מבין מחיר: 6 תוצאות אקראיות',
 'בריכה':'משקפת שחייה ומגבת',
 'משחק לכל המשפחה':'שולחן כדורגל ורובי מים',
 'משחק קופסא':'בובת אופנה במקום הראשון',
 'צעצועי אמבטיה':'בית בובות במקום הראשון',
 'בלונים':'בית בובות וספר ילדים',
};

const store=createStore(resolve('data'));const p=await store.read(id);
const rt=createDraftRuntime(p,p.revisions.at(-1),{});
const rows=[];
for(const [q,count,cards] of storeRows){
 const r=await rt.search({query:q,limit:4});
 rows.push({q,store:{count,cards:cards.map(([title,img])=>({title,image:img?photos+img:''}))},ours:{count:r.total??r.matches.length,cards:r.matches.slice(0,4).map(m=>({title:m.title,image:m.image,price:m.price,old:m.regularPrice>m.price?m.regularPrice:null}))}});
}

const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const enc=encodeURIComponent;
const card=(c,ours)=>`<li><div class="img">${c.image?`<img src="${esc(c.image)}" alt="" loading="lazy">`:''}</div><span class="t">${esc(c.title)}</span>${ours&&Number.isFinite(c.price)?`<span class="p">${c.price} ₪${c.old?` <s>${c.old} ₪</s>`:''}</span>`:''}</li>`;
const side=(label,data,ours)=>`<div class="side ${ours?'ours':'theirs'}"><div class="head"><b>${label}</b><span>${data.count} תוצאות</span></div>${data.cards.length?`<ol>${data.cards.map(c=>card(c,ours)).join('')}</ol>`:'<p class="none">לא נמצאו תוצאות</p>'}</div>`;
const html=`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>כפר השעשועים · חיפושים שהאתר מפספס</title>
<style>
:root{--ink:#1d2433;--mute:#6b7385;--line:#e6e8ee;--bad:#c2410c;--bad-bg:#fff4ed;--good:#047857;--good-bg:#ecfdf5;--accent:#2b4acb}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:var(--ink);background:#f6f7fb;line-height:1.45}
header{background:#fff;border-bottom:1px solid var(--line);padding:28px 24px 18px}
.wrap{max-width:1180px;margin:0 auto}
h1{margin:0 0 6px;font-size:26px}header p{margin:0;color:var(--mute)}
nav{display:flex;flex-wrap:wrap;gap:6px;margin-top:16px}
nav a{font-size:13px;padding:4px 10px;border-radius:999px;background:#eef1fb;color:var(--accent);text-decoration:none}
nav a:hover{background:#dfe5fa}
main{padding:20px 24px 60px}
section{background:#fff;border:1px solid var(--line);border-radius:14px;margin:0 0 18px;padding:16px 18px;scroll-margin-top:12px}
.top{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.q{font-size:20px;font-weight:700}.why{color:var(--bad);font-size:14px}
.actions{margin-inline-start:auto;display:flex;gap:8px}
.actions a{font-size:13px;padding:6px 12px;border-radius:8px;text-decoration:none;border:1px solid var(--line);color:var(--ink);background:#fff}
.actions a.go{background:var(--accent);border-color:var(--accent);color:#fff}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.side{border-radius:10px;padding:10px 12px}.theirs{background:var(--bad-bg)}.ours{background:var(--good-bg)}
.head{display:flex;justify-content:space-between;font-size:14px;margin-bottom:8px}.theirs .head b{color:var(--bad)}.ours .head b{color:var(--good)}.head span{color:var(--mute)}
ol{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
li{background:#fff;border-radius:8px;padding:6px;display:flex;flex-direction:column;gap:4px;font-size:12px}
.img{aspect-ratio:1;display:flex;align-items:center;justify-content:center;overflow:hidden}.img img{max-width:100%;max-height:100%;object-fit:contain}
.t{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.p{font-weight:700}.p s{color:var(--mute);font-weight:400}
.none{margin:18px 0;text-align:center;color:var(--bad);font-weight:700}
footer{color:var(--mute);font-size:12px;text-align:center;padding:0 24px 30px}
@media (max-width:820px){.cols{grid-template-columns:1fr}ol{grid-template-columns:repeat(2,1fr)}}
</style></head><body>
<header><div class="wrap"><h1>כפר השעשועים · ${rows.length} חיפושים שהאתר מפספס היום</h1>
<p>משמאל: מה שהחיפוש באתר מחזיר היום. מימין: אותו חיפוש עם Semantix. "פתחו בדמו" מציג את התוצאות בתוך עמוד החיפוש של האתר עצמו.</p>
<nav>${rows.map((r,i)=>`<a href="#q${i}">${esc(r.q)}</a>`).join('')}</nav></div></header>
<main class="wrap">${rows.map((r,i)=>`<section id="q${i}"><div class="top"><span class="q">״${esc(r.q)}״</span><span class="why">${esc(why[r.q]||'')}</span><span class="actions"><a href="https://www.kfar.co.il/search?q=${enc(r.q)}" target="_blank" rel="noopener">באתר היום ↗</a><a class="go" href="${demo}/search?q=${enc(r.q)}&amp;__semantix_mode=native" target="_blank" rel="noopener">פתחו בדמו</a></span></div>
<div class="cols">${side('Semantix',r.ours,true)}${side('החיפוש באתר היום',r.store,false)}</div></section>`).join('\n')}</main>
<footer>תוצאות האתר נבדקו ב-07.12.2026 ב-www.kfar.co.il. הדמו רץ על מדגם של ${p.productCards?.length||rt.products.length} מוצרים אמיתיים מהאתר, לכן מספרי התוצאות בצד Semantix נמוכים מהקטלוג המלא.</footer>
</body></html>`;
writeFileSync(resolve('public/kfar-showcase.html'),html);
console.log(JSON.stringify({queries:rows.length,file:'public/kfar-showcase.html'}));
