/* ===== Hiện HÌNH ẢNH và BẢNG thật trong bài giảng bằng cách cắt từ file PDF gốc (pdf.js chạy ngay trong trình duyệt) =====
   Nguồn PDF (theo thứ tự ưu tiên):  1) file người dùng gắn bằng nút "Chọn file PDF…" (lưu trong IndexedDB, khóa 'pdf~<mon>')
                                      2) file có sẵn trong thư mục pdf/ trùng tên với thuộc tính nguon="…" của data/<mon>.xml
   Cách làm: quét PDF tìm các dòng "Hình x.y" / "Bảng x.y", ghép tuần tự với chú thích trong bài giảng, rồi cắt vùng hình/bảng
   quanh chú thích (hình: phía trên chú thích; bảng: phía dưới) — gặp đoạn văn dài thì dừng. Có nút "Xem cả trang" nếu cắt chưa chuẩn. */
const Pdf = {
  LIB: 'lib/pdf.min.mjs', WORKER: 'lib/pdf.worker.min.mjs',
  lib: null, srcs: {}, docs: {}, aligned: {}, onProgress: null,

  load() {
    return this.lib ||= import(new URL(this.LIB, location.href).href).then(m => { m.GlobalWorkerOptions.workerSrc = new URL(this.WORKER, location.href).href; return m; })
      .catch(e => { this.lib = null; throw new Error('Không nạp được thư viện đọc PDF (lib/pdf.min.mjs). Hãy chạy bằng http://localhost (không mở file trực tiếp).'); });
  },
  reset(mon) { delete this.srcs[mon]; delete this.docs[mon]; delete this.aligned[mon]; const c = Store.get('kt_pdfidx_v1', {}); delete c[mon]; Store.set('kt_pdfidx_v1', c); },

  async source(m) {
    if (m.id in this.srcs) return this.srcs[m.id];
    let s = null;
    try { const r = await ImgDB.get('pdf~' + m.id); if (r) s = { blob: r.blob, name: r.name, size: r.blob.size, mine: true }; } catch { }
    if (!s && m.nguon) {
      const url = 'pdf/' + encodeURIComponent(m.nguon);
      try { const r = await fetch(url, { method: 'HEAD' }); if (r.ok) s = { url, name: m.nguon, size: +r.headers.get('content-length') || 0 }; } catch { }
    }
    return this.srcs[m.id] = s;
  },
  doc(m) {
    return this.docs[m.id] ||= (async () => {
      const lib = await this.load(), s = await this.source(m);
      return lib.getDocument(s.blob ? { data: await s.blob.arrayBuffer() } : { url: s.url }).promise;
    })().catch(e => { delete this.docs[m.id]; throw e; });
  },

  /* ---- gom chữ của trang thành từng dòng (toạ độ theo pt, gốc ở góc trên trái) ---- */
  async lines(page) {
    const vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent(), items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]), h = it.height || Math.abs(it.transform[3]) || 10;
      items.push({ s: it.str, x, x1: x + it.width, y, top: y - h * .85, bot: y + h * .22 });
    }
    items.sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    items.forEach(it => { const r = rows.find(r => Math.abs(r.y - it.y) < 2.5); if (r) r.items.push(it); else rows.push({ y: it.y, items: [it] }); });
    return rows.sort((a, b) => a.y - b.y).map(r => {
      const it = r.items.sort((a, b) => a.x - b.x); let gap = 0, ink = 0;
      it.forEach((t, i) => { ink += t.x1 - t.x; if (i) gap = Math.max(gap, t.x - it[i - 1].x1); });
      const x0 = it[0].x, x1 = Math.max(...it.map(t => t.x1));
      return { text: it.map(t => t.s).join(' ').replace(/\s+/g, ' ').trim(), x0, x1, top: Math.min(...it.map(t => t.top)), bot: Math.max(...it.map(t => t.bot)), gap, cover: ink / Math.max(1, x1 - x0) };
    });
  },

  /* ---- chú thích Hình/Bảng trong cả PDF (lưu bộ nhớ đệm để lần sau khỏi quét lại) ---- */
  async index(m) {
    const doc = await this.doc(m), s = this.srcs[m.id], fp = `${s.name}|${s.size}|${doc.numPages}`, cache = Store.get('kt_pdfidx_v1', {});
    if (cache[m.id]?.fp === fp) return cache[m.id].caps;
    const caps = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      (await this.lines(page)).forEach(l => { const k = figLabel(l.text); if (k) caps.push({ k, p, top: l.top, bot: l.bot }); });
      page.cleanup(); if (this.onProgress) this.onProgress(p, doc.numPages);
    }
    cache[m.id] = { fp, caps }; Store.set('kt_pdfidx_v1', cache); return caps;
  },
  // Ghép chú thích trong bài giảng với chú thích trong PDF theo thứ tự (xử lý được cả khi số hình lặp lại giữa các chương)
  async align(m) {
    if (this.aligned[m.id]) return this.aligned[m.id];
    const caps = await this.index(m), want = [], map = new Map(); let ptr = 0;
    m.bai.forEach(b => {
      if (b.pdf || b.added) return; const seen = new Set();
      (b.orig ? b.orig.nd : b.nd).split('\n').forEach(l => { const k = figLabel(l); if (k && !seen.has(k)) { seen.add(k); want.push({ stt: b.stt, k }); } });
    });
    for (const w of want) {
      let j = caps.findIndex((c, i) => i >= ptr && c.k === w.k); if (j < 0) j = caps.findIndex(c => c.k === w.k); if (j < 0) continue;
      map.set(`${w.stt}/${w.k}`, caps[j]); ptr = j + 1;
    }
    return this.aligned[m.id] = map;
  },

  /* ---- xác định vùng cần cắt ---- */
  region(lines, cap, isTable, H) {
    const q = (a, p) => { a = [...a].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))]; };
    const tw = lines.length ? q(lines.map(l => l.x1), .9) - q(lines.map(l => l.x0), .1) : 400, minY = H * .045, maxY = H * .945;
    const para = l => (l.x1 - l.x0) > .55 * tw && l.gap < 16 && l.cover > .88 && !figLabel(l.text);     // dòng của đoạn văn (liền mạch, rộng)
    const above = () => { let t = minY; for (let i = lines.length - 1; i >= 0; i--) if (lines[i].bot <= cap.top + 1 && para(lines[i])) { t = Math.max(minY, lines[i].bot); break; } return { top: t + 2, bot: cap.top - 1 }; };
    const below = () => { let b = maxY; for (const l of lines) if (l.top >= cap.bot - 1 && para(l)) { b = Math.min(maxY, l.top); break; } return { top: cap.bot + 1, bot: b - .5 }; };
    let r = isTable ? below() : above();
    if (r.bot - r.top < (isTable ? 30 : 40)) r = isTable ? above() : below();
    if (r.bot - r.top < 20) r = { top: minY, bot: maxY };
    return r;
  },

  /* ---- vẽ vùng đã chọn ra canvas (tự cắt bớt viền trắng) ---- */
  async render(m, cap, canvas, full) {
    const doc = await this.doc(m), page = await doc.getPage(cap.p), v1 = page.getViewport({ scale: 1 });
    const reg = full ? { top: 0, bot: v1.height } : this.region(await this.lines(page), cap, cap.k[0] === 'b', v1.height);
    const S = full ? 1.7 : Math.min(2.4, Math.max(1.5, 1100 / v1.width)), vp = page.getViewport({ scale: S });
    const tmp = document.createElement('canvas'); tmp.width = Math.ceil(vp.width); tmp.height = Math.max(8, Math.ceil((reg.bot - reg.top) * S));
    const g = tmp.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, tmp.width, tmp.height);
    await page.render({ canvasContext: g, canvas: tmp, viewport: vp, transform: [1, 0, 0, 1, 0, -reg.top * S] }).promise;
    let x0 = 0, y0 = 0, x1 = tmp.width, y1 = tmp.height;
    if (!full) {
      const d = g.getImageData(0, 0, tmp.width, tmp.height).data; x0 = tmp.width; y0 = tmp.height; x1 = y1 = -1;
      for (let y = 0; y < tmp.height; y++) for (let x = 0; x < tmp.width; x++) { const i = (y * tmp.width + x) * 4; if (d[i] < 238 || d[i + 1] < 238 || d[i + 2] < 238) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      if (x1 < 0) return false;                                    // vùng trống: không có gì để hiện
      x0 = Math.max(0, x0 - 8); y0 = Math.max(0, y0 - 8); x1 = Math.min(tmp.width, x1 + 9); y1 = Math.min(tmp.height, y1 + 9);
    }
    canvas.width = x1 - x0; canvas.height = y1 - y0; canvas.getContext('2d').drawImage(tmp, x0, y0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return true;
  },

  /* ---- gắn vào trang bài học ---- */
  async enhance(root, m, b) {
    const slots = [...root.querySelectorAll('.figslot')]; if (!slots.length || b.pdf || b.added || m.custom) return;
    const bar = document.createElement('div'); bar.className = 'pdfbar'; bar.dataset.nohl = ''; bar.dataset.mon = m.id; root.before(bar);
    const src = await this.source(m); if (!root.isConnected) return;
    const nBang = slots.filter(s => s.dataset.slot[0] === 'b').length, what = `${slots.length - nBang} hình${nBang ? ' và ' + nBang + ' bảng' : ''}`.replace(/^0 hình và /, '');
    if (!src) {
      bar.innerHTML = `📄 Bài này có <b>${what}</b> nhưng dữ liệu chữ không chứa ảnh. <b>Gắn file PDF gốc</b> của môn${m.nguon ? ` (<code>${esc(m.nguon)}</code>)` : ''} để web tự cắt đúng hình/bảng ra hiển thị: ` +
        `<button class="sm" data-pdf="attach">📂 Chọn file PDF…</button> <span class="muted">Hoặc chép file vào thư mục <code>pdf/</code> rồi tải lại trang.</span>`;
      return;
    }
    bar.innerHTML = `📄 Đang lấy hình/bảng từ <b>${esc(src.name)}</b> <span class="pp muted"></span> <button class="sm ghost" data-pdf="detach"${src.mine ? '' : ' hidden'}>Bỏ PDF đã gắn</button>`;
    this.onProgress = (p, n) => { const e = bar.querySelector('.pp'); if (e) e.textContent = `· quét trang ${p}/${n}`; };
    let map; try { map = await this.align(m); } catch (e) { bar.innerHTML = `⚠ Không đọc được PDF: ${esc(e.message)} <button class="sm" data-pdf="attach">📂 Chọn file khác</button>`; return; }
    this.onProgress = null; if (!root.isConnected) return;
    let queue = Promise.resolve(); const done = () => { };
    bar.innerHTML = `📄 Hình/bảng đang lấy từ <b>${esc(src.name)}</b> — hiện dần khi bạn cuộn tới. Cắt chưa chuẩn? Bấm “Xem cả trang” dưới hình. <button class="sm ghost" data-pdf="attach">Đổi file PDF</button>${src.mine ? ' <button class="sm ghost" data-pdf="detach">Bỏ PDF</button>' : ''}`;
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return; io.unobserve(en.target); const slot = en.target, cap = map.get(`${slot.dataset.stt}/${slot.dataset.slot}`);
      if (!cap) { slot.querySelector('.muted').textContent = ' (không tìm thấy chú thích này trong PDF)'; return done(); }
      queue = queue.then(async () => {
        if (!slot.isConnected) return;
        const fig = document.createElement('figure'); fig.className = 'fig pdffig'; fig.dataset.nohl = ''; ['mon', 'stt', 'slot'].forEach(k => fig.dataset[k] = slot.dataset[k]);
        fig.innerHTML = `<canvas></canvas><div class="figtools"><button class="mini ghost" data-pdf="page" data-p="${cap.p}" data-k="${slot.dataset.slot}">🔍 Xem cả trang ${cap.p}</button><button class="mini ghost" data-ui="fig-replace">🖼 Thay bằng ảnh của tôi</button></div>`;
        try { if (await this.render(m, cap, fig.querySelector('canvas'))) {
            slot.replaceWith(fig); const t = fig.nextElementSibling;
            if (t && t.classList.contains('tbltext')) { t.hidden = true; fig.querySelector('.figtools').insertAdjacentHTML('afterbegin', '<button class="mini ghost" data-pdf="tbl">📝 Hiện chữ của bảng</button>'); }     // bản chữ trùng với ảnh nên ẩn đi, bấm để xem
          } else { slot.querySelector('.muted').textContent = ' (vùng hình trống — hãy thêm ảnh thủ công)'; } }
        catch (e) { slot.querySelector('.muted').textContent = ' (lỗi đọc PDF: ' + e.message + ')'; }
        done();
      });
    }), { rootMargin: '600px 0px' });
    slots.forEach(s => io.observe(s));
    const stop = () => io.disconnect(); const prev = Page.cleanup; Page.cleanup = () => { stop(); prev && prev(); };
  }
};

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pdf]'); if (!b) return; e.preventDefault();
  const act = b.dataset.pdf, mon = b.closest('[data-mon]')?.dataset.mon || b.closest('.fig')?.dataset.mon;
  if (act === 'attach') {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf,.pdf';
    i.onchange = async () => {
      const f = i.files[0]; if (!f) return;
      try { await ImgDB.put('pdf~' + mon, { blob: f, name: f.name, ts: Date.now() }); Pdf.reset(mon); UI.toast('✔ Đã gắn PDF “' + f.name + '” cho môn này'); refreshView(); }
      catch (x) { UI.toast('⚠ Không lưu được PDF: ' + x.message, 5000); }
    }; i.click();
  } else if (act === 'detach') {
    if (!confirm('Bỏ file PDF đã gắn cho môn này? (hình/bảng lấy từ PDF sẽ biến mất, ảnh bạn tự thêm vẫn giữ)')) return;
    try { await ImgDB.del('pdf~' + mon); } catch { } Pdf.reset(mon); refreshView();
  } else if (act === 'tbl') {
    const t = b.closest('.fig').nextElementSibling; if (t) { t.hidden = !t.hidden; b.textContent = t.hidden ? '📝 Hiện chữ của bảng' : '📝 Ẩn chữ của bảng'; }
  } else if (act === 'page') {
    const m = await loadSubject(mon), c = { p: +b.dataset.p, k: b.dataset.k }, cv = document.createElement('canvas');
    b.disabled = true; try { await Pdf.render(m, c, cv, true); cv.toBlob(bl => UI.lightbox(URL.createObjectURL(bl), 'Trang ' + c.p)); } finally { b.disabled = false; }
  }
});
