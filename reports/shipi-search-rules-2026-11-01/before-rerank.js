function rerank(matches, query, ctx) {
 function previousRerank(matches, query, ctx) {
  const q = (query || '').toLowerCase().trim();
  const isPhoneSearch = /טלפון|סמארטפון|פלאפון|מכשיר/.test(q);
  const brandKeywords = ['שיאומי', 'xiaomi', 'פוקו', 'poco', 'סמסונג', 'samsung', 'אפל', 'apple', 'אייפון', 'iphone', 'jbl', 'מרשל', 'marshall', 'bose', 'סוני', 'sony', 'שיומי'];
  const activeBrand = brandKeywords.find(b => q.includes(b));

  function isDevice(p) {
    const title = (p.title || '').toLowerCase();
    const cats = (p.categories || []).join(' ').toLowerCase();
    const tags = (p.tags || []).join(' ').toLowerCase();
    const isPhoneTitle = title.includes('טלפון סלולרי') || title.includes('סמארטפון');
    const isDeviceCategory = cats.includes('סמארטפונים') || tags.includes('סמארטפון מכשיר');
    const isAccessory = /כיסוי|מגן|כבל|מטען|מעמד|סטנד|זכוכית|נרתיק|מתאם|רצועה|חצובה|פאוץ|סיליקון|מדבקה|תושבת|כיס/.test(title);
    return (isPhoneTitle || isDeviceCategory) && !isAccessory;
  }

  let filtered = matches;
  if (q.includes('רמקול jbl') || q.includes('אוזניות jbl') || q.includes('רמקול bose') || q.includes('רמקול מרשל')) {
    const target = q.includes('jbl') ? 'jbl' : (q.includes('bose') ? 'bose' : 'marshall');
    filtered = matches.filter(p => {
      const text = ((p.title || '') + ' ' + (p.categories || []).join(' ') + ' ' + (p.tags || []).join(' ')).toLowerCase();
      return text.includes(target);
    });
  }

  if (activeBrand || isPhoneSearch) {
    const devices = [];
    const brandProducts = [];
    const others = [];
    for (const p of filtered) {
      if (isDevice(p)) {
        devices.push(p);
      } else {
        const text = ((p.title || '') + ' ' + (p.categories || []).join(' ')).toLowerCase();
        if (activeBrand && text.includes(activeBrand)) {
          brandProducts.push(p);
        } else {
          others.push(p);
        }
      }
    }
    return [...devices, ...brandProducts, ...others].map(p => p.id);
  }

  return filtered.map(p => p.id);
}
 const ordered = previousRerank(matches, query, ctx);
 const q = ' ' + ctx.normalize(query) + ' ';
 const required = (ctx.data.catalogGrowthRules || []).filter(r => r.aliases.some(a => q.includes(' ' + ctx.normalize(a) + ' ')));
 if (!required.length) return ordered;
 return ordered.filter(id => {
  const p = matches.find(p => String(p.id) === String(id));
  return p && required.every(r => (p.tags || []).includes(r.tag));
 });
}