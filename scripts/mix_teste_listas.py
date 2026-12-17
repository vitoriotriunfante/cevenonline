# FICHA DO ARQUIVO: scripts/mix_teste_listas.py  (roda no workflow analise-sob-demanda.yml; so leitura)
# O QUE E: compara a lista do +MIX do CEVEN (resposta gravada em mix_gap_hist.db, com o universo de vizinhos usado)
#   com a regra propria (mesmos vizinhos; produtos que eles compraram nos 90 dias; menos o que o cliente comprou nos 90 dias;
#   ordem = quantos vizinhos compram; mesmo tamanho da lista do CEVEN). Mede o que virou compra nova nos 7 e 14 dias seguintes.
# POR QUE (Vitorio, 17/12/2026): "sem dados nao tem analise... veja tudo de uma vez". Base: pedidos_historico_ceven.db (Drive).
# SAIDA: log + saida/mix_teste_listas.json
import sqlite3, json, sys, os, collections, datetime as dt

PED = 'analises/pedidos_historico_ceven.db'
HIST = 'analises/mix_gap_hist.db'
so = lambda s: ''.join(ch for ch in str(s or '') if ch.isdigit())
D = lambda s: dt.date.fromisoformat(s)

def lista_ceven(resp):
    ordem = []
    for p in resp.get('produtos_top') or []:
        ordem.append(str(p.get('codprod')))
    for ind in resp.get('industrias_gap') or []:
        for p in ind.get('produtos') or []:
            ordem.append(str(p.get('codprod')))
    return [c for c in dict.fromkeys(ordem) if c and c != 'None']

def universo(u):
    out = []
    for x in u if isinstance(u, list) else (u or {}).get('cnpjs', []) if isinstance(u, dict) else []:
        out.append(so(x.get('cnpj') if isinstance(x, dict) else x))
    return [c for c in out if len(c) == 14]

def main():
    h = sqlite3.connect(HIST)
    cols = [r[1] for r in h.execute('PRAGMA table_info(mix_gap)')]
    print('mix_gap colunas:', cols)
    dias = [r[0] for r in h.execute('SELECT dia, COUNT(*) FROM mix_gap GROUP BY dia ORDER BY dia')]
    print('dias com lista:', len(dias), dias[:3], '...', dias[-3:])
    amostra = h.execute('SELECT universo_json, resposta_json FROM mix_gap LIMIT 1').fetchone()
    print('amostra universo:', str(amostra[0])[:300]); print('amostra resposta:', str(amostra[1])[:500])

    p = sqlite3.connect(PED)
    # ultimo dia com volume real (o banco parou de ser alimentado em 16/11/2026; ignora datas soltas)
    maxd = p.execute("SELECT MAX(d) FROM (SELECT substr(data_pedido,1,10) d, COUNT(*) n FROM pedidos_historico WHERE data_pedido < '2027' GROUP BY 1) WHERE n >= 200").fetchone()[0]
    print('pedidos ate:', maxd)
    alvo = [d for d in dias if D(d) + dt.timedelta(days=14) <= D(maxd)]
    alvo = alvo[::2] if len(alvo) > 30 else alvo
    if not alvo: print('sem dias testaveis'); return
    ini = (D(alvo[0]) - dt.timedelta(days=400)).isoformat()
    print('dias testados:', alvo)

    compras = collections.defaultdict(lambda: collections.defaultdict(list))  # filial|cnpj -> prod -> [datas]
    n = 0
    for f, cnpj, prod, d in p.execute("""SELECT ph.filial_sigla, ph.cnpj_cliente, CAST(i.codprod AS TEXT), substr(ph.data_pedido,1,10)
        FROM pedidos_historico ph JOIN pedidos_historico_itens i ON i.chave_pedido = ph.chave
        WHERE i.tipo_registro = 'VENDA' AND i.codprod <> '12229' AND substr(ph.data_pedido,1,10) >= ?
          AND COALESCE(ph.status_pedido,'') NOT LIKE '%CANCEL%'""", (ini,)):
        compras[f + '|' + so(cnpj)][prod].append(d); n += 1
    print('itens de pedido carregados:', n)

    def comprou(k, ate_excl, desde):
        return {pr for pr, ds in compras.get(k, {}).items() if any(desde <= d < ate_excl for d in ds)}
    def comprou_entre(k, a, b):  # a < d <= b
        return {pr for pr, ds in compras.get(k, {}).items() if any(a < d <= b for d in ds)}

    R = []
    for dia in alvo:
        T = collections.Counter(); pos = collections.Counter(); posD = collections.Counter()
        d0 = D(dia); i90 = (d0 - dt.timedelta(days=90)).isoformat(); j7 = (d0 + dt.timedelta(days=7)).isoformat(); j14 = (d0 + dt.timedelta(days=14)).isoformat()
        cache90 = {}
        def h90(k):
            if k not in cache90: cache90[k] = comprou(k, dia, i90)
            return cache90[k]
        for filial, rca, cnpj, uj, rj in h.execute('SELECT filial, rca, cnpj, universo_json, resposta_json FROM mix_gap WHERE dia = ?', (dia,)):
            try: resp = json.loads(rj or '{}'); uni = universo(json.loads(uj or '[]'))
            except Exception: continue
            lc = lista_ceven(resp)
            if not lc or len(uni) < 3: continue
            k = filial + '|' + so(cnpj); ja = h90(k)
            cnt = collections.Counter(pr for u in uni if u != so(cnpj) for pr in h90(filial + '|' + u))
            ordD = [pr for pr, _ in cnt.most_common() if pr not in ja]; ld = ordD[:len(lc)]
            velho = comprou(k, i90, '2000-01-01')
            for janela, fim in (('7', j7), ('14', j14)):
                dp = comprou_entre(k, dia, fim)
                hc = [x for x in lc if x in dp and x not in ja]; hd = [x for x in ld if x in dp]
                T['cevHit' + janela] += len(hc); T['d1Hit' + janela] += len(hd)
                T['cevCli' + janela] += bool(hc); T['d1Cli' + janela] += bool(hd)
                T['novos' + janela] += len(dp - ja); T['compraram' + janela] += bool(dp)
                if janela == '14':
                    T['cevReat'] += sum(x in velho for x in hc); T['d1Reat'] += sum(x in velho for x in hd)
                    for i, x in enumerate(lc[:20]): pos[i] += (x in dp and x not in ja)
                    for i, x in enumerate(ld[:20]): posD[i] += (x in dp)
            T['cli'] += 1; T['cevItens'] += len(lc); T['d1Itens'] += len(ld)
            T['inter'] += len(set(lc) & set(ld)); T['cevJa'] += len(set(lc) & ja)
        r = dict(T); r['dia'] = dia; r['pos_ceven'] = [pos[i] for i in range(20)]; r['pos_d1'] = [posD[i] for i in range(20)]
        R.append(r)
        pc = lambda a, b: f'{100*a/b:.2f}%' if b else '-'
        print(f"{dia} cli={T['cli']} | 14d: CEVEN {pc(T['cevHit14'],T['cevItens'])} ({T['cevHit14']}, {T['cevCli14']} cli) x D1 {pc(T['d1Hit14'],T['d1Itens'])} ({T['d1Hit14']}, {T['d1Cli14']} cli) | coincide {pc(T['inter'],T['cevItens'])} | CEVEN sugeriu ja comprado {pc(T['cevJa'],T['cevItens'])}", flush=True)

    G = collections.Counter()
    for r in R:
        for k, v in r.items():
            if isinstance(v, int): G[k] += v
    pc = lambda a, b: f'{100*a/b:.2f}%' if b else '-'
    print('\n==== TOTAL', len(R), 'dias ====')
    for j in ('7', '14'):
        print(f"{j} dias: CEVEN acerto {pc(G['cevHit'+j],G['cevItens'])} ({G['cevHit'+j]}) | D1 {pc(G['d1Hit'+j],G['d1Itens'])} ({G['d1Hit'+j]}) | clientes c/ acerto CEVEN {G['cevCli'+j]} D1 {G['d1Cli'+j]} | dos novos comprados: CEVEN {pc(G['cevHit'+j],G['novos'+j])} D1 {pc(G['d1Hit'+j],G['novos'+j])}")
    print(f"reativacao (14d): CEVEN {pc(G['cevReat'],G['cevHit14'])} D1 {pc(G['d1Reat'],G['d1Hit14'])} | so nunca comprado: CEVEN {pc(G['cevHit14']-G['cevReat'],G['cevItens'])} D1 {pc(G['d1Hit14']-G['d1Reat'],G['d1Itens'])}")
    os.makedirs('saida', exist_ok=True)
    json.dump({'dias': R, 'total': dict(G), 'pedidos_ate': maxd}, open('saida/mix_teste_listas.json', 'w'))

if __name__ == '__main__':
    main()
