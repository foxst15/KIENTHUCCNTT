/* ===== Tính năng 13, 14: tô sáng + ghi chú trên văn bản · hiển thị code đẹp (highlight.js) + Copy code ===== */
const LANGNAME = { python: 'Python', java: 'Java', csharp: 'C#', cpp: 'C++', c: 'C', sql: 'SQL', javascript: 'JavaScript' };
const RUNNABLE = ['python', 'sql', 'javascript', 'c', 'cpp', 'java', 'csharp'];
const COLORS = [['y', 'Vàng'], ['g', 'Xanh lá'], ['b', 'Xanh dương'], ['p', 'Hồng']];
const HLJS = ['https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js', 'https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js'];
const HLCSS = 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css';

// Khối ảnh trong bài: ảnh do người dùng gắn vào "Hình x.y", ảnh có sẵn (data/hinhanh.json) hoặc ô trống mời thêm ảnh
function figHTML(mon, stt, lab) {
  const at = `data-nohl data-mon="${mon}" data-stt="${stt}" data-slot="${lab}"`, mine = User.slot(mon, stt, lab), pre = Manifest.get(mon, stt, lab);
  if (mine) return `<figure class="fig" ${at}><img data-iid="${mine}" alt="${figName(lab)}"><div class="figtools"><button class="mini ghost" data-ui="fig-replace">🔄 Đổi ảnh</button><button class="mini danger" data-ui="fig-del">🗑 Xóa ảnh</button></div></figure>`;
  if (pre) return `<figure class="fig" ${at}><img data-src="${escA(pre)}" alt="${figName(lab)}"><div class="figtools"><button class="mini ghost" data-ui="fig-replace">🔄 Thay bằng ảnh của tôi</button></div></figure>`;
  return `<div class="figslot" ${at} tabindex="0"><button class="mini ghost" data-ui="fig-add">🖼 Thêm ảnh cho ${figName(lab)}</button><span class="muted"> hoặc kéo-thả / dán ảnh (Ctrl+V) vào ô này</span></div>`;
}

// Thay cho đoạn dựng nội dung cũ trong script.js: tách khối code, giữ nguyên cách nhận diện mục lục; thêm ảnh
function renderLesson(text, monId, stt) {
  const segs = CodeDetect.split(text, CodeDetect.langOf(monId)), hs = [], seen = {}; let ln = 0, html = '';
  segs.forEach(s => {
    if (s.type === 'code') {
      html += `<div class="codebox" data-lang="${s.lang}"><div class="codebar" data-nohl><span class="lang">${LANGNAME[s.lang] || s.lang}</span><span class="sp"></span>` +
        `<button class="mini" data-act="copy">📋 Copy code</button>${RUNNABLE.includes(s.lang) ? '<button class="mini run" data-act="run">▶ Chạy thử</button>' : ''}</div>` +
        `<pre><code class="language-${s.lang}">${esc(s.text)}</code></pre></div>`;
      return;
    }
    const lines = s.text.split('\n'), out = [];
    for (let li = 0; li < lines.length; li++) {
      const l = lines[li], i = ln++;
      if (HEAD.test(l) && !l.includes('....')) { hs.push([i, l.trim()]); out.push(`<h4 id="h${i}">${esc(l.trim())}</h4>`); continue; }
      let m;
      if ((m = IMG_TAG.exec(l))) { out.push(`<figure class="fig" data-nohl><img data-iid="${escA(m[1])}" alt="${escA(m[2] || 'Hình minh họa')}">${m[2] ? `<figcaption>${esc(m[2])}</figcaption>` : ''}</figure>`); continue; }
      if ((m = IMG_MD.exec(l))) { out.push(`<figure class="fig" data-nohl><img data-src="${escA(m[2])}" alt="${escA(m[1])}">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>`); continue; }
      const lab = stt != null && figLabel(l);
      if (lab && !seen[lab]) {
        seen[lab] = 1; let tail = '';
        if (lab[0] === 'b') {                    // "Bảng x.y": thân bảng (chữ đã canh cột bằng dấu cách) giữ nguyên cột, cuộn ngang thay vì xuống dòng lung tung
          let e = li + 1, blank = 0, last = li;
          while (e < lines.length) { const t = lines[e]; if (!t.trim()) { if (++blank > 2) break; e++; continue; } blank = 0; if (t.trim().length >= 60 && !/\S {3,}\S/.test(t) || figLabel(t) || HEAD.test(t)) break; last = e; e++; }
          while (last > li && /^\s*-?\s*\d+\s*-?\s*$/.test(lines[last])) last--;                    // bỏ số trang cuối bảng
          const body = lines.slice(li + 1, last + 1);
          if (body.some(t => t.trim())) { tail = '<div class="tbltext">' + body.map(esc).join('\n') + '</div>'; ln += body.length; li = last; }
        }
        out.push(lab[0] === 'b' ? esc(l) + figHTML(monId, stt, lab) + (tail && '\n' + tail) : figHTML(monId, stt, lab) + esc(l)); continue;      // hình nằm trên chú thích, bảng nằm dưới chú thích
      }
      out.push(esc(l));
    }
    html += out.join('\n');
  });
  return { html, hs };
}

const Reader = {
  key: null, focusId: null, pending: null, popId: null,
  root: () => document.getElementById('lt'),
  list() { return Store.get('kt_hl_v1', {})[this.key] || []; },
  put(arr) { const all = Store.get('kt_hl_v1', {}); if (arr.length) all[this.key] = arr; else delete all[this.key]; Store.set('kt_hl_v1', all); },

  /* ---- văn bản & vị trí (bỏ qua mọi thứ gắn data-nohl như nút, ô chạy code) ---- */
  nodes(root) {
    const out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('[data-nohl]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    while (w.nextNode()) out.push(w.currentNode); return out;
  },
  clearHL(root) { root.querySelectorAll('mark.hl').forEach(m => m.replaceWith(...m.childNodes)); root.normalize(); },
  locate(full, h) {
    if (full.slice(h.s, h.e) === h.t) return [h.s, h.e];
    let best = -1, i = full.indexOf(h.t);                       // nội dung bài đổi nhẹ -> tìm lại đúng đoạn đã tô
    while (i >= 0) { if (best < 0 || Math.abs(i - h.s) < Math.abs(best - h.s)) best = i; i = full.indexOf(h.t, i + 1); }
    return best < 0 ? null : [best, best + h.t.length];
  },
  wrap(root, s, e, h) {
    let pos = 0;
    for (const n of this.nodes(root)) {
      const L = n.nodeValue.length, a = Math.max(s, pos), b = Math.min(e, pos + L);
      if (b > a) {
        let t = n; if (b - pos < L) t.splitText(b - pos); if (a - pos > 0) t = t.splitText(a - pos);
        const mk = document.createElement('mark'); mk.className = `hl hl-${h.c}${h.n ? ' has-note' : ''}`; mk.dataset.hid = h.id; if (h.n) mk.title = h.n;
        t.replaceWith(mk); mk.append(t);
      }
      pos += L;
    }
  },
  applyHL(root) {
    this.clearHL(root); const full = this.nodes(root).map(n => n.nodeValue).join('');
    [...this.list()].sort((a, b) => a.ts - b.ts).forEach(h => { const p = this.locate(full, h); if (p) this.wrap(root, p[0], p[1], h); });
  },
  selInfo(root) {
    const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) return null;
    const r = sel.getRangeAt(0); if (!root.contains(r.commonAncestorContainer)) return null;
    let pos = 0, s = -1, e = -1, full = '';
    for (const n of this.nodes(root)) {
      const L = n.nodeValue.length; full += n.nodeValue;
      if (r.intersectsNode(n)) { const a = n === r.startContainer ? r.startOffset : 0, b = n === r.endContainer ? r.endOffset : L; if (b > a) { if (s < 0) s = pos + a; e = pos + b; } }
      pos += L;
    }
    if (s < 0) return null;
    while (s < e && /\s/.test(full[s])) s++; while (e > s && /\s/.test(full[e - 1])) e--;
    return e - s >= 2 ? { s, e, t: full.slice(s, e), rect: r.getBoundingClientRect() } : null;
  },

  /* ---- thanh công cụ nổi khi bôi đen ---- */
  tool() {
    if (this._t) return this._t;
    const d = this._t = document.createElement('div'); d.id = 'hl-tool';
    d.innerHTML = COLORS.map(c => `<button class="dot hl-${c[0]}" data-c="${c[0]}" title="Tô màu ${c[1]}"></button>`).join('') + '<button class="note" data-note>📝 Ghi chú</button>';
    document.body.append(d); d.onmousedown = e => e.preventDefault();
    d.onclick = e => { const b = e.target.closest('button'); if (b) this.create(b.dataset.c || 'y', 'note' in b.dataset); };
    return d;
  },
  hideTool() { if (this._t) this._t.style.display = 'none'; },
  onSel() {
    const root = this.root(), info = root && this.selInfo(root);
    if (!info) return this.hideTool();
    this.pending = info; const d = this.tool(); d.style.display = 'flex';
    const w = d.offsetWidth, below = matchMedia('(pointer:coarse)').matches || info.rect.top < 56;
    d.style.top = Math.max(8, Math.min(innerHeight - 50, below ? info.rect.bottom + 12 : info.rect.top - 46)) + 'px';
    d.style.left = Math.max(8, Math.min(innerWidth - w - 8, info.rect.left + info.rect.width / 2 - w / 2)) + 'px';
  },
  create(c, withNote) {
    const p = this.pending, root = this.root(); if (!p || !root) return;
    const h = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), s: p.s, e: p.e, t: p.t, c, n: '', ts: Date.now() };
    this.put([...this.list(), h]); getSelection().removeAllRanges(); this.hideTool(); this.pending = null; this.applyHL(root);
    if (withNote) { const m = root.querySelector(`mark[data-hid="${h.id}"]`); if (m) this.openPop(h.id, m, true); }
  },

  /* ---- cửa sổ sửa ghi chú / đổi màu / xóa ---- */
  openPop(id, anchor, focus) {
    this.closePop(); const h = this.list().find(x => x.id === id); if (!h) return; this.popId = id;
    const d = this._p = document.createElement('div'); d.id = 'hl-pop';
    d.innerHTML = `<div class="snip">${esc(h.t.length > 90 ? h.t.slice(0, 90) + '…' : h.t)}</div><div class="colors">${COLORS.map(c => `<button class="dot hl-${c[0]}${c[0] === h.c ? ' sel' : ''}" data-c="${c[0]}" title="${c[1]}"></button>`).join('')}</div>` +
      `<textarea rows="3" placeholder="Ghi chú của bạn...">${esc(h.n || '')}</textarea><div class="row"><button class="mini danger" data-del>🗑 Xóa tô sáng</button><button class="mini" data-ok>Xong</button></div>`;
    document.body.append(d);
    const r = anchor.getBoundingClientRect(), w = d.offsetWidth;
    d.style.top = Math.min(innerHeight - d.offsetHeight - 8, r.bottom + 8) + 'px'; d.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    const ta = d.querySelector('textarea'); let tm;
    ta.oninput = () => { clearTimeout(tm); tm = setTimeout(() => this.patch(id, { n: ta.value.trim() }), 300); };
    d.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.c) { this.patch(id, { c: b.dataset.c }); d.querySelectorAll('.dot').forEach(x => x.classList.toggle('sel', x === b)); this.applyHL(this.root()); }
      else if (b.hasAttribute('data-del')) { this.put(this.list().filter(x => x.id !== id)); this.closePop(); this.applyHL(this.root()); }
      else this.closePop();
    };
    if (focus) ta.focus();
  },
  patch(id, o) { this.put(this.list().map(x => x.id === id ? { ...x, ...o } : x)); },
  closePop() {
    if (!this._p) return; const ta = this._p.querySelector('textarea'), id = this.popId;
    if (ta && id) this.patch(id, { n: ta.value.trim() });
    this._p.remove(); this._p = null; this.popId = null; const r = this.root(); if (r) this.applyHL(r);
  },

  /* ---- code: Copy, Chạy thử ---- */
  async copy(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    const old = btn.textContent; btn.textContent = '✔ Đã chép'; setTimeout(() => btn.textContent = old, 1500);
  },
  hljsP: null,
  async syntax(root) {
    const codes = [...root.querySelectorAll('.codebox code')]; if (!codes.length) return;
    try {
      this.hljsP ||= (async () => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = HLCSS; document.head.append(l); await loadScript(HLJS); return window.hljs; })();
      const h = await this.hljsP; if (!root.isConnected) return;
      this.clearHL(root); codes.forEach(c => { if (!c.dataset.highlighted) { try { h.highlightElement(c); } catch { } } }); this.applyHL(root);
    } catch { /* offline: code vẫn hiển thị bình thường, chỉ không có màu */ }
  },

  /* ---- bài tập: nút "Chưa hiểu / Đã hiểu" -> ôn tập ngắt quãng ---- */
  rateUI() {
    document.querySelectorAll('[data-ex]').forEach(div => {
      const id = div.dataset.ex, ans = div.querySelector('.ans'); if (!ans || ans.querySelector('.rate')) return;
      const lab = () => { const c = SRS.all()[id]; return !c ? '' : c.st >= 3 ? 'Đã thuộc ✔' : `Đang ôn · nhắc lại ${new Date(c.due).toLocaleDateString('vi-VN')}`; };
      const r = document.createElement('div'); r.className = 'rate'; r.dataset.nohl = '';
      r.innerHTML = `<span class="muted">Bạn thấy câu này thế nào?</span><button class="mini bad">😕 Chưa hiểu</button><button class="mini good">✅ Đã hiểu</button><span class="muted rmsg">${lab()}</span>`;
      r.onclick = e => { const b = e.target.closest('button'); if (!b) return; SRS.rate(id, b.classList.contains('good')); r.querySelector('.rmsg').textContent = lab() || 'Tốt lắm!'; };
      ans.append(r);
    });
  },
  jumpTo(root) {                                   // tìm cụm từ (cho phép xuống dòng giữa các từ), tô và cuộn tới
    const kw = this.jump; if (!kw || !root) return; this.jump = null;
    const esc2 = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), full = this.nodes(root).map(n => n.nodeValue).join(''), rx = new RegExp(kw.trim().split(/\s+/).map(esc2).join('\\s+'), 'i');
    const m = rx.exec(full); if (!m) return;
    this.wrap(root, m.index, m.index + m[0].length, { c: 'y', id: 'kw' });
    const mk = root.querySelector('mark[data-hid="kw"]'); if (mk) { mk.classList.add('flash'); mk.scrollIntoView({ block: 'center' }); setTimeout(() => mk.classList.remove('flash'), 2500); }
  },
  focus() {
    const r = this.root(); if (!r || !this.focusId) return; const m = r.querySelector(`mark[data-hid="${this.focusId}"]`);
    if (m) { m.scrollIntoView({ block: 'center' }); m.classList.add('flash'); setTimeout(() => m.classList.remove('flash'), 2000); this.focusId = null; }
  },
  bind(root) {
    root.addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (btn) { const box = btn.closest('.codebox'), code = box.querySelector('code').textContent; return btn.dataset.act === 'copy' ? this.copy(code, btn) : Runner.open(box, box.dataset.lang, code); }
      const m = e.target.closest('mark.hl'); if (m && getSelection().isCollapsed) this.openPop(m.dataset.hid, m);
    });
  },
  init() {
    let t; document.addEventListener('selectionchange', () => { clearTimeout(t); t = setTimeout(() => this.onSel(), 150); });
    document.addEventListener('mousedown', e => { if (this._p && !e.target.closest('#hl-pop, mark.hl')) this.closePop(); });
    addEventListener('hashchange', () => { this.hideTool(); this.closePop(); });
    addEventListener('scroll', () => { if (this._t && this._t.style.display === 'flex') { clearTimeout(t); t = setTimeout(() => this.onSel(), 120); } }, { passive: true });
  }
};
Reader.init();

function enhanceLesson(id, n, m, b) {
  Reader.key = `${id}/${b.stt}`; Reader.rateUI();
  const root = Reader.root(); if (!root) return;                 // bài hiển thị bằng PDF: không có văn bản để tô
  Img.hydrate(root); if (typeof Pdf !== 'undefined') Pdf.enhance(root, m, b);
  root.insertAdjacentHTML('beforebegin', '<p class="muted tip">💡 Bôi đen một đoạn văn để tô sáng hoặc ghi chú; bấm vào đoạn đã tô để sửa.</p>');
  Reader.bind(root); Reader.applyHL(root); Reader.focus();
  const kw = Reader.jump; Reader.jumpTo(root); Reader.jump = kw;       // tô ngay; sau khi tô màu code xong sẽ tô lại
  Reader.syntax(root).then(() => { Reader.focus(); Reader.jumpTo(root); });
}

/* ================= Trang "Ghi chú của tôi" ================= */
Pages.ghichu = async () => {
  app.innerHTML = '<p>Đang tải...</p>';
  const mons = [...new Set(Object.keys(Store.get('kt_hl_v1', {})).map(k => k.split('/')[0]))].filter(id => INDEX.some(m => m.id === id));
  await Promise.all(mons.map(loadSubject));
  let onlyNote = false, kw = '';
  const draw = () => {
    const all = Store.get('kt_hl_v1', {}), nk = norm(kw); let total = 0, html = '';
    INDEX.forEach(m => {
      const rows = Object.keys(all).filter(k => k.split('/')[0] === m.id).sort((a, b) => a.split('/')[1] - b.split('/')[1]).map(k => {
        const stt = +k.split('/')[1], bai = DB[m.id] && lessonOf(DB[m.id], stt);
        const items = all[k].filter(h => (!onlyNote || h.n) && (!nk || norm(h.t + ' ' + (h.n || '')).includes(nk)));
        total += items.length;
        return items.length ? `<div class="box"><a class="ntitle" href="#/mon/${m.id}/${stt}" data-hid="${items[0].id}"><b>${esc(bai ? bai.tieude : 'Bài ' + stt)}</b></a>` + items.map(h =>
          `<div class="note-item"><i class="sw hl-${h.c}"></i><div><a href="#/mon/${m.id}/${stt}" data-hid="${h.id}" class="quote">${esc(h.t.length > 220 ? h.t.slice(0, 220) + '…' : h.t)}</a>${h.n ? `<div class="mynote">📝 ${esc(h.n)}</div>` : ''}<span class="muted">${new Date(h.ts).toLocaleDateString('vi-VN')}</span></div><button class="mini danger" data-del="${k}|${h.id}">Xóa</button></div>`).join('') + '</div>' : '';
      }).join('');
      if (rows) html += `<h3>${esc(m.ten)}</h3>` + rows;
    });
    $('#nlist').innerHTML = html || '<p class="muted">Chưa có mục nào. Mở một bài học, bôi đen đoạn văn rồi chọn màu hoặc “Ghi chú”.</p>'; $('#ncount').textContent = total;
  };
  app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="box"><h2>🖍 Ghi chú & đoạn đã tô sáng (<span id="ncount">0</span>)</h2>
    <div class="form inline"><input type="search" id="nkw" placeholder="Lọc theo nội dung..."><label class="chk"><input type="checkbox" id="nonly"> Chỉ mục có ghi chú</label>
    <button class="ghost" id="nexp">⬇ Sao lưu dữ liệu học</button></div></div><div id="nlist"></div>`;
  $('#nkw').oninput = e => { kw = e.target.value; draw(); }; $('#nonly').onchange = e => { onlyNote = e.target.checked; draw(); };
  $('#nexp').onclick = () => Backup.export();
  $('#nlist').onclick = e => {
    const a = e.target.closest('a[data-hid]'); if (a) Reader.focusId = a.dataset.hid;
    const d = e.target.closest('[data-del]'); if (d) { const [k, id] = d.dataset.del.split('|'), all = Store.get('kt_hl_v1', {}); all[k] = (all[k] || []).filter(x => x.id !== id); if (!all[k].length) delete all[k]; Store.set('kt_hl_v1', all); draw(); }
  };
  draw();
};
