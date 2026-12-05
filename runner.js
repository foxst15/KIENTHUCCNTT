/* ===== Tính năng 15: chạy code ngay trên web =====
   Python  -> Pyodide (WebAssembly) trong Web Worker: có nút Dừng, tự dừng sau 15 giây, input() lấy từ ô "Dữ liệu nhập"
   JS      -> Web Worker riêng mỗi lần chạy (không đụng tới trang), tự dừng sau 5 giây
   SQL     -> sql.js (SQLite trên trình duyệt), CSDL giữ nguyên giữa các lần chạy cho tới khi tải lại trang
   Thư viện nạp từ CDN ở lần chạy đầu tiên (cần Internet), sau đó trình duyệt lưu cache.                         */
const Runner = (() => {
  const PY_BASES = ['https://cdn.jsdelivr.net/pyodide/v0.26.4/full/', 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/'];
  const SQL_BASES = ['https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/', 'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/', 'https://cdn.jsdelivr.net/npm/sql.js@1.8.0/dist/'];
  const T_PY = 15000, T_JS = 5000;
  const mkWorker = src => { const u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); const w = new Worker(u); w._u = u; return w; };

  /* ---------- Python ---------- */
  function pyMain() {
    let py;
    const clean = s => { const L = String(s).split('\n'), i = L.findIndex(l => l.includes('File "<exec>"')); const r = i > 0 ? [L[0], ...L.slice(i)] : L; return r.join('\n').replace(/File "<exec>"/g, 'File "chuong_trinh.py"'); };
    self.onmessage = async e => {
      const m = e.data;
      if (m.type === 'init') {
        for (const b of BASES) { try { importScripts(b + 'pyodide.js'); py = await loadPyodide({ indexURL: b }); return postMessage({ type: 'ready' }); } catch (x) { } }
        return postMessage({ type: 'fatal', text: 'Không tải được Pyodide' });
      }
      try {
        postMessage({ type: 'status', text: 'Đang kiểm tra thư viện...' });
        try { await py.loadPackagesFromImports(m.code); } catch (x) { }
        const lines = (m.stdin || '').split('\n'); let k = 0;
        py.setStdin({ stdin: () => k < lines.length ? lines[k++] : undefined });
        py.setStdout({ batched: s => postMessage({ type: 'out', text: s + '\n' }) });
        py.setStderr({ batched: s => postMessage({ type: 'err', text: s + '\n' }) });
        const g = py.globals.get('dict')(); postMessage({ type: 'started' });
        try { await py.runPythonAsync(m.code, { globals: g }); } finally { g.destroy(); try { py.runPython('import sys; sys.stdout.flush(); sys.stderr.flush()'); } catch (x) { } }
        postMessage({ type: 'done' });
      } catch (x) { postMessage({ type: 'error', text: clean(x.message || x) + '\n' }); }
    };
  }
  const PY = { w: null, ready: null, cur: null };
  function pyKill() { if (PY.w) { PY.w.terminate(); URL.revokeObjectURL(PY.w._u); } PY.w = PY.ready = PY.cur = null; }
  function pyStart() {
    if (PY.ready) return PY.ready;
    const p = PY.ready = new Promise((ok, no) => {
      const w = PY.w = mkWorker(`const BASES=${JSON.stringify(PY_BASES)};(${pyMain})()`);
      w.onmessage = e => { const m = e.data; if (m.type === 'ready') ok(w); else if (m.type === 'fatal') { no(new Error(m.text)); pyKill(); } else if (PY.cur) PY.cur(m); };
      w.onerror = e => { no(new Error(e.message || 'Lỗi worker')); pyKill(); }; w.postMessage({ type: 'init' });
    }); p.catch(() => { }); return p;
  }
  function runPy(code, stdin, o) {
    let stop = () => { }, finished = false;
    const promise = (async () => {
      o.status('Đang khởi động Python… (lần đầu tải ~10 MB, vui lòng đợi)');
      let w; try { w = await pyStart(); } catch (e) { o.err('Không tải được Python: ' + e.message + '\nCần kết nối Internet ở lần chạy đầu tiên.\n'); return 'error'; }
      return new Promise(res => {
        let t; const end = r => { if (finished) return; finished = true; clearTimeout(t); PY.cur = null; res(r); };
        stop = () => { pyKill(); end('stopped'); }; o.status('Đang chạy…');
        PY.cur = m => {
          if (m.type === 'out') o.out(m.text); else if (m.type === 'err') o.err(m.text); else if (m.type === 'status') o.status(m.text);
          else if (m.type === 'started') t = setTimeout(() => { o.err('\n⏱ Quá 15 giây — chương trình đã bị dừng (vòng lặp vô hạn?).\n'); stop(); }, T_PY);
          else if (m.type === 'error') { o.err(m.text); end('error'); } else if (m.type === 'done') end('done');
        };
        w.postMessage({ type: 'run', code, stdin });
      });
    })();
    return { promise, stop: () => stop() };
  }

  /* ---------- JavaScript ---------- */
  function jsMain() {
    self.onmessage = async e => {
      const out = (t, k) => postMessage({ type: k || 'out', text: t });
      const show = x => { if (typeof x === 'string') return x; try { if (x instanceof Map) x = [...x]; if (x instanceof Set) x = [...x]; if (typeof x === 'function') return String(x); if (x === undefined) return 'undefined'; return JSON.stringify(x, null, typeof x === 'object' && JSON.stringify(x).length > 60 ? 2 : 0); } catch (z) { return String(x); } };
      const f = (...a) => a.map(show).join(' ') + '\n', lines = (e.data.stdin || '').split('\n'); let k = 0;
      const con = { log: (...a) => out(f(...a)), info: (...a) => out(f(...a)), debug: (...a) => out(f(...a)), warn: (...a) => out(f(...a), 'err'), error: (...a) => out(f(...a), 'err'), table: a => out(f(a)) };
      try {
        const AF = Object.getPrototypeOf(async function () { }).constructor;
        await new AF('console', 'alert', 'prompt', e.data.code)(con, m => out(f(m)), m => { out(f(m)); return k < lines.length ? lines[k++] : null; });
        postMessage({ type: 'done' });
      } catch (x) { postMessage({ type: 'error', text: (x && x.name ? x.name + ': ' + x.message : String(x)) + '\n' }); }
    };
  }
  function runJs(code, stdin, o) {
    const w = mkWorker(`(${jsMain})()`); let t, fin;
    const promise = new Promise(res => {
      fin = r => { clearTimeout(t); w.terminate(); URL.revokeObjectURL(w._u); res(r); };
      t = setTimeout(() => { o.err('\n⏱ Quá 5 giây — chương trình đã bị dừng (vòng lặp vô hạn?).\n'); fin('timeout'); }, T_JS);
      w.onmessage = e => { const m = e.data; if (m.type === 'out') o.out(m.text); else if (m.type === 'err') o.err(m.text); else if (m.type === 'error') { o.err(m.text); fin('error'); } else if (m.type === 'done') fin('done'); };
      w.onerror = e => { o.err((e.message || 'Lỗi') + '\n'); fin('error'); };
    });
    w.postMessage({ code, stdin }); o.status('Đang chạy…'); return { promise, stop: () => fin('stopped') };
  }

  /* ---------- SQL (SQLite) ---------- */
  const DEMO = `CREATE TABLE LOP (MaLop TEXT PRIMARY KEY, TenLop TEXT, GVCN TEXT);
CREATE TABLE SINHVIEN (MaSV TEXT PRIMARY KEY, HoTen TEXT, NgaySinh TEXT, GioiTinh TEXT, MaLop TEXT REFERENCES LOP(MaLop));
CREATE TABLE MONHOC (MaMH TEXT PRIMARY KEY, TenMH TEXT, SoTC INTEGER);
CREATE TABLE KETQUA (MaSV TEXT, MaMH TEXT, Diem REAL, PRIMARY KEY (MaSV, MaMH));
INSERT INTO LOP VALUES ('CNTT1','Công nghệ thông tin 1','Nguyễn Văn An'),('CNTT2','Công nghệ thông tin 2','Trần Thị Bình'),('KT1','Kế toán 1','Lê Văn Cường');
INSERT INTO SINHVIEN VALUES ('SV01','Phạm Minh Anh','2005-03-12','Nữ','CNTT1'),('SV02','Lê Quốc Bảo','2005-07-01','Nam','CNTT1'),('SV03','Võ Thị Cẩm','2004-11-23','Nữ','CNTT2'),
 ('SV04','Đặng Hữu Dũng','2005-01-30','Nam','CNTT2'),('SV05','Hoàng Mai Em','2005-09-09','Nữ','KT1'),('SV06','Bùi Gia Phúc','2004-05-18','Nam','KT1'),('SV07','Ngô Thanh Giang','2005-12-02','Nữ','CNTT1');
INSERT INTO MONHOC VALUES ('CSDL','Cơ sở dữ liệu',3),('LT','Cơ sở lập trình',3),('MMT','Mạng máy tính',2),('TRR','Toán rời rạc',3);
INSERT INTO KETQUA VALUES ('SV01','CSDL',9.0),('SV01','LT',8.5),('SV02','CSDL',6.5),('SV02','TRR',7.0),('SV03','LT',9.5),('SV03','MMT',8.0),('SV04','CSDL',5.0),
 ('SV04','LT',6.0),('SV05','TRR',7.5),('SV06','MMT',4.5),('SV07','CSDL',8.0),('SV07','LT',7.5);`;
  let SQLP = null, DBH = null;
  const sqlLib = () => SQLP ||= (async () => {
    for (const b of SQL_BASES) { try { await loadScript(b + 'sql-wasm.js'); return await initSqlJs({ locateFile: f => b + f }); } catch { } }
    SQLP = null; throw new Error('Không tải được sql.js');
  })();
  const getDb = async () => DBH ||= new (await sqlLib()).Database();
  // quy đổi vài cú pháp T-SQL phổ biến sang SQLite để ví dụ trong bài chạy được
  function tsql(sql) {
    let s = sql.replace(/^\s*GO\s*;?\s*$/gim, '').replace(/^\s*USE\s+\[?\w+\]?\s*;?\s*$/gim, '').replace(/\bN'/g, "'").replace(/\bdbo\./gi, '')
      .replace(/\bGETDATE\s*\(\s*\)/gi, "datetime('now')").replace(/\bLEN\s*\(/gi, 'length(').replace(/\bISNULL\s*\(/gi, 'ifnull(');
    return s.split(';').map(st => { const m = st.match(/\bSELECT\s+(DISTINCT\s+)?TOP\s*\(?\s*(\d+)\s*\)?\s+/i); return m ? st.replace(m[0], 'SELECT ' + (m[1] || '')) + ' LIMIT ' + m[2] : st; }).join(';');
  }
  function runSql(code, _in, o) {
    const promise = (async () => {
      o.status('Đang tải SQLite… (lần đầu cần Internet)');
      let db; try { db = await getDb(); } catch (e) { o.err(e.message + '\n'); return 'error'; }
      o.status('Đang chạy…');
      try {
        const res = db.exec(tsql(code)); let any = false;
        res.forEach(r => { any = true; o.html(`<div class="sqlres"><table class="tbl"><tr>${r.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${r.values.slice(0, 200).map(row => '<tr>' + row.map(v => `<td>${v === null ? '<i>NULL</i>' : esc(String(v))}</td>`).join('') + '</tr>').join('')}</table><div class="muted">${r.values.length} dòng${r.values.length > 200 ? ' (hiển thị 200 dòng đầu)' : ''}</div></div>`); });
        if (!any) o.out(`✔ Thực thi xong (${db.getRowsModified()} dòng bị ảnh hưởng).\n`);
        return 'done';
      } catch (e) {
        o.err('Lỗi SQL: ' + e.message + '\n'); if (/IDENTITY|DECLARE|PRINT|EXEC|PROCEDURE|TRIGGER|ENGINE|DATABASE\(\)|BEGIN/i.test(code)) o.err('Gợi ý: trình chạy dùng SQLite, không phải SQL Server/MySQL — các lệnh như DECLARE, PRINT, PROCEDURE, TRIGGER, IDENTITY… không được hỗ trợ.\n'); return 'error';
      }
    })();
    return { promise, stop() { } };
  }


  /* ---------- Ngôn ngữ biên dịch (C, C++, Java, C#, Pascal, PHP, Go, Rust): chạy trên máy chủ Judge0 ----------
     Trình duyệt không biên dịch được các ngôn ngữ này, nên mã được gửi tới máy chủ Judge0 CE (mặc định ce.judge0.com,
     có thể đổi sang máy chủ riêng ở phần "Cài đặt máy chủ"). Cần Internet; máy chủ công cộng có giới hạn số lần chạy.   */
  const J0 = { c: 50, cpp: 54, java: 62, csharp: 51, pascal: 67, php: 68, go: 60, rust: 73 };
  const DEFAULT_SERVER = 'https://ce.judge0.com';
  const b64 = s => btoa(unescape(encodeURIComponent(s))), unb64 = s => { try { return decodeURIComponent(escape(atob((s || '').replace(/\s/g, '')))); } catch { return s || ''; } };
  const server = () => Store.get('kt_play_v1', {}).server || { url: DEFAULT_SERVER, token: '' };

  // Bổ sung phần còn thiếu để các đoạn mã trích từ bài giảng (thường không có main, #include, tên lớp đúng...) chạy được
  function prepare(lang, code) {
    const note = []; let c = code;
    if (lang === 'c' || lang === 'cpp') {
      c = c.replace(/^\s*#\s*include\s*<conio\.h>\s*$/gim, '').replace(/\b(getch|clrscr)\s*\(\s*\)\s*;/g, '').replace(/system\s*\(\s*"pause"\s*\)\s*;/g, '');
      const hasMain = /\bmain\s*\(/.test(c);
      if (!/#\s*include/.test(c)) {
        const inc = lang === 'c' ? ['stdio.h', 'stdlib.h', 'string.h', 'math.h'] : ['iostream', 'cstdio', 'cstdlib', 'cstring', 'cmath', 'string', 'vector', 'algorithm'];
        c = inc.map(h => `#include <${h}>`).join('\n') + '\n' + (lang === 'cpp' ? 'using namespace std;\n' : '') + c; note.push('đã thêm #include');
      }
      if (!hasMain) {
        const lines = c.split('\n'), head = lines.filter(l => /^\s*(#|using\s)/.test(l)), body = lines.filter(l => !/^\s*(#|using\s)/.test(l)).join('\n');
        if (/^[A-Za-z_][\w\s\*:<>,]*\([^;{]*\)\s*\{/m.test(body) || /^\s*(struct|class|typedef|enum)\b/m.test(body)) { c += '\nint main() {\n  return 0;\n}\n'; note.push('chưa có main — đã thêm main() rỗng'); }
        else { c = head.join('\n') + '\nint main() {\n' + body + '\n  return 0;\n}\n'; note.push('đã bọc trong int main()'); }
      }
    } else if (lang === 'java') {
      if (!/\bclass\s+\w+/.test(c)) {
        const imp = (c.match(/^\s*import\s+[\w.*]+;\s*$/gm) || []).join('\n'), body = c.replace(/^\s*import\s+[\w.*]+;\s*$/gm, '');
        c = `${imp}\npublic class Main {\n  public static void main(String[] args) throws Exception {\n${body}\n  }\n}\n`; note.push('đã bọc trong class Main + main()');
      } else {
        const mi = c.search(/static\s+void\s+main\s*\(/);
        if (mi >= 0) {
          const names = [...c.slice(0, mi).matchAll(/\bclass\s+(\w+)/g)], name = names.length ? names[names.length - 1][1] : 'Main';
          if (name !== 'Main') { c = c.replace(/\bpublic\s+(?=(abstract\s+|final\s+)*(class|interface|enum)\b)/g, '') + `\nclass Main { public static void main(String[] a) throws Exception { ${name}.main(a); } }\n`; note.push(`lớp chạy là ${name} (đã thêm lớp Main gọi tới)`); }
        }
      }
    } else if (lang === 'csharp') {
      if (!/\bclass\s+\w+/.test(c)) { c = `using System;\nclass Program {\n  static void Main(string[] args) {\n${c}\n  }\n}\n`; note.push('đã bọc trong class Program + Main()'); }
      else if (!/^\s*using\s+System\s*;/m.test(c)) c = 'using System;\n' + c;
    } else if (lang === 'pascal') {
      if (!/\bbegin\b/i.test(c)) { c = `program Main;\nbegin\n${c}\nend.\n`; note.push('đã bọc trong program/begin/end.'); }
    } else if (lang === 'php') { if (!/<\?php/.test(c)) c = '<?php\n' + c; }
    else if (lang === 'go') {
      if (!/\bpackage\s+main/.test(c)) { c = `package main\n${/fmt\./.test(c) ? 'import "fmt"\n' : ''}func main() {\n${c}\n}\n`; note.push('đã bọc trong package main + main()'); }
    } else if (lang === 'rust') { if (!/\bfn\s+main\s*\(/.test(c)) { c = `fn main() {\n${c}\n}\n`; note.push('đã bọc trong fn main()'); } }
    return { code: c, note };
  }

  function runRemote(lang) {
    return (code, stdin, o) => {
      const cfg = server(), base = (cfg.url || DEFAULT_SERVER).replace(/\/+$/, ''), ac = new AbortController(); let stopped = false;
      const hdr = { 'Content-Type': 'application/json', ...(cfg.token ? { 'X-Auth-Token': cfg.token } : {}) };
      const promise = (async () => {
        const prep = prepare(lang, code); if (prep.note.length) o.out(`ℹ Tự chỉnh mã để chạy được: ${prep.note.join('; ')}.\n`);
        o.status(`Đang gửi mã tới máy chủ ${new URL(base).host}…`);
        try {
          const r = await fetch(`${base}/submissions?base64_encoded=true&wait=false`, { method: 'POST', headers: hdr, signal: ac.signal,
            body: JSON.stringify({ language_id: J0[lang], source_code: b64(prep.code), stdin: b64(stdin || ''), cpu_time_limit: 5, wall_time_limit: 10 }) });
          if (!r.ok) throw new Error(r.status === 429 ? 'Máy chủ báo quá nhiều yêu cầu (giới hạn của máy chủ công cộng) — thử lại sau ít phút hoặc đổi sang máy chủ riêng.' : `Máy chủ trả về lỗi ${r.status}`);
          const { token } = await r.json(); o.status('Đang biên dịch và chạy…');
          for (let k = 0; k < 40 && !stopped; k++) {
            await new Promise(ok => setTimeout(ok, k < 3 ? 600 : 1000));
            const g = await fetch(`${base}/submissions/${token}?base64_encoded=true&fields=stdout,stderr,compile_output,message,status,time,memory`, { headers: hdr, signal: ac.signal });
            const j = await g.json(); if (!j.status || j.status.id <= 2) continue;
            const out = unb64(j.stdout), err = unb64(j.stderr), comp = unb64(j.compile_output), msg = unb64(j.message);
            if (comp) o.err((j.status.id === 6 ? '⚙ Lỗi biên dịch:\n' : '') + comp + '\n'); if (out) o.out(out); if (err) o.err(err); if (msg && !err) o.err(msg + '\n');
            if (j.status.id === 5) o.err('\n⏱ Quá thời gian chạy — chương trình bị dừng (vòng lặp vô hạn hoặc đang chờ nhập dữ liệu?).\n');
            else if (j.status.id > 3 && j.status.id !== 6 && !err && !msg) o.err(`\n${j.status.description}\n`);
            if (j.time) o.status(`${j.status.id === 3 ? '✔ Xong' : '✘ ' + j.status.description} · ${j.time}s`);
            return j.status.id === 3 ? 'done' : j.status.id === 5 ? 'timeout' : 'error';
          }
          if (stopped) return 'stopped'; o.err('Quá thời gian chờ kết quả từ máy chủ.\n'); return 'timeout';
        } catch (e) {
          if (stopped) return 'stopped';
          o.err((e.name === 'TypeError' ? 'Không kết nối được máy chủ chạy code: ' + base + '\nKiểm tra Internet, hoặc đổi máy chủ ở phần “Cài đặt máy chủ” bên dưới.' : e.message) + '\n'); return 'error';
        }
      })();
      return { promise, stop: () => { stopped = true; ac.abort(); } };
    };
  }

  /* ---------- Giao diện ô chạy code ---------- */
  const RUN = { python: runPy, javascript: runJs, sql: runSql, ...Object.fromEntries(Object.keys(J0).map(l => [l, runRemote(l)])) };
  const LBL = { python: 'Python', javascript: 'JavaScript', sql: 'SQL (SQLite)', c: 'C', cpp: 'C++', java: 'Java', csharp: 'C#', pascal: 'Pascal', php: 'PHP', go: 'Go', rust: 'Rust' };
  const REMOTE = l => l in J0;
  function panel(lang, code, opt = {}) {
    const d = document.createElement('div'); d.className = 'runner'; d.dataset.nohl = '';
    const needIn = lang !== 'sql';
    d.innerHTML = `<div class="runner-head"><b>▶ Chạy thử · ${LBL[lang]}</b><span class="muted">Sửa code thoải mái — bài giảng gốc không bị đổi</span>${opt.close ? '<button class="mini" data-r="close">✕ Đóng</button>' : ''}</div>
      <textarea class="ed" spellcheck="false" rows="${Math.min(18, Math.max(5, code.split('\n').length + 1))}"></textarea>
      ${needIn ? `<details><summary>Dữ liệu nhập (stdin) cho input() / scanf / cin / Scanner — mỗi dòng một lần nhập</summary><textarea class="stdin" rows="2" spellcheck="false" placeholder="Ví dụ:\n5\nAn"></textarea></details>` + (REMOTE(lang) ? '<details class="srv"><summary>⚙ Cài đặt máy chủ chạy code</summary><p class="muted">' + LBL[lang] + ' được biên dịch trên máy chủ <b>Judge0</b> nên <b>mã sẽ được gửi qua Internet</b>. Có thể dùng máy chủ riêng của bạn (Judge0 tự dựng).</p><div class="row"><input class="srv-url" placeholder="https://ce.judge0.com" size="34"><input class="srv-tok" placeholder="X-Auth-Token (nếu có)" size="20"><button class="mini" data-r="savesrv">Lưu</button></div></details>' : '') : '<div class="row"><button class="mini" data-r="demo">📦 Nạp CSDL mẫu (SINHVIEN, LOP, MONHOC, KETQUA)</button><button class="mini" data-r="resetdb">🗑 Xóa CSDL</button></div><p class="muted sqlnote">SQL chạy bằng SQLite nên một số cú pháp SQL Server/MySQL không chạy được (đã tự bỏ GO, USE, đổi TOP→LIMIT, GETDATE…).</p>'}
      <div class="row"><button data-r="run">▶ Chạy <small>Ctrl+Enter</small></button><button class="ghost" data-r="stop" disabled>■ Dừng</button><button class="ghost" data-r="reset">↺ Đặt lại code</button><span class="status muted"></span></div>
      <div class="out"></div>`;
    const ed = d.querySelector('.ed'), out = d.querySelector('.out'), st = d.querySelector('.status'), runB = d.querySelector('[data-r=run]'), stopB = d.querySelector('[data-r=stop]'); ed.value = code;
    if (REMOTE(lang)) { const sv = server(); d.querySelector('.srv-url').value = sv.url; d.querySelector('.srv-tok').value = sv.token || ''; }
    let cur = null, printed = false;
    const o = { out: t => { printed = true; add(t, ''); }, err: t => { printed = true; add(t, 'err'); }, html: h => { printed = true; out.insertAdjacentHTML('beforeend', h); }, status: t => st.textContent = t };
    function add(t, cls) { const last = out.lastElementChild; if (last && last.tagName === 'PRE' && last.className === cls) last.textContent += t; else { const p = document.createElement('pre'); p.className = cls; p.textContent = t; out.append(p); } }
    async function run() {
      if (cur) return; out.innerHTML = ''; printed = false; runB.disabled = true; stopB.disabled = false; opt.onCode && opt.onCode(ed.value);
      cur = RUN[lang](ed.value, d.querySelector('.stdin')?.value || '', o); const r = await cur.promise; cur = null;
      runB.disabled = false; stopB.disabled = true; st.textContent = r === 'done' ? '✔ Xong' : r === 'stopped' ? '■ Đã dừng' : r === 'timeout' ? '⏱ Hết thời gian' : '✘ Có lỗi';
      if (!printed && r === 'done') out.innerHTML = '<p class="muted">(Chạy xong, chương trình không in gì ra.)</p>';
    }
    d.onclick = async e => {
      const b = e.target.closest('[data-r]'); if (!b) return; const r = b.dataset.r;
      if (r === 'run') run(); else if (r === 'stop') cur && cur.stop(); else if (r === 'reset') ed.value = code;
      else if (r === 'close') { cur && cur.stop(); d.remove(); }
      else if (r === 'savesrv') { const pl = Store.get('kt_play_v1', {}); pl.server = { url: d.querySelector('.srv-url').value.trim() || DEFAULT_SERVER, token: d.querySelector('.srv-tok').value.trim() }; Store.set('kt_play_v1', pl); o.status('Đã lưu máy chủ.'); }
      else if (r === 'demo' || r === 'resetdb') { try { if (r === 'resetdb') { DBH && DBH.close(); DBH = null; await getDb(); o.status('Đã xóa CSDL.'); } else { (await getDb()).exec(DEMO); o.status('Đã nạp CSDL mẫu — thử: SELECT * FROM SINHVIEN;'); } } catch (x) { o.status(x.message.includes('already exists') ? 'CSDL mẫu đã được nạp rồi.' : x.message); } }
    };
    ed.onkeydown = e => {
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '    '); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
    };
    d.kill = () => cur && cur.stop();
    return d;
  }
  // mở ô chạy ngay dưới khối code trong bài học (bấm lần nữa để đóng)
  function open(box, lang, code) {
    if (!RUN[lang]) return; const old = box.nextElementSibling;
    if (old && old.classList.contains('runner')) { old.remove(); return; }
    const p = panel(lang, code, { close: true }); box.after(p); p.querySelector('.ed').focus({ preventScroll: true });
  }
  return { open, panel, pyKill, prepare, LBL, REMOTE };
})();

/* ================= Trang "Chạy code" (sân chơi) ================= */
Pages.chaycode = args => {
  const SAMPLE = {
    python: '# Python chạy ngay trong trình duyệt\nten = input("Tên bạn là gì? ")\nprint("Xin chào,", ten)\n\nfor i in range(1, 6):\n    print(i, "bình phương =", i ** 2)\n',
    javascript: '// JavaScript\nconst ds = [5, 3, 8, 1];\nconsole.log("Sắp xếp:", [...ds].sort((a, b) => a - b));\nconsole.log("Tổng:", ds.reduce((s, x) => s + x, 0));\n',
    sql: '-- Bấm "Nạp CSDL mẫu" rồi chạy thử\nSELECT sv.HoTen, l.TenLop, ROUND(AVG(kq.Diem), 2) AS DiemTB\nFROM SINHVIEN sv\nJOIN LOP l ON l.MaLop = sv.MaLop\nJOIN KETQUA kq ON kq.MaSV = sv.MaSV\nGROUP BY sv.MaSV\nORDER BY DiemTB DESC;\n',
    c: '#include <stdio.h>\n\nint main() {\n    int n;\n    printf("Nhap n: ");\n    scanf("%d", &n);\n    int s = 0;\n    for (int i = 1; i <= n; i++) s += i;\n    printf("Tong 1..%d = %d\\n", n, s);\n    return 0;\n}\n',
    cpp: '#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    vector<int> a = {5, 3, 8, 1};\n    int tong = 0;\n    for (int x : a) tong += x;\n    cout << "Tong = " << tong << endl;\n    return 0;\n}\n',
    java: 'public class Main {\n    public static void main(String[] args) {\n        java.util.Scanner in = new java.util.Scanner(System.in);\n        System.out.print("Nhap ten: ");\n        String ten = in.hasNextLine() ? in.nextLine() : "ban";\n        System.out.println("Xin chao, " + ten);\n    }\n}\n',
    csharp: 'using System;\n\nclass Program {\n    static void Main() {\n        for (int i = 1; i <= 5; i++)\n            Console.WriteLine($"{i} binh phuong = {i * i}");\n    }\n}\n',
    pascal: 'program Chao;\nvar i: integer;\nbegin\n  for i := 1 to 5 do\n    writeln(i, \' binh phuong = \', i * i);\nend.\n',
    php: '<?php\n$ds = [5, 3, 8, 1];\nsort($ds);\necho "Sap xep: " . implode(", ", $ds) . "\\n";\n',
    go: 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfor i := 1; i <= 5; i++ {\n\t\tfmt.Println(i, "binh phuong =", i*i)\n\t}\n}\n',
    rust: 'fn main() {\n    for i in 1..=5 {\n        println!("{} binh phuong = {}", i, i * i);\n    }\n}\n'
  };
  const GROUPS = [['Chạy ngay trong trình duyệt (không cần máy chủ)', ['python', 'javascript', 'sql']], ['Chạy trên máy chủ Judge0 (cần Internet)', ['c', 'cpp', 'java', 'csharp', 'pascal', 'php', 'go', 'rust']]];
  const saved = Store.get('kt_play_v1', {}); let lang = SAMPLE[args[0]] ? args[0] : (saved.lang || 'python');
  app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="box"><h2>▶ Chạy code trực tiếp</h2>
    <p class="muted"><b>Python, JavaScript, SQL</b> chạy ngay trong trình duyệt (lần đầu cần Internet để tải trình chạy, Python ~10 MB). <b>C, C++, Java, C#, Pascal, PHP, Go, Rust</b> được biên dịch trên máy chủ Judge0 — mã của bạn sẽ được gửi qua Internet.</p>
    <div class="form inline"><label>Ngôn ngữ<select id="plang">${GROUPS.map(([g, ls]) => `<optgroup label="${escA(g)}">${ls.map(l => `<option value="${l}"${l === lang ? ' selected' : ''}>${Runner.LBL[l]}</option>`).join('')}</optgroup>`).join('')}</select></label></div><div id="pg"></div></div>`;
  let cur = null;
  const mount = () => {
    if (cur) cur.kill();
    cur = Runner.panel(lang, (saved[lang] ?? SAMPLE[lang]), { onCode: c => { const st = Store.get('kt_play_v1', {}); st[lang] = saved[lang] = c; st.lang = lang; Store.set('kt_play_v1', st); } });
    cur.querySelector('.runner-head .muted').textContent = 'Code được lưu tự động khi bạn bấm Chạy'; $('#pg').replaceChildren(cur);
  };
  $('#plang').onchange = e => { lang = e.target.value; mount(); };
  mount(); Page.cleanup = () => cur && cur.kill();
};
