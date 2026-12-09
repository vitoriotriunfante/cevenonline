#!/usr/bin/env python3
# Canal do vendedor (varejo/AS) lido do CEVEN a partir do Brasil (09/12/2026).
# O CEVEN recusa (503) essa consulta vinda das Functions do Cloudflare (EUA); daqui (Oracle Sao Paulo) responde 200.
# Roda no cron da maquina ceven-whats-ampere a cada 3 h:  0 */3 * * *  /usr/bin/python3 /home/ubuntu/canal/canal.py >> /home/ubuntu/canal/canal.log 2>&1
# Segredos em /home/ubuntu/canal/.env (CEVEN_APP_SECRET=..., BOT_KEY=...), fora do Git. So le e devolve; nao mexe no WhatsApp.
import json, time, urllib.request, urllib.error, os

SITE = 'https://ceven-cftv-matrix.pages.dev/api/canal-ceven-br'
CEVEN = 'https://ceven.drivetriunfante-locomotiva.com.br/api/filiais/{f}1/representante/{r}'
ENV = dict(l.strip().split('=', 1) for l in open(os.path.join(os.path.dirname(__file__), '.env')) if '=' in l)

def http(url, headers, data=None, timeout=20):
    req = urllib.request.Request(url, data=data, headers=headers, method='POST' if data else 'GET')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, ''
    except Exception:
        return 0, ''

H_SITE = {'x-bot-key': ENV['BOT_KEY'], 'Content-Type': 'application/json', 'User-Agent': 'ceven-canal-br'}
st, txt = http(SITE + '?pendentes=1', H_SITE)
pend = json.loads(txt).get('pendentes', []) if st == 200 else []
print(time.strftime('%Y-%m-%d %H:%M'), 'pendentes', len(pend), 'site', st, flush=True)

# 09/12/2026: o CEVEN devolve 429 depois de ~100 consultas rapidas -> uma por vez, 0,8 s de pausa;
# no 429 espera 30/60/90 s; 5 recusas seguidas -> para e manda so os 200 (o resto fica para a proxima rodada)
def le(p):
    for t in range(4):
        s, corpo = http(CEVEN.format(f=p['filial'].lower(), r=p['rca']), {'User-Agent': 'Mozilla/5.0', 'X-App-Secret': ENV['CEVEN_APP_SECRET']}, timeout=10)
        if s != 429: break
        time.sleep(30 * (t + 1))
    time.sleep(0.8)
    return {'filial': p['filial'], 'rca': str(p['rca']), 'status': s, 'corpo': corpo[:4000]}

itens, ruins = [], 0
for p in pend:
    it = le(p)
    if it['status'] == 200:
        itens.append(it); ruins = 0
    else:
        ruins += 1
        if ruins >= 5: print('  parou: 5 recusas seguidas', it['status'], flush=True); break
print('  lidos 200:', len(itens), flush=True)
for i in range(0, len(itens), 150):
    s, t = http(SITE, H_SITE, json.dumps({'itens': itens[i:i + 150]}).encode())
    print('  lote', i // 150 + 1, s, t[:160], flush=True)
