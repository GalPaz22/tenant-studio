# כרמלה — השתלטות על החיפוש דרך ה-CDN

האתר של כרמלה מצייר את תוצאות החיפוש מתוך store של Vuex ולא מ-HTML של השרת, ולכן אין כאן תבנית כרטיס:
המנוע מחליף את **רשימת המוצרים ב-store**, והאתר מצייר אותם בכרטיסים שלו (כמות, יח׳/ק״ג, מועדפים, פופאפ מוצר וסל — כולם שלו).

## מה קורה אצל הגולש

- **הקלדה** בתיבת החיפוש (בכל עמוד) → הרשימה המקורית של האתר מתחת לשדה (vue-simple-suggest), כמו שהיא: תמונה, שם,
  "+" לסל ופופאפ מוצר בלחיצה. האתר שואל `POST /ajax.php?search=<אותיות>` ומציג את 10 הראשונים; בקבוצת Semantix
  הבקשה הזו נענית מ-`GET /autocomplete?limit=16`, כל מוצר כאובייקט של האתר (`cache/products/<id>.json`, ואם אין —
  `ajax.php?getProductById`), בלי מוצרים שאזלו (`visibility: "hidden"`). השאלה ל-Semantix יוצאת כבר 200ms אחרי
  ההקלדה, בזמן שהאתר מחכה שנייה. תשובה ריקה, שגיאה או איחור (3 שניות) — הבקשה של האתר יוצאת כרגיל. קבוצת הביקורת
  לא נוגעים בה. הקוד: `native-suggest.js` (`siteConfig.nativeSuggest`); ההקלדה של המנוע עצמו כבויה
  (`features.autocomplete: false`). אין עדיין מעקב קליקים על השורות ברשימה.
  בדף התוצאות האתר מסתיר את הרשימה (`body.search-results … .suggestions`) וההקלדה מעדכנת את הגריד: הכתובת עוברת
  למילים שהוקלדו דרך ה-router של האתר (`?s=<מה שהוקלד>`), והמנוע מציג את תוצאות החיפוש המלא שלהן.
- **אנטר / כפתור החיפוש / "לכל התוצאות"** → `/?s=<מונח>` דרך ה-router של האתר, בלי טעינת דף.
- **דף התוצאות** → `POST /search`, ולכל מוצר שחזר נקרא אובייקט המוצר של האתר
  (`POST /ajax.php?getProductById=&id=<id>`), והרשימה נכנסת ל-store ב-`setSearchResultProducts`.
  אם Semantix לא עונה או לא מחזיר מוצרים שקיימים באתר — נשארות התוצאות המקוריות.
- **זמינות** → באתר של כרמלה "אזל מהמלאי" הוא `visibility: "hidden"` באובייקט המוצר (נראות קטלוג ב-WooCommerce),
  לא סטטוס המלאי — שנשאר `instock`. המנוע קורא את האובייקט החי של כל מוצר ומשמיט את מי שמסומן כך
  (`replace.store.unavailable` + `outOfStock: "hide"`), וגם את מי ש-`instock` שלו false; עמוד ראשון שהתרוקן
  מתמלא מהעמודים הבאים. זה לא תלוי בנכונות הנתונים באינדקס החיפוש.
- **גלילה** → כשהגולש מתקרב לסוף הרשימה (700px מהכרטיס האחרון) נטען העמוד הבא מ-Semantix
  (`GET /search/load-more`) ומתווסף לרשימה, עם "טוען עוד…" מתחת לגריד. עד 240 מוצרים (`replace.maxItems`);
  `replace.loadMore: false` מכבה. רשימת ההצעות בזמן הקלדה לא נטענת הלאה — רק תוצאות החיפוש המלא.
- **מעקב**: קליק על כרטיס → `/product-click`; הגדלת כמות בסל (mutation `updateCart`) → `/search-to-cart`.
  המעקב פועל גם בקבוצת הביקורת של חלוקת A/B (shadow mode).

## קבצים

- `siteConfig.json` — התצורה של כרמלה. נבנית לתוך קובץ אחד יחד עם המנוע: `node exports/carmella-cdn/build-bundle.mjs`
  → `dist/semantix-carmella.js` ו-`upload/carmella/semantix.js` (מה שעולה ל-Cloudflare). ה-siteConfig הישן במשתמש
  בפרודקשן לא נקרא; מהשרת נלקחים רק `abTests` (החלוקה מהסטודיו) ו-`features.disabled`.
- `install-snippet.html` — התגית האחת שמוסיפים ל-`<head>` של האתר (header.php, תוסף סקריפטים או GTM).
  `install-snippet.engine-loader.html` — הדרך הקודמת (loader + מנוע משותף), לא בשימוש.
- `harness.mjs` — סביבת בדיקה מקומית: האתר החי דרך פרוקסי ב-`http://localhost:4390`, החיפוש מהפרויקט בסטודיו.
  launch `carmella-harness` = המנוע מ-`~/Desktop/semantix-cdn`; launch `carmella-bundle` = הקובץ הבנוי מ-`dist`.
  `?__split=<0-100>` קובע את האחוז ל-Semantix ב-/site-config של ה-harness; `?semantix_vid=vis-test-carmella` נועץ.

## עלייה לאוויר

החלוקה הבנויה בקובץ: 100% חיפוש של האתר (עם מדידה ברקע), Semantix רק למבקר הנעוץ. כך שהתקנת התגית לבדה לא משנה
כלום לגולשים.

1. פרויקט Cloudflare Pages בשם `carmella-semantix`, והעלאה:
   `npx wrangler pages deploy exports/carmella-cdn/upload --project-name carmella-semantix --commit-dirty=true`
2. התגית מ-`install-snippet.html` ב-`<head>` של האתר.
3. בדיקה באתר האמיתי עם `?semantix_vid=vis-test-carmella`: הקלדה, אנטר, גלילה, הוספה לסל.
4. חלוקה מהסטודיו (rollout) — כותבת `credentials.siteConfig.abTests` במשתמש של כרמלה (dbName carmella, platform
   woocommerce; יש עוד שני משתמשי התחברות עם אותו dbName).
5. דף התודה מוגדר כ-`/order-received` של WooCommerce; הקופה של כרמלה מותאמת, ולא נבדק בהזמנה אמיתית.

נבדק ב-14.11 על ה-harness עם bundle `0e5e65ee7a29`: חיפוש מלא (תוצאות Semantix בסדר שלו, מוסתרים הושמטו), הקלדה
(12 כרטיסים בגריד, `/?s=` בכתובת), קבוצת ביקורת (תוצאות האתר + `/fast-search` ברקע), מבקר נעוץ ב-split 0.
פרודקשן עונה `carmella@18`, מזהים של WooCommerce, `/site-config` בלי abTests.
