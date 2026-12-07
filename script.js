const $ = s => document.querySelector(s), app = $('#app');
const DB = {}, INDEX = [];
let hl = '';
const esc = t => t.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const norm = s => [...s].map(c => { const b = c.normalize('NFD')[0].toLowerCase(); return b === 'đ' ? 'd' : b; }).join('');
const drive = id => `https://drive.google.com/file/d/${id}/view`;
const HEAD = /^\s*(\d+\.\d+(\.\d+)?)\.?\s+([^\d\s.].{2,90})$/;

async function xml(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url);
  return new DOMParser().parseFromString(await r.text(), 'application/xml');
}
const BASE_INDEX = [];     // danh sách môn gốc (monhoc.xml); INDEX = gốc + chỉnh sửa của người dùng (xem user.js)
async function loadIndex() {
  const d = await xml('data/monhoc.xml');
  [...d.querySelectorAll('mon')].forEach(m => BASE_INDEX.push({ id: m.getAttribute('id'), ten: m.getAttribute('ten'), nhom: m.getAttribute('nhom'),
    drive: m.getAttribute('drive'), sochuong: +m.getAttribute('sochuong'), mota: m.querySelector('mota').textContent }));
  await Manifest.load(); refreshIndex();
}
function refreshIndex() {
  const D = User.db; INDEX.length = 0;
  BASE_INDEX.filter(m => !D.sdel.includes(m.id)).forEach(m => {
    const L = D.lessons[m.id]; INDEX.push({ ...m, ...(D.smeta[m.id] || {}), sochuong: m.sochuong + (L ? L.add.length - L.del.length : 0) });
  });
  Object.values(D.subjects).forEach(s => INDEX.push({ id: s.id, ten: s.ten, nhom: s.nhom, mota: s.mota, drive: '', custom: true, sochuong: D.lessons[s.id]?.add.length || 0 }));
}
async function loadSubject(id) {
  if (DB[id]) return DB[id];
  const meta = INDEX.find(x => x.id === id); if (!meta) throw new Error('Không có môn ' + id);
  let bai = [], nguon = '';
  if (!meta.custom) {
    const d = await xml(`data/${id}.xml`), m = d.querySelector('mon'); nguon = m.getAttribute('nguon');
    bai = [...m.querySelectorAll('baihoc')].map(b => ({ stt: +b.getAttribute('stt'), tieude: b.getAttribute('tieude'), nd: b.textContent,
      pdf: b.getAttribute('pdf'), trang: b.getAttribute('trang'), den: b.getAttribute('den'), bt: [] }));
    [...m.querySelectorAll('baitap')].forEach(t => (bai[Math.max(1, +t.getAttribute('bai')) - 1] || bai[0]).bt.push({ de: t.getAttribute('de'), da: t.getAttribute('dapan'), loai: t.getAttribute('loai') }));
  }
  const ML = User.mergeLessons(id, bai), hiddenCards = User.mergeCards(id, ML.bai);     // áp dụng phần người dùng đã thêm/sửa/xóa
  return DB[id] = { ...meta, nguon, bai: ML.bai, maxStt: ML.maxStt, deletedLessons: ML.deleted, hiddenCards };
}
const lessonOf = (m, stt) => m.bai.find(b => b.stt == stt);

function home() {
  const groups = [...new Set(INDEX.map(m => m.nhom))];
  app.innerHTML = homeExtras() + `<div class="row"><button data-ui="subject-add">➕ Thêm môn học</button><a class="btn ghost" href="#/quanly">⚙ Quản lý bài giảng & câu hỏi</a></div>` +
    groups.map(g => `<h2>${esc(g)}</h2><div class="grid">` + INDEX.filter(m => m.nhom === g).map(m =>
    `<a class="card" href="#/mon/${m.id}"><span class="tag">${esc(g)}${m.custom ? ' · môn của bạn' : ''}</span><h3>${esc(m.ten)}</h3><div class="muted">${m.sochuong} bài học${m.custom ? '' : ' · có bài tập từng bài'}</div></a>`).join('') + '</div>').join('');
}

async function subject(id, n) {
  const m = await loadSubject(id);
  if (!n) {
    app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="box"><h2>${esc(m.ten)}</h2><p>${esc(m.mota || '')}</p>
      ${m.drive ? `<a href="${drive(m.drive)}" target="_blank" rel="noopener">Tài liệu gốc (Google Drive)</a>` : ''}
      <div class="row tools"><button class="sm ghost" data-ui="subject-edit" data-mon="${id}">✏️ Sửa môn học</button><button class="sm danger" data-ui="subject-del" data-mon="${id}">🗑 Xóa môn học</button></div></div>
      <h3>Danh sách bài học (${m.bai.length}) <button class="sm" data-ui="lesson-add" data-mon="${id}">➕ Thêm bài học</button></h3><div class="grid">` +
      m.bai.map(b => `<a class="card" href="#/mon/${id}/${b.stt}"><h4>${esc(b.tieude)}</h4><div class="muted">${b.bt.length} bài tập${b.added ? ' · bài của bạn' : b.edited ? ' · đã sửa' : ''}</div></a>`).join('') + '</div>' +
      (m.bai.length ? '' : '<p class="muted">Môn này chưa có bài học nào. Bấm “Thêm bài học” để bắt đầu.</p>');
    return scrollTo(0, 0);
  }
  const b = lessonOf(m, n); if (!b) return subject(id);
  const idx = m.bai.indexOf(b), prev = m.bai[idx - 1], next = m.bai[idx + 1];
  const side = `<div class="box side"><a href="#/mon/${id}"><b>${esc(m.ten)}</b></a>` + m.bai.map(x => `<a class="${x.stt == n ? 'on' : ''}" href="#/mon/${id}/${x.stt}">${esc(x.tieude)}</a>`).join('') +
    `<a href="#" data-ui="lesson-add" data-mon="${id}" style="color:#1f3a8a;font-weight:600">➕ Thêm bài học</a></div>`;
  const R = renderLesson(b.pdf ? (b.extra || '') : b.nd, id, b.stt), hs = b.pdf ? [] : R.hs, body = R.html;
  let content;
  if (b.pdf) content = `<p class="muted">File PDF gốc của môn này bị lỗi font tiếng Việt nên không trích chữ được; bài học được hiển thị trực tiếp từ PDF (trang ${b.trang}–${b.den}).</p><iframe src="${b.pdf}#page=${b.trang}"></iframe>` +
    (b.extra ? `<h3>Ghi chú bổ sung của bạn</h3><div class="txt" id="lt">${body}</div>` : '');
  else content = (hs.length ? `<details><summary>Mục lục bài học (${hs.length} mục)</summary>${hs.map(h => `<a href="javascript:document.getElementById('h${h[0]}').scrollIntoView()">${esc(h[1])}</a>`).join('')}</details>` : '') +
    (b.nd.trim() ? `<div class="txt" id="lt">${body}</div>` : '<p class="muted">Bài học này chưa có nội dung. Bấm “Sửa bài” để viết nội dung và chèn ảnh.</p>');
  const toolBar = `<div class="row tools"><button class="sm ghost" data-ui="lesson-edit" data-mon="${id}" data-stt="${b.stt}">✏️ Sửa bài${b.pdf ? ' (ghi chú bổ sung)' : ''}</button><button class="sm danger" data-ui="lesson-del" data-mon="${id}" data-stt="${b.stt}">🗑 Xóa bài</button></div>`;
  const myQ = (User.db.mcq[id] || []).filter(q => q.stt == b.stt);
  const ex = `<div class="box"><h3>Bài tập (${b.bt.length}) ${b.bt.length ? `<a class="btn sm" href="#/luyentap/${id}/${b.stt}">🃏 Flashcard chương này</a> <a class="btn sm" href="#/luyentap/${id}/${b.stt}/mcq">✅ Trắc nghiệm chương này</a>` : ''}
    <button class="sm" data-ui="q-add" data-mon="${id}" data-stt="${b.stt}">➕ Tạo thẻ / câu hỏi</button></h3>` + b.bt.map((t, i) => `<div style="margin:12px 0" data-ex="${escA(t.id)}"><span class="tag">${LOAI(t.loai)} ${i + 1}</span>
    <span class="itools"><button class="mini ghost" data-ui="card-edit" data-id="${escA(t.id)}">✏️ Sửa</button><button class="mini danger" data-ui="card-del" data-id="${escA(t.id)}">🗑 Xóa</button></span><p style="margin:4px 0">${esc(t.de)}</p>
    <button onclick="this.nextElementSibling.style.display='block'">Xem gợi ý</button><div class="ans">${esc(t.da)}</div></div>`).join('') +
    (b.bt.length ? '' : '<p class="muted">Chương này chưa có thẻ nào.</p>') +
    (myQ.length ? `<details style="margin-top:12px"><summary>Câu trắc nghiệm do bạn tạo (${myQ.length})</summary>${myQ.map(q => `<div style="margin:10px 0"><b>${esc(q.q)}</b><div class="muted">${q.o.map((o, k) => `${L4[k]}. ${esc(o)}${k === q.a ? ' ✔' : ''}`).join(' · ')}</div>
      <button class="mini ghost" data-ui="mcq-edit" data-id="${escA(q.id)}">✏️ Sửa</button> <button class="mini danger" data-ui="mcq-del" data-id="${escA(q.id)}">🗑 Xóa</button></div>`).join('')}</details>` : '') + '</div>';
  app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="layout">${side}<div><div class="box"><h2>${esc(b.tieude)}</h2>${toolBar}${content}</div>${ex}
    <div class="nav">${prev ? `<a class="btn" href="#/mon/${id}/${prev.stt}">← ${esc(prev.tieude)}</a>` : '<span></span>'}${next ? `<a class="btn" href="#/mon/${id}/${next.stt}">${esc(next.tieude)} →</a>` : ''}</div></div></div>`;
  if (hl) { const nb = norm(hl), pre = $('.txt'); if (pre) markIn(pre, nb); const f = $('mark'); f ? f.scrollIntoView({ block: 'center' }) : scrollTo(0, 0); } else scrollTo(0, 0);
  hl = '';
  enhanceLesson(id, n, m, b);
}
function markIn(root, nb) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  nodes.forEach(n => { const nt = norm(n.nodeValue); let i = nt.indexOf(nb); if (i < 0) return; const fr = document.createDocumentFragment(); let last = 0;
    while (i >= 0) { fr.append(n.nodeValue.slice(last, i)); const mk = document.createElement('mark'); mk.textContent = n.nodeValue.slice(i, i + nb.length); fr.append(mk); last = i + nb.length; i = nt.indexOf(nb, last); }
    fr.append(n.nodeValue.slice(last)); n.replaceWith(fr); });
}

async function search(kw) {
  app.innerHTML = '<p>Đang tìm...</p>';
  const all = await Promise.all(INDEX.map(m => loadSubject(m.id))), nk = norm(kw), hits = [];
  all.forEach(m => {
    if (norm(m.ten).includes(nk)) hits.push({ m, loai: 'Môn học', t: m.ten, href: `#/mon/${m.id}` });
    m.bai.forEach(b => {
      const nt = norm(b.tieude), nd = norm(b.nd), i = nd.indexOf(nk);
      if (nt.includes(nk) || i >= 0) hits.push({ m, loai: 'Bài học', t: b.tieude, href: `#/mon/${m.id}/${b.stt}`, s: i >= 0 ? b.nd.slice(Math.max(0, i - 60), i + 120).replace(/\s+/g, ' ') : '' });
      b.bt.forEach((t, k) => { if (norm(t.de).includes(nk)) hits.push({ m, loai: 'Bài tập', t: t.de.slice(0, 160), href: `#/mon/${m.id}/${b.stt}`, s: b.tieude }); });
    });
  });
  const mk = s => { const ns = norm(s), i = ns.indexOf(nk); return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + nk.length)) + '</mark>' + esc(s.slice(i + nk.length)); };
  app.innerHTML = `<h2>Kết quả cho "${esc(kw)}": ${hits.length}${hits.length > 100 ? ' (hiển thị 100 đầu)' : ''}</h2>` + (hits.slice(0, 100).map(h =>
    `<a class="hit" href="${h.href}" data-kw="${kw.replace(/"/g, '&quot;')}"><span class="tag">${esc(h.m.ten)} · ${h.loai}</span><br><b>${mk(h.t)}</b>${h.s ? `<div class="muted">…${mk(h.s)}…</div>` : ''}</a>`).join('') || '<p>Không tìm thấy.</p>');
}

document.addEventListener('click', e => {
  const a = e.target.closest('a.hit'); if (!a) return;
  e.preventDefault(); hl = a.dataset.kw; $('#q').value = '';
  const h = a.getAttribute('href');
  if (location.hash === h) route(); else location.hash = h;
});

function route() {
  Page.leave();
  const q = $('#q').value.trim();
  if (q.length >= 2) return search(q);
  const p = location.hash.split('/');
  Nav.mark(p[1]);
  if (p[1] === 'mon') return subject(p[2], +p[3] || 0);
  else if (Pages[p[1]]) return Pages[p[1]](p.slice(2));
  else home();
}
let tm; $('#q').addEventListener('input', () => { clearTimeout(tm); hl = ''; tm = setTimeout(route, 250); });
window.addEventListener('hashchange', () => { $('#q').value = ''; route(); });
loadIndex().then(route).catch(e => { console.error(e); app.innerHTML = '<p>Không tải được dữ liệu. Hãy chạy <b>python -m http.server 8080</b> trong thư mục KIENTHUCCNTT rồi mở http://localhost:8080</p>'; });
