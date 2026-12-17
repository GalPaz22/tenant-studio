export const MARK='/*single-word-title-1208*/';
export function patch(code){
 if(code.includes(MARK))return code;
 const old="    if (words.length < 2 || !words.some(function (w) { return /[a-z\\u05d0-\\u05ea]{3,}/.test(w); })) return ids;";
 if(!code.includes(old))throw Error('anchor missing');
 const neu=`    ${MARK}
    var single = words.length === 1 && /^[a-z\\u05d0-\\u05ea]{3,}$/.test(words[0]) && !/^(gel|gels|nail|nails|tres|jolie|tresjolie|ג.ל|לק|נייל)$/.test(words[0]);
    if (!single && (words.length < 2 || !words.some(function (w) { return /[a-z\\u05d0-\\u05ea]{3,}/.test(w); }))) return ids;`;
 code=code.replace(old,neu);
 const oldAll="      var all = words.every(";
 const neuAll="      var all = single ? (t.indexOf(' ' + words[0] + ' ') !== -1 || /^[\\u05d0-\\u05ea]+$/.test(words[0]) && new RegExp(' [והבלמשכ]' + words[0] + ' ').test(t)) : words.every(";
 if(!code.includes(oldAll))throw Error('anchor2 missing');
 return code.replace(oldAll,neuAll);
}
export const RMARK='/*glued-numbers-1208*/';
export function patchRewrite(code){
 if(code.includes(RMARK))return code;
 const old="  return q.trim();\n}";
 if(!code.includes(old))throw Error('rewrite anchor missing');
 return code.replace(old,`  ${RMARK}
  q = q.replace(/(\\s)(basic|base|build|sun|top|fixer|soft|hard|french|pro)(\\d{1,3})(?=\\s)/g, '$1$2 $3');
  q = q.replace(/(\\s)(\\d{1,3})(basic|base|build|hard)(?=\\s)/g, '$1$2 $3');
  /*english-words-1208*/
  var en = { primer: 'פריימר', primers: 'פריימר', lamp: 'מנורת', lamps: 'מנורת', alcohol: 'אלכוהול', bonder: 'בונד', smart: 'סמארט', bass: 'base', bace: 'base', baes: 'base', acetone: 'אציטון' };
  q = q.replace(/(\\s)([a-z]+)(?=\\s)/g, function (m, sp, w) { return typeof en[w] === 'string' ? sp + en[w] : m; });
  return q.trim();
}`);
}
export const ALIASES={};
