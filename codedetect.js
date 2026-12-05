/* ===== Nhận diện khối code trong văn bản bài giảng (trích từ PDF nên code lẫn với chữ thường) =====
   Ưu tiên "chính xác hơn đầy đủ": chỉ bọc thành khối code khi đủ chắc chắn.
   API:  CodeDetect.langOf(monId)  ->  'python' | 'java' | 'sql' | ... | null
         CodeDetect.split(text, lang) -> [{type:'text', text} | {type:'code', text, lang}]            */
const CodeDetect = (() => {
  const LANG = { python: 'python', cslt: 'c', cslt2: 'c', oop: 'cpp', csharp: 'csharp', java: 'java', javanc: 'java',
    sql2000: 'sql', sqlserver: 'sql', qtcsdl: 'sql', qtcsdl2: 'sql', csdl: 'sql', access: 'sql', pascal: 'pascal', ktmt: 'asm' };
  const langOf = id => LANG[id] || null;
  const CLIKE = ['c', 'cpp', 'java', 'csharp'];

  const VN = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
  const blank = l => !l.trim();
  const indent = l => l.match(/^[ \t]*/)[0].replace(/\t/g, '    ').length;
  const noStr = l => l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[“”][^“”]*[“”]/g, '""');
  // phần "code" của dòng: bỏ chú thích cuối dòng bằng tiếng Việt chen vào sau ; { }
  function codePart(l, lang) {
    let s = noStr(l);
    if (CLIKE.includes(lang)) { s = s.replace(/\/\/.*$|\/\*.*?\*\//g, ''); const k = Math.max(s.lastIndexOf(';'), s.lastIndexOf('{'), s.lastIndexOf('}')); if (k >= 0) s = s.slice(0, k + 1); }
    else if (lang === 'python') s = s.replace(/#.*$/, '');
    else if (lang === 'sql') s = s.replace(/--.*$/, '');
    return s;
  }
  const hasVN = (l, lang) => VN.test(codePart(l, lang));

  // ---- luật "chắc chắn là code" theo từng ngôn ngữ ----
  const RX = {
    clike: [
      /^\s*[{}]\s*;?\s*(\/\/.*|\/\*.*\*\/)?$/,
      /^\s*\}?\s*(else|do)\b.*\{?\s*$/,
      /^\s*#\s*(include|define|using)\b.*$/,
      /^\s*(if|for|foreach|while|switch|catch)\s*\(.*\)\s*\{?\s*$/,
      /^\s*(public|private|protected|internal|static|abstract|final|sealed|override|virtual)\b[^.]*[;{)]\s*$/,
      /^\s*(public\s+|private\s+|abstract\s+|static\s+|final\s+|sealed\s+)*(class|interface|enum|struct|namespace)\s+\S+(\s*(:|extends|implements)\s*\S+)*\s*\{?\s*$/,
      /^\s*(using|import|package)\s+[\w.*]+\s*;\s*$/,
      /^\s*(int|float|double|char|long|short|bool|boolean|string|String|var|void|byte|decimal|List<.*>|[A-Z]\w*(<.*>)?(\[\])?)\s+\**\w+\s*(\[.*\])?\s*(=.*)?[;,{)]\s*$/,
      /^\s*(return|break|continue|throw|case\b.*:|default\s*:)\b.*[;:]\s*$/,
      /^\s*[\w.\[\]]+(\s*(=|\+=|-=|\*=|\/=)\s*.+|\+\+|--)\s*;\s*$/,
      /^\s*[\w.<>\[\]]+\s*\(.*\)\s*;\s*$/,
      /^\s*(printf|scanf|cout|cin|System\.out\.\w+|Console\.\w+)\b.*;\s*$/,
      /^\s*(try|finally)\s*\{?\s*$/
    ],
    python: [
      /^\s*(def|class)\s+\w+.*:\s*(#.*)?$/,
      /^\s*(import\s+[\w.]+(\s+as\s+\w+)?|from\s+[\w.]+\s+import\s+.+)\s*$/,
      /^\s*print\s*\(.*\)\s*$/,
      /^\s*for\s+\w+(\s*,\s*\w+)*\s+in\s+.+:\s*(#.*)?$/,
      /^\s*(if|elif|while)\s+.*[=<>!()%]|^\s*(if|elif|while)\s+.*\b(and|or|not|in|True|False)\b/,
      /^\s*(else|try|finally)\s*:\s*(#.*)?$/,
      /^\s*except\b.*:\s*$/,
      /^\s*with\s+.+:\s*$/,
      /^\s*return(\s+.+)?$/,
      /^\s*>>>\s.*$/,
      /^\s*[A-Za-z_]\w*(\.\w+)*(\[[^\]]*\])?(\s*,\s*[A-Za-z_]\w*)*\s*(=|\+=|-=|\*=|\/=|\/\/=)\s*\S.*$/,
      /^\s*[A-Za-z_][\w.]*\(.*\)\s*$/
    ],
    sqlUpper: /^\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(UNIQUE\s+)?(TABLE|VIEW|DATABASE|INDEX|CLUSTERED|PROC(EDURE)?|FUNCTION|TRIGGER|RULE|DEFAULT)|ALTER\s+(TABLE|VIEW|DATABASE|PROC(EDURE)?|FUNCTION|TRIGGER)|DROP\s+(TABLE|VIEW|DATABASE|INDEX|PROC(EDURE)?|FUNCTION|TRIGGER)|USE\s+\S+|GO|DECLARE\s+@|SET\s+@|EXEC(UTE)?\s|PRINT\s|BEGIN(\s+TRAN(SACTION)?)?|COMMIT|ROLLBACK|IF\s|ELSE|WHILE\s|RETURN|END|GRANT|REVOKE|TRUNCATE\s+TABLE)\b/,
    sqlCont: /^\s*(FROM|WHERE|GROUP\s+BY|ORDER\s+BY|HAVING|(INNER|LEFT|RIGHT|FULL|CROSS)?\s*(OUTER\s+)?JOIN|ON|AND|OR|VALUES|SET|UNION|AS|INTO|WITH|CHECK|PRIMARY\s+KEY|FOREIGN\s+KEY|CONSTRAINT|REFERENCES|DEFAULT|NOT\s+NULL|[\[(]?\s*\w+\]?\s+(INT|INTEGER|VARCHAR|NVARCHAR|CHAR|NCHAR|DATETIME|SMALLDATETIME|FLOAT|REAL|MONEY|BIT|DECIMAL|NUMERIC|TEXT)\b.*|\)\s*;?|\(|@\w+.*|[A-Za-z_][\w.\[\]]*\s*(,|=).*)/,
    sqlLower: /^\s*(select|insert\s+into|update|delete\s+from|create\s+(table|view|database|index|procedure|proc|function|trigger)|alter\s+table|drop\s+table)\b/i
  };

  function strongLine(l, lang) {
    if (blank(l) || l.length > 220) return false;
    if (lang === 'sql') {
      if (hasVN(l, lang)) return false;
      return RX.sqlUpper.test(l) || (RX.sqlLower.test(l) && (/\b(from|set|values|table|where|into|view|database)\b/i.test(l) || /;\s*$/.test(l)));
    }
    const rules = CLIKE.includes(lang) ? RX.clike : lang === 'python' ? RX.python : null;
    if (!rules) return false;
    if (hasVN(l, lang)) return false;
    return rules.some(r => r.test(l));
  }
  // dòng phụ (được nhận vào khối code đã bắt đầu, nhưng không đủ tự khẳng định)
  function weakLine(l, lang) {
    if (blank(l) || l.length > 220) return false;
    if (lang === 'sql') return !hasVN(l, lang) && RX.sqlCont.test(l) && indent(l) < 40 && !/^\s*\d+[.)]\s/.test(l);
    if (CLIKE.includes(lang)) return /^\s*(\/\/|\/\*|\*)/.test(l) || (indent(l) >= 2 && !hasVN(l, lang) && /[(){};=<>+\-*\/%\[\],]/.test(l));
    if (lang === 'python') return /^\s*#/.test(l) || (indent(l) >= 2 && !hasVN(l, lang) && /[(){}=<>+\-*\/%\[\],.:'"]|\w/.test(l) && !/^\s*[-•▪❑]/.test(l));
    return false;
  }

  function dedent(lines) {
    const ind = lines.filter(l => !blank(l)).map(indent), m = ind.length ? Math.min(...ind) : 0;
    return lines.map(l => l.replace(/\t/g, '    ').slice(Math.min(m, indent(l)))).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  // PDF slide hay chèn số thứ tự dòng, hình vẽ bằng dấu * hoặc chú thích tiếng Việt ở cuối dòng code
  function cleanLine(l) {
    if (/^\s*[*#=\-_~|\\\/+.]{2,}\s*$/.test(l) && /^\s{8,}/.test(l)) return '';
    return l.replace(/(\S)[ \t]{3,}(\d{1,3}|[*#]+|[^\n]*[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ][^\n]*)\s*$/i,
      (m, a, rest) => /["';)]\s*$/.test(l.slice(0, l.length - m.length + 1)) && false ? m : a);
  }
  const normQuotes = s => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

  function validBlock(block, nStrong, lang) {
    const nz = block.filter(l => !blank(l)).length;
    if (lang === 'sql') return nStrong >= 1 && (nz >= 2 || /\b(SELECT[^]*FROM|INSERT[^]*VALUES|UPDATE[^]*SET|CREATE\s+TABLE|DELETE\s+FROM)\b/i.test(block.join(' ')));
    if (lang === 'python' && nz === 1) return /^\s*(print\s*\(|import\s|from\s+\w+\s+import)/.test(block.find(l => !blank(l)));
    return nStrong >= 2 && nStrong / nz >= 0.5;
  }

  function split(text, lang) {
    if (!lang || !LANGS_OK.includes(lang)) return [{ type: 'text', text }];
    const L = text.split('\n'), n = L.length, segs = []; let buf = [], i = 0;
    const flush = () => { if (buf.length) { segs.push({ type: 'text', text: buf.join('\n') }); buf = []; } };
    while (i < n) {
      if (!strongLine(L[i], lang)) { buf.push(L[i++]); continue; }
      let j = i, last = i, strong = 0, gap = 0;
      while (j < n) {
        if (strongLine(L[j], lang)) { strong++; last = j; gap = 0; j++; }
        else if (blank(L[j])) { if (++gap > 2) break; j++; }
        else if ((gap === 0 || !['python', 'sql'].includes(lang)) && weakLine(L[j], lang)) { last = j; gap = 0; j++; }
        else break;
      }
      const block = L.slice(i, last + 1);
      if (validBlock(block, strong, lang)) {
        // chừa lại dòng trống cuối để văn bản liền mạch
        flush(); segs.push({ type: 'code', lang, text: normQuotes(dedent(block.map(cleanLine))) }); i = last + 1;
      } else { buf.push(L[i++]); }
    }
    flush();
    return segs;
  }
  const LANGS_OK = ['c', 'cpp', 'java', 'csharp', 'python', 'sql'];
  return { langOf, split, normQuotes };
})();
if (typeof module !== 'undefined') module.exports = CodeDetect;
