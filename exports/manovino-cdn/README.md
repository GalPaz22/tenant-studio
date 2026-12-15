# מנו וינו — קונסיירז׳ ליד תוצאות החיפוש (CDN)

קובץ אחד, `dist/semantix-manovino.js`, שנטען בכל דף. הוא פועל רק בדף התוצאות של האתר (`/AISearch/?q=…`) ולא נוגע בחיפוש
של האתר ולא בסקריפט המעקב הקיים (`manoVino.js` ב-worker).

## מתי הוא נפתח

הדף שואל את השרת `POST /concierge/decide` עם מילות החיפוש והבקבוקים שעל המסך (`item-id`). השרת קורא אותם מהקטלוג
ומחליט (`tenants/manovino/concierge.mjs` ב-dashboard-server):

| רגע | מתי | דוגמה |
| --- | --- | --- |
| `out_of_stock` | החיפוש נוקב בשם בקבוק שאזל | "קולומביה קרסט שרדונה" |
| `not_carried` | שם של יין / יקב / מותג שאין בקטלוג בכלל | "אופוס וואן" |
| `not_shown` | הבקבוק קיים במלאי אבל החיפוש של האתר לא הציג אותו | |
| `consultative` | בקשת ייעוץ: אוכל, אירוע, מתנה, תקציב, השוואה | "יין אדום לסטייק עד 120" |
| `no_results` | חיפוש כללי שלא החזיר אף בקבוק במלאי | |
| `idle` | 12 שניות בדף התוצאות בלי לפתוח בקבוק או להוסיף לסל | "יין לבן" |

הסיווג (שם / ייעוץ / עיון) הוא קריאה אחת ל-`gemini-3.5-flash-lite` (כ-1 ש׳, נשמר בזיכרון). השיחה עצמה היא
`/concierge/chat` על `gemini-3.5-flash-lite` במאמץ low, עם הנחיות סומלייה של מנו וינו. מוצרים תחת `/shop/inactive/`
לא נחשבים זמינים. הספירה של 12 השניות עוצרת כשהטאב ברקע או כששער הגיל / הפופאפ של Flashy / מגירה של האתר מכסים את הדף,
והפאנל עצמו מחכה שהם ייסגרו. מי שסגר את הפאנל לא מופרע שוב באותו טאב; רגע מאוחר יותר מחכה מאחורי כפתור "הסומלייה".

קליק על בקבוק בפאנל נשלח ל-`/product-click` עם `search_source: "concierge"`, מילות החיפוש ומזהה השיחה.

## עיצוב

הפאנל בשפה של האתר: לוגו MANO VINO, דיו שחור על לבן, הבורדו של הכפתורים (`#910347`), הקרם של שער הגיל (`#f1e8d4`),
פינות ישרות והגופנים Narkis Block של האתר. מגירה מימין במחשב, גיליון מלמטה בנייד.

ממסך ברוחב 1100px ומעלה הפאנל לא מכסה את התוצאות אלא דוחף את הדף הצידה (`html.sx-mv-push`): ל-body מתווסף שוליים ימני
ברוחב הפאנל, והשכבות הקבועות של האתר (הכותרת, באנר העוגיות, כפתור UP, שכבת הסל והחלונות הקופצים) זזות איתו. האתר מצויר
בתוך body ב-zoom של 0.8 וגם הפאנל, ולכן 440px ב-CSS הם בדיוק רוחב הפאנל על המסך. מתחת ל-1100px ובנייד הוא נשאר מעל הדף.

## קבצים

- `concierge.js`, `concierge.css` — המקור.
- `build-bundle.mjs` — `node exports/manovino-cdn/build-bundle.mjs` בונה את `dist/semantix-manovino.js`
  (`MANOVINO_IDLE_MS` משנה את זמן ההמתנה; `data-idle-ms` על התגית גובר עליו).
- `harness.mjs` — הדמו: האתר האמיתי דרך `localhost:4396` עם הקובץ, ו-decide/chat האמיתיים מתוך worktree של
  dashboard-server (`CONCIERGE_SERVER`) מול הקטלוג. קריאה בלבד: שיחות נשמרות בזיכרון, קליקים רק בלוג, וסקריפטי המעקב של
  האתר (GA, Flashy, הטרקר של Semantix) מוסרים מהדפים. שער הגיל של האתר מופיע גם בדמו.

## התקנה

1. השרת: הענף `feat/manovino-concierge` ב-dashboard-server (worktree ב-`~/Desktop/dashboard-server-manovino-concierge`).
2. המתג: `conciergeRollout` במסמך המשתמש של `manoVino` — `{visitors:["vis_…"]}` לבדיקה, `{enabled:true}` לכולם.
   בלי המתג השרת עונה `open:false` ולא מופיע כלום.
3. התגית, אחרי סקריפט המעקב:
   `<script async src="https://<cdn>/manovino/semantix.js"></script>`

## צילום בקבוק (פיילוט)

כפתור מצלמה ליד אייקון החיפוש בכותרת. הלקוח מצלם בקבוק (מצלמת הטלפון, או קובץ במחשב), והתמונה מוקטנת בדפדפן ונשלחת
ל-`POST /manovino/bottle-scan` (`tenants/manovino/bottle-scan.mjs` ב-dashboard-server). כשיש התאמה אחת ברורה נפתח
דף הבקבוק. כשיש ספק מוצגים עד שלושה בקבוקים לבחירה. כשאין התאמה מוצעים צילום נוסף וחיפוש לפי מה שכתוב על התווית.

- מי רואה: רק דפדפן עם `?semantix_scan=1` (נשמר ב-localStorage, ‏`?semantix_scan=0` מבטל), או מזהה מבקר ב-`MANOVINO_SCAN_VISITORS` בבנייה.
- `bottle-scan.js`, `bottle-scan.css` → `node build-scan.mjs` → `dist/semantix-manovino-scan.js`.
- הדגמה מקומית: `node scan-harness.mjs` → http://localhost:4411/?semantix_scan=1 (האתר החי דרך פרוקסי, הנתיב האמיתי מול הקטלוג, הלוג נשאר בזיכרון: `/__scan/log`).
- אינדקס התמונות: `node tenants/manovino/bottle-index.mjs` ב-dashboard-server (מוצרים במלאי, וקטור ועותק 768px ב-`manoVino.bottle_images`). מוצר חדש לא יזוהה עד ההרצה הבאה.
