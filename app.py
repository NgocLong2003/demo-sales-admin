from flask import Flask, send_file

app = Flask(__name__)

@app.route('/')
def index():
    return send_file('index.html')

@app.route('/healthz')
def healthz():
    return {'ok': True, 'server': '192.168.4.2', 'port': 5062}

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5062)
