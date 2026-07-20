from flask import Flask, send_from_directory, request, jsonify, abort
import sqlite3
import os

import phancong
import khuyenmai
import donhang

app = Flask(__name__)

ROOT = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(ROOT, 'data.db')
BLOCKED_EXT = ('.py', '.db', '.pyc')

# ─── Định nghĩa các bảng master (tên cột + kiểu) ───────────────────────────
TABLES = {
    'customers':   [('ma', 'text'), ('ten', 'text'), ('nhom_kh2', 'text')],   # nhom_kh2 = Mã nhóm KH cấp 2
    'employees':   [('ma', 'text'), ('ten', 'text')],
    'orgs':        [('ma', 'text'), ('ten', 'text')],
    'divisions':   [('ma', 'text'), ('ten', 'text'), ('org', 'text')],     # org = Mã tổ chức bán hàng
    'channels':    [('ma', 'text'), ('ten', 'text')],
    'payterms':    [('ma', 'text'), ('ten', 'text')],
    'plants':      [('ma', 'text'), ('ten', 'text'), ('org', 'text')],     # org = Mã tổ chức bán hàng
    'slocs':       [('ma', 'text'), ('ten', 'text'), ('plant', 'text')],   # plant = Mã Plant
    'ky_bao_cao':  [('ma_kbc', 'text'), ('ten_kbc', 'text'), ('loai_kbc', 'text'),
                    ('ngay_bd', 'text'), ('ngay_kt', 'text'), ('sort_order', 'real')],
    'materials':   [('ma', 'text'), ('ten', 'text'), ('dvt', 'text'), ('gia', 'real'),
                    ('nhom_sp', 'text'), ('xuat_tron', 'real')],   # nhom_sp = Mã nhóm SP; xuat_tron = bội số làm tròn
    'nhom_sp':     [('ma', 'text'), ('ten', 'text')],                          # Danh mục nhóm sản phẩm
    'nhom_kh1':    [('ma', 'text'), ('ten', 'text')],                          # Nhóm khách hàng cấp 1
    'nhom_kh2':    [('ma', 'text'), ('ten', 'text'), ('nhom1', 'text')],       # Nhóm KH cấp 2 (nhom1 = Mã nhóm cấp 1)
}

# ─── Sinh dữ liệu mẫu nhiều (khách hàng không trùng mã) ────────────────────
_KH_TYPE = ['Công ty TNHH Thú y', 'Đại lý Thuốc thú y', 'Nhà thuốc Thú y', 'Trại chăn nuôi',
            'HTX Nông nghiệp', 'Chi nhánh Phân phối', 'Cửa hàng Thú y', 'Công ty CP Chăn nuôi']
_KH_LOC = ['Hà Nội', 'Hải Phòng', 'Bắc Ninh', 'Hưng Yên', 'Nam Định', 'Thái Bình', 'Đà Nẵng', 'Nghệ An',
           'Thanh Hóa', 'Thừa Thiên Huế', 'TP HCM', 'Cần Thơ', 'Bình Dương', 'Đồng Nai', 'Long An',
           'Tiền Giang', 'Vĩnh Long', 'An Giang', 'Tây Ninh', 'Bà Rịa', 'Quảng Ninh', 'Phú Thọ',
           'Vĩnh Phúc', 'Hà Nam', 'Ninh Bình', 'Hà Tĩnh', 'Quảng Bình', 'Quảng Nam', 'Bình Định',
           'Khánh Hòa', 'Lâm Đồng', 'Đắk Lắk', 'Gia Lai', 'Kon Tum', 'Sóc Trăng', 'Bạc Liêu',
           'Cà Mau', 'Kiên Giang', 'Hậu Giang', 'Trà Vinh']
_NV_NAMES = [
    'Nguyễn Văn An', 'Trần Thị Bình', 'Lê Hoàng Cường', 'Phạm Minh Đức', 'Hoàng Thị Lan',
    'Vũ Đức Mạnh', 'Đỗ Thanh Hải', 'Ngô Thị Mai', 'Bùi Quốc Toàn', 'Lý Thị Hương',
    'Đặng Văn Khoa', 'Phan Thị Nga', 'Trương Đình Phúc', 'Mai Thị Quỳnh', 'Đinh Văn Sơn',
    'Tô Thị Thu', 'Hồ Văn Tâm', 'Dương Thị Uyên', 'Cao Đức Việt', 'Lưu Thị Xuân',
    'Nguyễn Đức Yên', 'Trần Văn Bảo', 'Lê Thị Châu', 'Phạm Văn Dũng', 'Hoàng Đức Giang',
    'Vũ Thị Hà', 'Đỗ Văn Inh', 'Ngô Đức Kiên', 'Bùi Thị Loan', 'Lý Văn Minh',
]
SEED = {
    'customers': [['100000%02d' % (i + 1), '%s %s' % (_KH_TYPE[i % len(_KH_TYPE)], _KH_LOC[i])] for i in range(40)],
    'employees': [['NV%03d' % (i + 1), _NV_NAMES[i]] for i in range(len(_NV_NAMES))],
    'orgs': [['P001', 'Việt Anh'], ['T001', 'Dược Sanfo']],
    'divisions': [
        ['11', 'Sanfovet Nội địa', 'P001'], ['12', 'VAQ', 'P001'], ['13', 'Viavet', 'P001'], ['14', 'Viaprotic', 'P001'],
        ['15', 'Dufafarm', 'P001'], ['16', 'Sanfovet Xuất khẩu', 'P001'], ['17', 'Dự án', 'P001'], ['50', 'Dược Sanfo', 'T001'],
        ['98', 'Khác', ''], ['99', 'Chung', ''],
    ],
    'channels': [
        ['11', 'OTC / Phân phối'], ['12', 'Thầu'], ['13', 'Trực tiếp'], ['14', 'Online'],
        ['30', 'Xuất khẩu'], ['98', 'Nội bộ'], ['99', 'Khác'],
    ],
    'payterms': [
        ['Z000', 'Thanh toán ngay'], ['Z001', 'Thanh toán trong 1 ngày'], ['Z007', 'Thanh toán trong 7 ngày'],
        ['Z014', 'Thanh toán trong 14 ngày'], ['Z030', 'Thanh toán trong 30 ngày'], ['Z045', 'Thanh toán trong 45 ngày'],
        ['Z060', 'Thanh toán trong 60 ngày'], ['Z090', 'Thanh toán trong 90 ngày'],
    ],
    'plants': [['P100', 'Nhà máy Thuốc thú y', 'P001'], ['T100', 'Kho Dược Sanfo', 'T001']],
    'slocs': [['5001', 'Kho VIA', 'P100'], ['5002', 'Kho Sanfovet', 'P100'],
              ['5003', 'Kho VAQ', 'P100'], ['5004', 'Kho Dược Sanfo', 'T100']],
    'ky_bao_cao': [
        ['T05-2024', 'Tháng 05/2024', 'Tháng', '01/05/2024', '31/05/2024', 1],
        ['T06-2024', 'Tháng 06/2024', 'Tháng', '01/06/2024', '30/06/2024', 2],
        ['T07-2024', 'Tháng 07/2024', 'Tháng', '01/07/2024', '31/07/2024', 3],
    ],
    'materials': [
        ['SP0001', 'Vắc xin Newcastle hệ 1 (Lasota)', 'Lọ', 125000],
        ['SP0002', 'Vắc xin Cúm gia cầm H5N1', 'Lọ', 210000],
        ['SP0003', 'Kháng sinh Amoxicillin 50%', 'Gói', 85000],
        ['SP0004', 'Men tiêu hóa Probiotic Plus', 'Kg', 320000],
        ['SP0005', 'Thuốc sát trùng Iodine 10%', 'Chai', 96000],
        ['SP0006', 'Vitamin tổng hợp ADE', 'Lọ', 54000],
        ['SP0007', 'Điện giải Gluco-K-C', 'Gói', 38000],
        ['SP0008', 'Thuốc tẩy giun Levamisole', 'Vỉ', 42000],
    ],
    'nhom_sp': [
        ['KS', 'Kháng sinh'], ['KST', 'Ký sinh trùng & cầu trùng'], ['HHO', 'Hô hấp & long đờm'],
        ['TH', 'Tiêu hóa & men vi sinh'], ['VTM', 'Vitamin, khoáng & điện giải'],
        ['GD', 'Giải độc gan & bổ trợ'], ['SS', 'Sinh sản & nội tiết'],
        ['ST', 'Sát trùng & vệ sinh'], ['VAC', 'Vaccine'], ['KHAC', 'Khác'],
    ],
    'nhom_kh1': [
        ['DL', 'Đại lý & Phân phối'], ['TRAI', 'Trang trại & Chăn nuôi'], ['CH', 'Cửa hàng & Nhà thuốc'],
    ],
    'nhom_kh2': [
        ['CTTY', 'Công ty thú y', 'DL'], ['DLTY', 'Đại lý thuốc thú y', 'DL'], ['CNPP', 'Chi nhánh phân phối', 'DL'],
        ['TRCN', 'Trại chăn nuôi', 'TRAI'], ['HTX', 'HTX nông nghiệp', 'TRAI'], ['CTCN', 'Công ty CP chăn nuôi', 'TRAI'],
        ['NHTH', 'Nhà thuốc thú y', 'CH'], ['CHTY', 'Cửa hàng thú y', 'CH'],
    ],
}

# Nhãn tiếng Việt cho tab Master Data
TABLE_LABELS = {
    'materials': 'Sản phẩm', 'customers': 'Khách hàng', 'employees': 'Nhân viên',
    'orgs': 'Tổ chức bán hàng', 'divisions': 'Ngành hàng', 'channels': 'Kênh bán hàng',
    'payterms': 'Điều khoản thanh toán', 'plants': 'Plant', 'slocs': 'Kho',
    'ky_bao_cao': 'Kỳ báo cáo',
    'nhom_sp': 'Nhóm sản phẩm', 'nhom_kh1': 'Nhóm KH cấp 1', 'nhom_kh2': 'Nhóm KH cấp 2',
}


def db():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Idempotent + KHÔNG phá dữ liệu: tạo bảng còn thiếu, thêm cột còn thiếu
    (ALTER TABLE ADD COLUMN), chỉ seed bảng đang rỗng. Đổi schema không mất dữ liệu."""
    with db() as c:
        for name, cols in TABLES.items():
            coldef = ', '.join('%s %s' % (col, 'REAL' if t == 'real' else 'TEXT') for col, t in cols)
            c.execute('CREATE TABLE IF NOT EXISTS %s(id INTEGER PRIMARY KEY AUTOINCREMENT, %s)' % (name, coldef))
            # migrate: thêm cột mới vào bảng đã tồn tại (giữ nguyên dữ liệu cũ)
            existing = {r[1] for r in c.execute('PRAGMA table_info(%s)' % name)}
            for col, t in cols:
                if col not in existing:
                    c.execute('ALTER TABLE %s ADD COLUMN %s %s' % (name, col, 'REAL' if t == 'real' else 'TEXT'))
        for name, cols in TABLES.items():
            count = c.execute('SELECT COUNT(*) FROM %s' % name).fetchone()[0]
            if count == 0 and SEED.get(name):
                colnames = [col for col, _ in cols]
                ph = ','.join(['?'] * len(colnames))
                for row in SEED[name]:
                    c.execute('INSERT INTO %s(%s) VALUES(%s)' % (name, ','.join(colnames), ph), row)
    phancong.init_tables(db)
    khuyenmai.init_tables(db)
    donhang.init_tables(db)


phancong.register(app, db)
khuyenmai.register(app, db)
donhang.register(app, db)


# ─── API master data (generic) ─────────────────────────────────────────────
@app.route('/api/master/tables', methods=['GET'])
def api_tables():
    return jsonify([
        {'name': n, 'label': TABLE_LABELS.get(n, n), 'columns': [col for col, _ in cols]}
        for n, cols in TABLES.items()
    ])


@app.route('/api/master/<table>', methods=['GET'])
def api_get(table):
    if table not in TABLES:
        abort(404)
    with db() as c:
        rows = [dict(r) for r in c.execute('SELECT * FROM %s ORDER BY id' % table)]
    return jsonify(rows)


@app.route('/api/master/<table>', methods=['POST'])
def api_save(table):
    if table not in TABLES:
        abort(404)
    data = request.get_json(silent=True)
    if not isinstance(data, list):
        return jsonify({'error': 'expected an array'}), 400
    cols = [col for col, _ in TABLES[table]]
    ph = ','.join(['?'] * len(cols))
    with db() as c:
        c.execute('DELETE FROM %s' % table)
        for row in data:
            c.execute('INSERT INTO %s(%s) VALUES(%s)' % (table, ','.join(cols), ph),
                      [row.get(col) for col in cols])
    return jsonify({'ok': True, 'count': len(data)})


@app.route('/healthz')
def healthz():
    return {'ok': True, 'server': '192.168.4.2', 'port': 5062}


# ─── Trang & file tĩnh ─────────────────────────────────────────────────────
@app.route('/')
def index():
    return send_from_directory(ROOT, 'index.html')


@app.route('/favicon.ico')
def favicon():
    return ('', 204)


# ─── Tab KHAI BÁO: mỗi trang khai báo có đường dẫn riêng ───────────────────
@app.route('/khaibao')
@app.route('/khuyenmai')
@app.route('/kybaocao')
@app.route('/phancong')
def khaibao():
    return send_from_directory(ROOT, 'khaibao.html')


@app.route('/<path:filename>')
def static_files(filename):
    if filename.lower().endswith(BLOCKED_EXT):
        abort(404)
    if os.path.isfile(os.path.join(ROOT, filename)):
        return send_from_directory(ROOT, filename)
    abort(404)


if __name__ == '__main__':
    init_db()
    app.run(host='0.0.0.0', port=5062)
