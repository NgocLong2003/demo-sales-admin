#!/usr/bin/env python3
"""Phục vụ trang tĩnh + API khuyến mại lưu vào SQLite (stdlib, không cần cài thêm)."""
import json
import os
import sqlite3
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = 8731
ROOT = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(ROOT, 'promotions.db')
FIELDS = ['ma_km', 'ten_km', 'ma_sp', 'ten_sp', 'dk_min', 'xuat_tron', 'ti_le', 'ngay_bd', 'ngay_kt']


def db():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with db() as c:
        c.execute('''CREATE TABLE IF NOT EXISTS promotions(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ma_km TEXT, ten_km TEXT, ma_sp TEXT, ten_sp TEXT,
            dk_min REAL, xuat_tron REAL, ti_le REAL,
            ngay_bd TEXT, ngay_kt TEXT)''')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass  # giảm ồn log

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split('?')[0] == '/api/promotions':
            with db() as c:
                rows = [dict(r) for r in c.execute('SELECT * FROM promotions ORDER BY id')]
            return self._json(rows)
        return super().do_GET()

    def do_POST(self):
        if self.path == '/api/promotions':
            n = int(self.headers.get('Content-Length', 0) or 0)
            try:
                data = json.loads(self.rfile.read(n) or b'[]')
            except Exception as e:
                return self._json({'error': 'bad json: %s' % e}, 400)
            if not isinstance(data, list):
                return self._json({'error': 'expected an array'}, 400)
            with db() as c:
                c.execute('DELETE FROM promotions')
                for row in data:
                    vals = [row.get(f) for f in FIELDS]
                    c.execute(
                        'INSERT INTO promotions(%s) VALUES(%s)' % (','.join(FIELDS), ','.join(['?'] * len(FIELDS))),
                        vals,
                    )
            return self._json({'ok': True, 'count': len(data)})
        return self._json({'error': 'not found'}, 404)


if __name__ == '__main__':
    init_db()
    print('Serving on http://localhost:%d  (promotions.html / index.html)' % PORT)
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
