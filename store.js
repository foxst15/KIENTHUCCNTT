/* ===== Tiện ích dùng chung: lưu localStorage, nạp thư viện ngoài, dữ liệu bài tập, lặp lại ngắt quãng ===== */
const Store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  KEYS: ['kt_srs_v1', 'kt_hl_v1', 'kt_tests_v1', 'kt_prefs_v1', 'kt_play_v1', 'kt_hide_v1']
};
const escA = s => esc(String(s ?? '')).replace(/"/g, '&quot;');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hashStr = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const exId = (mon, stt, de) => `${mon}~${stt}~${hashStr(de)}`;     // id ổn định, không phụ thuộc thứ tự trong file XML
const isGeneric = da => /^(Đây là bài tập có sẵn|Câu hỏi tự luyện:)/.test(da || '');
const LOAI = l => l === 'goc' ? 'Bài tập trong bài giảng' : l === 'user' ? 'Thẻ do bạn tạo' : 'Câu hỏi tự luyện';

// Dọn dẹp khi rời trang tính năng (dừng đồng hồ, bỏ phím tắt...). route() trong script.js gọi Page.leave()
const Page = { cleanup: null, leave() { try { this.cleanup && this.cleanup(); } catch { } this.cleanup = null; } };

// Nạp script ngoài, thử lần lượt nhiều nguồn (CDN) cho tới khi được
const _scripts = {};
function loadScript(urls) {
  urls = [].concat(urls); const key = urls[0];
  return _scripts[key] ||= (async () => {
    for (const u of urls) {
      try { await new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => { s.remove(); no(); }; document.head.append(s); }); return u; } catch { }
    }
    delete _scripts[key]; throw new Error('Không tải được thư viện (cần Internet ở lần đầu)');
  })();
}

/* ---------- Dữ liệu bài tập ---------- */
async function exercisesOf(monId, chuong, loai) {
  const ids = monId && monId !== 'all' ? [monId] : INDEX.map(m => m.id), seen = new Set(), out = [];
  const subs = await Promise.all(ids.map(loadSubject));
  subs.forEach(m => m.bai.forEach(b => {
    if (chuong && chuong !== 'all' && b.stt != chuong) return;
    b.bt.forEach(t => {
      if (loai && loai !== 'all' && t.loai !== loai) return;
      const id = t.id || exId(m.id, b.stt, t.de); if (seen.has(id)) return; seen.add(id);
      out.push({ id, mon: m.id, monTen: m.ten, stt: b.stt, chuong: b.tieude, de: t.de, da: t.da, loai: t.loai, user: !!t.user });
    });
  }));
  return out;
}
async function exercisesByIds(ids) {          // gồm cả bài tập (thẻ lật) và câu trắc nghiệm (id có dạng mon~stt~q...)
  const qids = ids.filter(i => Mcq.isQ(i)), eids = ids.filter(i => !Mcq.isQ(i)), want = new Set(eids);
  const mons = [...new Set(eids.map(i => i.split('~')[0]))].filter(m => INDEX.some(x => x.id === m));
  const all = (await Promise.all(mons.map(m => exercisesOf(m)))).flat();
  return all.filter(c => want.has(c.id)).concat(qids.length ? await Mcq.byIds(qids) : []);
}

/* ---------- Lặp lại ngắt quãng: chưa hiểu -> nhắc lại sau 1, 3, 7 ngày ----------
   st = 0,1,2 : đang ở mốc 1 / 3 / 7 ngày;  st = 3 : đã thuộc.
   "Chưa hiểu" ở bất kỳ lần nào -> quay về mốc 1 ngày. "Đã hiểu" khi đến hạn -> sang mốc kế tiếp.            */
const SRS = {
  KEY: 'kt_srs_v1', STEPS: [1, 3, 7], DAY: 864e5,
  all() { return Store.get(this.KEY, {}); },
  today() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); },      // mốc 0h hôm nay
  dueAt(days) { return this.today() + days * this.DAY; },
  rate(id, good, force) {
    const s = this.all(), c = s[id], now = Date.now();
    if (!good) s[id] = { st: 0, due: this.dueAt(this.STEPS[0]), n: (c?.n || 0) + 1, bad: (c?.bad || 0) + 1, t: now };
    else if (c && c.st < 3 && (force || c.due <= now)) {
      const st = c.st + 1;
      s[id] = { ...c, st, n: c.n + 1, t: now, due: st >= 3 ? 0 : this.dueAt(this.STEPS[st]) };
    }
    Store.set(this.KEY, s); Nav.refresh(); return s[id];
  },
  // số ngày sẽ lặp lại nếu chọn "chưa hiểu" / "đã hiểu" (null = đã thuộc)
  preview(id) { const c = this.all()[id]; return { bad: this.STEPS[0], good: c && c.st < 3 ? (c.st + 1 >= 3 ? null : this.STEPS[c.st + 1]) : null }; },
  dueIds(force) { const now = Date.now(); return Object.entries(this.all()).filter(([, c]) => c.st < 3 && (force || c.due <= now)).map(([id]) => id); },
  stats() {
    const v = Object.values(this.all()), now = Date.now();
    return { due: v.filter(c => c.st < 3 && c.due <= now).length, tracking: v.filter(c => c.st < 3).length, done: v.filter(c => c.st >= 3).length };
  },
  schedule() {          // số thẻ theo ngày: index 0 = hôm nay (gồm cả quá hạn) ... 7 = từ ngày thứ 7 trở đi
    const a = Array(8).fill(0), t0 = this.today();
    Object.values(this.all()).filter(c => c.st < 3).forEach(c => { a[Math.min(7, Math.max(0, Math.round((c.due - t0) / this.DAY)))]++; });
    return a;
  },
  reset() { Store.set(this.KEY, {}); Nav.refresh(); }
};

/* ---------- Menu trên đầu trang ---------- */
const Nav = {
  refresh() { const b = document.getElementById('due-badge'); if (!b) return; const n = SRS.stats().due; b.textContent = n; b.style.display = n ? '' : 'none'; },
  mark(page) { document.querySelectorAll('.menu a').forEach(a => a.classList.toggle('on', a.dataset.p === page)); }
};
document.addEventListener('DOMContentLoaded', () => Nav.refresh());

/* ---------- Sao lưu / khôi phục dữ liệu học (vì dữ liệu nằm trong localStorage của trình duyệt) ---------- */
const Backup = {
  async export() {
    const data = { app: 'KIENTHUCCNTT', ver: 2, time: new Date().toISOString() };
    Store.KEYS.forEach(k => data[k] = Store.get(k, null));
    data[User.KEY] = User.db; data.kt_images = await Img.exportAll();       // bài giảng/câu hỏi tự tạo + ảnh
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `kienthuc-cntt-sao-luu-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  async import(file) {
    const d = JSON.parse(await file.text()); if (d.app !== 'KIENTHUCCNTT') throw new Error('Không phải file sao lưu của trang này');
    Store.KEYS.forEach(k => { if (d[k] == null) return; const cur = Store.get(k, null);
      if (Array.isArray(d[k]) && Array.isArray(cur)) { const ids = new Set(cur.map(x => x.id || x.ts)); Store.set(k, cur.concat(d[k].filter(x => !ids.has(x.id || x.ts)))); }
      else if (d[k] && typeof d[k] === 'object' && cur && typeof cur === 'object') {
        const m = { ...cur }; for (const [kk, v] of Object.entries(d[k])) {
          if (Array.isArray(v) && Array.isArray(m[kk])) { const ids = new Set(m[kk].map(x => x.id)); m[kk] = m[kk].concat(v.filter(x => !ids.has(x.id))); } else if (!(kk in m)) m[kk] = v; }
        Store.set(k, m);
      } else Store.set(k, d[k]);
    });
    if (d.kt_images) await Img.importAll(d.kt_images);
    if (d[User.KEY]) User.merge(d[User.KEY]);
    Nav.refresh();
  }
};

const Pages = {};      // đăng ký trang: Pages.luyentap = args => {...}
