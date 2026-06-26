# -*- coding: utf-8 -*-
"""Module Phân công — cây phân cấp chức vụ theo (Kỳ × Tổ chức × Ngành).

Port từ code cũ (repo.py SQL Server) sang SQLite. Tách riêng; gắn vào Flask
app qua register(app, db). Kỳ tham chiếu bằng ma_kbc (ổn định, không phụ thuộc
id tự tăng của bảng ky_bao_cao).
"""
import uuid
from flask import request, jsonify


def init_tables(db):
    with db() as c:
        c.execute('''CREATE TABLE IF NOT EXISTS phan_cong(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ky TEXT NOT NULL, org TEXT NOT NULL, nganh TEXT NOT NULL,
            node_id TEXT NOT NULL, parent_id TEXT,
            ten_chuc_vu TEXT NOT NULL DEFAULT 'Chức vụ mới',
            ma_nv TEXT, thu_tu INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT,
            UNIQUE(ky, org, nganh, node_id))''')
        c.execute('''CREATE TABLE IF NOT EXISTS phan_cong_kh(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ky TEXT NOT NULL, org TEXT NOT NULL, nganh TEXT NOT NULL,
            node_id TEXT NOT NULL, ma_kh TEXT NOT NULL,
            UNIQUE(ky, org, nganh, ma_kh))''')
    seed(db)


def _node(ten, nv, kh, *children):
    return {'ten': ten, 'nv': nv, 'kh': kh, 'children': list(children)}


# Cây phân công mẫu (1 khách hàng chỉ thuộc 1 ghế). Mã KH 10000001..10000040.
SEED_TREES = [
    ('T07-2024', 'P001', '11', _node('Giám đốc kinh doanh', 'NV001', [],
        _node('Trưởng vùng Miền Bắc', 'NV002', [],
            _node('Giám sát Hà Nội', 'NV003', ['10000001', '10000002', '10000003', '10000004']),
            _node('Giám sát Hải Phòng', 'NV004', ['10000005', '10000006', '10000007']),
            _node('Giám sát Bắc Ninh', 'NV005', ['10000008', '10000009', '10000010'])),
        _node('Trưởng vùng Miền Trung', 'NV006', [],
            _node('Giám sát Đà Nẵng', 'NV007', ['10000011', '10000012', '10000013']),
            _node('Giám sát Nghệ An', 'NV008', ['10000014', '10000015', '10000016'])),
        _node('Trưởng vùng Miền Nam', 'NV009', [],
            _node('Giám sát TP HCM', 'NV010', ['10000017', '10000018', '10000019', '10000020']),
            _node('Giám sát Cần Thơ', 'NV011', ['10000021', '10000022', '10000023']),
            _node('Giám sát Bình Dương', 'NV012', ['10000024', '10000025', '10000026'])))),
    ('T07-2024', 'P001', '13', _node('Trưởng ngành Viavet', 'NV013', [],
        _node('Giám sát KV miền Bắc', 'NV014', ['10000027', '10000028', '10000029', '10000030']),
        _node('Giám sát KV miền Nam', 'NV015', ['10000031', '10000032', '10000033', '10000034']))),
    ('T07-2024', 'T001', '50', _node('Trưởng ngành Dược Sanfo', 'NV016', [],
        _node('Trình dược Hà Nội', 'NV017', ['10000035', '10000036', '10000037']),
        _node('Trình dược TP HCM', 'NV018', ['10000038', '10000039', '10000040']))),
]


def _insert_seed_node(c, ky, org, nganh, node, parent_id, order):
    nid = str(uuid.uuid4())
    c.execute("INSERT INTO phan_cong(ky,org,nganh,node_id,parent_id,ten_chuc_vu,ma_nv,thu_tu,updated_at) "
              "VALUES(?,?,?,?,?,?,?,?,datetime('now'))",
              (ky, org, nganh, nid, parent_id, node['ten'], node['nv'] or None, order))
    for kh in node.get('kh', []):
        c.execute("INSERT OR IGNORE INTO phan_cong_kh(ky,org,nganh,node_id,ma_kh) VALUES(?,?,?,?,?)",
                  (ky, org, nganh, nid, kh))
    for i, child in enumerate(node.get('children', [])):
        _insert_seed_node(c, ky, org, nganh, child, nid, i)


def seed(db):
    """Seed cây phân công mẫu khi bảng còn rỗng (không phá dữ liệu đã có)."""
    with db() as c:
        if c.execute('SELECT COUNT(*) FROM phan_cong').fetchone()[0] > 0:
            return
        for ky, org, nganh, root in SEED_TREES:
            _insert_seed_node(c, ky, org, nganh, root, None, 0)


def _descendants(c, ky, org, nganh, node_id):
    """Tập node_id của node + toàn bộ con cháu (BFS, chống vòng)."""
    out, stack = {node_id}, [node_id]
    while stack:
        nid = stack.pop()
        rows = c.execute(
            "SELECT node_id FROM phan_cong WHERE ky=? AND org=? AND nganh=? AND parent_id=?",
            (ky, org, nganh, nid)).fetchall()
        for r in rows:
            cid = r['node_id']
            if cid not in out:
                out.add(cid)
                stack.append(cid)
    return out


def _prev_ky(c, ky):
    """ma_kbc của kỳ liền trước (sort_order nhỏ hơn gần nhất)."""
    row = c.execute("SELECT sort_order FROM ky_bao_cao WHERE ma_kbc=?", (ky,)).fetchone()
    if not row or row['sort_order'] is None:
        return None
    p = c.execute("SELECT ma_kbc FROM ky_bao_cao WHERE sort_order < ? ORDER BY sort_order DESC LIMIT 1",
                  (row['sort_order'],)).fetchone()
    return p['ma_kbc'] if p else None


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

    @app.errorhandler(ValueError)
    def _ve(e):
        return jsonify({'error': str(e)}), 400

    @app.get('/api/phan-cong')
    def pc_get():
        ky, org, nganh = need(request.args, 'ky', 'org', 'nganh')
        with db() as c:
            rows = [dict(r) for r in c.execute(
                "SELECT p.node_id, p.parent_id, p.ten_chuc_vu, p.ma_nv, e.ten AS nguoi_ten, p.thu_tu "
                "FROM phan_cong p LEFT JOIN employees e ON e.ma = p.ma_nv "
                "WHERE p.ky=? AND p.org=? AND p.nganh=? ORDER BY p.thu_tu, p.ten_chuc_vu",
                (ky, org, nganh))]
            codes = {}
            for r in c.execute("SELECT node_id, ma_kh FROM phan_cong_kh "
                               "WHERE ky=? AND org=? AND nganh=? ORDER BY ma_kh", (ky, org, nganh)):
                codes.setdefault(r['node_id'], []).append(r['ma_kh'])
            for r in rows:
                r['ma_kh'] = codes.get(r['node_id'], [])
            prev = _prev_ky(c, ky)
        return jsonify({'ky': ky, 'org': org, 'nganh': nganh, 'rows': rows,
                        'has_data': len(rows) > 0, 'prev_ky': prev})

    @app.post('/api/phan-cong/them')
    def pc_add():
        d = body()
        ky, org, nganh = need(d, 'ky', 'org', 'nganh')
        parent = d.get('parent') or None
        ten = (d.get('ten') or 'Chức vụ mới').strip() or 'Chức vụ mới'
        nid = str(uuid.uuid4())
        with db() as c:
            if parent:
                n = c.execute("SELECT COALESCE(MAX(thu_tu),-1)+1 AS n FROM phan_cong "
                              "WHERE ky=? AND org=? AND nganh=? AND parent_id=?",
                              (ky, org, nganh, parent)).fetchone()['n']
            else:
                n = c.execute("SELECT COALESCE(MAX(thu_tu),-1)+1 AS n FROM phan_cong "
                              "WHERE ky=? AND org=? AND nganh=? AND parent_id IS NULL",
                              (ky, org, nganh)).fetchone()['n']
            c.execute("INSERT INTO phan_cong(ky,org,nganh,node_id,parent_id,ten_chuc_vu,thu_tu,updated_at) "
                      "VALUES(?,?,?,?,?,?,?,datetime('now'))",
                      (ky, org, nganh, nid, parent, ten, n))
        return jsonify({'node_id': nid, 'parent_id': parent, 'ten_chuc_vu': ten, 'thu_tu': n,
                        'ma_nv': None, 'nguoi_ten': None, 'ma_kh': []})

    @app.post('/api/phan-cong/sua')
    def pc_edit():
        d = body()
        ky, org, nganh, node = need(d, 'ky', 'org', 'nganh', 'node_id')
        field = d.get('field')
        value = d.get('value')
        col = {'ten': 'ten_chuc_vu', 'ma_nv': 'ma_nv'}.get(field)
        if not col:
            raise ValueError('field không hợp lệ: %s' % field)
        if field == 'ma_nv' and value in ('', 0):
            value = None
        with db() as c:
            c.execute("UPDATE phan_cong SET %s=?, updated_at=datetime('now') "
                      "WHERE ky=? AND org=? AND nganh=? AND node_id=?" % col,
                      (value, ky, org, nganh, node))
        return jsonify({'ok': True})

    @app.post('/api/phan-cong/xoa')
    def pc_del():
        d = body()
        ky, org, nganh, node = need(d, 'ky', 'org', 'nganh', 'node_id')
        with db() as c:
            ids = list(_descendants(c, ky, org, nganh, node))
            qs = ','.join('?' * len(ids))
            c.execute("DELETE FROM phan_cong_kh WHERE ky=? AND org=? AND nganh=? AND node_id IN (%s)" % qs,
                      (ky, org, nganh, *ids))
            c.execute("DELETE FROM phan_cong WHERE ky=? AND org=? AND nganh=? AND node_id IN (%s)" % qs,
                      (ky, org, nganh, *ids))
        return jsonify({'ok': True})

    @app.post('/api/phan-cong/chuyen')
    def pc_move():
        d = body()
        ky, org, nganh, node = need(d, 'ky', 'org', 'nganh', 'node_id')
        target = d.get('target') or None
        merge = bool(d.get('merge'))
        if target == node:
            raise ValueError('Không thể chuyển vào chính nó')
        with db() as c:
            if target and target in _descendants(c, ky, org, nganh, node):
                raise ValueError('Không thể chuyển vào cấp dưới của chính nó')
            if merge:
                c.execute("UPDATE phan_cong SET parent_id=? WHERE ky=? AND org=? AND nganh=? AND parent_id=?",
                          (target, ky, org, nganh, node))
                c.execute("DELETE FROM phan_cong_kh WHERE ky=? AND org=? AND nganh=? AND node_id=?",
                          (ky, org, nganh, node))
                c.execute("DELETE FROM phan_cong WHERE ky=? AND org=? AND nganh=? AND node_id=?",
                          (ky, org, nganh, node))
            else:
                c.execute("UPDATE phan_cong SET parent_id=?, updated_at=datetime('now') "
                          "WHERE ky=? AND org=? AND nganh=? AND node_id=?",
                          (target, ky, org, nganh, node))
        return jsonify({'ok': True})

    @app.post('/api/phan-cong/ma-kh')
    def pc_codes():
        d = body()
        ky, org, nganh, node = need(d, 'ky', 'org', 'nganh', 'node_id')
        clean, seen = [], set()
        for code in (d.get('codes') or []):
            code = (code or '').strip().upper()
            if code and code not in seen:
                seen.add(code)
                clean.append(code)
        with db() as c:
            c.execute("DELETE FROM phan_cong_kh WHERE ky=? AND org=? AND nganh=? AND node_id=?",
                      (ky, org, nganh, node))
            for code in clean:
                c.execute("DELETE FROM phan_cong_kh WHERE ky=? AND org=? AND nganh=? AND ma_kh=?",
                          (ky, org, nganh, code))
                c.execute("INSERT INTO phan_cong_kh(ky,org,nganh,node_id,ma_kh) VALUES(?,?,?,?,?)",
                          (ky, org, nganh, node, code))
        return jsonify({'ok': True, 'ma_kh': clean})

    @app.post('/api/phan-cong/sao-chep')
    def pc_copy():
        d = body()
        src, dest, org, nganh = need(d, 'src', 'dest', 'org', 'nganh')
        if src == dest:
            raise ValueError('Kỳ nguồn và đích trùng nhau')
        with db() as c:
            c.execute("DELETE FROM phan_cong_kh WHERE ky=? AND org=? AND nganh=?", (dest, org, nganh))
            c.execute("DELETE FROM phan_cong WHERE ky=? AND org=? AND nganh=?", (dest, org, nganh))
            c.execute("INSERT INTO phan_cong(ky,org,nganh,node_id,parent_id,ten_chuc_vu,ma_nv,thu_tu,updated_at) "
                      "SELECT ?,org,nganh,node_id,parent_id,ten_chuc_vu,ma_nv,thu_tu,datetime('now') "
                      "FROM phan_cong WHERE ky=? AND org=? AND nganh=?", (dest, src, org, nganh))
            c.execute("INSERT INTO phan_cong_kh(ky,org,nganh,node_id,ma_kh) "
                      "SELECT ?,org,nganh,node_id,ma_kh "
                      "FROM phan_cong_kh WHERE ky=? AND org=? AND nganh=?", (dest, src, org, nganh))
        return jsonify({'ok': True})
