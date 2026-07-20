# -*- coding: utf-8 -*-
"""Module Khuyến mại — chương trình KM phân cấp 3 cấp.

Cấu trúc cây (giống pattern phancong.py):
    Chương trình (km_ct)
      └ Phạm vi (km_pv)  = danh sách SP (km_pv_sp) + danh sách KH (km_pv_kh; rỗng = mọi KH)
          └ Điều kiện (km_dk) = nhiều bậc {nguong → val, unit('pct'|'qty')}

Gắn vào Flask qua register(app, db). Ngày lưu dạng ISO yyyy-mm-dd (khớp <input type=date>).
Resolver /api/khuyen-mai/ap-dung chọn chương trình có SỐ CỘNG HÀNG cao nhất theo SL đặt.
"""
import uuid
from flask import request, jsonify


def init_tables(db):
    with db() as c:
        c.execute('''CREATE TABLE IF NOT EXISTS km_ct(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ct_id TEXT NOT NULL UNIQUE,
            ma_ct TEXT, ten TEXT NOT NULL DEFAULT 'Chương trình mới',
            org TEXT, div TEXT, status TEXT NOT NULL DEFAULT 'draft',
            ngay_bd TEXT, ngay_kt TEXT, thu_tu INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT)''')
        c.execute('''CREATE TABLE IF NOT EXISTS km_pv(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pv_id TEXT NOT NULL UNIQUE, ct_id TEXT NOT NULL,
            thu_tu INTEGER NOT NULL DEFAULT 0)''')
        c.execute('''CREATE TABLE IF NOT EXISTS km_pv_sp(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pv_id TEXT NOT NULL, ma_sp TEXT NOT NULL,
            UNIQUE(pv_id, ma_sp))''')
        c.execute('''CREATE TABLE IF NOT EXISTS km_pv_kh(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pv_id TEXT NOT NULL, ma_kh TEXT NOT NULL,
            UNIQUE(pv_id, ma_kh))''')
        c.execute('''CREATE TABLE IF NOT EXISTS km_dk(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            dk_id TEXT NOT NULL UNIQUE, pv_id TEXT NOT NULL,
            nguong REAL NOT NULL DEFAULT 0, val REAL NOT NULL DEFAULT 0,
            unit TEXT NOT NULL DEFAULT 'pct', thu_tu INTEGER NOT NULL DEFAULT 0)''')
    seed(db)


# ── Cây KM mẫu: (ma_ct, ten, org, div, status, bd, kt, [phamvi]) ────────────
#    phamvi = (scopeIds[], targetIds[], dieukien[(nguong,val,unit)])
SEED_PROGRAMS = [
    ('KM-2026-KS01', 'Kháng sinh hè 2026', 'P001', '11', 'active', '2026-06-01', '2026-08-31', [
        (['AB1300610', 'AB1302800'], [], [(10, 5, 'pct'), (30, 10, 'pct'), (50, 15, 'pct')]),
        (['AB1302800'], ['10000001', '10000002'], [(20, 10, 'qty'), (50, 30, 'qty')]),
    ]),
    ('KM-2026-VTM01', 'Vitamin & điện giải Q3', 'P001', '11', 'active', '2026-07-01', '2026-09-30', [
        (['AB1100850', 'AB2100660'], [], [(10, 8, 'pct'), (20, 12, 'pct')]),
    ]),
    ('KM-2026-VAV01', 'Viavet — Tiêu hóa', 'P001', '13', 'active', '2026-06-01', '2026-12-31', [
        (['AB1203780', 'AB1301100'], [], [(12, 1, 'qty'), (24, 3, 'qty')]),
    ]),
    ('KM-2026-S01', 'Deal riêng NPP Dược Sanfo', 'T001', '50', 'draft', '2026-08-01', '2026-12-31', [
        (['AB1302800'], ['10000035'], [(50, 10, 'qty'), (100, 25, 'qty')]),
    ]),
]


def _insert_seed_program(c, ma_ct, ten, org, div, status, bd, kt, phamvi, order):
    ct_id = str(uuid.uuid4())
    c.execute("INSERT INTO km_ct(ct_id,ma_ct,ten,org,div,status,ngay_bd,ngay_kt,thu_tu,updated_at) "
              "VALUES(?,?,?,?,?,?,?,?,?,datetime('now'))",
              (ct_id, ma_ct, ten, org, div, status, bd, kt, order))
    for i, (scope, target, dks) in enumerate(phamvi):
        pv_id = str(uuid.uuid4())
        c.execute("INSERT INTO km_pv(pv_id,ct_id,thu_tu) VALUES(?,?,?)", (pv_id, ct_id, i))
        for sp in scope:
            c.execute("INSERT OR IGNORE INTO km_pv_sp(pv_id,ma_sp) VALUES(?,?)", (pv_id, sp))
        for kh in target:
            c.execute("INSERT OR IGNORE INTO km_pv_kh(pv_id,ma_kh) VALUES(?,?)", (pv_id, kh))
        for j, (nguong, val, unit) in enumerate(dks):
            c.execute("INSERT INTO km_dk(dk_id,pv_id,nguong,val,unit,thu_tu) VALUES(?,?,?,?,?,?)",
                      (str(uuid.uuid4()), pv_id, nguong, val, unit, j))


def seed(db):
    """Seed chương trình KM mẫu khi bảng còn rỗng (không phá dữ liệu đã có)."""
    with db() as c:
        if c.execute('SELECT COUNT(*) FROM km_ct').fetchone()[0] > 0:
            return
        for i, prog in enumerate(SEED_PROGRAMS):
            _insert_seed_program(c, *prog, order=i)


# ── Đọc toàn bộ cây ─────────────────────────────────────────────────────────
def _load_tree(c):
    sp_by_pv, kh_by_pv = {}, {}
    for r in c.execute("SELECT pv_id, ma_sp FROM km_pv_sp ORDER BY ma_sp"):
        sp_by_pv.setdefault(r['pv_id'], []).append(r['ma_sp'])
    for r in c.execute("SELECT pv_id, ma_kh FROM km_pv_kh ORDER BY ma_kh"):
        kh_by_pv.setdefault(r['pv_id'], []).append(r['ma_kh'])
    dk_by_pv = {}
    for r in c.execute("SELECT dk_id, pv_id, nguong, val, unit, thu_tu FROM km_dk ORDER BY thu_tu, nguong"):
        dk_by_pv.setdefault(r['pv_id'], []).append(
            {'dk_id': r['dk_id'], 'nguong': r['nguong'], 'val': r['val'], 'unit': r['unit']})
    pv_by_ct = {}
    for r in c.execute("SELECT pv_id, ct_id, thu_tu FROM km_pv ORDER BY thu_tu"):
        pv_by_ct.setdefault(r['ct_id'], []).append({
            'pv_id': r['pv_id'], 'scopeIds': sp_by_pv.get(r['pv_id'], []),
            'targetIds': kh_by_pv.get(r['pv_id'], []), 'dieukien': dk_by_pv.get(r['pv_id'], [])})
    out = []
    for r in c.execute("SELECT ct_id, ma_ct, ten, org, div, status, ngay_bd, ngay_kt, thu_tu "
                       "FROM km_ct ORDER BY thu_tu, id"):
        d = dict(r)
        d['phamvi'] = pv_by_ct.get(r['ct_id'], [])
        out.append(d)
    return out


def _clean_codes(codes):
    out, seen = [], set()
    for code in (codes or []):
        code = (code or '').strip()
        if code and code not in seen:
            seen.add(code)
            out.append(code)
    return out


def _iso(s):
    """Chuẩn hóa ngày về yyyy-mm-dd. Nhận yyyy-mm-dd hoặc dd/mm/yyyy."""
    s = (s or '').strip()
    if not s:
        return ''
    if '/' in s:
        p = s.split('/')
        if len(p) == 3:
            return '%04d-%02d-%02d' % (int(p[2]), int(p[1]), int(p[0]))
    return s


def register(app, db):
    def body():
        return request.get_json(force=True, silent=True) or {}

    def need(d, *keys):
        out = []
        for k in keys:
            if k not in d or d[k] in (None, ''):
                raise ValueError('Thiếu tham số: %s' % k)
            out.append(d[k])
        return out

    # ── Đọc cây ──────────────────────────────────────────────────────────────
    @app.get('/api/khuyen-mai')
    def km_get():
        with db() as c:
            return jsonify({'programs': _load_tree(c)})

    # ── Chương trình ─────────────────────────────────────────────────────────
    @app.post('/api/khuyen-mai/ct/them')
    def km_ct_add():
        d = body()
        ct_id = str(uuid.uuid4())
        with db() as c:
            n = c.execute("SELECT COALESCE(MIN(thu_tu),0)-1 AS n FROM km_ct").fetchone()['n']   # chương trình mới lên đầu danh sách
            c.execute("INSERT INTO km_ct(ct_id,ma_ct,ten,org,div,status,ngay_bd,ngay_kt,thu_tu,updated_at) "
                      "VALUES(?,?,?,?,?,?,?,?,?,datetime('now'))",
                      (ct_id, d.get('ma_ct') or '', (d.get('ten') or 'Chương trình mới').strip(),
                       d.get('org') or '', d.get('div') or '', d.get('status') or 'draft',
                       _iso(d.get('ngay_bd')), _iso(d.get('ngay_kt')), n))
        return jsonify({'ct_id': ct_id})

    @app.post('/api/khuyen-mai/ct/sua')
    def km_ct_edit():
        d = body()
        (ct_id,) = need(d, 'ct_id')
        cols, vals = [], []
        for k in ('ma_ct', 'ten', 'org', 'div', 'status', 'ngay_bd', 'ngay_kt'):
            if k in d:
                v = _iso(d[k]) if k in ('ngay_bd', 'ngay_kt') else d[k]
                cols.append('%s=?' % k)
                vals.append(v)
        if cols:
            with db() as c:
                c.execute("UPDATE km_ct SET %s, updated_at=datetime('now') WHERE ct_id=?" % ','.join(cols),
                          (*vals, ct_id))
        return jsonify({'ok': True})

    @app.post('/api/khuyen-mai/ct/xoa')
    def km_ct_del():
        d = body()
        (ct_id,) = need(d, 'ct_id')
        with db() as c:
            pvs = [r['pv_id'] for r in c.execute("SELECT pv_id FROM km_pv WHERE ct_id=?", (ct_id,))]
            for pv in pvs:
                _del_pv(c, pv)
            c.execute("DELETE FROM km_ct WHERE ct_id=?", (ct_id,))
        return jsonify({'ok': True})

    # ── Phạm vi ──────────────────────────────────────────────────────────────
    def _del_pv(c, pv_id):
        c.execute("DELETE FROM km_pv_sp WHERE pv_id=?", (pv_id,))
        c.execute("DELETE FROM km_pv_kh WHERE pv_id=?", (pv_id,))
        c.execute("DELETE FROM km_dk WHERE pv_id=?", (pv_id,))
        c.execute("DELETE FROM km_pv WHERE pv_id=?", (pv_id,))

    def _set_pv_lists(c, pv_id, scope, target):
        c.execute("DELETE FROM km_pv_sp WHERE pv_id=?", (pv_id,))
        for sp in _clean_codes(scope):
            c.execute("INSERT OR IGNORE INTO km_pv_sp(pv_id,ma_sp) VALUES(?,?)", (pv_id, sp))
        c.execute("DELETE FROM km_pv_kh WHERE pv_id=?", (pv_id,))
        for kh in _clean_codes(target):
            c.execute("INSERT OR IGNORE INTO km_pv_kh(pv_id,ma_kh) VALUES(?,?)", (pv_id, kh))

    @app.post('/api/khuyen-mai/pv/them')
    def km_pv_add():
        d = body()
        (ct_id,) = need(d, 'ct_id')
        pv_id = str(uuid.uuid4())
        with db() as c:
            n = c.execute("SELECT COALESCE(MAX(thu_tu),-1)+1 AS n FROM km_pv WHERE ct_id=?", (ct_id,)).fetchone()['n']
            c.execute("INSERT INTO km_pv(pv_id,ct_id,thu_tu) VALUES(?,?,?)", (pv_id, ct_id, n))
            _set_pv_lists(c, pv_id, d.get('scopeIds'), d.get('targetIds'))
        return jsonify({'pv_id': pv_id})

    @app.post('/api/khuyen-mai/pv/sua')
    def km_pv_edit():
        d = body()
        (pv_id,) = need(d, 'pv_id')
        with db() as c:
            _set_pv_lists(c, pv_id, d.get('scopeIds'), d.get('targetIds'))
        return jsonify({'ok': True})

    @app.post('/api/khuyen-mai/pv/xoa')
    def km_pv_del():
        d = body()
        (pv_id,) = need(d, 'pv_id')
        with db() as c:
            _del_pv(c, pv_id)
        return jsonify({'ok': True})

    # ── Điều kiện ────────────────────────────────────────────────────────────
    @app.post('/api/khuyen-mai/dk/them')
    def km_dk_add():
        d = body()
        (pv_id,) = need(d, 'pv_id')
        dk_id = str(uuid.uuid4())
        with db() as c:
            n = c.execute("SELECT COALESCE(MAX(thu_tu),-1)+1 AS n FROM km_dk WHERE pv_id=?", (pv_id,)).fetchone()['n']
            c.execute("INSERT INTO km_dk(dk_id,pv_id,nguong,val,unit,thu_tu) VALUES(?,?,?,?,?,?)",
                      (dk_id, pv_id, float(d.get('nguong') or 0), float(d.get('val') or 0),
                       d.get('unit') or 'pct', n))
        return jsonify({'dk_id': dk_id})

    @app.post('/api/khuyen-mai/dk/sua')
    def km_dk_edit():
        d = body()
        (dk_id,) = need(d, 'dk_id')
        cols, vals = [], []
        for k in ('nguong', 'val', 'unit'):
            if k in d:
                cols.append('%s=?' % k)
                vals.append(d[k] if k == 'unit' else float(d[k] or 0))
        if cols:
            with db() as c:
                c.execute("UPDATE km_dk SET %s WHERE dk_id=?" % ','.join(cols), (*vals, dk_id))
        return jsonify({'ok': True})

    @app.post('/api/khuyen-mai/dk/xoa')
    def km_dk_del():
        d = body()
        (dk_id,) = need(d, 'dk_id')
        with db() as c:
            c.execute("DELETE FROM km_dk WHERE dk_id=?", (dk_id,))
        return jsonify({'ok': True})

    # ── Resolver: chọn chương trình có SỐ CỘNG HÀNG cao nhất ─────────────────
    @app.post('/api/khuyen-mai/ap-dung')
    def km_resolve():
        d = body()
        org = (d.get('org') or '').strip()
        div = (d.get('div') or '').strip()
        ma_kh = (d.get('ma_kh') or '').strip()
        ma_sp = (d.get('ma_sp') or '').strip()
        ngay = _iso(d.get('ngay_dat'))
        try:
            sl = float(d.get('so_luong') or 0)
        except (TypeError, ValueError):
            sl = 0
        if not ma_sp:
            return jsonify({'best': None, 'candidates': []})

        with db() as c:
            programs = _load_tree(c)

        def bonus(dk, qty):
            if dk['unit'] == 'qty':
                return dk['val']
            return qty * dk['val'] / 100.0

        candidates = []
        for ct in programs:
            # (0) Chỉ chương trình đang áp dụng
            if ct['status'] != 'active':
                continue
            # (1) Tổ chức bán hàng phải khớp đúng
            if (ct.get('org') or '') != org:
                continue
            # (2) Ngành hàng phải khớp đúng
            if (ct.get('div') or '') != div:
                continue
            # (4) Ngày đặt phải nằm trong khoảng hiệu lực (bắt buộc có ngày đặt)
            if not ngay:
                continue
            if ct.get('ngay_bd') and ngay < ct['ngay_bd']:
                continue
            if ct.get('ngay_kt') and ngay > ct['ngay_kt']:
                continue
            # 1 chương trình → 1 ứng viên: bậc cộng hàng cao nhất trên mọi phạm vi khớp
            best_tier, best_bonus = None, -1
            for pv in ct['phamvi']:
                # (5) Sản phẩm phải nằm trong phạm vi
                if ma_sp not in pv['scopeIds']:
                    continue
                # (3) Khách hàng: phạm vi giới hạn KH thì ma_kh phải thuộc danh sách (rỗng = mọi KH)
                if pv['targetIds'] and ma_kh not in pv['targetIds']:
                    continue
                for dk in pv['dieukien']:
                    if sl >= dk['nguong']:
                        b = bonus(dk, sl)
                        if b > best_bonus:
                            best_bonus, best_tier = b, dk
            if best_tier is None:
                continue
            candidates.append({
                'ct_id': ct['ct_id'], 'ma_ct': ct['ma_ct'], 'ten': ct['ten'],
                'nguong': best_tier['nguong'], 'val': best_tier['val'], 'unit': best_tier['unit'],
                'cong_hang': best_bonus, 'ngay_bd': ct.get('ngay_bd') or ''})

        # tie-break: cộng hàng cao nhất → ngày BĐ mới hơn → val lớn hơn
        candidates.sort(key=lambda x: (-x['cong_hang'], _neg_iso(x['ngay_bd']), -x['val']))
        best = candidates[0] if candidates else None
        return jsonify({'best': best, 'candidates': candidates})


def _neg_iso(s):
    """Khóa sắp xếp để ngày ISO mới hơn lên trước (đảo thứ tự chuỗi)."""
    return tuple(-ord(ch) for ch in (s or ''))
