/* ===== Tính năng 10, 11, 12: Flashcard (thẻ lật + trắc nghiệm) · Thi thử (tự luận + trắc nghiệm) · Ôn tập ngắt quãng ===== */
const optMons = (sel, first) => (first || '') + [...new Set(INDEX.map(m => m.nhom))].map(g =>
  `<optgroup label="${escA(g)}">` + INDEX.filter(m => m.nhom === g).map(m => `<option value="${m.id}"${m.id === sel ? ' selected' : ''}>${esc(m.ten)}</option>`).join('') + '</optgroup>').join('');
const optLoai = '<option value="all">Tất cả loại câu</option><option value="goc">Bài tập trong bài giảng</option><option value="tuluyen">Câu hỏi tự luyện</option><option value="user">Thẻ do tôi tạo</option>';
const KTITLE = { flip: 'Thẻ lật', mcq: 'Trắc nghiệm theo bài giảng', both: 'Thẻ lật + trắc nghiệm' };
const KIND = { flip: '🃏 Thẻ lật (bài tập có gợi ý)', mcq: '✅ Trắc nghiệm (lấy từ bài giảng)', both: '🔀 Cả hai loại' };
async function fillChapters(monId, selEl, chosen, kind = 'flip') {
  if (monId === 'all') { selEl.innerHTML = '<option value="all">Tất cả chương</option>'; selEl.disabled = true; return; }
  const m = await loadSubject(monId), mc = kind === 'flip' ? {} : await Mcq.countBy(monId); selEl.disabled = false;
  selEl.innerHTML = '<option value="all">Tất cả chương</option>' + m.bai.map(b => [b, (kind === 'mcq' ? 0 : b.bt.length) + (mc[b.stt] || 0)]).filter(x => x[1]).map(([b, n]) =>
    `<option value="${b.stt}"${b.stt == chosen ? ' selected' : ''}>${esc(b.tieude)} (${n})</option>`).join('');
}
const prefs = () => Store.get('kt_prefs_v1', {});
const setPref = (k, v) => Store.set('kt_prefs_v1', { ...prefs(), [k]: v });
const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const fmtDays = d => d == null ? 'đã thuộc' : d + ' ngày';
const L4 = 'ABCD';
async function buildDeck(mon, ch, kind, loai, mine) {
  const a = kind === 'mcq' ? [] : await exercisesOf(mon, ch, loai), b = kind === 'flip' ? [] : await Mcq.list(mon, ch);
  return [...a, ...b].filter(c => !mine || c.user);
}
const createBar = () => `<div class="row"><button class="ghost" data-ui="q-add" data-kind="flip">➕ Tạo thẻ flashcard</button><button class="ghost" data-ui="q-add" data-kind="mcq">➕ Tạo câu trắc nghiệm</button><a class="btn ghost" href="#/quanly">⚙ Quản lý bài giảng & câu hỏi</a></div>`;
const srcBox = (c, noEdit) => c.user ? `<div class="src">${c.src ? `<b>💡 Giải thích của bạn</b><div>${esc(c.src)}</div>` : ''}<a class="btn sm" href="#/mon/${c.mon}/${c.stt}">📖 Mở bài học</a>${noEdit ? '' : ` <button class="mini ghost" data-ui="mcq-edit" data-id="${escA(c.id)}">✏️ Sửa câu này</button>`}</div>` :
  `<div class="src"><b>📖 Đoạn bài giảng liên quan</b><div>${esc(c.src)}</div>
  <a class="btn sm" data-kw="${escA(c.kw)}" href="#/mon/${c.mon}/${c.stt}">Mở đúng chỗ trong bài giảng</a> <button class="mini ghost" data-hide="${escA(c.id)}" title="Câu sai hoặc khó hiểu? Ẩn khỏi các bộ đề">🚩 Báo câu lỗi</button>${noEdit ? '' : ` <button class="mini ghost" data-ui="mcq-edit" data-id="${escA(c.id)}">✏️ Sửa câu này</button>`}</div>`;

/* ================= FLASHCARD ================= */
Pages.luyentap = async args => {
  const [mon, ch, kind] = args;
  if (mon && INDEX.some(m => m.id === mon)) {            // liên kết nhanh từ bài học: #/luyentap/<mon>/<chương>[/mcq|both]
    app.innerHTML = '<p>Đang chuẩn bị thẻ...</p>'; const k = ['mcq', 'both'].includes(kind) ? kind : 'flip';
    const cards = await buildDeck(mon, ch || 'all', k);
    return cards.length ? flashRun(prefs().shuffle === false ? cards : shuffle(cards), { title: KTITLE[k] }) : flashSetup(k === 'mcq' ? 'Chương này chưa có câu trắc nghiệm.' : 'Chương này chưa có bài tập.', mon);
  }
  flashSetup();
};
async function flashSetup(msg, mon0) {
  const p = prefs(), st = SRS.stats(); await Mcq.load();
  app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="box"><h2>🃏 Luyện tập Flashcard & trắc nghiệm</h2>
    <p class="muted"><b>Thẻ lật:</b> mặt trước là đề, mặt sau là gợi ý (bấm thẻ hoặc phím <kbd>Space</kbd>). <b>Trắc nghiệm:</b> chọn 1 trong 4 đáp án, có đoạn trích bài giảng để đối chiếu và điểm tổng kết theo chương. Câu “Chưa hiểu”/trả lời sai tự vào lịch <a href="#/onlai">ôn tập ngắt quãng</a>.</p>
    ${msg ? `<p class="warn">${esc(msg)}</p>` : ''}${createBar()}
    <div class="form"><label>Kiểu thẻ<select id="fkind">${Object.entries(KIND).map(([k, v]) => `<option value="${k}"${(p.fkind || 'flip') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Môn học<select id="fmon">${optMons(mon0, '<option value="all">Tất cả môn học</option>')}</select></label>
      <label>Chương<select id="fch"></select></label>
      <label id="ftypew">Loại câu (thẻ lật)<select id="ftype">${optLoai}</select></label>
      <label class="chk"><input type="checkbox" id="fshuf"${p.shuffle === false ? '' : ' checked'}> Xáo trộn ngẫu nhiên</label>
      <label class="chk"><input type="checkbox" id="fmine"> Chỉ dùng thẻ / câu do tôi tạo</label>
      <button id="fgo">▶ Bắt đầu</button></div></div>
    ${st.due ? `<a class="due-banner" href="#/onlai">🔁 Có <b>${st.due}</b> thẻ đến hạn ôn hôm nay — Ôn ngay →</a>` : ''}`;
  const mSel = $('#fmon'), cSel = $('#fch'), kSel = $('#fkind'), refill = () => { $('#ftypew').style.display = kSel.value === 'mcq' ? 'none' : ''; return fillChapters(mSel.value, cSel, null, kSel.value); };
  refill(); mSel.onchange = kSel.onchange = refill;
  $('#fgo').onclick = async () => {
    const shuf = $('#fshuf').checked, k = kSel.value; setPref('shuffle', shuf); setPref('fkind', k);
    const cards = await buildDeck(mSel.value, cSel.value, k, $('#ftype').value, $('#fmine').checked);
    if (!cards.length) return flashSetup(k === 'mcq' ? 'Môn/chương này chưa có câu trắc nghiệm. Hãy chọn môn khác hoặc kiểu thẻ khác.' : 'Không có câu nào khớp bộ lọc. Hãy chọn lại.', mSel.value);
    flashRun(shuf ? shuffle(cards) : cards, { title: KTITLE[k] });
  };
}

function flashRun(cards, o = {}) {
  let i = 0, flipped = false, N = cards.length; const res = {};
  const onKey = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const c = cards[i];
    if (e.key === 'ArrowRight') return go(1); if (e.key === 'ArrowLeft') return go(-1);
    if (c.kind === 'mcq') {
      const k = e.key.length === 1 ? ('1234'.includes(e.key) ? +e.key - 1 : 'abcd'.indexOf(e.key.toLowerCase())) : -1;
      if (k >= 0 && k < c.opts.length) pick(k); else if ((e.key === ' ' || e.key === 'Enter') && res[c.id]) { e.preventDefault(); go(1); }
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } else if (e.key === '1') rate(false); else if (e.key === '2') rate(true);
  };
  document.addEventListener('keydown', onKey);
  const onChanged = async ev => {                       // sửa / xóa thẻ ngay trong lúc học (xem editor.js) mà không mất tiến độ phiên học
    const { op, id } = ev.detail, k = cards.findIndex(c => c.id === id); if (k < 0) return; ev.preventDefault();
    if (op === 'del') { cards.splice(k, 1); N = cards.length; if (!N) { location.hash = '#/luyentap'; return; } if (i >= N) i = N - 1; return draw(); }
    const [nc] = await exercisesByIds([id]); if (nc) { cards[k] = nc; delete res[id]; } draw();
  };
  document.addEventListener('kt-changed', onChanged);
  Page.cleanup = () => { document.removeEventListener('keydown', onKey); document.removeEventListener('kt-changed', onChanged); };
  const flip = () => { flipped = !flipped; $('.fc')?.classList.toggle('flipped', flipped); $('#fc-good').disabled = $('#fc-bad').disabled = !flipped; };
  const go = d => { const n = i + d; if (n < 0) return; if (n >= N) return finish(); i = n; draw(); };
  const rate = good => { if (!flipped) return; const c = cards[i]; SRS.rate(c.id, good, o.srs); res[c.id] = { ok: good }; go(1); };
  const pick = k => { const c = cards[i]; if (res[c.id]) return; const ok = k === c.a; res[c.id] = { ok, pick: k }; SRS.rate(c.id, ok, o.srs); draw(); };
  const top = () => `<a class="back" href="${o.srs ? '#/onlai' : '#/luyentap'}">← ${o.srs ? 'Ôn tập' : 'Chọn bộ thẻ khác'}</a>
    <div class="fc-wrap"><div class="fc-top"><span><b>${i + 1}</b> / ${N}</span><span class="muted">${esc(o.title || '')}</span>${o.srs ? '' : '<button class="ghost sm" id="fc-shuf">🔀 Xáo trộn</button>'}</div>
    <div class="fc-bar"><i style="width:${(i + 1) / N * 100}%"></i></div>`;
  function draw() {
    const c = cards[i]; flipped = false;
    if (c.kind === 'mcq') {
      const r = res[c.id];
      app.innerHTML = top() + `<div class="mcq-card"><span class="tag">${esc(c.monTen)} · ${esc(c.chuong)}</span><span class="chip">Trắc nghiệm</span><div class="fc-q">${esc(c.de)}</div>
        <div class="opts">${c.opts.map((t, k) => `<button class="opt${r ? (k === c.a ? ' right' : k === r.pick ? ' wrong' : ' dim') : ''}" data-k="${k}"${r ? ' disabled' : ''}><b>${L4[k]}</b><span>${esc(t)}</span></button>`).join('')}</div>
        ${r ? `<div class="mcq-fb ${r.ok ? 'ok' : 'no'}"><b>${r.ok ? '✔ Chính xác!' : `✘ Chưa đúng — đáp án đúng là ${L4[c.a]}.`}</b>${srcBox(c, true)}</div>` : '<p class="muted center">Chọn một đáp án (hoặc bấm phím 1–4 / A–D).</p>'}
        <div class="qtools"><button class="mini ghost" data-ui="mcq-edit" data-id="${escA(c.id)}">✏️ Sửa câu</button> <button class="mini danger" data-ui="mcq-del" data-id="${escA(c.id)}">🗑 ${c.user ? 'Xóa' : 'Ẩn'} câu</button></div></div>
        <div class="fc-actions two"><button class="ghost" id="fc-prev"${i ? '' : ' disabled'}>← Trước</button><button id="fc-next"${r ? '' : ' class="ghost"'}>${i === N - 1 ? 'Kết thúc ✓' : r ? 'Câu tiếp →' : 'Bỏ qua →'}</button></div></div>`;
      app.querySelectorAll('.opt').forEach(b => b.onclick = () => pick(+b.dataset.k));
    } else {
      const pv = SRS.preview(c.id), mark = res[c.id];
      app.innerHTML = top() + `<div class="fc" tabindex="0"><div class="fc-in">
        <div class="face front"><span class="tag">${esc(c.monTen)} · ${esc(c.chuong)}</span><span class="chip">${LOAI(c.loai)}</span><div class="fc-q">${esc(c.de)}</div><div class="fc-flip muted">Bấm để xem gợi ý ↻</div></div>
        <div class="face back"><span class="tag">Gợi ý</span><div class="fc-a">${esc(c.da)}</div><a class="btn sm" href="#/mon/${c.mon}/${c.stt}">📖 Mở bài học</a></div></div></div>
      ${mark ? `<div class="muted center">Bạn đã đánh dấu thẻ này: ${mark.ok ? '✅ đã hiểu' : '😕 chưa hiểu'}</div>` : ''}
      <div class="qtools"><button class="mini ghost" data-ui="card-edit" data-id="${escA(c.id)}">✏️ Sửa thẻ</button> <button class="mini danger" data-ui="card-del" data-id="${escA(c.id)}">🗑 Xóa thẻ</button></div>
      <div class="fc-actions"><button class="ghost" id="fc-prev"${i ? '' : ' disabled'}>← Trước</button>
        <button class="bad" id="fc-bad" disabled title="Phím 1">😕 Chưa hiểu<small>nhắc lại sau ${fmtDays(pv.bad)}</small></button>
        <button class="good" id="fc-good" disabled title="Phím 2">✅ Đã hiểu${o.srs ? `<small>${pv.good == null ? 'đã thuộc' : 'nhắc lại sau ' + fmtDays(pv.good)}</small>` : ''}</button>
        <button class="ghost" id="fc-next">${i === N - 1 ? 'Kết thúc ✓' : 'Sau →'}</button></div>
      <p class="muted center">Phím tắt: Space lật · ← → chuyển thẻ · 1 chưa hiểu · 2 đã hiểu</p></div>`;
      $('.fc').onclick = e => { if (!e.target.closest('a')) flip(); }; $('#fc-bad').onclick = () => rate(false); $('#fc-good').onclick = () => rate(true);
    }
    $('#fc-prev').onclick = () => go(-1); $('#fc-next').onclick = () => go(1);
    if ($('#fc-shuf')) $('#fc-shuf').onclick = () => { cards = shuffle(cards); i = 0; draw(); };
  }
  function finish() {
    const flips = cards.filter(c => c.kind !== 'mcq'), mc = cards.filter(c => c.kind === 'mcq');
    const g = flips.filter(c => res[c.id]?.ok).length, bad = flips.filter(c => res[c.id] && !res[c.id].ok);
    const rows = mc.filter(c => res[c.id]).map(c => ({ c, pick: res[c.id].pick, ok: res[c.id].ok })), mOk = rows.filter(r => r.ok).length;
    const skipped = N - g - bad.length - rows.length, redo = [...bad, ...rows.filter(r => !r.ok).map(r => r.c)];
    app.innerHTML = `<div class="box center"><h2>🎉 Hoàn thành ${N} thẻ</h2>
      <p>${flips.length ? `🃏 Thẻ lật — ✅ Đã hiểu: <b>${g}</b> · 😕 Chưa hiểu: <b>${bad.length}</b><br>` : ''}${mc.length ? `✅ Trắc nghiệm — đúng <b>${mOk}</b>/${rows.length} câu đã làm` : ''}${skipped ? `<br>⏭ Bỏ qua: <b>${skipped}</b>` : ''}</p>
      <p class="muted">${o.srs ? 'Lịch ôn đã được cập nhật.' : redo.length ? 'Thẻ “chưa hiểu” và câu trả lời sai đã vào lịch ôn: nhắc lại sau 1 ngày, rồi 3 ngày, rồi 7 ngày.' : ''}</p>
      <div class="row" style="justify-content:center">${redo.length ? `<button id="r-bad">😕 Học lại ${redo.length} thẻ chưa nắm</button>` : ''}<button class="ghost" id="r-all">↺ Học lại từ đầu</button>
      <a class="btn" href="${o.srs ? '#/onlai' : '#/luyentap'}">Quay lại</a></div></div>${Mcq.reportHTML(rows, { title: 'Điểm phần trắc nghiệm — dựa trên bài giảng' })}`;
    if (redo.length) $('#r-bad').onclick = () => { Page.leave(); flashRun(shuffle(redo), o); };
    $('#r-all').onclick = () => { Page.leave(); flashRun(shuffle(cards), o); }; scrollTo(0, 0);
  }
  draw();
}

/* ================= ÔN TẬP NGẮT QUÃNG ================= */
Pages.onlai = async () => {
  const st = SRS.stats(), sch = SRS.schedule(), mx = Math.max(1, ...sch);
  const lbl = ['Hôm nay', 'Ngày mai', ...[2, 3, 4, 5, 6].map(d => `+${d} ngày`), '7 ngày+'];
  app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="box"><h2>🔁 Ôn tập ngắt quãng</h2>
    <p class="muted">Câu bạn đánh dấu “Chưa hiểu” (hoặc làm sai) sẽ xuất hiện lại sau <b>1 ngày → 3 ngày → 7 ngày</b>. Trả lời đúng/“Đã hiểu” ở cả ba mốc là coi như đã thuộc; nếu lại sai thì quay về mốc 1 ngày.</p>
    <div class="stats"><div><b>${st.due}</b><span>đến hạn hôm nay</span></div><div><b>${st.tracking}</b><span>đang theo dõi</span></div><div><b>${st.done}</b><span>đã thuộc</span></div></div>
    <div class="row"><button id="o-go"${st.due ? '' : ' disabled'}>▶ Ôn ${st.due} thẻ đến hạn</button>
      <button class="ghost" id="o-early"${st.tracking ? '' : ' disabled'}>⏩ Ôn sớm tất cả ${st.tracking} thẻ đang theo dõi</button></div>
    ${st.tracking ? '' : '<p class="warn">Chưa có thẻ nào. Hãy luyện <a href="#/luyentap">Flashcard / trắc nghiệm</a>, làm <a href="#/kiemtra">bài kiểm tra</a> hoặc bấm “Chưa hiểu” ở phần bài tập trong bài học.</p>'}</div>
    <div class="box"><h3>Lịch ôn sắp tới</h3>${sch.map((n, k) => `<div class="bar-row"><span>${lbl[k]}</span><div><i style="width:${n / mx * 100}%"></i></div><b>${n}</b></div>`).join('')}</div>
    <div class="box"><h3>Dữ liệu của bạn</h3><p class="muted">Tiến độ được lưu trong trình duyệt này (localStorage). Nên sao lưu định kỳ hoặc khi muốn chuyển máy.</p>
      <div class="row"><button class="ghost" id="o-exp">⬇ Sao lưu (ôn tập + ghi chú + lịch sử thi)</button><label class="btn ghost">⬆ Khôi phục<input type="file" id="o-imp" accept=".json" hidden></label>
      <button class="ghost danger" id="o-reset"${st.tracking + st.done ? '' : ' disabled'}>🗑 Xóa tiến độ ôn tập</button></div><p class="muted" id="o-msg"></p></div>`;
  const start = async force => {
    const ids = SRS.dueIds(force); app.innerHTML = '<p>Đang tải thẻ...</p>';
    const cards = shuffle(await exercisesByIds(ids));
    if (!cards.length) { Pages.onlai(); return; }
    flashRun(cards, { srs: true, title: force ? 'Ôn sớm' : 'Ôn tập đến hạn' });
  };
  $('#o-go').onclick = () => start(false); $('#o-early').onclick = () => start(true);
  $('#o-exp').onclick = () => Backup.export();
  $('#o-imp').onchange = async e => { try { await Backup.import(e.target.files[0]); Pages.onlai(); } catch (x) { $('#o-msg').textContent = 'Lỗi: ' + x.message; } };
  $('#o-reset').onclick = () => { if (confirm('Xóa toàn bộ tiến độ ôn tập ngắt quãng?')) { SRS.reset(); Pages.onlai(); } };
};

/* ================= THI THỬ (tự luận + trắc nghiệm) ================= */
Pages.kiemtra = async () => {
  const hist = Store.get('kt_tests_v1', []), p = prefs(); await Mcq.load();
  app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="box"><h2>📝 Làm bài kiểm tra thử</h2>
    <p class="muted"><b>Trắc nghiệm:</b> chọn đáp án, hệ thống tự chấm và phân tích điểm theo từng chương của bài giảng. <b>Tự luận:</b> bạn tự so với gợi ý rồi chọn Đúng/Sai. Câu sai tự vào lịch <a href="#/onlai">ôn tập ngắt quãng</a>.</p>
    ${createBar()}
    <div class="form"><label>Môn học<select id="tmon">${optMons(p.tmon || INDEX[0]?.id, '<option value="all">Tổng hợp tất cả môn</option>')}</select></label>
      <label>Dạng đề<span class="seg">${[['mcq', '✅ Trắc nghiệm'], ['tl', '✍ Tự luận'], ['mix', '🔀 Hỗn hợp']].map(([v, t]) => `<label><input type="radio" name="td" value="${v}"${(p.tdang || 'mcq') === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</span></label>
      <label>Số câu<span class="seg">${[10, 20, 30].map((n, k) => `<label><input type="radio" name="tn" value="${n}"${k ? '' : ' checked'}><span>${n} câu</span></label>`).join('')}</span></label>
      <label id="ttypew">Loại câu tự luận<select id="ttype">${optLoai}</select></label>
      <label>Thời gian (phút)<input type="number" id="tmin" min="0" max="180" value="10"><small class="muted">0 = không giới hạn</small></label>
      <label class="chk"><input type="checkbox" id="tmine"> Chỉ dùng câu do tôi tạo</label><p class="muted" id="tinfo"></p><button id="tgo">▶ Bắt đầu làm bài</button></div></div>
    ${hist.length ? `<div class="box"><h3>Lịch sử gần đây</h3><table class="tbl"><tr><th>Thời điểm</th><th>Môn</th><th>Dạng</th><th>Điểm /10</th><th>Đúng</th><th>Thời gian</th></tr>${hist.slice(0, 8).map(h =>
      `<tr><td>${new Date(h.ts).toLocaleString('vi-VN')}</td><td>${esc(h.mon)}</td><td>${{ mcq: 'Trắc nghiệm', tl: 'Tự luận', mix: 'Hỗn hợp' }[h.dang] || 'Tự luận'}</td><td><b>${Mcq.fmt(h.diem ?? h.ok / h.n * 10)}</b></td><td>${h.ok}/${h.n}</td><td>${fmtTime(h.sec)}</td></tr>`).join('')}</table></div>` : ''}`;
  const num = () => +document.querySelector('input[name=tn]:checked').value, dang = () => document.querySelector('input[name=td]:checked').value; let touched = false;
  $('#tmin').oninput = () => touched = true;
  const mine = () => $('#tmine').checked, pool = async () => ({ tl: dang() === 'mcq' ? [] : (await exercisesOf($('#tmon').value, 'all', $('#ttype').value)).filter(c => !mine() || c.user), mc: dang() === 'tl' ? [] : (await Mcq.list($('#tmon').value)).filter(c => !mine() || c.user) });
  const plan = (P, n) => {            // chia số câu tự luận / trắc nghiệm theo dạng đề, thiếu bên nào thì bù bên kia
    let a = dang() === 'mix' ? Math.ceil(n / 2) : dang() === 'tl' ? n : 0, b = n - a;
    if (P.tl.length < a) { b += a - P.tl.length; a = P.tl.length; } if (P.mc.length < b) { a = Math.min(P.tl.length, a + b - P.mc.length); b = P.mc.length; }
    return [Math.min(a, P.tl.length), Math.min(b, P.mc.length)];
  };
  const info = async () => {
    $('#ttypew').style.display = dang() === 'mcq' ? 'none' : ''; const P = await pool(), [a, b] = plan(P, num());
    $('#tinfo').textContent = a + b ? `Khả dụng: ${P.mc.length ? P.mc.length + ' câu trắc nghiệm' : ''}${P.mc.length && P.tl.length ? ' · ' : ''}${P.tl.length ? P.tl.length + ' câu tự luận' : ''} → bài thi gồm ${a + b} câu${a && b ? ` (${b} trắc nghiệm + ${a} tự luận)` : ''}.` :
      (dang() === 'mcq' ? 'Môn này chưa có câu trắc nghiệm (bài giảng ở dạng PDF hoặc ít khái niệm). Hãy chọn môn khác hoặc dạng đề khác.' : 'Không có câu nào khớp bộ lọc.');
    if (!touched) $('#tmin').value = Math.ceil((a + b) * (dang() === 'mcq' ? 1 : 1.5));
  };
  ['tmon', 'ttype', 'tmine'].forEach(k => $('#' + k).onchange = info); document.querySelectorAll('input[name=tn],input[name=td]').forEach(r => r.onchange = info); info();
  $('#tgo').onclick = async () => {
    const P = await pool(), [a, b] = plan(P, num()), mon = $('#tmon').value; if (!(a + b)) return;
    setPref('tmon', mon); setPref('tdang', dang());
    testRun(shuffle([...shuffle(P.tl).slice(0, a), ...shuffle(P.mc).slice(0, b)]), +$('#tmin').value || 0, mon === 'all' ? 'Tổng hợp' : INDEX.find(m => m.id === mon).ten, dang());
  };
};

function testRun(qs, minutes, label, dang) {
  const N = qs.length, t0 = Date.now(), limit = minutes * 60, grade = Array(N).fill(null), picks = Array(N).fill(null), own = Array(N).fill(''), isM = q => q.kind === 'mcq';
  const answered = () => qs.filter((q, i) => isM(q) ? picks[i] != null : grade[i]).length;
  const nM = qs.filter(isM).length;
  app.innerHTML = `<div class="tbar" id="tbar"><span>⏱ <b id="clock">${limit ? fmtTime(limit) : '00:00'}</b></span><span>Đã làm <b id="gd">0</b>/${N}</span><button id="tsub">Nộp bài</button></div>
    <h2>📝 ${esc(label)} · ${N} câu${nM ? ` (${nM} trắc nghiệm)` : ''}</h2>` + qs.map((q, i) => isM(q) ?
    `<div class="box tq" data-i="${i}"><span class="tag">Câu ${i + 1} · Trắc nghiệm · ${esc(q.monTen)} · ${esc(q.chuong)}</span><p class="tq-de">${esc(q.de)}</p>
      <div class="opts">${q.opts.map((t, k) => `<label class="opt"><input type="radio" name="q${i}" value="${k}"><b>${L4[k]}</b><span>${esc(t)}</span></label>`).join('')}</div></div>` :
    `<div class="box tq" data-i="${i}"><span class="tag">Câu ${i + 1} · Tự luận · ${esc(q.monTen)} · ${esc(q.chuong)}</span>
      <p class="tq-de">${esc(q.de)}</p><textarea rows="2" placeholder="Viết câu trả lời của bạn (không bắt buộc)..."></textarea>
      <button class="show">Xem gợi ý</button><div class="ans"><b>Gợi ý:</b> ${esc(q.da)}<div class="grade">Bạn tự chấm: <button class="ok">✔ Đúng</button><button class="no">✘ Sai</button></div></div></div>`).join('');
  const hh = document.querySelector('header').offsetHeight; $('#tbar').style.top = hh + 'px';
  app.onclick = e => {
    const box = e.target.closest('.tq'); if (!box) return; const i = +box.dataset.i;
    if (e.target.matches('.show')) { box.querySelector('.ans').style.display = 'block'; e.target.style.display = 'none'; }
    else if (e.target.matches('.ok, .no')) { grade[i] = e.target.matches('.ok') ? 'ok' : 'no'; box.querySelectorAll('.grade button').forEach(b => b.classList.remove('on')); e.target.classList.add('on'); $('#gd').textContent = answered(); }
  };
  app.onchange = e => { const box = e.target.closest('.tq'); if (box && e.target.type === 'radio') { picks[+box.dataset.i] = +e.target.value; box.querySelectorAll('.opt').forEach(l => l.classList.toggle('on', l.contains(e.target))); $('#gd').textContent = answered(); } };
  app.oninput = e => { const b = e.target.closest('.tq'); if (b && e.target.tagName === 'TEXTAREA') own[+b.dataset.i] = e.target.value; };
  let done = false;
  const tick = () => {
    const el = Math.floor((Date.now() - t0) / 1000), rem = limit - el;
    $('#clock').textContent = fmtTime(limit ? Math.max(0, rem) : el); $('#tbar').classList.toggle('warn', !!limit && rem <= 60);
    if (limit && rem <= 0) finish(true);
  };
  const iv = setInterval(tick, 500); Page.cleanup = () => { clearInterval(iv); app.onclick = app.onchange = app.oninput = null; };
  $('#tsub').onclick = () => { const left = N - answered(); if (!left || confirm(`Còn ${left} câu chưa làm/chấm (sẽ tính là sai). Nộp bài?`)) finish(false); };
  function finish(timeout) {
    if (done) return; done = true; const sec = Math.min(Math.floor((Date.now() - t0) / 1000), limit || 1e9); Page.leave();
    const oks = qs.map((q, i) => isM(q) ? picks[i] === q.a : grade[i] === 'ok'), ok = oks.filter(Boolean).length, pct = Math.round(ok / N * 100), diem = ok / N * 10;
    const rows = qs.map((q, i) => isM(q) ? { c: q, pick: picks[i], ok: oks[i] } : null).filter(Boolean), tl = qs.map((q, i) => ({ q, i })).filter(x => !isM(x.q));
    const tlOk = tl.filter(x => oks[x.i]).length, wrong = qs.filter((q, i) => !oks[i]);
    qs.forEach((q, i) => SRS.rate(q.id, oks[i]));
    Store.set('kt_tests_v1', [{ ts: Date.now(), mon: label, n: N, ok, pct, sec, diem: Math.round(diem * 10) / 10, dang }, ...Store.get('kt_tests_v1', [])].slice(0, 30));
    const tlItem = ({ q, i }) => `<div class="box"><span class="tag">Câu ${i + 1} · Tự luận · ${esc(q.chuong)}</span><p>${esc(q.de)}</p>${own[i] ? `<p class="muted"><b>Bạn viết:</b> ${esc(own[i])}</p>` : ''}<div class="ans" style="display:block">${esc(q.da)}</div><a class="btn sm" href="#/mon/${q.mon}/${q.stt}">📖 Mở bài học</a></div>`;
    app.innerHTML = `<div class="box center"><h2>Kết quả bài thi: ${Mcq.grade(diem)}</h2>${timeout ? '<p class="warn">⏰ Hết giờ — bài đã được nộp tự động.</p>' : ''}
      <div class="score"><b>${Mcq.fmt(diem)}</b>/10<span>${ok}/${N} câu đúng · ${pct}%</span></div>
      <p class="muted">${nM && tl.length ? `Trắc nghiệm: ${rows.filter(r => r.ok).length}/${nM} · Tự luận (tự chấm): ${tlOk}/${tl.length} · ` : ''}Thời gian làm bài: ${fmtTime(sec)}<br>${wrong.length} câu sai/chưa làm đã vào lịch ôn tập (nhắc lại sau 1 ngày).</p>
      <div class="row" style="justify-content:center"><button id="t-again">↺ Làm bài mới</button>${wrong.length ? '<button class="ghost" id="t-fc">🃏 Ôn câu sai bằng flashcard</button>' : ''}<a class="btn ghost" href="#/onlai">🔁 Xem lịch ôn tập</a></div></div>
      ${Mcq.reportHTML(rows, { title: 'Phân tích phần trắc nghiệm theo bài giảng', noScore: !tl.length })}
      ${tl.some(x => !oks[x.i]) ? `<h3>Các câu tự luận cần xem lại</h3>${tl.filter(x => !oks[x.i]).map(tlItem).join('')}` : ''}`;
    $('#t-again').onclick = () => Pages.kiemtra(); if (wrong.length) $('#t-fc').onclick = () => flashRun(shuffle(wrong), { title: 'Ôn câu sai' });
    scrollTo(0, 0);
  }
}

/* ================= Trang chủ: lối tắt + nhắc ôn tập ================= */
function homeExtras() {
  const st = SRS.stats();
  return `<div class="tiles">${[['luyentap', '🃏', 'Flashcard', 'Thẻ lật & trắc nghiệm theo môn/chương'], ['kiemtra', '📝', 'Thi thử', 'Trắc nghiệm / tự luận, có đồng hồ'], ['onlai', '🔁', 'Ôn tập', 'Lặp lại sau 1·3·7 ngày'],
    ['chaycode', '▶', 'Chạy code', 'Python, JS, SQL, C, C++, Java, C#…'], ['ghichu', '🖍', 'Ghi chú', 'Tô sáng & ghi chú của bạn']].map(t =>
    `<a class="tile" href="#/${t[0]}"><b>${t[1]} ${t[2]}</b><span>${t[3]}</span></a>`).join('')}</div>` +
    (st.due ? `<a class="due-banner" href="#/onlai">🔁 Bạn có <b>${st.due}</b> câu đến hạn ôn hôm nay — Ôn ngay →</a>` : '');
}

// Bấm lại liên kết trỏ đúng trang đang mở (vd. "Quay lại") thì hashchange không xảy ra -> tự nạp lại trang
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#/"]');
  if (a && !e.defaultPrevented && a.getAttribute('href') === location.hash) { e.preventDefault(); route(); }
});
