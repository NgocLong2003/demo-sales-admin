"use strict";
/* gridui.js — Thành phần UI dùng chung cho các "bảng phẳng" (Master Data + Khai báo).
   Học từ process/org: combobox popover (Mã | Tên) + bộ chọn ngày popover + CSV.
   KHÔNG đổi kiến trúc lưới: chỉ hỗ trợ nhập liệu cho ô ngày / ô tham chiếu, và xuất/nhập CSV.
   Ô vẫn là <input> lưu chuỗi như cũ; popover chỉ điền hộ giá trị vào ô. */
(function () {
  /* ---------- Tiện ích chuỗi ---------- */
  const deacc = s => String(s ?? '').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  const escH = s => String(s ?? '').replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- Ngày dd/mm/yyyy (DB của bảng phẳng lưu dd/mm/yyyy dạng text) ---------- */
  const fmtD = iso => {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
  };
  const parseD = s => {   // 'dd/mm/yyyy' (chấp nhận d/m/yyyy, yyyy-mm-dd) → ISO; sai → undefined
    s = String(s || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (!m) return undefined;
    const d = +m[1], mo = +m[2], y = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCDate() !== d || dt.getUTCMonth() !== mo - 1 || dt.getUTCFullYear() !== y) return undefined;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  /* ---------- Chỉ mở 1 popover tại một thời điểm ---------- */
  let activePop = null;
  function closeActive() { if (activePop) { try { activePop.close(); } catch (_) {} activePop = null; } }

  function placePop(pop, anchor) {
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    const h = pop.offsetHeight;
    // đủ chỗ bên dưới → mở xuống; nếu không (và trên cũng chật) → mở lên
    pop.style.top = (r.bottom + h + 6 <= window.innerHeight || r.top - h - 6 < 0
      ? r.bottom + 4 : r.top - h - 4) + 'px';
  }

  /* ---------- Combobox: ô nhập chính là ô tìm kiếm; ↑↓ chọn, Enter lấy, Esc đóng ----------
     anchor : <input> của ô (giữ focus, vẫn gõ tay được → lọc danh sách)
     options: [{ value, code, label }]  (value = giá trị ghi vào ô)
     single : true → 1 cột (dùng cho danh sách tĩnh không có mã)
     onPick(option) khi chọn.                                                              */
  function combo(anchor, { options, onPick, codeHead = 'Mã', single = false }) {
    closeActive();
    const pop = document.createElement('div');
    pop.className = 'gu-pop' + (single ? ' single' : '');
    pop.innerHTML = (single ? '' :
      `<div class="gu-cols"><span>${escH(codeHead)}</span><span>Tên</span></div>`)
      + '<div class="gu-list"></div>';
    document.body.appendChild(pop);
    const listEl = pop.querySelector('.gu-list');
    let shown = [], active = -1;
    // Lọc theo phần người dùng GÕ (typed), không theo giá trị có sẵn — mở ra thấy đủ list để dùng ↑↓.
    let typed = false;

    function render() {
      const q = typed ? deacc(String(anchor.value || '').trim()) : '';
      shown = q ? options.filter(o => deacc(o.code).includes(q) || deacc(o.label).includes(q)) : options.slice();
      active = shown.findIndex(o => String(o.value) === String(anchor.value));
      if (active < 0 && shown.length) active = 0;
      listEl.innerHTML = shown.length
        ? shown.map((o, i) =>
            `<div class="gu-opt${i === active ? ' active' : ''}" data-i="${i}">${
              single ? '' : `<span class="gu-id">${escH(o.code) || '—'}</span>`
            }<span class="gu-name">${escH(o.label)}</span></div>`).join('')
        : '<div class="gu-none">Không có kết quả</div>';
      listEl.querySelectorAll('.gu-opt').forEach(d => {
        d.addEventListener('mousedown', e => e.preventDefault());   // giữ focus ở ô
        d.onclick = () => pick(+d.dataset.i);
      });
      scrollActive();
      placePop(pop, anchor);
    }
    function scrollActive() { const a = listEl.querySelector('.gu-opt.active'); if (a) a.scrollIntoView({ block: 'nearest' }); }
    function move(d) {
      if (!shown.length) return;
      active = (active + d + shown.length) % shown.length;
      listEl.querySelectorAll('.gu-opt').forEach((n, i) => n.classList.toggle('active', i === active));
      scrollActive();
    }
    function pick(i) { const o = shown[i]; close(); if (o) onPick(o); }

    function close() {
      if (!pop.isConnected) return;
      anchor.removeEventListener('keydown', onKey);
      anchor.removeEventListener('input', onInput);
      anchor.removeEventListener('blur', onBlur);
      document.removeEventListener('mousedown', onDoc, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      pop.remove();
      if (activePop && activePop.el === pop) activePop = null;
    }
    const onKey = e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); move(-1); }
      else if (e.key === 'Enter') { if (active >= 0 && shown.length) pick(active); }   // để Enter nổi bọt cho lưới sang ô kế
      else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    };
    const onInput = () => { typed = true; render(); };
    const onBlur = () => close();
    const onDoc = e => { if (!pop.contains(e.target) && e.target !== anchor) close(); };
    const onScroll = e => { if (!anchor.isConnected) close(); else if (!pop.contains(e.target)) placePop(pop, anchor); };
    anchor.addEventListener('keydown', onKey);
    anchor.addEventListener('input', onInput);
    anchor.addEventListener('blur', onBlur);
    document.addEventListener('mousedown', onDoc, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);

    try { anchor.select(); } catch (_) {}   // bôi đen sẵn: gõ 1 phím là thay giá trị cũ, lọc lại
    render();
    activePop = { close, el: pop };
    return { close, isOpen: () => pop.isConnected };
  }

  /* ---------- Bộ chọn ngày (popover lịch, tuần bắt đầu T2). Chọn bằng chuột; ô vẫn gõ tay ----------
     value: ISO đang có (hoặc null); clearable: hiện "Xoá ngày"; onPick(iso|null).            */
  function datePicker(anchor, { value, clearable, onPick }) {
    closeActive();
    const pop = document.createElement('div');
    pop.className = 'gu-dp';
    document.body.appendChild(pop);

    const DOW = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    const p2 = n => String(n).padStart(2, '0');
    const isoOf = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const todayIso = isoOf(new Date());
    const sel = value || null;
    let [vy, vm] = (sel || todayIso).split('-').map(Number); vm -= 1;

    function draw() {
      const lead = (new Date(vy, vm, 1).getDay() + 6) % 7;
      let cells = '';
      for (let i = 0; i < 42; i++) {
        const d = new Date(vy, vm, i + 1 - lead);
        const iso = isoOf(d);
        cells += `<button type="button" class="gu-dp-d${d.getMonth() !== vm ? ' out' : ''}${
          iso === todayIso ? ' today' : ''}${iso === sel ? ' sel' : ''}" data-iso="${iso}">${d.getDate()}</button>`;
      }
      pop.innerHTML = `
        <div class="gu-dp-head">
          <button type="button" class="gu-dp-nav" data-nav="-12" title="Năm trước">«</button>
          <button type="button" class="gu-dp-nav" data-nav="-1" title="Tháng trước">‹</button>
          <span class="gu-dp-title">Tháng ${vm + 1} · ${vy}</span>
          <button type="button" class="gu-dp-nav" data-nav="1" title="Tháng sau">›</button>
          <button type="button" class="gu-dp-nav" data-nav="12" title="Năm sau">»</button>
        </div>
        <div class="gu-dp-dow">${DOW.map(x => `<span>${x}</span>`).join('')}</div>
        <div class="gu-dp-grid">${cells}</div>
        <div class="gu-dp-foot">
          <button type="button" class="gu-dp-link" data-today>Hôm nay</button>
          ${clearable ? '<button type="button" class="gu-dp-link gu-dp-clear" data-clear>Xoá ngày</button>' : ''}
        </div>`;
      pop.querySelectorAll('button').forEach(b => b.addEventListener('mousedown', e => e.preventDefault()));
      pop.querySelectorAll('.gu-dp-nav').forEach(b => b.onclick = () => {
        const n = vm + Number(b.dataset.nav);
        vy += Math.floor(n / 12); vm = ((n % 12) + 12) % 12;
        draw(); placePop(pop, anchor);
      });
      pop.querySelectorAll('.gu-dp-d').forEach(b => b.onclick = () => pick(b.dataset.iso));
      const t = pop.querySelector('[data-today]'); if (t) t.onclick = () => pick(todayIso);
      const c = pop.querySelector('[data-clear]'); if (c) c.onclick = () => pick(null);
    }
    function pick(iso) { close(); onPick(iso); }
    function close() {
      if (!pop.isConnected) return;
      anchor.removeEventListener('blur', onBlur);
      document.removeEventListener('mousedown', onDoc, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      pop.remove();
      if (activePop && activePop.el === pop) activePop = null;
    }
    const onBlur = () => close();
    const onDoc = e => { if (!pop.contains(e.target) && e.target !== anchor) close(); };
    const onScroll = e => { if (!anchor.isConnected) close(); else if (!pop.contains(e.target)) placePop(pop, anchor); };
    anchor.addEventListener('blur', onBlur);
    document.addEventListener('mousedown', onDoc, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);

    draw();
    placePop(pop, anchor);
    requestAnimationFrame(() => pop.classList.add('show'));
    activePop = { close, el: pop };
    return { close, isOpen: () => pop.isConnected };
  }

  /* ---------- Hộp xác nhận (thay confirm() gốc) ---------- */
  function confirm(msg, { okText = 'Đồng ý', cancelText = 'Huỷ' } = {}) {
    return new Promise(res => {
      const ov = document.createElement('div');
      ov.className = 'gu-ov';
      ov.innerHTML = `<div class="gu-box"><p></p><div class="gu-foot">
        <button class="gu-btn" data-no></button><button class="gu-btn p" data-yes></button></div></div>`;
      ov.querySelector('p').textContent = msg;
      ov.querySelector('[data-no]').textContent = cancelText;
      ov.querySelector('[data-yes]').textContent = okText;
      const done = v => { ov.remove(); res(v); };
      ov.querySelector('[data-yes]').onclick = () => done(true);
      ov.querySelector('[data-no]').onclick = () => done(false);
      ov.addEventListener('mousedown', e => { if (e.target === ov) done(false); });
      document.body.appendChild(ov);
      ov.querySelector('[data-yes]').focus();
    });
  }

  /* ---------- CSV (BOM + ';' để Excel VN mở đúng cột; đọc tự nhận ';' ',' hoặc tab) ---------- */
  const BOM = String.fromCharCode(0xFEFF);
  function csvStringify(rows, sep = ';') {
    const cell = v => {
      const s = String(v ?? '');
      return /[";,\t\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return BOM + rows.map(r => r.map(cell).join(sep)).join('\r\n');
  }
  function csvParse(text) {
    text = String(text || '');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    let sep = null;
    const mSep = /^sep=(.)\r?\n/i.exec(text);
    if (mSep) { sep = mSep[1]; text = text.slice(mSep[0].length); }
    if (!sep) {
      const first = text.split(/\r?\n/, 1)[0] || '';
      const count = ch => { let n = 0, q = false; for (const c of first) { if (c === '"') q = !q; else if (!q && c === ch) n++; } return n; };
      sep = [[';', count(';')], [',', count(',')], ['\t', count('\t')]].sort((a, b) => b[1] - a[1])[0][0];
    }
    const rows = []; let row = [], cur = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += c;
      } else if (c === '"') inQ = true;
      else if (c === sep) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); cur = ''; rows.push(row); row = [];
      } else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim() !== ''));
  }
  function csvDownload(filename, rows, sep = ';') {
    const blob = new Blob([csvStringify(rows, sep)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---------- Nạp danh mục cho ô tham chiếu (dùng lại API sẵn có, có cache) ---------- */
  const refCache = {};
  function loadRef(table) {
    if (refCache[table]) return Promise.resolve(refCache[table]);
    return fetch('/api/master/' + table).then(r => r.json())
      .then(rows => (refCache[table] = rows))
      .catch(() => []);
  }
  function clearRefCache() { for (const k in refCache) delete refCache[k]; }

  /* ---------- CSS (nạp 1 lần) ---------- */
  const CHEV = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239aa0a6' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E";
  const CAL = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239aa0a6' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4.5' width='18' height='16' rx='2'/%3E%3Cpath d='M3 9h18M8 3v3M16 3v3'/%3E%3C/svg%3E";
  const CSS = `
.ti.gu-ref,.ti.gu-date{padding-right:22px!important;background-repeat:no-repeat!important;background-position:right 6px center!important;background-size:11px!important}
.ti.gu-ref{background-image:url("${CHEV}")!important}
.ti.gu-date{background-image:url("${CAL}")!important;background-size:13px!important}
.gu-pop{position:fixed;z-index:1000;background:var(--bg,#fff);border:1px solid var(--b,#dadce0);border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.16);overflow:hidden;min-width:260px;font-family:inherit}
.gu-cols{display:grid;grid-template-columns:96px 1fr;gap:10px;padding:6px 12px;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:var(--t3,#9aa0a6);background:var(--sub,#f8f9fa);border-bottom:1px solid var(--bl,#e8eaed)}
.gu-pop.single .gu-cols{display:none}
.gu-list{max-height:240px;overflow-y:auto}
.gu-opt{display:grid;grid-template-columns:96px 1fr;gap:10px;align-items:center;padding:7px 12px;font-size:13px;cursor:pointer;color:var(--t1,#202124)}
.gu-pop.single .gu-opt{grid-template-columns:1fr}
.gu-opt+.gu-opt{border-top:1px solid var(--bl,#e8eaed)}
.gu-opt:hover,.gu-opt.active{background:var(--abg,#e8f0fe)}
.gu-id{color:var(--t2,#5f6368);font-family:ui-monospace,Consolas,monospace;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gu-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gu-opt.active .gu-name{color:var(--acc,#1a73e8);font-weight:500}
.gu-none{padding:14px;text-align:center;color:var(--t3,#9aa0a6);font-size:13px}
.gu-dp{position:fixed;z-index:1000;width:264px;padding:10px 12px 8px;background:var(--bg,#fff);border:1px solid var(--b,#dadce0);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.18);font-family:inherit;opacity:0;transform:translateY(4px) scale(.98);transition:opacity .13s,transform .13s}
.gu-dp.show{opacity:1;transform:none}
.gu-dp-head{display:flex;align-items:center;gap:2px;margin-bottom:6px}
.gu-dp-title{flex:1;text-align:center;font-size:13px;font-weight:600;color:var(--t1,#202124)}
.gu-dp-nav{width:26px;height:26px;border:none;background:none;border-radius:6px;color:var(--t2,#5f6368);display:flex;align-items:center;justify-content:center;font-size:16px;cursor:pointer;font-family:inherit}
.gu-dp-nav:hover{background:var(--hov,#f1f3f4);color:var(--t1,#202124)}
.gu-dp-dow{display:grid;grid-template-columns:repeat(7,1fr);margin-bottom:2px}
.gu-dp-dow span{text-align:center;padding:4px 0;font-size:10px;color:var(--t3,#9aa0a6);text-transform:uppercase}
.gu-dp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}
.gu-dp-d{height:30px;border:none;background:none;border-radius:6px;font-size:12.5px;color:var(--t1,#202124);display:flex;align-items:center;justify-content:center;cursor:pointer;font-family:inherit}
.gu-dp-d:hover{background:var(--hov,#f1f3f4)}
.gu-dp-d.out{color:var(--t3,#9aa0a6)}
.gu-dp-d.today{box-shadow:inset 0 0 0 1.5px var(--acc,#1a73e8)}
.gu-dp-d.sel,.gu-dp-d.sel:hover{background:var(--acc,#1a73e8);color:#fff;font-weight:600}
.gu-dp-foot{display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding-top:6px;border-top:1px solid var(--bl,#e8eaed)}
.gu-dp-link{border:none;background:none;font-size:12.5px;color:var(--acc,#1a73e8);padding:4px 6px;border-radius:6px;cursor:pointer;font-family:inherit}
.gu-dp-link:hover{background:var(--abg,#e8f0fe)}
.gu-dp-clear{color:var(--red,#d93025)}
.gu-ov{position:fixed;inset:0;z-index:1100;background:rgba(30,30,28,.32);display:flex;align-items:center;justify-content:center}
.gu-box{background:var(--bg,#fff);border:1px solid var(--b,#dadce0);border-radius:10px;padding:20px 22px;width:400px;max-width:calc(100vw - 32px);box-shadow:0 12px 40px rgba(0,0,0,.18)}
.gu-box p{margin:0 0 18px;font-size:14px;line-height:1.6;color:var(--t1,#202124)}
.gu-foot{display:flex;justify-content:flex-end;gap:8px}
.gu-btn{height:34px;padding:0 16px;border-radius:6px;font-size:13px;font-weight:500;font-family:inherit;cursor:pointer;border:1px solid var(--b,#dadce0);background:var(--bg,#fff);color:var(--t2,#5f6368)}
.gu-btn:hover{background:var(--hov,#f1f3f4)}
.gu-btn.p{background:var(--acc,#1a73e8);color:#fff;border-color:var(--acc,#1a73e8)}
.gu-btn.p:hover{background:var(--ah,#1557b0)}`;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  window.GridUI = { fmtD, parseD, combo, datePicker, confirm, csvParse, csvStringify, csvDownload, loadRef, clearRefCache };
})();
