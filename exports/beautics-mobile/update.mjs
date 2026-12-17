import fs from 'node:fs/promises';
import {createStore} from '../../store.mjs';
import {pluginHead,updatePlugin,releasePlugin} from '../../core/plugin-workspace.mjs';
const store=createStore(new URL('../../data/',import.meta.url).pathname),p=await store.read('b553bbf7-58f9-4412-b0d9-9a11fad0697b'),head=pluginHead(p);
const file=head.files.find(f=>f.path.endsWith('/semantix-beautics.css'));
const css=`
/* Mobile concierge: comfortable touch controls and readable recommendations. */
@media (max-width: 700px) {
 .semantix-cx-view { border-radius: 20px; padding: 18px 14px 12px; background: linear-gradient(180deg, #fff7fa 0, #fff 180px); }
 .semantix-cx-head { gap: 10px; border-bottom-color: var(--sbt-line); }
 .semantix-cx-head > div { min-width: 0; }
 .semantix-cx-head h2 { font-size: 22px; line-height: 1.35; }
 .semantix-cx-results-btn { min-height: 44px; padding-inline: 12px; border: 1px solid var(--sbt-line); border-radius: 22px; background: #fff; }
 .semantix-cx-thread { min-height: 160px; max-height: min(54dvh, 480px); padding-block: 16px; gap: 12px; }
 .semantix-cx-message { box-sizing: border-box; overflow-wrap: anywhere; font-size: 15px; line-height: 1.7; }
 .semantix-cx-catalog-mode .semantix-cx-agent { font-size: 15px; line-height: 1.7; }
 .semantix-cx-catalog-results { gap: 12px 10px !important; }
 .semantix-cx-catalog-results .product-item { padding: 8px; border-radius: 14px; }
 .semantix-cx-catalog-results .product-detail > .button { min-height: 44px; white-space: normal; }
 .semantix-cx-compose { box-sizing: border-box; flex-shrink: 0; gap: 10px; padding: 12px 10px max(12px, env(safe-area-inset-bottom)); border: 1px solid var(--sbt-line); border-radius: 16px; background: #fff; box-shadow: 0 4px 20px #11111108; }
 .semantix-cx-compose input { font-size: 16px !important; min-height: 44px; box-sizing: border-box; }
 .semantix-cx-compose:focus-within { outline: 2px solid #cf6f8b; outline-offset: 2px; }
}
@media (max-width: 350px) {
 .semantix-cx-view { padding-inline: 10px; }
 .semantix-cx-catalog-results { grid-template-columns: minmax(0, 1fr) !important; }
}
`;
updatePlugin(p,{expectedRevision:head.number,edits:[{path:file.path,expectedHash:file.hash,content:file.content+css}],note:'Mobile concierge: readable chat, touch controls, compact cards and safe-area composer'});
const result=releasePlugin(p,{expectedRevision:pluginHead(p).number,note:'Mobile layout update; local browser QA, not deployed'});
await store.save(p);
await fs.writeFile(new URL('./semantix-beautics-mobile.zip',import.meta.url),result.zip);
await fs.writeFile(new URL('./after.css',import.meta.url),file.content+css);
const cards=Array.from({length:6},(_,i)=>`<div class="product-col"><div class="product-item"><div class="product-img"><div class="normal-image"><img alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='120'%3E%3Crect x='32' y='30' width='36' height='70' rx='9' fill='%23e8b5c5'/%3E%3Crect x='40' y='10' width='20' height='25' rx='4' fill='%23222'/%3E%3C/svg%3E"></div></div><div class="product-detail"><h3 class="product-title">ג׳ל לק מקצועי בגוון ורוד עדין לציפורניים ${i+1}</h3><div class="price">₪59.00</div><button class="button">הוספה לסל</button></div></div></div>`).join('');
const html=`<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Beautics mobile layout QA</title><link rel="stylesheet" href="after.css"><style>body{margin:0;padding:12px;font-family:Arial;background:#faf8f9}*{box-sizing:border-box}button,input{font:inherit}:root{--sbt-black:#171717;--sbt-line:#eadfe3;--sbt-grey:#777;--sbt-pink:#efbccd;--sbt-pink-soft:#fff0f5}.button{width:100%;border:0;border-radius:8px;background:#fff0f5}.product-img{text-align:center}</style><main class="semantix-sr-root semantix-cx-active semantix-cx-catalog-mode"><section class="semantix-cx-view"><header class="semantix-cx-head"><div><span class="semantix-cx-kicker">BEAUTICS CONCIERGE</span><h2>בואי נמצא את מה שבאמת מתאים לך</h2></div><button class="semantix-cx-results-btn">לכל התוצאות ←</button></header><div class="semantix-cx-thread" aria-live="polite"><div class="semantix-cx-message semantix-cx-user">אני מחפשת ג׳ל לק ורוד עדין</div><div class="semantix-cx-message semantix-cx-agent">בשמחה, בחרתי עבורך כמה גוונים עדינים. ${'אפשר לדייק את הבחירה לפי הגוון והגימור שאת אוהבת. '.repeat(5)} ${'longword'.repeat(20)}</div><div class="semantix-cx-catalog-block"><div class="semantix-cx-catalog-toolbar"><strong>הבחירות שלך</strong><span>6 מוצרים שמתאימים לבקשה</span></div><div class="semantix-cx-catalog-results">${cards}</div></div></div><form class="semantix-cx-compose" onsubmit="event.preventDefault()"><input aria-label="כתבי לי מה את מחפשת" placeholder="אפשר לדייק אותי כאן…" style="direction:rtl"><button aria-label="שליחה">←</button></form></section></main></html>`;
await fs.writeFile(new URL('./index.html',import.meta.url),html);
console.log(JSON.stringify({revision:pluginHead(p).number,validation:result.release.validation.ok}));
