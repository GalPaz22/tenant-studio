const key = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function campaignEvidence(dbName, message, cards) {
  if (dbName !== 'manoVino' || !message.includes('[הקשר אוטומטי לקמפיין]')) return null;
  const candidates = new Set();
  for (const line of message.split('\n')) {
    if (!/^[123] "/.test(line)) continue;
    try {
      const name = key(JSON.parse(line.slice(2)));
      if (name.length >= 4) candidates.add(name);
    } catch { /* ignore malformed page data */ }
  }
  const matches = [], unavailable = [];
  for (const card of cards) {
    if (!candidates.has(key(card.title)) && !candidates.has(key(card.url?.split(/[?#]/)[0].split('/').filter(Boolean).pop()))) continue;
    if (card.hidden || card.stockStatus !== 'instock') { unavailable.push(card.title); continue; }
    matches.push({ id: card.id, title: card.title, description: String(card.description || '').slice(0,350) });
  }
  return { matches: matches.slice(0,30), unavailable: unavailable.slice(0,30), truncated: matches.length > 30 || unavailable.length > 30 };
}

export function partialAnswer(campaign, findings, limit) {
  const lines = [limit ? 'הגעתי למגבלת הבדיקה.' : 'לא הצלחתי להשלים את ניתוח הבקשה.', 'לא נשמר שום שינוי ולא הוכנה הצעה להפעלה.'];
  if (campaign?.matches.length) {
    lines.push('\nמוצרים זמינים שהתאימו בקטלוג ורעיונות לחיפוש לפי שמות המוצרים בלבד (טרם נבדקו מול חיפושי לקוחות):');
    for (const {title} of campaign.matches) {
      const terms = title.match(/יין כתום|פינו נואר|שרדונה|מבעבע|רוזה|פט נט|סבואה|ז[׳'’]ורה|יין טבעי|פלוסאר|שמפניה/gi);
      lines.push('- '+title.slice(0,120)+(terms ? ' ← '+[...new Set(terms)].join(', ') : ''));
    }
    lines.push('כדאי לבחור בקבוק אחד ולבדוק באילו חיפושים הוא מופיע לפני קידום.');
  } else if (campaign) {
    lines.push('לא הצלחתי לאמת התאמה ישירה בין העמוד למוצר זמין. אפשר לשלוח שם מדויק או מק״ט של בקבוק אחד כדי להמשיך.');
  }
  if (campaign?.unavailable.length) lines.push('הוסתרו או לא סומנו במלאי בקטלוג: '+campaign.unavailable.join(', ').slice(0,600));
  if (findings.length) lines.push('\nממצאים מסביבת הבדיקה בלבד (הטיוטה לא נשמרה):', ...[...new Set(findings)].slice(-4).map(line=>'- '+line));
  if (!campaign) lines.push('אפשר להמשיך בבדיקה ממוקדת של חיפוש אחד.');
  return lines.join('\n');
}
