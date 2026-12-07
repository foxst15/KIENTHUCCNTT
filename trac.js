/* ===== Trắc nghiệm lấy từ bài giảng: nạp ngân hàng câu hỏi, chọn đề, chấm điểm, báo cáo theo chương ===== */
const Mcq = {
  bank: null,
  async load() {
    if (this.bank) return this.bank;
    try { const r = await fetch('data/tracnghiem.json'); this.bank = r.ok ? await r.json() : {}; } catch { this.bank = {}; }
    return this.bank;
  },
  hidden() { return new Set(Store.get('kt_hide_v1', [])); },
  hide(id) { Store.set('kt_hide_v1', [...this.hidden(), id]); },
  qid: (mon, it) => `${mon}~${it.stt}~q${hashStr(it.q)}`,
  isQ: id => /^q/.test(String(id).split('~')[2] || ''),
  shape(mon, monTen, it, id) {                  // xáo trộn đáp án mỗi lần; áp dụng chỉnh sửa của người dùng lên câu gốc
    id ||= this.qid(mon, it); const e = User.db.qedit[id]; if (e) it = { ...it, ...e };
    const o = shuffle(it.o.map((t, i) => ({ t, ok: i === it.a })));
    return { kind: 'mcq', id, mon, monTen, stt: it.stt, chuong: it.ct || 'Chương ' + it.stt, de: it.q, opts: o.map(x => x.t), a: o.findIndex(x => x.ok), src: it.src, kw: it.kw, user: !!it.user, edited: !!e };
  },
  async list(mon, ch) {
    const bank = await this.load(), hid = this.hidden(), out = [], D = User.db;
    for (const m of (mon && mon !== 'all' ? [mon] : INDEX.map(x => x.id))) {
      const info = INDEX.find(x => x.id === m); if (!info) continue;
      const L = D.lessons[m], sub = (D.mcq[m] || []).length || L?.del.length ? await loadSubject(m) : null;     // chỉ nạp môn khi cần đối chiếu chương
      (bank[m] || []).forEach(it => {
        if (ch && ch !== 'all' && it.stt != ch) return; if (hid.has(this.qid(m, it))) return;
        if (sub && !lessonOf(sub, it.stt)) return;                       // chương đã bị xóa -> bỏ câu hỏi của chương đó
        out.push(this.shape(m, info.ten, it));
      });
      (D.mcq[m] || []).forEach(q => {
        if (ch && ch !== 'all' && q.stt != ch) return; const b = sub && lessonOf(sub, q.stt); if (!b) return;
        out.push(this.shape(m, info.ten, { ...q, ct: b.tieude, kw: '', user: true }, q.id));
      });
    }
    return out;
  },
  async byIds(ids) { const want = new Set(ids); return (await this.list('all')).filter(c => want.has(c.id)); },
  async countBy(mon) { const c = {}; (await this.list(mon)).forEach(q => c[q.stt] = (c[q.stt] || 0) + 1); return c; },
  grade: d => d >= 9 ? 'Xuất sắc 🏆' : d >= 8 ? 'Giỏi 🎉' : d >= 6.5 ? 'Khá 👍' : d >= 5 ? 'Trung bình 📚' : 'Yếu — cần ôn lại 💪',
  fmt: d => (Math.round(d * 10) / 10).toString().replace('.', ','),

  // rows: [{c: câu hỏi (dạng shape), pick: số thứ tự đáp án đã chọn hoặc null, ok: bool}]
  reportHTML(rows, o = {}) {
    const N = rows.length; if (!N) return '';
    const ok = rows.filter(r => r.ok).length, diem = ok / N * 10, pct = Math.round(ok / N * 100), multi = new Set(rows.map(r => r.c.mon)).size > 1;
    const g = {}; rows.forEach(r => { const k = r.c.mon + '|' + r.c.stt; (g[k] ||= { c: r.c, n: 0, ok: 0 }).n++; if (r.ok) g[k].ok++; });
    const chaps = Object.values(g).sort((a, b) => a.ok / a.n - b.ok / b.n), weak = chaps.filter(x => x.ok / x.n < .6);
    const lessonLink = c => `<a class="btn sm ghost" href="#/mon/${c.mon}/${c.stt}">📖 Ôn lại chương</a>`;
    const item = r => {
      const c = r.c;
      return `<div class="box mq-item ${r.ok ? 'ok' : 'no'}"><span class="tag">${esc(multi ? c.monTen + ' · ' : '')}${esc(c.chuong)}</span><p class="tq-de">${esc(c.de)}</p>
        ${r.ok ? '' : `<p class="mq-pick">✘ Bạn chọn: <b>${r.pick == null ? '(chưa trả lời)' : esc(c.opts[r.pick])}</b></p>`}
        <p class="mq-right">✔ Đáp án đúng: <b>${esc(c.opts[c.a])}</b></p>
        ${srcBox(c, true)}</div>`;
    };
    return `<div class="box mq-report"><h3>${o.title || 'Kết quả trắc nghiệm'}</h3>
      ${o.noScore ? '' : `<div class="score"><b>${this.fmt(diem)}</b>/10<span>${ok}/${N} câu · ${pct}%</span></div><p class="center"><b>${this.grade(diem)}</b></p>
      <p class="muted center">Điểm = số câu đúng / tổng số câu × 10. Các câu hỏi được lấy từ nội dung bài giảng của từng chương, kèm đoạn trích để đối chiếu.</p>`}
      ${o.noScore ? `<p class="muted">Phần trắc nghiệm: ${ok}/${N} câu đúng (${pct}%). Câu hỏi lấy từ nội dung bài giảng của từng chương, kèm đoạn trích để đối chiếu.</p>` : ''}
      <h4>Kết quả theo chương trong bài giảng</h4>
      <table class="tbl">${chaps.map(x => { const p = Math.round(x.ok / x.n * 100); return `<tr><td>${esc(multi ? x.c.monTen + ' — ' : '')}${esc(x.c.chuong)}</td><td style="width:34%"><div class="bar-row2"><div><i class="${p < 60 ? 'low' : ''}" style="width:${p}%"></i></div></div></td><td><b>${x.ok}/${x.n}</b></td><td>${p < 60 ? lessonLink(x.c) : '<span class="muted">Vững ✔</span>'}</td></tr>`; }).join('')}</table>
      ${weak.length ? `<p class="warn">📌 Nên đọc lại: ${weak.map(x => `<a href="#/mon/${x.c.mon}/${x.c.stt}">${esc(x.c.chuong)}</a>`).join('; ')}.</p>` : '<p class="muted">🎯 Không có chương nào dưới 60% — kiến thức khá vững.</p>'}</div>` +
      (rows.some(r => !r.ok) ? `<h3>Các câu cần xem lại (${N - ok})</h3>${rows.filter(r => !r.ok).map(item).join('')}` : '') +
      (ok ? `<details class="box"><summary>Các câu đã trả lời đúng (${ok}) — xem đoạn bài giảng</summary>${rows.filter(r => r.ok).map(item).join('')}</details>` : '');
  }
};

// "Mở đúng chỗ trong bài giảng": nhớ cụm từ cần tìm, Reader.jumpTo() sẽ tô và cuộn tới đó khi bài học mở ra
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-kw]'); if (a) { Reader.jump = a.dataset.kw; return; }
  const h = e.target.closest('[data-hide]');
  if (h) { Mcq.hide(h.dataset.hide); h.textContent = '✔ Đã ẩn câu này'; h.disabled = true; }
});
