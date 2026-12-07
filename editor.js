/* ===== Giao diện thêm / sửa / xóa: môn học, bài học (kèm chèn ảnh), thẻ flashcard, câu trắc nghiệm · trang Quản lý ===== */

const UI = {
  toast(msg, ms = 2500) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t);
    setTimeout(() => t.classList.add('out'), ms - 300); setTimeout(() => t.remove(), ms);
  },
  // opt: { ok, wide, onOk(el, err) -> false để giữ hộp thoại, onOpen(el, err), onClose() }
  modal(title, body, o = {}) {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal${o.wide ? ' wide' : ''}" role="dialog" aria-modal="true"><h3>${title}</h3><div class="mbody">${body}</div><p class="merr" hidden></p>
      <div class="row mfoot"><button class="ghost" data-x>${o.cancel || 'Hủy'}</button>${o.ok === null ? '' : `<button data-ok>${o.ok || 'Lưu'}</button>`}</div></div>`;
    document.body.append(bg); document.body.classList.add('noscroll');
    const err = m => { const e = bg.querySelector('.merr'); e.textContent = m || ''; e.hidden = !m; };
    const close = () => { bg.remove(); document.body.classList.remove('noscroll'); document.removeEventListener('keydown', onKey, true); o.onClose && o.onClose(); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    bg.querySelector('[data-x]').onclick = close;
    const ok = bg.querySelector('[data-ok]');
    if (ok) ok.onclick = async () => { ok.disabled = true; err(''); try { if (await o.onOk(bg, err) !== false) close(); } catch (e) { err(e.message || String(e)); } ok.disabled = false; };
    if (o.onOpen) o.onOpen(bg, err);
    return { el: bg, close, err };
  },
  lightbox(src, alt) {
    const d = document.createElement('div'); d.className = 'modal-bg lb'; d.innerHTML = `<img src="${escA(src)}" alt="${escA(alt || '')}">`;
    d.onclick = () => d.remove(); document.body.append(d);
  },
  pickFile(multiple) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = !!multiple; i.onchange = () => res([...i.files]); i.click(); }); },
  imgFiles: dt => [...(dt?.files || [])].filter(f => /^image\//.test(f.type))
};
const refreshView = async () => { const y = scrollY; await route(); scrollTo(0, y); };
SRS.forget = prefix => { const s = SRS.all(); Object.keys(s).forEach(k => k.startsWith(prefix) && delete s[k]); Store.set(SRS.KEY, s); Nav.refresh(); };
const optGroups = () => [...new Set(INDEX.map(m => m.nhom))];
const insertAtCaret = (ta, text) => {
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value, pre = s > 0 && v[s - 1] !== '\n' ? '\n' : '', post = v[e] && v[e] !== '\n' ? '\n' : '';
  ta.value = v.slice(0, s) + pre + text + post + v.slice(e); ta.selectionStart = ta.selectionEnd = s + pre.length + text.length + post.length; ta.focus();
};

const Editor = {
  /* ---------- Môn học ---------- */
  subject(id, done) {
    const m = id ? INDEX.find(x => x.id === id) : null;
    UI.modal(m ? 'Sửa môn học' : 'Thêm môn học mới', `<div class="form"><label>Tên môn học<input id="e-ten" value="${escA(m?.ten || '')}" maxlength="120"></label>
      <label>Nhóm (chọn nhóm có sẵn hoặc gõ nhóm mới)<input id="e-nhom" list="e-nhoms" value="${escA(m?.nhom || optGroups()[0] || '')}" maxlength="60"><datalist id="e-nhoms">${optGroups().map(g => `<option value="${escA(g)}">`).join('')}</datalist></label>
      <label>Mô tả ngắn<textarea id="e-mota" rows="3" maxlength="400">${esc(m?.mota || '')}</textarea></label></div>`, {
      onOpen: el => el.querySelector('#e-ten').focus(),
      onOk: (el, err) => {
        const f = { ten: el.querySelector('#e-ten').value.trim(), nhom: el.querySelector('#e-nhom').value.trim(), mota: el.querySelector('#e-mota').value.trim() };
        if (!f.ten) return err('Hãy nhập tên môn học.'), false; if (!f.nhom) return err('Hãy nhập nhóm môn.'), false;
        if (m) User.editSubject(id, f); else id = User.addSubject(f);
        UI.toast('✔ Đã lưu môn học'); done && done(id);
      }
    });
  },

  /* ---------- Bài học / chương ---------- */
  async lesson(mon, stt, done) {
    const m = await loadSubject(mon), b = stt ? lessonOf(m, stt) : null, isPdf = !!b?.pdf, cur = b ? (isPdf ? (b.extra || '') : b.nd) : '';
    const html = `<div class="form wideform"><label>Tiêu đề bài học / chương<input id="e-td" value="${escA(b?.tieude || '')}" maxlength="200" placeholder="VD: Chương 7. Con trỏ"></label>
      <label>${isPdf ? 'Ghi chú bổ sung (hiển thị bên dưới file PDF)' : 'Nội dung bài học'}</label>
      <div class="row etools"><button type="button" class="sm ghost" data-t="img">🖼 Chèn ảnh…</button><button type="button" class="sm ghost" data-t="prev">👁 Xem trước</button>${b?.edited ? '<button type="button" class="sm danger" data-t="revert">↩ Khôi phục bản gốc</button>' : ''}
        <span class="muted">Dán ảnh (Ctrl+V) hoặc kéo-thả ảnh vào khung chữ để chèn tại vị trí con trỏ.</span></div>
      <textarea id="e-nd" rows="16" class="ed-text" placeholder="Viết nội dung bài học ở đây…">${esc(cur)}</textarea>
      <div id="e-prev" class="txt box" hidden></div>
      <p class="muted">Mẹo: một dòng <code>[[img:mã]]</code> hoặc <code>[[img:mã|Chú thích]]</code> sẽ hiện ảnh. Dòng bắt đầu bằng <code>1.1 Tên mục</code> thành tiêu đề mục; đoạn code tự nhận dạng và có nút Chạy thử.</p></div>`;
    UI.modal(b ? 'Sửa bài học' : 'Thêm bài học mới — ' + esc(m.ten), html, {
      wide: true,
      onOpen: el => {
        const ta = el.querySelector('#e-nd'), prev = el.querySelector('#e-prev'), addFiles = async files => {
          for (const f of files) { try { insertAtCaret(ta, `[[img:${await Img.add(f)}]]`); } catch (e) { UI.toast('⚠ ' + e.message); } }
          if (!prev.hidden) showPrev();
        }, showPrev = () => { prev.innerHTML = renderLesson(ta.value, mon, b?.stt).html || '<span class="muted">(chưa có nội dung)</span>'; Img.hydrate(prev); };
        el.querySelector('[data-t=img]').onclick = async () => addFiles(await UI.pickFile(true));
        el.querySelector('[data-t=prev]').onclick = ev => { const on = prev.hidden; prev.hidden = !on; ta.hidden = on; ev.target.textContent = on ? '✏️ Quay lại soạn thảo' : '👁 Xem trước'; if (on) showPrev(); };
        const rv = el.querySelector('[data-t=revert]');
        if (rv) rv.onclick = () => { if (confirm('Bỏ mọi chỉnh sửa và quay về bài giảng gốc?')) { User.revertLesson(mon, b.stt); el.querySelector('[data-x]').click(); UI.toast('✔ Đã khôi phục bản gốc'); done ? done(b.stt) : refreshView(); } };
        ta.addEventListener('paste', e => { const f = UI.imgFiles(e.clipboardData); if (f.length) { e.preventDefault(); addFiles(f); } });
        ta.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
        ta.addEventListener('drop', e => { const f = UI.imgFiles(e.dataTransfer); if (f.length) { e.preventDefault(); addFiles(f); } });
        el.querySelector('#e-td').focus();
      },
      onOk: (el, err) => {
        const tieude = el.querySelector('#e-td').value.trim(), nd = el.querySelector('#e-nd').value;
        if (!tieude) return err('Hãy nhập tiêu đề bài học.'), false;
        let s = stt;
        if (!b) s = User.addLesson(mon, { tieude, nd });
        else { const p = { tieude }; if (nd !== cur) p.nd = nd; User.editLesson(mon, stt, p); }
        UI.toast('✔ Đã lưu bài học'); done ? done(s) : refreshView();
      }
    });
  },

  /* ---------- Thẻ flashcard + câu trắc nghiệm ---------- */
  // o = { mon, stt, kind: 'flip'|'mcq', id }  (có id = sửa; không có id = tạo mới)
  async question(o = {}, done) {
    const editing = !!o.id, kind = editing ? (Mcq.isQ(o.id) ? 'mcq' : 'flip') : (o.kind || 'flip'), mon0 = editing ? o.id.split('~')[0] : (o.mon || prefs().qmon || INDEX[0]?.id);
    let cur = null;
    if (editing) {
      const [c] = await exercisesByIds([o.id]);
      if (kind === 'mcq') { const u = User.findMcq(o.id); if (u) cur = { ...u }; else { const bank = (await Mcq.load())[mon0] || [], it = bank.find(x => Mcq.qid(mon0, x) === o.id); cur = it && { ...it, ...(User.db.qedit[o.id] || {}) }; } }
      else cur = c && { de: c.de, da: c.da, stt: c.stt };
      if (!cur) return UI.toast('Không tìm thấy câu này.');
    }
    const stt0 = editing ? cur.stt : o.stt, O = cur?.o || ['', '', '', ''], a0 = cur?.a ?? 0, saved = [];
    const html = `<div class="form wideform">
      ${editing ? '' : `<label>Loại câu hỏi<span class="seg">${[['flip', '🃏 Thẻ lật (câu hỏi + đáp án/gợi ý)'], ['mcq', '✅ Trắc nghiệm (4 đáp án)']].map(([v, t]) => `<label><input type="radio" name="qk" value="${v}"${v === kind ? ' checked' : ''}><span>${t}</span></label>`).join('')}</span></label>`}
      <label>Môn học<select id="q-mon"${editing ? ' disabled' : ''}>${optMons(mon0)}</select></label>
      <label>Chương / bài học<select id="q-stt"${editing ? ' disabled' : ''}></select></label>
      <label id="q-l1">${kind === 'mcq' ? 'Câu hỏi' : 'Mặt trước — câu hỏi / đề bài'}<textarea id="q-de" rows="3" placeholder="Nhập câu hỏi…">${esc(cur?.de ?? cur?.q ?? '')}</textarea></label>
      <div id="q-flip"${kind === 'mcq' ? ' hidden' : ''}><label>Mặt sau — đáp án / gợi ý<textarea id="q-da" rows="4" placeholder="Nhập đáp án hoặc gợi ý…">${esc(cur?.da || '')}</textarea></label></div>
      <div id="q-mcq"${kind === 'mcq' ? '' : ' hidden'}><p class="muted" style="margin:0 0 6px">Nhập 2–4 đáp án và tích vào đáp án <b>đúng</b>.</p>
        ${[0, 1, 2, 3].map(k => `<div class="opt-edit"><input type="radio" name="q-ok" value="${k}"${k === a0 ? ' checked' : ''} title="Đáp án đúng"><b>${L4[k]}</b><input class="q-o" value="${escA(O[k] || '')}" placeholder="Đáp án ${L4[k]}${k > 1 ? ' (có thể bỏ trống)' : ''}"></div>`).join('')}
        <label style="margin-top:8px">Giải thích (không bắt buộc)<textarea id="q-src" rows="2" placeholder="Vì sao đáp án này đúng…">${esc(cur?.src || '')}</textarea></label></div>
      ${editing ? '' : '<label class="chk"><input type="checkbox" id="q-more"> Lưu xong tiếp tục tạo câu khác</label>'}</div>`;
    UI.modal(editing ? 'Sửa câu hỏi' : '➕ Tạo thẻ / câu hỏi mới', html, {
      wide: true,
      onClose: () => saved.length && done && done(saved),
      onOpen: async el => {
        const ms = el.querySelector('#q-mon'), ss = el.querySelector('#q-stt'), kinds = () => el.querySelector('input[name=qk]:checked')?.value || kind;
        const fill = async keep => { const m = await loadSubject(ms.value); ss.innerHTML = m.bai.length ? m.bai.map(b => `<option value="${b.stt}"${b.stt == keep ? ' selected' : ''}>${esc(b.tieude)}</option>`).join('') : '<option value="">(môn này chưa có bài học — hãy thêm bài học trước)</option>'; };
        await fill(stt0); ms.onchange = () => fill();
        const sync = () => { const k = kinds(); el.querySelector('#q-flip').hidden = k === 'mcq'; el.querySelector('#q-mcq').hidden = k !== 'mcq'; el.querySelector('#q-l1').firstChild.textContent = k === 'mcq' ? 'Câu hỏi' : 'Mặt trước — câu hỏi / đề bài'; };
        el.querySelectorAll('input[name=qk]').forEach(r => r.onchange = sync); el.querySelector('#q-de').focus();
      },
      onOk: (el, err) => {
        const k = editing ? kind : el.querySelector('input[name=qk]:checked').value, mon = editing ? mon0 : el.querySelector('#q-mon').value, stt = editing ? stt0 : +el.querySelector('#q-stt').value;
        const de = el.querySelector('#q-de').value.trim(); if (!mon || !stt) return err('Hãy chọn môn và chương (nếu môn chưa có bài học, hãy thêm bài học trước).'), false;
        if (!de) return err('Hãy nhập câu hỏi.'), false;
        let id;
        if (k === 'flip') {
          const da = el.querySelector('#q-da').value.trim(); if (!da) return err('Hãy nhập đáp án / gợi ý cho mặt sau của thẻ.'), false;
          if (editing) { User.editCard(o.id, { de, da }); id = o.id; } else id = User.addCard(mon, stt, de, da);
        } else {
          const raw = [...el.querySelectorAll('.q-o')].map(i => i.value.trim()), ok = +el.querySelector('input[name=q-ok]:checked').value;
          if (!raw[ok]) return err('Đáp án được tích “đúng” đang bỏ trống.'), false;
          const opts = raw.filter(Boolean); if (opts.length < 2) return err('Cần ít nhất 2 đáp án.'), false;
          if (new Set(opts.map(x => x.toLowerCase())).size < opts.length) return err('Có hai đáp án giống nhau.'), false;
          const f = { q: de, o: opts, a: opts.indexOf(raw[ok]), src: el.querySelector('#q-src').value.trim() };
          if (editing) { User.editMcq(o.id, f); id = o.id; } else id = User.addMcq(mon, stt, f);
        }
        setPref('qmon', mon); saved.push(id); UI.toast(editing ? '✔ Đã cập nhật câu hỏi' : '✔ Đã thêm câu hỏi');
        if (!editing && el.querySelector('#q-more').checked) { el.querySelector('#q-de').value = ''; (el.querySelector('#q-da') || {}).value = ''; el.querySelectorAll('.q-o').forEach(i => i.value = ''); el.querySelector('#q-src').value = ''; el.querySelector('#q-de').focus(); return false; }
      }
    });
  }
};

/* ---------- Ảnh gắn vào chú thích "Hình x.y" ---------- */
async function setSlotImage(box, file) {
  const { mon, stt, slot } = box.dataset;
  try { const id = await Img.add(file), old = User.slot(mon, stt, slot); User.setSlot(mon, stt, slot, id); if (old) Img.remove(old); UI.toast('✔ Đã thêm ảnh cho Hình ' + slot); refreshView(); }
  catch (e) { UI.toast('⚠ ' + e.message, 4000); }
}

/* ---------- Các nút data-ui trên toàn trang ---------- */
const changed = (op, id, kind) => document.dispatchEvent(new CustomEvent('kt-changed', { detail: { op, id, kind }, cancelable: true })) && refreshView();   // trang flashcard tự bắt sự kiện để không bị đặt lại
document.addEventListener('click', async e => {
  const lb = e.target.closest('.fig img'); if (lb && lb.src && !e.target.closest('.modal')) return UI.lightbox(lb.src, lb.alt);
  const b = e.target.closest('[data-ui]'); if (!b) return; e.preventDefault();
  const act = b.dataset.ui, { mon, stt, id } = b.dataset, box = b.closest('[data-slot]');
  if (act === 'fig-add' || act === 'fig-replace') { const f = (await UI.pickFile(false))[0]; return f && setSlotImage(box, f); }
  if (act === 'fig-del') { if (!confirm('Xóa ảnh này khỏi bài học?')) return; const old = User.slot(box.dataset.mon, box.dataset.stt, box.dataset.slot); User.setSlot(box.dataset.mon, box.dataset.stt, box.dataset.slot, null); if (old) Img.remove(old); return refreshView(); }
  if (act === 'subject-add') return Editor.subject(null, nid => { location.hash = '#/mon/' + nid; });
  if (act === 'subject-edit') return Editor.subject(mon, () => refreshView());
  if (act === 'subject-del') {
    const m = INDEX.find(x => x.id === mon);
    if (!confirm(`Xóa môn “${m.ten}”?\n\n${m.custom ? 'Môn do bạn tạo sẽ bị xóa vĩnh viễn cùng bài học và câu hỏi của nó.' : 'Môn gốc chỉ bị ẩn đi; bạn có thể khôi phục trong mục “Quản lý”.'}`)) return;
    User.delSubject(mon); SRS.forget(mon + '~'); UI.toast('✔ Đã xóa môn học'); return location.hash.startsWith('#/quanly') ? refreshView() : (location.hash = '#/');
  }
  if (act === 'lesson-add') return Editor.lesson(mon, null, s => { location.hash = `#/mon/${mon}/${s}`; });
  if (act === 'lesson-edit') return Editor.lesson(mon, +stt);
  if (act === 'lesson-del') {
    const m = await loadSubject(mon), l = lessonOf(m, stt), mine = !!l?.added;
    if (!confirm(`Xóa bài “${l?.tieude}”?\n\n${mine ? 'Bài do bạn tạo sẽ bị xóa vĩnh viễn.' : 'Bài gốc chỉ bị ẩn đi (kèm thẻ và câu hỏi của bài); bạn có thể khôi phục trong mục “Quản lý”.'}`)) return;
    User.delLesson(mon, +stt); SRS.forget(`${mon}~${stt}~`); UI.toast('✔ Đã xóa bài học');
    return location.hash.startsWith('#/quanly') ? refreshView() : (location.hash = `#/mon/${mon}`);
  }
  if (act === 'q-add') return Editor.question({ mon, stt: +stt || undefined, kind: b.dataset.kind }, () => refreshView());
  if (act === 'card-edit' || act === 'mcq-edit') return Editor.question({ id }, () => changed('edit', id, act === 'card-edit' ? 'flip' : 'mcq'));
  if (act === 'card-del' || act === 'mcq-del') {
    if (!confirm('Xóa câu hỏi này?' + (User.findCard(id) || User.findMcq(id) ? '' : '\n(Câu gốc chỉ bị ẩn đi, có thể khôi phục trong mục “Quản lý”.)'))) return;
    if (act === 'card-del') { const [c] = await exercisesByIds([id]); User.delCard(id, c && { mon: c.mon, stt: c.stt, de: c.de }); } else User.delMcq(id);
    SRS.forget(id); UI.toast('✔ Đã xóa'); return changed('del', id, act === 'card-del' ? 'flip' : 'mcq');
  }
});
// kéo-thả / dán ảnh vào ô "Hình x.y"
const figBox = t => t?.closest?.('.figslot, figure.fig[data-slot]');
document.addEventListener('dragover', e => { if (figBox(e.target) && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); figBox(e.target).classList.add('over'); } });
document.addEventListener('dragleave', e => figBox(e.target)?.classList.remove('over'));
document.addEventListener('drop', e => { const bx = figBox(e.target), f = bx && UI.imgFiles(e.dataTransfer)[0]; if (bx) bx.classList.remove('over'); if (f) { e.preventDefault(); setSlotImage(bx, f); } });
document.addEventListener('paste', e => { const bx = figBox(e.target), f = bx && UI.imgFiles(e.clipboardData)[0]; if (f) { e.preventDefault(); setSlotImage(bx, f); } });

/* ================= Trang Quản lý ================= */
Pages.quanly = async () => {
  const D = User.db, c = User.counts(); await Mcq.load();
  const monName = id => (INDEX.find(m => m.id === id) || BASE_INDEX.find(m => m.id === id) || {}).ten || id;
  const myMons = [...new Set([...Object.keys(D.cards), ...Object.keys(D.mcq)].filter(m => (D.cards[m] || []).length || (D.mcq[m] || []).length))].filter(m => INDEX.some(x => x.id === m));
  const subs = await Promise.all(myMons.map(loadSubject)), title = (m, stt) => { const s = subs[myMons.indexOf(m)], l = s && lessonOf(s, stt); return l ? l.tieude : 'Bài ' + stt; };
  const myRows = myMons.flatMap(m => [...(D.cards[m] || []).map(x => ({ m, x, k: 'flip' })), ...(D.mcq[m] || []).map(x => ({ m, x, k: 'mcq' }))]).map(({ m, x, k }) =>
    `<tr><td>${k === 'flip' ? '🃏 Thẻ lật' : '✅ Trắc nghiệm'}</td><td>${esc(monName(m))}<br><span class="muted">${esc(title(m, x.stt))}</span></td><td>${esc((k === 'flip' ? x.de : x.q).slice(0, 140))}</td>
     <td style="white-space:nowrap"><button class="mini ghost" data-ui="${k === 'flip' ? 'card' : 'mcq'}-edit" data-id="${escA(x.id)}">✏️ Sửa</button> <button class="mini danger" data-ui="${k === 'flip' ? 'card' : 'mcq'}-del" data-id="${escA(x.id)}">🗑 Xóa</button></td></tr>`).join('');
  const bank = Mcq.bank || {}, hid = [...Mcq.hidden()], hiddenQ = hid.map(id => { const m = id.split('~')[0], it = (bank[m] || []).find(x => Mcq.qid(m, x) === id); return it && { id, m, q: it.q }; }).filter(Boolean);
  const delSub = D.sdel.map(id => `<tr><td>Môn học</td><td>${esc(monName(id))}</td><td><button class="mini" data-r="sub" data-id="${id}">↩ Khôi phục</button></td></tr>`).join('');
  const delCards = Object.entries(D.cdel).map(([id, s]) => `<tr><td>Thẻ lật</td><td>${esc(monName(s.mon))}: ${esc((s.de || '').slice(0, 120))}</td><td><button class="mini" data-r="card" data-id="${escA(id)}">↩ Khôi phục</button></td></tr>`).join('');
  const delQ = hiddenQ.map(h => `<tr><td>Trắc nghiệm</td><td>${esc(monName(h.m))}: ${esc(h.q.slice(0, 120))}</td><td><button class="mini" data-r="mcq" data-id="${escA(h.id)}">↩ Khôi phục</button></td></tr>`).join('');
  const lessonsDel = Object.entries(D.lessons).filter(([m, L]) => L.del.length && BASE_INDEX.some(x => x.id === m) && INDEX.some(x => x.id === m));
  const dsubs = await Promise.all(lessonsDel.map(([m]) => loadSubject(m)));
  const delL = lessonsDel.flatMap(([m], i) => dsubs[i].deletedLessons.map(l => `<tr><td>Bài học</td><td>${esc(monName(m))}: ${esc(l.tieude)}</td><td><button class="mini" data-r="lesson" data-mon="${m}" data-id="${l.stt}">↩ Khôi phục</button></td></tr>`)).join('');
  const trash = delSub + delL + delCards + delQ;
  let nImg = 0; try { nImg = (await ImgDB.imgKeys()).length; } catch { }

  app.innerHTML = `<a class="back" href="#/">← Tất cả môn học</a><div class="box"><h2>⚙ Quản lý bài giảng & câu hỏi</h2>
    <p class="muted">Tại đây bạn thêm / sửa / xóa môn học, chương, bài giảng, thẻ flashcard và câu hỏi thi thử. Mọi thay đổi được lưu <b>trong trình duyệt này</b> (không đổi file gốc) — nhớ <a href="#" data-q="bk">sao lưu</a> định kỳ.</p>
    <div class="row"><button data-ui="subject-add">➕ Thêm môn học</button><button data-ui="q-add" data-kind="flip">🃏 Tạo thẻ flashcard</button><button data-ui="q-add" data-kind="mcq">✅ Tạo câu hỏi thi thử (trắc nghiệm)</button></div></div>
    <div class="box"><h3>1. Môn học & bài học <span class="muted">(bấm vào tên môn để mở danh sách bài)</span></h3><div id="q-subs">${INDEX.map(m => `<details data-mon="${m.id}"><summary><b>${esc(m.ten)}</b> <span class="muted">· ${esc(m.nhom)} · ${m.sochuong} bài${m.custom ? ' · môn của bạn' : ''}</span></summary><div class="dbody muted">Đang tải…</div></details>`).join('')}</div></div>
    <div class="box"><h3>2. Thẻ & câu hỏi do bạn tạo (${c.cards + c.mcq})</h3>${myRows ? `<div style="overflow:auto"><table class="tbl"><tr><th>Loại</th><th>Môn · Chương</th><th>Nội dung</th><th></th></tr>${myRows}</table></div>` : '<p class="muted">Chưa có câu nào. Bấm “Tạo thẻ flashcard” hoặc “Tạo câu hỏi thi thử” ở trên. Các câu này tự xuất hiện trong <a href="#/luyentap">Flashcard</a>, <a href="#/kiemtra">Thi thử</a> và <a href="#/onlai">Ôn tập</a>.</p>'}</div>
    <div class="box"><h3>3. Mục đã xóa / ẩn — khôi phục</h3>${trash ? `<table class="tbl"><tr><th>Loại</th><th>Nội dung</th><th></th></tr>${trash}</table>` : '<p class="muted">Không có mục nào bị xóa.</p>'}</div>
    <div class="box"><h3>4. Dữ liệu</h3><p class="muted">Bạn đã tạo: ${c.subjects} môn · ${c.lessons} bài · sửa ${c.edits} bài gốc · ${c.cards} thẻ · ${c.mcq} câu trắc nghiệm · ${nImg} ảnh.</p>
      <div class="row"><button class="ghost" id="q-bk">⬇ Sao lưu (gồm cả ảnh)</button><label class="btn ghost">⬆ Khôi phục<input type="file" id="q-imp" accept=".json" hidden></label><button class="ghost" id="q-gc">🧹 Dọn ảnh không dùng</button><button class="ghost danger" id="q-reset">🗑 Xóa mọi chỉnh sửa của tôi</button></div><p class="muted" id="q-msg"></p></div>`;

  const subsBox = $('#q-subs');
  subsBox.addEventListener('toggle', async e => {
    const d = e.target; if (!d.open || d.dataset.ok) return; d.dataset.ok = 1; const m = await loadSubject(d.dataset.mon), id = m.id;
    d.querySelector('.dbody').innerHTML = `<div class="row"><button class="sm ghost" data-ui="subject-edit" data-mon="${id}">✏️ Sửa môn</button><button class="sm danger" data-ui="subject-del" data-mon="${id}">🗑 Xóa môn</button><button class="sm" data-ui="lesson-add" data-mon="${id}">➕ Thêm bài học</button></div>` +
      (m.bai.length ? `<table class="tbl">${m.bai.map(b => `<tr><td><a href="#/mon/${id}/${b.stt}">${esc(b.tieude)}</a>${b.added ? ' <span class="chip">của bạn</span>' : b.edited ? ' <span class="chip">đã sửa</span>' : ''}</td><td class="muted">${b.bt.length} thẻ</td>
        <td style="white-space:nowrap"><button class="mini ghost" data-ui="lesson-edit" data-mon="${id}" data-stt="${b.stt}">✏️ Sửa</button> <button class="mini danger" data-ui="lesson-del" data-mon="${id}" data-stt="${b.stt}">🗑 Xóa</button></td></tr>`).join('')}</table>` : '<p class="muted">Chưa có bài học.</p>');
  }, true);
  app.onclick = async e => {
    const r = e.target.closest('[data-r]'); if (r) { const { r: k, id, mon } = r.dataset; ({ sub: () => User.restoreSubject(id), card: () => User.restoreCard(id), mcq: () => User.restoreMcq(id), lesson: () => User.restoreLesson(mon, id) })[k](); UI.toast('✔ Đã khôi phục'); return refreshView(); }
    if (e.target.closest('[data-q=bk]')) { e.preventDefault(); Backup.export(); }
  };
  Page.cleanup = () => { app.onclick = null; };
  $('#q-bk').onclick = () => Backup.export();
  $('#q-imp').onchange = async ev => { try { await Backup.import(ev.target.files[0]); UI.toast('✔ Đã khôi phục dữ liệu'); refreshView(); } catch (x) { $('#q-msg').textContent = 'Lỗi: ' + x.message; } };
  $('#q-gc').onclick = async () => { const n = await Img.gc(); UI.toast(n ? `✔ Đã xóa ${n} ảnh không dùng` : 'Không có ảnh thừa'); refreshView(); };
  $('#q-reset').onclick = async () => { if (confirm('Xóa TOÀN BỘ môn/bài/thẻ/câu hỏi/ảnh do bạn tạo và mọi chỉnh sửa bài gốc?\n(Tiến độ ôn tập, ghi chú tô sáng được giữ nguyên.) Hãy sao lưu trước nếu cần.')) { User.resetAll(); try { await ImgDB.clear(); } catch { } UI.toast('✔ Đã xóa'); refreshView(); } };
};
