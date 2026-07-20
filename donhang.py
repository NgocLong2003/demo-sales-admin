# -*- coding: utf-8 -*-
"""Module Đơn hàng — lưu đơn ở dạng nháp rồi chốt (đẩy lên hệ thống).

Vòng đời: nhập ở trang Đặt đơn → "Lưu nháp" (ghi DB, trang_thai='nhap')
→ ở Danh sách đơn tick nhiều đơn → "Chốt" → gán số đơn, trang_thai='chot',
từ đó khóa không cho sửa/xóa.

Chốt theo lô là ĐỘC LẬP TỪNG ĐƠN: đơn nào lỗi validate thì bỏ qua và báo
riêng, các đơn hợp lệ vẫn được chốt (không all-or-nothing).

Tách riêng; gắn vào Flask app qua register(app, db).
"""
from flask import request, jsonify

# Cột header (tên cột DB) — dùng chung cho INSERT/UPDATE/đọc
H_COLS = ['ma_kh', 'ten_kh', 'org', 'nganh', 'kenh', 'ngay_dat', 'ngay_giao',
          'dieu_khoan_tt', 'nhan_vien', 'ghi_chu', 'ck_don_pct', 'thue_don_pct']
# Cột header thêm sau này — migrate bằng ALTER TABLE, không đụng dữ liệu cũ
H_ADDED = [('ck_don_pct', 'REAL'), ('thue_don_pct', 'REAL'),
           ('dms_id', 'TEXT'), ('sap_id', 'TEXT')]
H_NUM = {'ck_don_pct', 'thue_don_pct'}


def _hvals(h):
    """Ép kiểu giá trị header theo cột: số ra số, còn lại ra chuỗi."""
    return [_num(h.get(k)) if k in H_NUM else str(h.get(k) or '') for k in H_COLS]
# Cột dòng hàng
I_COLS = ['dong', 'ma_sp', 'ten_sp', 'dvt', 'gia_ny', 'plant', 'kho',
          'ton_tt', 'ton_kd', 'km', 'sl_dat', 'sl_ban', 'sl_tang', 'sl_tong',
          'ck_pct', 'ck_tien', 'thue_pct', 'thue_tien', 'thanh_tien']
I_NUM = {'dong', 'gia_ny', 'ton_tt', 'ton_kd', 'sl_dat', 'sl_ban', 'sl_tang',
         'sl_tong', 'ck_pct', 'ck_tien', 'thue_pct', 'thue_tien', 'thanh_tien'}

# Nhãn tiếng Việt cho thông báo lỗi khi chốt
H_LABEL = {'ma_kh': 'Khách hàng', 'org': 'Tổ chức bán hàng', 'nganh': 'Ngành hàng',
           'kenh': 'Kênh bán', 'ngay_dat': 'Ngày đặt', 'ngay_giao': 'Ngày cần giao',
           'dieu_khoan_tt': 'Điều khoản TT'}
H_REQUIRED = ['ma_kh', 'org', 'nganh', 'kenh', 'ngay_dat', 'ngay_giao', 'dieu_khoan_tt']


def init_tables(db):
    """Chỉ tạo bảng còn thiếu — không đụng vào dữ liệu đã có."""
    with db() as c:
        c.execute('''CREATE TABLE IF NOT EXISTS orders(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            so_ct TEXT NOT NULL DEFAULT '',
            trang_thai TEXT NOT NULL DEFAULT 'nhap',
            ma_kh TEXT, ten_kh TEXT,
            org TEXT, nganh TEXT, kenh TEXT,
            ngay_dat TEXT, ngay_giao TEXT,
            dieu_khoan_tt TEXT, nhan_vien TEXT, ghi_chu TEXT,
            ck_don_pct REAL, thue_don_pct REAL,
            created_at TEXT, updated_at TEXT, chot_at TEXT)''')
        # bảng đã tồn tại từ trước → thêm cột còn thiếu, giữ nguyên dữ liệu
        have = {r[1] for r in c.execute('PRAGMA table_info(orders)')}
        for col, typ in H_ADDED:
            if col not in have:
                c.execute('ALTER TABLE orders ADD COLUMN %s %s' % (col, typ))
        # Đơn cũ dùng cột so_ct: chuyển số đã cấp sang sap_id, cấp dms_id cho đơn
        # chưa có. Chỉ ĐIỀN vào ô trống, không sửa/xóa dữ liệu nào đang có.
        if 'so_ct' in have:
            c.execute("UPDATE orders SET sap_id=so_ct "
                      "WHERE COALESCE(sap_id,'')='' AND COALESCE(so_ct,'')<>''")
        for (oid,) in c.execute("SELECT id FROM orders WHERE COALESCE(dms_id,'')='' ORDER BY id").fetchall():
            c.execute('UPDATE orders SET dms_id=? WHERE id=?', (_next_id(c, 'dms_id', 'DMS'), oid))
        c.execute('''CREATE TABLE IF NOT EXISTS order_items(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            dong REAL, ma_sp TEXT, ten_sp TEXT, dvt TEXT, gia_ny REAL,
            plant TEXT, kho TEXT, ton_tt REAL, ton_kd REAL, km TEXT,
            sl_dat REAL, sl_ban REAL, sl_tang REAL, sl_tong REAL,
            ck_pct REAL, ck_tien REAL, thue_pct REAL, thue_tien REAL,
            thanh_tien REAL)''')
        c.execute('CREATE INDEX IF NOT EXISTS ix_order_items_oid ON order_items(order_id)')


def _num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def _next_id(c, col, prefix):
    """Mã kế tiếp dạng PREFIX-xxxxxx, lấy max hiện có + 1 (an toàn khi xóa đơn).

    dms_id cấp khi LƯU NHÁP lần đầu; sap_id chỉ cấp khi CHỐT (đẩy lên SAP).
    """
    n = 0
    for (v,) in c.execute("SELECT %s FROM orders WHERE COALESCE(%s,'')<>''" % (col, col)):
        tail = str(v).rsplit('-', 1)[-1]
        if tail.isdigit():
            n = max(n, int(tail))
    return '%s-%06d' % (prefix, n + 1)


def _validate(header, items):
    """Trả về danh sách lỗi (rỗng = hợp lệ). Chỉ chạy khi CHỐT, lưu nháp thì thả lỏng."""
    errs = []
    for k in H_REQUIRED:
        if not str(header.get(k) or '').strip():
            errs.append('Thiếu %s' % H_LABEL[k])
    if not items:
        errs.append('Chưa có dòng sản phẩm nào')
    for it in items:
        i = int(_num(it.get('dong')) or 0)
        if not str(it.get('ma_sp') or '').strip():
            errs.append('Dòng %d: thiếu Mã SP' % i)
        elif not str(it.get('plant') or '').strip():
            errs.append('Dòng %d: thiếu Plant' % i)
        elif _num(it.get('sl_dat')) <= 0:
            errs.append('Dòng %d: Số lượng đặt phải > 0' % i)
    return errs


def _read_items(c, oid):
    rows = c.execute('SELECT %s FROM order_items WHERE order_id=? ORDER BY dong, id'
                     % ','.join(I_COLS), (oid,)).fetchall()
    return [dict(r) for r in rows]


def _write_items(c, oid, items):
    c.execute('DELETE FROM order_items WHERE order_id=?', (oid,))
    ph = ','.join(['?'] * (len(I_COLS) + 1))
    for i, it in enumerate(items):
        vals = [oid]
        for col in I_COLS:
            v = it.get(col)
            vals.append(_num(v) if col in I_NUM else (str(v) if v is not None else ''))
        vals[1] = float(i + 1)   # dong = số thứ tự thực tế, không tin client
        c.execute('INSERT INTO order_items(order_id,%s) VALUES(%s)' % (','.join(I_COLS), ph), vals)


def register(app, db):

    @app.route('/api/orders', methods=['GET'])
    def dh_list():
        tt = (request.args.get('tt') or '').strip()
        sql = ('SELECT o.*, '
               '(SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS so_dong, '
               '(SELECT COALESCE(SUM(i.thanh_tien),0) FROM order_items i WHERE i.order_id=o.id) AS tong_tien '
               'FROM orders o')
        args = []
        if tt in ('nhap', 'chot'):
            sql += ' WHERE o.trang_thai=?'
            args.append(tt)
        sql += ' ORDER BY o.updated_at DESC, o.id DESC'
        with db() as c:
            rows = [dict(r) for r in c.execute(sql, args)]
        return jsonify(rows)

    @app.route('/api/orders/<int:oid>', methods=['GET'])
    def dh_get(oid):
        with db() as c:
            r = c.execute('SELECT * FROM orders WHERE id=?', (oid,)).fetchone()
            if not r:
                return jsonify({'error': 'Không tìm thấy đơn (có thể đã bị xóa)'}), 404
            return jsonify({'header': dict(r), 'items': _read_items(c, oid)})

    @app.route('/api/orders', methods=['POST'])
    def dh_save():
        """Lưu nháp. Có id → cập nhật, không có → tạo mới. Đơn đã chốt thì từ chối."""
        d = request.get_json(silent=True) or {}
        header, items = d.get('header') or {}, d.get('items') or []
        oid = d.get('id')
        vals = _hvals(header)
        with db() as c:
            if oid:
                cur = c.execute('SELECT trang_thai FROM orders WHERE id=?', (oid,)).fetchone()
                if not cur:
                    return jsonify({'error': 'Không tìm thấy đơn (có thể đã bị xóa)'}), 404
                if cur['trang_thai'] == 'chot':
                    return jsonify({'error': 'Đơn đã chốt, không sửa được'}), 409
                c.execute('UPDATE orders SET %s, updated_at=datetime(\'now\') WHERE id=?'
                          % ','.join('%s=?' % k for k in H_COLS), vals + [oid])
            else:
                ph = ','.join(['?'] * len(H_COLS))
                cur = c.execute('INSERT INTO orders(%s,trang_thai,dms_id,created_at,updated_at) '
                                'VALUES(%s,\'nhap\',?,datetime(\'now\'),datetime(\'now\'))'
                                % (','.join(H_COLS), ph), vals + [_next_id(c, 'dms_id', 'DMS')])
                oid = cur.lastrowid
            _write_items(c, oid, items)
            r = c.execute('SELECT dms_id, sap_id FROM orders WHERE id=?', (oid,)).fetchone()
        return jsonify({'ok': True, 'id': oid, 'dms_id': r['dms_id'] or '', 'sap_id': r['sap_id'] or ''})

    @app.route('/api/orders/<int:oid>', methods=['DELETE'])
    def dh_del(oid):
        with db() as c:
            r = c.execute('SELECT trang_thai FROM orders WHERE id=?', (oid,)).fetchone()
            if not r:
                return jsonify({'error': 'Không tìm thấy đơn (có thể đã bị xóa)'}), 404
            if r['trang_thai'] == 'chot':
                return jsonify({'error': 'Đơn đã chốt, không xóa được'}), 409
            c.execute('DELETE FROM order_items WHERE order_id=?', (oid,))
            c.execute('DELETE FROM orders WHERE id=?', (oid,))
        return jsonify({'ok': True})

    @app.route('/api/orders/xoa', methods=['POST'])
    def dh_xoa_nhieu():
        """Xóa nhiều đơn nháp. Đơn đã chốt bị bỏ qua và báo lại."""
        ids = (request.get_json(silent=True) or {}).get('ids') or []
        ok, err = [], []
        with db() as c:
            for oid in ids:
                r = c.execute('SELECT trang_thai, ten_kh FROM orders WHERE id=?', (oid,)).fetchone()
                if not r:
                    err.append({'id': oid, 'msg': 'Không tìm thấy đơn'})
                    continue
                if r['trang_thai'] == 'chot':
                    err.append({'id': oid, 'ten_kh': r['ten_kh'] or '', 'msg': 'Đơn đã chốt, không xóa được'})
                    continue
                c.execute('DELETE FROM order_items WHERE order_id=?', (oid,))
                c.execute('DELETE FROM orders WHERE id=?', (oid,))
                ok.append(oid)
        return jsonify({'ok': ok, 'err': err})

    @app.route('/api/orders/nhan-doi', methods=['POST'])
    def dh_nhan_doi():
        """Nhân đôi đơn: bản sao luôn là NHÁP mới, chưa có số đơn.
        Nhân đôi được cả đơn đã chốt (dùng để đặt lại đơn cũ)."""
        ids = (request.get_json(silent=True) or {}).get('ids') or []
        ok, err = [], []
        with db() as c:
            for oid in ids:
                r = c.execute('SELECT * FROM orders WHERE id=?', (oid,)).fetchone()
                if not r:
                    err.append({'id': oid, 'msg': 'Không tìm thấy đơn'})
                    continue
                h = dict(r)
                ph = ','.join(['?'] * len(H_COLS))
                cur = c.execute('INSERT INTO orders(%s,trang_thai,dms_id,created_at,updated_at) '
                                'VALUES(%s,\'nhap\',?,datetime(\'now\'),datetime(\'now\'))'
                                % (','.join(H_COLS), ph), _hvals(h) + [_next_id(c, 'dms_id', 'DMS')])
                new_id = cur.lastrowid
                _write_items(c, new_id, _read_items(c, oid))
                ok.append({'id': new_id, 'tu': oid})
        return jsonify({'ok': ok, 'err': err})

    @app.route('/api/orders/chot', methods=['POST'])
    def dh_chot():
        """Chốt nhiều đơn. Từng đơn độc lập: lỗi thì bỏ qua, báo riêng."""
        ids = (request.get_json(silent=True) or {}).get('ids') or []
        ok, err = [], []
        with db() as c:
            for oid in ids:
                r = c.execute('SELECT * FROM orders WHERE id=?', (oid,)).fetchone()
                if not r:
                    err.append({'id': oid, 'ten_kh': '', 'msg': 'Không tìm thấy đơn'})
                    continue
                h = dict(r)
                if h['trang_thai'] == 'chot':
                    err.append({'id': oid, 'ten_kh': h.get('ten_kh') or '', 'msg': 'Đơn đã chốt trước đó'})
                    continue
                errs = _validate(h, _read_items(c, oid))
                if errs:
                    err.append({'id': oid, 'ten_kh': h.get('ten_kh') or '', 'msg': '; '.join(errs)})
                    continue
                sap = _next_id(c, 'sap_id', 'SAP')          # SAP ID chỉ có khi chốt
                c.execute("UPDATE orders SET sap_id=?, trang_thai='chot', "
                          "chot_at=datetime('now'), updated_at=datetime('now') WHERE id=?", (sap, oid))
                ok.append({'id': oid, 'sap_id': sap, 'dms_id': h.get('dms_id') or ''})
        return jsonify({'ok': ok, 'err': err})
