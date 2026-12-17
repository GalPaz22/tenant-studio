import {readFileSync,writeFileSync} from 'node:fs';
const p=JSON.parse(readFileSync('data/eeaf130e-06b6-4600-93de-d288ecf6848d.json','utf8'));
let c=p.revisions.at(-1).profile.hooks.rerank.code;
const marker='  // 2. טיפול ב-hrm';
const add=`  // 1b. מוצר שאזל ואין לו מחיר (ציוד ימי שנשאר בחנות כרשומה ריקה) אינו תוצאה; מוצג רק כשהשאילתה היא שמו
  const compact = s => String(s || '').toLowerCase().replace(/[^a-z0-9\\u0590-\\u05ff]+/g, '');
  const cq = compact(q);
  const sellable = filtered.filter(m => {
    const dead = (m.specifications && m.specifications.stock_status) === 'outofstock' && !(Number(m.price) > 0);
    return !dead || (cq.length > 3 && compact(m.title).includes(cq));
  });
  filtered.length = 0;
  filtered.push(...sellable);

  // 1c. מכשירי ניווט ייעודיים (GPSMAP, ECHOMAP, צגי ניווט, ניווט לאופנוע) שאינם בקטלוג: עדיף לא להציג תוצאות מאשר שעון צלילה שאזל
  const standaloneNav = /gpsmap|echomap|etrex|zumo|montana|chartplotter|מפלוט|^(garmin |גרמין |גארמין )?(צג|צגי|מערכת|מכשיר|מכשירי)? ?ניווט (לאופנוע|לרכב|לג׳יפ|לג'יפ|לטיולים)|^צגי? ניווט$/i.test(q);
  if (standaloneNav && !filtered.some(m => cq.length > 3 && compact(m.title).includes(cq))) return [];

`;
if(!c.includes(marker))throw Error('marker');
writeFileSync(process.argv[2],c.replace(marker,add+marker));
