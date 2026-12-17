function rewriteQuery(query, ctx) {
  let q = String(query || '');
  // "גלקסי 26" / "סמסונג 25 אולטרה" / "galaxy 24" — a bare 20–29 after the family is the S series (S26, S25…).
  // Also with a Hebrew prefix: "לגלקסי 26", "כיסוי לסמסונג 25".
  q = q.replace(/(^|\s)((?:ל|ב|ו|ה|מ|ש|וה|של|ול)?(?:גלקסי|גלאקסי|סמסונג)|galaxy|samsung)\s+(2\d)(?=\s|$)/gi, (m, pre, fam, n) => pre + fam + ' S' + n);
  // "סמסונג S26" / "לסמסונג גלקסי A56" → "גלקסי S26" / "לגלקסי A56": titles name the model after גלקסי, not סמסונג.
  q = q.replace(/(^|\s)(ל|ב|ו|ה|מ|ש|וה|של|ול)?(?:סמסונג|samsung)(?:\s+(?:גלקסי|galaxy))?\s+(?=(?:[saz]\s?\d|נוט|פולד|פליפ|fold|flip|note)(?:\s|$|\d|\+))/gi, (m, pre, p) => pre + (p || '') + 'גלקסי ');
  // "s 26" → "s26", "S26+" → "S26 פלוס"
  q = q.replace(/(^|\s)([sS])\s+(2\d)(?=\s|$)/g, '$1$2$3');
  q = q.replace(/(^|\s)([sS]2\d)\+(?=\s|$)/g, '$1$2 פלוס');
  // "אייפון17" / "לאייפון17" / "iphone17" → with a space before the number
  q = q.replace(/(אייפון|iphone)(\d{1,2})(?=\D|$)/gi, '$1 $2');
  // a doubled family word ("גלקסי גלקסי s24") from an alias
  q = q.replace(/(^|\s)(גלקסי|אייפון)\s+\2(?=\s|$)/g, '$1$2');
  return q.replace(/\s+/g, ' ').trim();
}