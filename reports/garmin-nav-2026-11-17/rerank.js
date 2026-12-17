function rerank(matches, query, ctx) {
  const q = (query || '').toLowerCase().trim();
  
  // 1. חסימה מוחלטת של מוצרי Vibey ו-Neurobrave
  const filtered = matches.filter(m => {
    const title = (m.title || '').toLowerCase();
    const cats = (m.categories || []).map(c => c.toLowerCase());
    const tags = (m.tags || []).map(t => t.toLowerCase());
    const brand = (m.brand || '').toLowerCase();
    if (title.includes('vibey') || cats.includes('vibey') || tags.includes('vibey') || brand.includes('vibey')) return false;
    if (title.includes('neurobrave') || cats.includes('neurobrave') || tags.includes('neurobrave') || brand.includes('neurobrave')) return false;
    return true;
  });

  // 1b. מוצר שאזל ואין לו מחיר (ציוד ימי שנשאר בחנות כרשומה ריקה) אינו תוצאה; מוצג רק כשהשאילתה היא שמו
  const compact = s => String(s || '').toLowerCase().replace(/[^a-z0-9\u0590-\u05ff]+/g, '');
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

  // 2. טיפול ב-hrm
  if (q === 'hrm' || q.startsWith('hrm ')) {
    const hrmStraps = [];
    const others = [];
    for (const m of filtered) {
      const t = (m.title || '').toLowerCase();
      const cats = (m.categories || []).map(c => c.toLowerCase());
      if (t.includes('hrm') || cats.some(c => c.includes('רצועות דופק'))) {
        hrmStraps.push(m);
      } else {
        others.push(m);
      }
    }
    return [...hrmStraps, ...others].map(m => m.id);
  }

  // 3. קידום דגמי 265 (כולל 265S וכל וריאציות 265) בחיפושי forerunner / פוראנר או חיפוש 265
  const isForerunnerQuery = q.includes('forerunner') || q.includes('פוראנר') || q.includes('265');
  
  const p265 = [];
  const rest = [];
  for (const m of filtered) {
    const t = (m.title || '');
    if (/265/i.test(t)) {
      p265.push(m);
    } else {
      rest.push(m);
    }
  }

  if (isForerunnerQuery || p265.length > 0) {
    return [...p265, ...rest].map(m => m.id);
  }

  return filtered.map(m => m.id);
}