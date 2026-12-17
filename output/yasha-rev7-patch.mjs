import {createHash} from 'node:crypto';
const RERANK=`function rerank(matches, query, ctx) {
  var hidden = ctx.data.hiddenCategories || [], words = ctx.words(query);
  var paying = (ctx.data.paymentWords || []).some(function (w) { return words.some(function (q) { return q.indexOf(w) >= 0; }); });
  var kept = paying ? matches : matches.filter(function (m) { return !(m.categories || []).some(function (c) { return hidden.indexOf(c) >= 0; }); });
  var typed = words.filter(function (w) { return w.length >= 3; });
  if (!typed.length) return kept.map(function (m) { return m.id; });
  function strip(t) { return t.replace(/^(וה|ה|ו|ב|ל)(?=...)/, ''); }
  function titleWords(m) { var out = []; ctx.words(m.title).forEach(function (t) { out.push(t); var s = strip(t); if (s !== t) out.push(s); }); return out; }
  var titles = kept.map(titleWords);
  function fold(s) { return s.replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ'); }
  function has(title, w) { var forms = [w, strip(w)]; return title.some(function (t) { return forms.some(function (f) { return t.indexOf(f) === 0 || (t.length >= 4 && fold(f).indexOf(fold(t)) === 0); }); }); }
  var seen = typed.map(function (w) { return titles.filter(function (t) { return has(t, w); }).length; });
  var scored = kept.map(function (m, i) {
    var n = 0, rare = 0;
    typed.forEach(function (w, k) { if (has(titles[i], w)) { n++; rare += 1 / seen[k]; } });
    return {id: m.id, n: n, rare: rare, i: i};
  });
  scored.sort(function (a, b) { return b.n - a.n || b.rare - a.rare || a.i - b.i; });
  return scored.map(function (x) { return x.id; });
}`;
export const COSTUME=['9051','16150','16130','23133','11920','35485','35487','45585','15662'];
export default function patch(profile){
  profile.queryAliases={...profile.queryAliases,'שודוי':'שוודי','ספריות':'ספרייה','שולחן תלמיד':'מכתבה','משענת רגליים':'פוטרסט','מדידה':'מד גובה','מיון צורות':'התאמת צורות','מבטח':'מטבח','בוזי':'ביזי','כלי איחסון':'אחסון','כלי אחסון':'אחסון'};
  profile.hooks={...profile.hooks,rerank:{...profile.hooks.rerank,code:RERANK,note:'מוצרים ששמם מתחיל במילה שהוקלדה לפני מוצרים שרק מזכירים אותה; בתיקו — המילה הנדירה יותר בין התוצאות קובעת (משטח החתלה → שידות החתלה לפני משטחי פעילות); יחיד/רבים: מזרנים מתאים לכותרת מזרן; פריטים מחוץ לכל קטגוריה רק בחיפושי משלוח/תוספת/תשלום',updatedAt:new Date().toISOString()}};
  const rules=(profile.scopedAliases||[]).filter(r=>!['תחפושת','תחפושות'].includes(r.term));
  for(const term of ['תחפושת','תחפושות'])rules.push({id:'alias-'+createHash('sha256').update(term).digest('hex').slice(0,16),term,productIds:COSTUME});
  profile.scopedAliases=rules;
  return profile;
}
