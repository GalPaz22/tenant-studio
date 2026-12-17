function transformProduct(product, ctx) {
 function previousTransformProduct(product, ctx) {
  const title = (product.title || '').toLowerCase();
  const isAccessory = /כיסוי|מגן|כבל|מטען|מעמד|סטנד|זכוכית|נרתיק|מתאם|רצועה|חצובה|פאוץ|סיליקון|מדבקה|תושבת|גב/.test(title);
  const isPhone = (title.includes('טלפון סלולרי') || title.includes('סמארטפון')) && !isAccessory;

  if (isPhone) {
    const tags = new Set(product.tags || []);
    tags.add('סמארטפון מכשיר');
    const cats = new Set(product.categories || []);
    cats.add('סמארטפונים');
    return {
      ...product,
      tags: Array.from(tags),
      categories: Array.from(cats)
    };
  }
  return product;
}
 const p = previousTransformProduct(product, ctx);
 const rules = ctx.data.catalogGrowthRules || [];
 const managed = rules.map(r => r.tag);
 const tags = (p.tags || []).filter(t => !managed.includes(t));
 function values(field) {
  const v = field === 'tags' ? tags : field.startsWith('specifications.') ? (p.specifications || {})[field.slice(15)] : p[field];
  return (Array.isArray(v) ? v : v == null ? [] : [v]).map(v => ctx.normalize(String(v)));
 }
 function match(test) {
  if (test.all) return test.all.every(match);
  if (test.any) return test.any.some(match);
  if (test.not) return !match(test.not);
  const have = values(test.field);
  if (test.values) return have.some(v => test.values.some(w => v === ctx.normalize(w)));
  return have.some(v => new RegExp(test.pattern, 'i').test(v));
 }
 for (const r of rules) if (match(r.where)) tags.push(r.tag);
 return {...p, tags: [...new Set(tags)]};
}