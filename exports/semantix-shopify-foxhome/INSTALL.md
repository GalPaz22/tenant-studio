# Semantix Search — www.foxhome.co.il

הרחבת Theme App Extension שמחליפה את החיפוש של החנות: הצעות החיפוש (אוטוקומפליט) ודף תוצאות החיפוש.

## מה יש בחבילה
- `extensions/semantix-search/blocks/semantix-search.liquid` — App embed שנטען ב־<head>, עם התצורה של החנות (סלקטורים, תבנית הכרטיס המקורי, הוספה לסל, מעקב).
- `extensions/semantix-search/assets/semantix-engine.js` — מנוע Semantix. Shopify מארחת אותו; אין תלות ב־CDN.
- `extensions/semantix-search/shopify.extension.toml`

## התקנה
1. העתיקו את התיקייה `extensions/semantix-search` אל פרויקט אפליקציית Shopify (לצד ההרחבות הקיימות).
2. `shopify app deploy` — בהרצה הראשונה ה־CLI יוצר מזהה להרחבה ושומר אותו ב־shopify.extension.toml.
3. התקינו את האפליקציה בחנות www.foxhome.co.il.
4. בעורך התבנית: App embeds ← הפעילו את **Semantix Search** והדביקו את מפתח האתר בשדה Site key ← Save.
5. אם פועל App embed אחר של Semantix (No-Result Saver) — כבו אותו. רק אחד מהם צריך לפעול.

## מה משתנה באתר
- אוטוקומפליט: הרכיב המקורי מוסתר (div.predictive-search__content-wrapper) והמאזינים שלו לשדה החיפוש לא מופעלים. ההצעות של Semantix נפתחות בתוך #search-drawer div.drawer__content, מתחת לשדה.
- דף החיפוש (^/search): כל מה שבתוך #main (בין ההאדר לפוטר) מוחלף בכותרת ובתוצאות של Semantix, בכרטיסי המוצר המקוריים של התבנית. עובד גם כשלחיפוש המקורי אין תוצאות.
- אם שרת החיפוש לא עונה, הדף המקורי של החנות מוצג כרגיל.

## תנאי מוקדם
שרת החיפוש https://api.semantix-ai.com צריך לענות למפתח האתר של החנות: POST /search, GET /autocomplete, GET /search/load-more, ו־CORS עבור https://www.foxhome.co.il.

## עדכון והסרה
תצורה או מנוע חדשים: ייצוא מחדש מהסטודיו, החלפת הקבצים ו־`shopify app deploy`. להסרה: כבו את ה־App embed.
