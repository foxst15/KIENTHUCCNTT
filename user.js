/* ===== Dữ liệu do NGƯỜI DÙNG tạo / sửa / xóa + kho ảnh =====
   Trang chạy bằng máy chủ tĩnh nên không ghi ngược vào file XML được. Mọi chỉnh sửa được lưu trong trình duyệt
   (localStorage cho chữ, IndexedDB cho ảnh) và "phủ" lên dữ liệu gốc khi tải môn học. Dùng "Sao lưu" để chuyển máy. */

/* ---------- Kho ảnh (IndexedDB) ---------- */
const ImgDB = {
  _db: null,
  open() {
    return this._db ||= new Promise((ok, no) => {
      if (!window.indexedDB) return no(new Error('Trình duyệt không hỗ trợ IndexedDB'));
      const r = indexedDB.open('kt_images', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('img');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((ok, no) => { const t = db.transaction('img', mode), req = fn(t.objectStore('img')); t.oncomplete = () => ok(req && req.result); t.onerror = t.onabort = () => no(t.error); });
  },
  put: (id, rec) => ImgDB.tx('readwrite', s => s.put(rec, id)),
  get: id => ImgDB.tx('readonly', s => s.get(id)),
  del: id => ImgDB.tx('readwrite', s => s.delete(id)),
  keys: () => ImgDB.tx('readonly', s => s.getAllKeys()),
  imgKeys: async () => (await ImgDB.keys()).filter(k => !String(k).startsWith('pdf~')),      // 'pdf~<mon>' = file PDF gốc người dùng gắn (xem pdffig.js)
  clear: () => ImgDB.tx('readwrite', s => s.clear())
};

const Img = {
  urls: {}, MAX: 1600,
  // Đọc file ảnh -> thu nhỏ (tối đa 1600px) -> lưu -> trả về id
  async add(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error('Đây không phải file ảnh');
    let blob = file;
    if (!/gif|svg/.test(file.type)) {
      try {
        const bmp = await createImageBitmap(file), k = Math.min(1, this.MAX / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
        const out = await new Promise(r => c.toBlob(r, 'image/webp', .9));
        if (out && out.type === 'image/webp' && out.size < file.size * 1.2) blob = out;
        else { const j = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); if (j && j.size < file.size) blob = j; }
      } catch { /* giữ nguyên file gốc */ }
    }
    const id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    await ImgDB.put(id, { blob, name: file.name || 'anh', ts: Date.now() });
    return id;
  },
  async url(id) {
    if (this.urls[id]) return this.urls[id];
    const r = await ImgDB.get(id).catch(() => null);
    return r ? (this.urls[id] = URL.createObjectURL(r.blob)) : null;
  },
  async remove(id) { try { await ImgDB.del(id); } catch { } if (this.urls[id]) { URL.revokeObjectURL(this.urls[id]); delete this.urls[id]; } },
  // Gắn src cho các thẻ <img> sau khi dựng HTML (ảnh người dùng: data-iid, ảnh có sẵn trong thư mục: data-src)
  hydrate(root) {
    root.querySelectorAll('img[data-iid]').forEach(async im => {
      const u = await this.url(im.dataset.iid);
      if (u) im.src = u; else { const f = im.closest('figure'); if (f) f.classList.add('missing'); im.alt = '(ảnh không còn trong trình duyệt này)'; }
    });
    root.querySelectorAll('img[data-src]').forEach(im => { im.onerror = () => im.closest('figure')?.classList.add('missing'); im.src = im.dataset.src; });
  },
  async exportAll() {
    const out = {}; let keys = []; try { keys = await ImgDB.imgKeys(); } catch { }
    for (const k of keys) {
      const r = await ImgDB.get(k); if (!r) continue;
      out[k] = await new Promise(ok => { const f = new FileReader(); f.onload = () => ok({ d: f.result, n: r.name, ts: r.ts }); f.readAsDataURL(r.blob); });
    }
    return out;
  },
  async importAll(map) {
    let n = 0;
    for (const [k, v] of Object.entries(map || {})) {
      try { if (await ImgDB.get(k)) continue; const blob = await (await fetch(v.d)).blob(); await ImgDB.put(k, { blob, name: v.n, ts: v.ts }); n++; } catch { }
    }
    return n;
  },
  // Dọn ảnh không còn được dùng ở đâu (không nằm trong bài giảng đã sửa/thêm, không gắn vào "Hình x.y")
  async gc() {
    const used = User.usedImages(), keys = await ImgDB.imgKeys().catch(() => []); let n = 0;
    for (const k of keys) if (!used.has(k)) { await this.remove(k); n++; }
    return n;
  }
};
const IMG_TAG = /^\s*\[\[(?:img|hinh):([\w-]+)(?:\|(.*?))?\]\]\s*$/;           // dòng chèn ảnh trong bài: [[img:ID|chú thích]]
const IMG_MD = /^\s*!\[(.*?)\]\(((?:https?:\/\/|\.?\/?[\w.\-\/%]+\.(?:png|jpe?g|gif|webp|svg))[^)\s]*)\)\s*$/i;   // ![mô tả](đường-dẫn-ảnh)
const FIG_CAP = /^\s*(Hình|Bảng)\s*(\d+(?:\s*\.\s*\d+)*)(?=[\s.:\-–—)]|$)/i;     // dòng chú thích "Hình 2.1 ..." / "Bảng 1.1 ..."
// Khóa của chú thích: Hình -> "2.1" (giữ nguyên như trước), Bảng -> "b1.1". Chỉ nhận dòng ngắn, không kết thúc bằng dấu câu, phần chữ sau nhãn viết hoa
// (để không nhầm câu văn như "Hình 2.2 chỉ ra một số...").
const figLabel = line => {
  const m = FIG_CAP.exec(line); if (!m) return null; const s = line.trim(); if (s.length > 140 || /[.;,:]$/.test(s)) return null;
  const rest = line.slice(m[0].length).trim(); if (rest && !/^[:.\-–—)]/.test(rest) && !/^\p{Lu}/u.test(rest)) return null;
  const n = m[2].replace(/\s+/g, ''); return /^b/i.test(m[1]) ? 'b' + n : n;
};
const figName = k => (k[0] === 'b' ? 'Bảng ' + k.slice(1) : 'Hình ' + k);

/* Ảnh có sẵn đi kèm trang (do tools/trich_anh_pdf.py tạo): data/hinhanh.json = { mon: { stt: { "2.1": "data/img/mon/2-1.png" } } } */
const Manifest = {
  map: {},
  async load() { try { const r = await fetch('data/hinhanh.json'); if (r.ok) this.map = await r.json(); } catch { } },
  get: (mon, stt, label) => Manifest.map[mon]?.[stt]?.[label] || null
};

/* ---------- Dữ liệu chỉnh sửa ---------- */
const User = {
  KEY: 'kt_user_v1', _c: null,
  EMPTY: () => ({ subjects: {}, smeta: {}, sdel: [], lessons: {}, cards: {}, cedit: {}, cdel: {}, mcq: {}, qedit: {}, slots: {} }),
  get db() { return this._c ||= Object.assign(this.EMPTY(), Store.get(this.KEY, {})); },
  save() { if (!Store.set(this.KEY, this.db)) { UI.toast('⚠ Không lưu được (bộ nhớ trình duyệt đầy). Hãy sao lưu rồi xóa bớt dữ liệu.', 6000); return false; } return true; },
  uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
  L(mon) { return this.db.lessons[mon] ||= { add: [], edit: {}, del: [] }; },
  isCustom: id => !!User.db.subjects[id],
  changed(mon) { if (mon) delete DB[mon]; refreshIndex(); Nav.refresh(); },

  /* môn học */
  addSubject(f) { const id = 'u' + this.uid(); this.db.subjects[id] = { id, ten: f.ten, nhom: f.nhom, mota: f.mota || '' }; this.save(); this.changed(); return id; },
  editSubject(id, f) { if (this.isCustom(id)) Object.assign(this.db.subjects[id], f); else this.db.smeta[id] = { ...this.db.smeta[id], ...f }; this.save(); this.changed(id); },
  delSubject(id) {
    if (this.isCustom(id)) {
      delete this.db.subjects[id]; delete this.db.lessons[id]; delete this.db.cards[id]; delete this.db.mcq[id];
      const hl = Store.get('kt_hl_v1', {}); Object.keys(hl).forEach(k => k.startsWith(id + '/') && delete hl[k]); Store.set('kt_hl_v1', hl);
    } else if (!this.db.sdel.includes(id)) this.db.sdel.push(id);
    this.save(); this.changed(id);
  },
  restoreSubject(id) { this.db.sdel = this.db.sdel.filter(x => x !== id); this.save(); this.changed(id); },

  /* bài học / chương */
  addLesson(mon, f) {
    const m = DB[mon], L = this.L(mon), stt = Math.max(m?.maxStt || 0, BASE_INDEX.find(x => x.id === mon)?.sochuong || 0, ...L.add.map(x => x.stt), 0) + 1;
    L.add.push({ stt, tieude: f.tieude, nd: f.nd }); this.save(); this.changed(mon); return stt;
  },
  editLesson(mon, stt, f) { const L = this.L(mon), a = L.add.find(x => x.stt == stt); if (a) Object.assign(a, f); else L.edit[stt] = { ...L.edit[stt], ...f }; this.save(); this.changed(mon); },
  delLesson(mon, stt) {
    const L = this.L(mon), i = L.add.findIndex(x => x.stt == stt);
    if (i >= 0) L.add.splice(i, 1); else if (!L.del.includes(+stt)) L.del.push(+stt);
    this.db.cards[mon] = (this.db.cards[mon] || []).filter(c => c.stt != stt); this.db.mcq[mon] = (this.db.mcq[mon] || []).filter(c => c.stt != stt);
    const hl = Store.get('kt_hl_v1', {}); if (i >= 0 && hl[`${mon}/${stt}`]) { delete hl[`${mon}/${stt}`]; Store.set('kt_hl_v1', hl); }
    this.save(); this.changed(mon);
  },
  revertLesson(mon, stt) { delete this.L(mon).edit[stt]; this.save(); this.changed(mon); },
  restoreLesson(mon, stt) { const L = this.L(mon); L.del = L.del.filter(x => x != stt); this.save(); this.changed(mon); },
  // Áp dữ liệu sửa lên danh sách bài gốc; trả về { bai, maxStt, deleted }
  mergeLessons(mon, bai) {
    const L = this.db.lessons[mon] || { add: [], edit: {}, del: [] }, maxStt = Math.max(0, ...bai.map(b => b.stt), ...L.add.map(x => x.stt));
    const deleted = bai.filter(b => L.del.includes(b.stt)).map(b => ({ stt: b.stt, tieude: b.tieude }));
    bai = bai.filter(b => !L.del.includes(b.stt));
    bai.forEach(b => { const e = L.edit[b.stt]; if (!e) return; b.edited = true; b.orig = { tieude: b.tieude, nd: b.nd }; if (e.tieude != null) b.tieude = e.tieude; if (e.nd != null) { if (b.pdf) b.extra = e.nd; else b.nd = e.nd; } });
    L.add.forEach(a => bai.push({ stt: a.stt, tieude: a.tieude, nd: a.nd, pdf: null, trang: null, den: null, bt: [], added: true }));
    return { bai: bai.sort((a, b) => a.stt - b.stt), maxStt, deleted };
  },
  // Gắn id cho bài tập gốc, áp sửa/xóa, thêm thẻ do người dùng tạo
  mergeCards(mon, bai) {
    const D = this.db, hidden = [];
    bai.forEach(b => {
      b.bt = b.bt.filter(t => {
        t.id = exId(mon, b.stt, t.de); t.base = true;
        if (D.cdel[t.id]) { hidden.push({ id: t.id, mon, stt: b.stt, de: t.de }); return false; }
        const e = D.cedit[t.id]; if (e) { t.de = e.de; t.da = e.da; t.edited = true; }
        return true;
      });
    });
    (D.cards[mon] || []).forEach(c => { const b = bai.find(x => x.stt == c.stt); if (b) b.bt.push({ id: c.id, de: c.de, da: c.da, loai: 'user', user: true }); });
    return hidden;
  },

  /* thẻ flashcard (câu hỏi lật) */
  addCard(mon, stt, de, da) { const id = `${mon}~${stt}~u${this.uid()}`; (this.db.cards[mon] ||= []).push({ id, stt: +stt, de, da, ts: Date.now() }); this.save(); this.changed(mon); return id; },
  findCard: id => (User.db.cards[id.split('~')[0]] || []).find(c => c.id === id),
  editCard(id, f) {
    const c = this.findCard(id), mon = id.split('~')[0];
    if (c) Object.assign(c, f); else this.db.cedit[id] = f;
    this.save(); this.changed(mon);
  },
  delCard(id, snap) {
    const mon = id.split('~')[0];
    if (this.findCard(id)) this.db.cards[mon] = this.db.cards[mon].filter(c => c.id !== id); else this.db.cdel[id] = snap || { mon, de: '(thẻ)' };
    this.save(); this.changed(mon);
  },
  restoreCard(id) { delete this.db.cdel[id]; this.save(); this.changed(id.split('~')[0]); },

  /* câu trắc nghiệm */
  addMcq(mon, stt, f) { const id = `${mon}~${stt}~qu${this.uid()}`; (this.db.mcq[mon] ||= []).push({ id, stt: +stt, q: f.q, o: f.o, a: f.a, src: f.src || '', ts: Date.now() }); this.save(); this.changed(mon); return id; },
  findMcq: id => (User.db.mcq[id.split('~')[0]] || []).find(c => c.id === id),
  editMcq(id, f) { const c = this.findMcq(id), mon = id.split('~')[0]; if (c) Object.assign(c, f); else this.db.qedit[id] = f; this.save(); this.changed(mon); },
  delMcq(id) { const mon = id.split('~')[0]; if (this.findMcq(id)) { this.db.mcq[mon] = this.db.mcq[mon].filter(c => c.id !== id); this.save(); } else Mcq.hide(id); this.changed(mon); },
  restoreMcq(id) { Store.set('kt_hide_v1', [...Mcq.hidden()].filter(x => x !== id)); this.changed(id.split('~')[0]); },

  /* ảnh gắn vào chú thích "Hình x.y" của bài gốc */
  slotKey: (mon, stt, label) => `${mon}/${stt}/${label}`,
  slot(mon, stt, label) { return this.db.slots[this.slotKey(mon, stt, label)] || null; },
  setSlot(mon, stt, label, id) { const k = this.slotKey(mon, stt, label); if (id) this.db.slots[k] = id; else delete this.db.slots[k]; this.save(); },
  usedImages() {
    const s = new Set(Object.values(this.db.slots)), scan = t => (t || '').replace(/\[\[(?:img|hinh):([\w-]+)/g, (_, i) => s.add(i));
    Object.values(this.db.lessons).forEach(L => { L.add.forEach(a => scan(a.nd)); Object.values(L.edit).forEach(e => scan(e.nd)); });
    return s;
  },

  /* sao lưu / khôi phục (gộp, không ghi đè) */
  merge(o) {
    if (!o) return; const D = this.db, uni = (a, b) => [...new Set([...(a || []), ...(b || [])])];
    ['subjects', 'smeta', 'cedit', 'cdel', 'qedit', 'slots'].forEach(k => { D[k] = { ...(o[k] || {}), ...D[k] }; });
    D.sdel = uni(D.sdel, o.sdel);
    Object.entries(o.lessons || {}).forEach(([m, L]) => {
      const c = this.L(m); L.add.forEach(a => { if (!c.add.some(x => x.stt === a.stt)) c.add.push(a); });
      c.edit = { ...L.edit, ...c.edit }; c.del = uni(c.del, L.del);
    });
    ['cards', 'mcq'].forEach(k => Object.entries(o[k] || {}).forEach(([m, arr]) => { const cur = D[k][m] ||= []; arr.forEach(x => { if (!cur.some(y => y.id === x.id)) cur.push(x); }); }));
    this.save(); Object.keys(DB).forEach(k => delete DB[k]); refreshIndex();
  },
  resetAll() { this._c = this.EMPTY(); this.save(); Object.keys(DB).forEach(k => delete DB[k]); refreshIndex(); Nav.refresh(); },
  counts() {
    const D = this.db, n = o => Object.values(o).reduce((s, a) => s + a.length, 0);
    return { subjects: Object.keys(D.subjects).length, lessons: Object.values(D.lessons).reduce((s, L) => s + L.add.length, 0), edits: Object.values(D.lessons).reduce((s, L) => s + Object.keys(L.edit).length, 0), cards: n(D.cards), mcq: n(D.mcq) };
  }
};
