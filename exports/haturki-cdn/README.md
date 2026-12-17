# הטורקי (haturki.com) — השתלטות על החיפוש דרך ה-CDN

האתר הוא **Next.js על Youleap** (לא קונימבו): דף התוצאות הוא `/search-results?q=`, והכרטיסים הם `<article>` בגריד.
אותו מבנה כמו `exports/rikushet-cdn`: קובץ אחד עם התצורה והמנוע.

## קבצים
- `scan-catalog.mjs` — סורק את האתר (sitemap → כל דפי המוצר → JSON-LD + breadcrumb) ל-`catalog.json`. הרצה 16.11: 3,746 מוצרים, 3,080 במלאי. נטען לפרויקט `haturki` בסטודיו (גיבוי ב-`data/backups/*pre-rescan-2026-11-16*`).
- `siteConfig.json`, `card.html`, `prepaint.js`, `theme.css` — נבנים ל-`dist/semantix-haturki.js` ול-`upload/haturki/semantix.js` עם `node exports/haturki-cdn/build-bundle.mjs`. מפתח האתר נקרא מהמשתמש `haturki` (dbName, platform woocommerce), לא מודפס.
- `harness.mjs` — האתר החי דרך פרוקסי ב-`http://localhost:4397` (launch: `haturki-harness`), התוצאות מהפרויקט בסטודיו. הגוף של העמודים לא משוכתב (Next שולח שורות flight עם אורך). `?semantix_vid=vis-test-haturki` נועץ; `?__split=0` קבוצת האתר.

## מה עובד ומה לא
- **עובד (נבדק ב-harness):** `/search-results?q=` → כרטיסים של Semantix בסגנון האתר, 7 תוצאות ל"ואן גוך", 24 ל"וויסקי סינגל מאלט".
- **הכרטיס:** בלי מועדפים, תצוגה מהירה והוספה לסל (שייכים ל-React של האתר); לחיצה מובילה לדף המוצר.
- **הקלדה (autocomplete):** כבויה (`features.autocomplete:false`); הפאנל של האתר נשאר. לא נבדק ניווט SPA מהתיבה (חלון גיל 18 חוסם את הבדיקה).
- **דף תודה:** הנתיבים ב-`orderTracking` ניחוש, לא נראו בהזמנה אמיתית.

## לפני עלייה לאוויר
1. מסד `haturki` בפרודקשן עדיין מהקטלוג הישן (מזהי WooCommerce): לסנכרן את הקטלוג החדש ולפרסם מודול (`exportToDashboard`).
2. פרויקט Cloudflare Pages `haturki-semantix`: `npx wrangler pages deploy exports/haturki-cdn/upload --project-name haturki-semantix --commit-dirty=true`.
3. התגית מ-`install-snippet.html` ב-head. ברירת המחדל: 100% חיפוש של האתר, Semantix רק למבקר הנעוץ.
