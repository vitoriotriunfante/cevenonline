import sys
import io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

import json
import subprocess
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone, date, timedelta

# Feriados nacionais 2026 — mesma lista oficial usada em .github/workflows/ceven-cron-whatsapp.yml
# (trava de disparo de WhatsApp), pra manter os dois projetos consistentes sobre "dia útil".
FERIADOS_2026 = {
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21', '2026-05-01',
    '2026-06-04', '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
    '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26', '2027-04-21', '2027-05-01', '2027-05-27', '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25'
}

print("--- RECONSTRUINDO DATASET DO BRASILEIRÃO: CADA DIA É UM JOGO (v2 — pontuação real) ---")

# 0. Carregar régua de pontos (config/pontuacao_brasileirao.json) — nunca hardcoded aqui, pra
# ficar fácil de ajustar sem mexer em código (decisão do Vitório, 28/09/2026).
with open('config/pontuacao_brasileirao.json', 'r', encoding='utf-8') as f:
    CONFIG_PONTOS = json.load(f)
PONTOS_POR_LANCE = CONFIG_PONTOS['pontos_por_lance']
FAIXAS = CONFIG_PONTOS['faixas_pontos_liga']


def valor_lance(chave, nivel):
    """Acha o valor em pontos de um lance pela CHAVE (mais específico) ou pelo NÍVEL (fallback).
    Chave real salva em tv_lances é tipo '{sig}|gol_super|{rca}' ou 'gol_super|{rca}' (matriz vs
    TV de filial usam formatos levemente diferentes) — procuramos por SUBSTRING de cada código
    conhecido dentro da chave, nunca inventamos pontuação pra um lance não mapeado (fica 0)."""
    partes = str(chave or '').split('|')
    for p in partes:
        if p in PONTOS_POR_LANCE:
            return PONTOS_POR_LANCE[p]['pontos']
    # fallback: nível cru do lance
    if nivel in PONTOS_POR_LANCE:
        return PONTOS_POR_LANCE[nivel]['pontos']
    return 0


def julgar_pelo_score(score):
    """Vitória/Empate/Derrota a partir da soma de pontos do dia (regra do Vitório, 28/09/2026):
    > 10 pontos = Vitória (3 pts liga); 1 a 10 = Empate (1 pt liga); <= 0 = Derrota (0 pts liga)."""
    if score >= FAIXAS['vitoria']['min_pontos']:
        return 'V', FAIXAS['vitoria']['pontos_tabela']
    if score >= FAIXAS['empate']['min_pontos']:
        return 'E', FAIXAS['empate']['pontos_tabela']
    return 'D', FAIXAS['derrota']['pontos_tabela']


# Temporada oficial do Brasileirão Triunfante começa em 28/09/2026 (data de início fixa,
# confirmada pelo Vitório) — lances antes disso não contam pra liga.
INICIO_TEMPORADA = '2026-09-28'
# Multiplicadores oficiais da Champions (vendedor, supervisor, gerente e filial; negativos continuam 1x)
MULTIPLICADORES_DIA = {
    '2026-12-04': 2,  # Sexta Maluca — Rodada 1
    '2026-12-14': 2,  # Semana Final — Seg 14/12
    '2026-12-15': 2,  # Semana Final — Ter 15/12
    '2026-12-16': 3,  # Semana Final — Qua 16/12
    '2026-12-17': 4,  # Semana Final — Qui 17/12
    '2026-12-18': 5,  # Semana Final — Sex 18/12 Grande Final
}

def pts_possiveis_forma(forma):
    return sum(3 * MULTIPLICADORES_DIA.get(d, 1) for d, r in zip(DIAS_RODADA, forma) if r != 'J')
# FONTE DOS LANCES (decisao 04/10/2026 — rodar online, sem credencial): a API publica /api/brasileirao-lances
# (um dia por vez, ja sem duplicados). Antes dependia do `wrangler` com login do Cloudflare no PC.
# BRASILEIRAO_FONTE=wrangler volta ao jeito antigo (so para comparar).
import os
def _dias_desde(inicio):
    d = date.fromisoformat(inicio); hoje = (datetime.now(timezone.utc) - timedelta(hours=3)).date(); out = []
    while d <= hoje:
        out.append(d.isoformat()); d += timedelta(days=1)
    return out
def _fetch_json_retry(url, timeout=60, tentativas=4, label=''):
    atrasos = [3, 8, 15]
    ultimo_erro = None
    for i in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode('utf-8'))
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as e:
            ultimo_erro = e
            if i + 1 < tentativas:
                espera = atrasos[min(i, len(atrasos) - 1)]
                print(f"  [retry {i+1}/{tentativas-1}] {label or url}: {e} -> aguardando {espera}s")
                time.sleep(espera)
    raise RuntimeError(f"falha apos {tentativas} tentativas ({label or url}): {ultimo_erro}")

_EXTRATO = {}
def carregar_lances_api():
    lances = []
    for dia in _dias_desde(INICIO_TEMPORADA):
        if date.fromisoformat(dia).weekday() >= 5 or dia in FERIADOS_2026:
            continue  # so dia util conta como jogo
        j = _fetch_json_retry(f'https://ceven-cftv-matrix.pages.dev/api/brasileirao-lances?dia={dia}', timeout=60, tentativas=4, label=f'lances {dia}')
        if 'lances' not in j:
            raise RuntimeError(f'resposta sem lances para {dia}: {str(j)[:120]}')
        for l in j['lances']:
            l['dia'] = dia
            lances.append(l)
        print(f"  {dia}: {len(j['lances'])} lances (duplicados ja removidos pela API: {j.get('duplicados_removidos', 0)})")
    return lances
try:
    if os.environ.get('BRASILEIRAO_FONTE') == 'wrangler':
        cmd = f'npx wrangler d1 execute ceven_noc_d1 --remote --json --command "SELECT dia, filial, chave, nivel, rca, vendedor, supervisor, cliente, motivo, dias_sem_compra FROM tv_lances WHERE dia >= \'{INICIO_TEMPORADA}\' AND nivel != \'marker\'"'
        res = subprocess.check_output(cmd, shell=True, text=True, stderr=subprocess.STDOUT)
        d1_data = json.loads(res)[0]['results']
    else:
        d1_data = carregar_lances_api()
    print(f"Total lances no D1: {len(d1_data)}")
    # Um mesmo lance pode estar gravado duas vezes: pela TV da matriz (filial MTZ, chave com prefixo
    # "SIG|") e pela TV de filial/cron (filial real, chave sem prefixo). Conta cada lance UMA vez.
    # Identidade = dia + filial real + chave sem prefixo (a filial entra para nao juntar lances de
    # supervisor de filiais diferentes). Mesma regra de functions/api/brasileirao-lances.js.
    import re
    _vistos = {}
    for _l in d1_data:
        _ch = str(_l.get('chave') or '')
        _m = re.match(r'^([A-Z]{3})\|', _ch)
        _pre = _m.group(1) if _m else None
        _fil = _l.get('filial') or ''
        _fil_real = _pre if (_fil == 'MTZ' and _pre) else (_fil or _pre or '')
        _canon = re.sub(r'^[A-Z]{3}\|', '', _ch)
        _id = (_l.get('dia'), _fil_real, _canon)
        if _id not in _vistos or (_fil != 'MTZ' and _vistos[_id].get('filial') == 'MTZ'):
            _vistos[_id] = _l
    duplicados_removidos = len(d1_data) - len(_vistos)
    d1_data = list(_vistos.values())
    # SIMULACAO (nao e o padrao): BRASILEIRAO_SEM_IMP_GPS=1 tira os impedimentos de GPS da liga, so para comparar o efeito.
    # Motivo (auditoria 05/10/2026): o check-out do palm vem com ponto-padrao/GPS parado em ~metade das visitas.
    # PADRAO (decisao do Vitorio, 05/10/2026): impedimento de GPS anterior a 06/10 nao conta na liga (sem comprovacao).
    # BRASILEIRAO_COM_IMP_GPS_ANTIGO=1 traz de volta, so para comparar.
    if os.environ.get('BRASILEIRAO_COM_IMP_GPS_ANTIGO') != '1':
        _antes = len(d1_data)
        # GPS: so a partir de 06/10. Devolucao: so conta com a prova gravada (motivo oficial em obs), em qualquer dia.
        d1_data = [l for l in d1_data if not (
            (str(l.get('dia') or '') < '2026-10-06' and re.search(r'(^|\|)imp\|gps\|', str(l.get('chave') or '')))
            or (re.search(r'(^|\|)(ver_dev|golcontra_dev)\|', str(l.get('chave') or '')) and (
                'motivo oficial' not in str(l.get('obs') or '')
                or ' | R$ 0 | ' in str(l.get('obs') or '')
                or ('golcontra_dev' in str(l.get('chave') or '') and not re.search(r'SEM DINHEIRO|COND.{1,3}PAGTO|EMITIU COD|PEDIDO DUPLICADO|RECUSOU MERC|PRECO DIFERENTE', str(l.get('obs') or ''))))))]
        print(f'Impedimentos de GPS antigos (sem comprovacao) fora da liga: {_antes - len(d1_data)} de {_antes}')
    print(f"Duplicados removidos: {duplicados_removidos} | lances únicos: {len(d1_data)}")
except Exception as e:
    # NUNCA sobrescrever o dataset publicado com dado vazio/zerado por falha de consulta
    # (ex.: secret do Cloudflare ausente, D1 fora do ar) — regra "nunca inventar dado"
    # também vale para "nunca apagar dado real por engano". Aborta sem tocar no JSON.
    print(f"❌ Erro ao buscar os lances: {e}")
    print("Abortando SEM gravar public/dados_brasileirao.json — mantendo o dataset publicado anterior.")
    sys.exit(1)

FILIAIS_VALIDAS = ['TBL', 'TPH', 'TCV', 'ABC', 'API', 'TSJ', 'TBE', 'TPA', 'MCD', 'TCA', 'TCG']

# 1. Carregar mapa de vendedores/supervisores/gerentes — 100% online, via /api/tv-mostra (mesma
# fonte que a TV/CFTV usa). NUNCA mais dependente de analises/pedidos_historico_ceven.db (SQLite
# local) — violava a premissa online (ver PREMISSA_ONLINE.md), achado em 28/09/2026.
rca_map = {}
ocultos_fora = 0
# canal do SUPERVISOR = maioria de TODOS os vendedores dele na equipe (inclusive representantes, que nao disputam a Liga mas definem de qual liga o supervisor e)
CANAL_EQUIPE_TODOS = {}   # (filial, supervisor) -> {'AS': n, 'VAREJO': n}
try:
    mostra_json = _fetch_json_retry('https://ceven-cftv-matrix.pages.dev/api/tv-mostra', timeout=25, tentativas=3, label='tv-mostra')
    for fil, itens in mostra_json.get('filiais', {}).items():
        fil_canonica = fil.split('_')[0]  # SIGLA_GRUPO -> SIGLA (ver functions/_lib/xlsx_mostra.js)
        for item in itens:
            rca_id = str(item['rca'])
            # Quem a equipe OCULTA (mostra: false — cadastro de teste, inativo, "GERENTE X"...) NAO disputa o Brasileirao:
            # mesma regra das TVs e do WhatsApp ("quem aparece = equipe"). Decisao do Vitorio, 04/10/2026.
            if item.get('mostra') is False:
                ocultos_fora += 1
                continue
            # REPRESENTANTE (tipo R do DEPARA) e PROMOTOR (tipo P) NAO participam do Brasileirao (Vitorio, 12/10/2026: "se tomar cartao por nao fazer rota pode ate me processar").
            # Tambem sai quem tem a flag participa.liga = false na Gestao. Eles aparecem nos paineis (meta/vendas), nunca na Liga.
            _vinc = str(item.get('vinculo') or '').upper()
            if not _vinc.startswith('PROMO') and str(item.get('canal', '')).upper() not in ('SUP', 'GER', '') and item.get('supervisor'):
                _cc = CANAL_EQUIPE_TODOS.setdefault((fil_canonica, item.get('supervisor', '')), {'AS': 0, 'VAREJO': 0})
                _cc['AS' if str(item.get('canal', '')).upper() in ('AS', 'PET AS') else 'VAREJO'] += 1
            # 13/10/2026: o juridico LIBEROU o representante (Vitorio: "tira a trava dos representantes... respeitar varejo e AS"): ele disputa a Liga do canal dele. Promotor continua fora.
            if _vinc.startswith('PROMO') or (isinstance(item.get('participa'), dict) and item['participa'].get('liga') is False):
                ocultos_fora += 1
                continue
            # contas de SUPERVISOR e de GERENTE (canal real do CEVEN = SUP/GER) nao sao vendedores: ficam fora da liga (grupos de negocio de 22/09/2026)
            if str(item.get('canal', '')).upper() in ('SUP', 'GER'):
                ocultos_fora += 1
                continue
            rca_map[rca_id] = {
                'nome': item['nome'], 'filial': fil_canonica, 'sup': item.get('supervisor', ''),
                'gerente': item.get('gerente', ''),
                # CANAL DA LIGA (Vitorio, 07/10/2026): AS (Autosservico) joga por SEMANA e tem tabelas proprias; todo o resto e VAREJO
                'canal': 'AS' if str(item.get('canal', '')).upper() in ('AS', 'PET AS') else 'VAREJO'
            }
except Exception as e:
    print(f"❌ Erro ao carregar /api/tv-mostra: {e}")
    print("Abortando SEM gravar public/dados_brasileirao.json — sem a lista de vendedores não dá pra montar o dataset.")
    sys.exit(1)
print(f"Vendedores carregados de /api/tv-mostra: {len(rca_map)} (ocultos pela equipe, fora da liga: {ocultos_fora})")

# Dias de rodada: so DIAS UTEIS (segunda a sexta) e SEM feriados nacionais — cada dia util e um jogo
# (decisao do Vitorio, 03/10/2026: sabado, domingo e feriado nao contam como jogo, mesmo que haja lance no D1).
DIAS_COM_LANCE = set(l['dia'] for l in d1_data if l.get('dia'))
DIAS_RODADA = sorted(d for d in DIAS_COM_LANCE if date.fromisoformat(d).weekday() < 5 and d not in FERIADOS_2026)
# LIGA OFICIAL (decisao do Vitorio, 06/10/2026): a liga que vale (remuneracao) comeca em 'vigente_desde' do regulamento (07/10/2026), ja com regras congeladas e dias fechados.
# O que veio antes e PRE-TEMPORADA: aparece no ranking, mas marcado como 'nao vale remuneracao'. Assim que existir o primeiro dia oficial com lance, a tabela passa a contar so os dias oficiais.
# DIA EM ANDAMENTO = 'J' (jogando) (Vitorio, 13/10/2026: "nao deixe o D, fica feio; deixe um J e vai ajustando"): ate o fechamento do dia (22h BRT), quem ainda esta com placar <= 0 aparece como
# J (nao conta jogo, nao conta derrota, nao conta ponto); assim que cai ponto vira E ou V; no fechamento o resultado e o de sempre (inclusive D).
_AGORA_BR = datetime.now(timezone.utc) - timedelta(hours=3)
HOJE_BR = _AGORA_BR.date().isoformat()
DIA_ABERTO_AGORA = (_AGORA_BR.hour * 60 + _AGORA_BR.minute) < 22 * 60
def dia_em_andamento(d):
    return d == HOJE_BR and DIA_ABERTO_AGORA
INICIO_OFICIAL = str(CONFIG_PONTOS.get('vigente_desde') or '2026-10-13')
PRE_DESDE = str(CONFIG_PONTOS.get('pre_temporada_desde') or '2026-10-05') # Vitorio, 07/10/2026: a pre-temporada conta de 05/10 ate o dia anterior ao inicio oficial (13/10/2026)
_oficiais = [d for d in DIAS_RODADA if d >= INICIO_OFICIAL]
PRE_TEMPORADA = not _oficiais
if _oficiais:
    DIAS_RODADA = _oficiais
else:
    DIAS_RODADA = [d for d in DIAS_RODADA if d >= PRE_DESDE]
print('Liga oficial desde', INICIO_OFICIAL, '| pre-temporada:', PRE_TEMPORADA)
print("Dias de rodada:", DIAS_RODADA, "| ignorados (fim de semana/feriado):", sorted(DIAS_COM_LANCE - set(DIAS_RODADA)))

# Agrupar lances por RCA e por Dia
rca_dia_lances = {}
for l in d1_data:
    rca = str(l.get('rca') or '')
    dia = l.get('dia')
    if not rca or not dia or rca == 'None':
        continue
    rca_dia_lances.setdefault(rca, {}).setdefault(dia, []).append(l)

# Dias ÚTEIS ESPERADOS de cada semana civil (seg-sex, excluindo feriados nacionais) que tocam o
# período da temporada — usado pra Semana Invicta EXIGIR a semana completa, não só os dias que já
# tiveram rodada (decisão do Vitório, 28/09/2026: "siga a logica do 5 dias uteis lembrando que
# temos feriados"). Sem isso, a 1ª segunda-feira da temporada já dava o bônus de +3 prematuramente.
def dias_uteis_esperados_da_semana(qualquer_dia_da_semana):
    dt = date.fromisoformat(qualquer_dia_da_semana)
    segunda = dt - timedelta(days=dt.weekday())  # weekday(): segunda=0
    dias = []
    for i in range(5):  # segunda a sexta
        d = segunda + timedelta(days=i)
        iso = d.isoformat()
        if iso not in FERIADOS_2026:
            dias.append(iso)
    return dias

SEMANAS_DA_TEMPORADA = sorted(set(f"{date.fromisoformat(d).isocalendar()[0]}-W{date.fromisoformat(d).isocalendar()[1]:02d}" for d in DIAS_RODADA))
DIAS_UTEIS_ESPERADOS_POR_SEMANA = {}
for d in DIAS_RODADA:
    dt = date.fromisoformat(d)
    semana_key = f"{dt.isocalendar()[0]}-W{dt.isocalendar()[1]:02d}"
    if semana_key not in DIAS_UTEIS_ESPERADOS_POR_SEMANA:
        DIAS_UTEIS_ESPERADOS_POR_SEMANA[semana_key] = dias_uteis_esperados_da_semana(d)

# 2. Julgar cada RODADA (dia) de cada VENDEDOR pela soma real de pontos dos lances do dia.
vendedores_lista = []
resultado_dia_vendedor = {}  # (rca, dia) -> 'V'/'E'/'D' — usado pra agregar supervisor/filial/gerente
for rca, meta in rca_map.items():
    fil = meta['filial']
    if fil not in FILIAIS_VALIDAS:
        continue

    dias_map = rca_dia_lances.get(rca, {})
    vitorias = empates = derrotas = 0
    pts_tabela = 0
    gp_total = gc_total = 0  # "Gols Pró" = soma de pontos positivos; "Gols Contra" = soma de pontos negativos (em módulo)
    forma = []
    super_pedidos = inativos_resgatados = 0
    streak_atual = max_streak = 0
    bonus_acoes = 0   # 29/11/2026 (Vitorio): ponto extra de acao especial/acelerador vai DIRETO na classificacao, nao no placar do dia

    for d in DIAS_RODADA:
        lances = dias_map.get(d, [])
        score_dia = 0
        for l in lances:
            ch = l.get('chave', '')
            if 'gol_super' in ch:
                super_pedidos += 1
            if 'gol_inativo' in ch:
                inativos_resgatados += 1
            # PONTOS = os do endpoint (os MESMOS que o popup da TV mostra). Antes o gerador recalculava pela config e nao achava as chaves reais
            # (pen|..., vis10, ven10): 1.157 penaltis (-6), 400 vermelhos de rota (-10) e 87 amarelos (-3) valiam 0 no ranking (achado 05/10/2026).
            _pts_api = l.get('pontos')
            if isinstance(_pts_api, (int, float)):
                v = _pts_api
            else:
                _v_base = valor_lance(ch, l.get('nivel'))
                _mult = MULTIPLICADORES_DIA.get(d, 1)
                v = _v_base * _mult if (_mult > 1 and _v_base > 0) else _v_base
            if 'gol_acao' in ch:
                bonus_acoes += v   # acelerador: soma na tabela (abaixo), fica como lance so de prova
                continue
            score_dia += v
            if v > 0:
                gp_total += v
            elif v < 0:
                gc_total += -v

        resultado, pts = julgar_pelo_score(score_dia)
        if resultado == 'D' and dia_em_andamento(d):
            resultado, pts = 'J', 0   # jogando: ainda sem pontuacao no dia aberto
        _mult_d = MULTIPLICADORES_DIA.get(d, 1)
        if _mult_d > 1 and pts > 0:
            pts *= _mult_d   # Multiplicador oficial do dia: Vitoria/Empate multiplicados pela cota do dia
        resultado_dia_vendedor[(rca, d)] = resultado
        if os.environ.get('BRASILEIRAO_EXTRATO'):  # 18/12/2026 auditoria final: extrato dia a dia (nao muda o calculo)
            _EXTRATO.setdefault(f'{fil}|{rca}', []).append({'dia': d, 'score_dia': score_dia, 'resultado': resultado, 'pts': pts})
        pts_tabela += pts
        forma.append(resultado)

        if resultado == 'V':
            vitorias += 1
            streak_atual += 1
            max_streak = max(max_streak, streak_atual)
        elif resultado == 'J':
            pass   # jogando: nao conta como jogo, derrota nem quebra sequencia
        else:
            streak_atual = 0
            if resultado == 'E':
                empates += 1
            else:
                derrotas += 1

    # SEM bônus por sequência diária (Vitório, 13/10/2026: "pode tirar dia a dia; ele ganha +3 apenas se gabaritar a SEMANA, sempre semana fechada").
    # O único bônus de constância é a Semana Invicta, logo abaixo. O campo continua no dado (zerado) para não quebrar telas antigas.
    bonus_constancia = 0

    # Semana Invicta (regulamento, decisão do Vitório 28/09/2026): +3 pontos extras POR SEMANA em
    # que o vendedor bateu Vitória em TODOS os dias ÚTEIS ESPERADOS da semana (seg-sex, excluindo
    # feriados nacionais) — a semana precisa estar COMPLETA em DIAS_RODADA, não só os dias que já
    # tiveram rodada até agora (sem isso, a 1ª segunda da temporada já dava o bônus prematuramente).
    semanas_invictas = 0
    for semana_key, dias_uteis in DIAS_UTEIS_ESPERADOS_POR_SEMANA.items():
        semana_completa = all(d in DIAS_RODADA for d in dias_uteis)
        if not semana_completa:
            continue  # semana ainda não terminou (ou faltam dias) — não julga ainda
        resultados_semana = [resultado_dia_vendedor.get((rca, d)) for d in dias_uteis]
        if resultados_semana and all(r == 'V' for r in resultados_semana):
            semanas_invictas += 1
    bonus_semana_invicta = semanas_invictas * 3
    pts_tabela += bonus_semana_invicta
    pts_tabela += bonus_acoes

    jogos = len(DIAS_RODADA) - forma.count('J')
    pts_possiveis = pts_possiveis_forma(forma)
    aprov = round((pts_tabela / pts_possiveis) * 100, 1) if pts_possiveis > 0 else 0

    vendedores_lista.append({
        'rca': rca, 'nome': meta['nome'], 'filial': fil, 'supervisor': meta['sup'], 'gerente': meta['gerente'], 'canal': meta['canal'],
        'jogos': jogos, 'vitorias': vitorias, 'empates': empates, 'derrotas': derrotas,
        'pts_tabela': pts_tabela, 'aprov': aprov, 'gp': gp_total, 'gc': gc_total, 'sg': gp_total - gc_total,
        'super_pedidos': super_pedidos, 'inativos_resgatados': inativos_resgatados,
        'forma': forma, 'streak': max_streak, 'bonus_constancia': bonus_constancia,
        'semanas_invictas': semanas_invictas, 'bonus_semana_invicta': bonus_semana_invicta, 'bonus_acoes': bonus_acoes
    })

# TRAVA FINAL (13/10/2026): representante e promotor NUNCA podem estar na Liga. Se algum entrar (regra nova, campo novo, bug), o gerador ABORTA sem publicar,
# em vez de publicar uma tabela com gente que nao pode ser cobrada (risco juridico apontado pelo Vitorio).
_proibidos = set()
try:
    for _f, _it in mostra_json.get('filiais', {}).items():
        for _x in _it:
            _v = str(_x.get('vinculo') or '').upper()
            if _v.startswith('PROMO') or (isinstance(_x.get('participa'), dict) and _x['participa'].get('liga') is False):   # representante liberado em 13/10/2026
                _proibidos.add(str(_x['rca']))
except Exception:
    pass
_vazou = [v['rca'] for v in vendedores_lista if str(v['rca']) in _proibidos]
if _vazou:
    print(f"❌ TRAVA: {len(_vazou)} promotor(es)/fora-da-liga entrariam na Liga: {_vazou[:10]}. Abortando SEM gravar o dataset.")
    sys.exit(1)
print(f"Trava: nenhum promotor/fora-da-liga na Liga ({len(_proibidos)} fora por regra).")
vendedores_lista.sort(key=lambda x: (x['pts_tabela'], x['vitorias'], x['sg'], x['gp'], x['inativos_resgatados']), reverse=True)
# Posicao DENTRO do canal (Varejo e AS tem tabelas separadas). A tabela do AS e a semanal (bloco 'as' abaixo); aqui AS guarda so a posicao diaria de referencia.
for _canal in ('VAREJO', 'AS'):
    _lista = [v for v in vendedores_lista if v['canal'] == _canal]
    for idx, v in enumerate(_lista):
        v['pos_brasil'] = idx + 1
    for fil in FILIAIS_VALIDAS:
        fil_vends = [v for v in _lista if v['filial'] == fil]
        fil_vends.sort(key=lambda x: (x['pts_tabela'], x['vitorias'], x['sg'], x['gp']), reverse=True)
        for idx, v in enumerate(fil_vends):
            v['pos_filial'] = idx + 1


def agrega_por_maioria(grupo_rcas, nome_chave):
    """Supervisor/Filial/Gerente jogam pela MAIORIA (>50%) da equipe em Vitória no dia — decisão
    do Vitório, 28/09/2026. Cada nível 'joga contra ele mesmo', dia a dia, igual o vendedor."""
    vitorias = empates = derrotas = 0
    pts_tabela = 0
    forma = []
    for d in DIAS_RODADA:
        resultados_dia = [resultado_dia_vendedor.get((rca, d)) for rca in grupo_rcas]
        resultados_dia = [r for r in resultados_dia if r is not None]
        if not resultados_dia:
            if dia_em_andamento(d):
                forma.append('J'); continue
            forma.append('D')
            derrotas += 1
            continue
        if dia_em_andamento(d) and not any(r in ('V', 'E') for r in resultados_dia):
            forma.append('J'); continue   # equipe ainda sem pontuacao no dia aberto
        n_vitorias = sum(1 for r in resultados_dia if r == 'V')
        if n_vitorias == 0:
            if dia_em_andamento(d):
                forma.append('J'); continue   # 13/10: equipe so com empate no dia aberto aparecia como D (TBL, TCV, TPH as 10h); D so no fechamento
            resultado, pts = 'D', FAIXAS['derrota']['pontos_tabela']
        elif n_vitorias > len(resultados_dia) / 2:
            resultado, pts = 'V', FAIXAS['vitoria']['pontos_tabela']
        else:
            resultado, pts = 'E', FAIXAS['empate']['pontos_tabela']
        _mult_d = MULTIPLICADORES_DIA.get(d, 1)
        if _mult_d > 1 and pts > 0:
            pts *= _mult_d   # Multiplicador oficial do dia (vendedor, supervisor, gerente e filial)
        forma.append(resultado)
        pts_tabela += pts
        if resultado == 'V':
            vitorias += 1
        elif resultado == 'E':
            empates += 1
        else:
            derrotas += 1
    return vitorias, empates, derrotas, pts_tabela, forma


# 3. Tabela Série A (Filiais) — pela MAIORIA dos vendedores da filial em Vitória no dia.
filiais_tabela = []
for fil in FILIAIS_VALIDAS:
    vends = [v for v in vendedores_lista if v['filial'] == fil]
    rcas_fil = [v['rca'] for v in vends]
    vitorias, empates, derrotas, pts_tabela, forma = agrega_por_maioria(rcas_fil, fil)
    tot_gp = sum(v['gp'] for v in vends)
    tot_gc = sum(v['gc'] for v in vends)
    filiais_tabela.append({
        'sigla': fil, 'total_vendedores': len(vends), 'jogos': len(DIAS_RODADA) - forma.count('J'), 'pts_tabela': pts_tabela,
        'vitorias': vitorias, 'empates': empates, 'derrotas': derrotas,
        'gp': tot_gp, 'gc': tot_gc, 'sg': tot_gp - tot_gc,
        'aprov': round((pts_tabela / max(1, pts_possiveis_forma(forma))) * 100, 1) if DIAS_RODADA else 0,
        'super_pedidos': sum(v['super_pedidos'] for v in vends),
        'inativos_resgatados': sum(v['inativos_resgatados'] for v in vends), 'forma': forma
    })
filiais_tabela.sort(key=lambda x: (x['pts_tabela'], x['vitorias'], x['sg'], x['gp']), reverse=True)
for idx, f in enumerate(filiais_tabela):
    f['pos'] = idx + 1

# 4. Tabela Gerentes — mesma lógica de maioria, agregada pelas equipes do gerente.
gerentes_tabela = []
# Gerente = FILIAL + nome (decisao do Vitorio, 03/10/2026): o mesmo primeiro nome existe em filiais diferentes
# (Fabio Machado em TBL e Fabio Colares em TPH) e NAO podem virar um gerente so.
NOME_COMPLETO_GERENTE = {('TBL', 'Fábio'): 'Fábio Machado', ('TPH', 'Fábio'): 'Fábio Colares'}
gerentes_set = sorted(set((v['filial'], v['gerente']) for v in vendedores_lista if v['gerente']))
for fil_g, g in gerentes_set:
    vends = [v for v in vendedores_lista if v['gerente'] == g and v['filial'] == fil_g]
    rcas_ger = [v['rca'] for v in vends]
    vitorias, empates, derrotas, pts_tabela, forma = agrega_por_maioria(rcas_ger, g)
    tot_gp = sum(v['gp'] for v in vends)
    tot_gc = sum(v['gc'] for v in vends)
    gerentes_tabela.append({
        'nome': NOME_COMPLETO_GERENTE.get((fil_g, g), g), 'filiais': sorted(set(v['filial'] for v in vends)), 'total_vendedores': len(vends),
        'jogos': len(DIAS_RODADA) - forma.count('J'), 'pts_tabela': pts_tabela, 'vitorias': vitorias, 'empates': empates,
        'derrotas': derrotas, 'gp': tot_gp, 'gc': tot_gc, 'sg': tot_gp - tot_gc,
        'aprov': round((pts_tabela / max(1, pts_possiveis_forma(forma))) * 100, 1) if DIAS_RODADA else 0, 'forma': forma
    })
gerentes_tabela.sort(key=lambda x: (x['pts_tabela'], x['vitorias'], x['sg']), reverse=True)
for idx, g in enumerate(gerentes_tabela):
    g['pos'] = idx + 1

# 5. Tabela Supervisores — mesma lógica de maioria, agregada pela equipe dele.
# ---------------------------------------------------------------------------
# PLUS DE LIDERANCA do supervisor (regras do Vitorio, 03-04/10/2026, em config/pontuacao_brasileirao.json):
#   Compromisso Matinal ate 10:00 (o CEVEN trava as 10:00: "feito" = feito ate as 10:00) ..... +5
#   Inicio e execucao do RET de campo (RECOMENDADO, nao obrigatorio) ...................... +5
#   So BONUS: nao atingiu = 0, sem punicao. So dias de rodada (segunda a sexta, sem feriado).
# Entradas vem de scripts/coletar_plus_lideranca.js (scratch/plus_inputs.json). Sem o arquivo, ou supervisor que o
# CEVEN nao devolveu => plus_lideranca = None (a tela mostra "—"). NUNCA inventa: Fair Play so conta se o banco de
# devolucoes cobre o dia; senao fica pendente (None) e o total marca plus_pendente.
# ---------------------------------------------------------------------------
import re as _re, unicodedata as _ud
def _norm_nome(n):
    n = _re.sub(r'^CLT\s*-\s*', '', str(n or ''), flags=_re.I)
    n = _re.sub(r'^CLT\s+', '', n, flags=_re.I)
    n = _ud.normalize('NFD', n)
    n = ''.join(c for c in n if _ud.category(c) != 'Mn').upper()
    return _re.sub(r'\s+', ' ', _re.sub(r'[^A-Z ]', '', n)).strip()

PLUS_PONTOS = {'compromisso': 5, 'ret': 5}
try:
    _cfg_plus = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'config', 'pontuacao_brasileirao.json'), encoding='utf-8'))['plus_lideranca_supervisor']
    PLUS_PONTOS = {'compromisso': _cfg_plus['compromisso_matinal_ate_10h00']['pontos'], 'ret': _cfg_plus['ret_inicio_e_execucao']['pontos']}
except Exception as _e:
    print('Aviso: pontos do Plus lidos do padrao (config ausente):', _e)

PLUS_INPUTS = None
_plus_path = os.environ.get('BRASILEIRAO_PLUS_INPUTS') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plus_inputs.json')
if os.path.exists(_plus_path):
    try:
        PLUS_INPUTS = json.load(open(_plus_path, encoding='utf-8'))
        print('Plus: entradas carregadas de', _plus_path, '|', len(PLUS_INPUTS.get('supervisores', {})), 'supervisores')
    except Exception as _e:
        print('Aviso: plus_inputs.json ilegivel, Plus fica "—":', _e)
else:
    print('Plus: sem plus_inputs.json — coluna Plus fica "—" (rode scripts/coletar_plus_lideranca.js)')

def calcula_plus(fil, nome):
    """Devolve (total, detalhe, pendente) ou (None, None, None) se nao houver dado real."""
    if not PLUS_INPUTS:
        return None, None, None
    info = PLUS_INPUTS.get('supervisores', {}).get(f"{fil}|{_norm_nome(nome)}")
    if not info:
        return None, None, None
    total, pendente, detalhe = 0, False, {}
    for d in DIAS_RODADA:
        mult = (globals().get('MULTIPLICADORES_DIA') or {}).get(d, 1)
        comp = (PLUS_PONTOS['compromisso'] * mult) if info.get('compromisso', {}).get(d) else 0
        ret = (PLUS_PONTOS['ret'] * mult) if info.get('ret', {}).get(d) else 0
        detalhe[d] = {'compromisso': comp, 'ret': ret}
        total += comp + ret
    return total, detalhe, pendente


sups_tabela = []
# "GERENTE MCD" / "GERENTE TPH" etc. NAO sao supervisores: sao vendedores ligados direto ao gerente (sem supervisor).
# Decisao do Vitorio, 03/10/2026: ficam FORA da Liga dos Supervisores; os vendedores continuam no ranking de vendedores
# e contam na equipe do gerente.
def eh_supervisor_de_verdade(nome):
    n = str(nome).strip().upper()
    # "GERENTE <FILIAL>", "RCAS INATIVOS" e "VENDA EMPRESA (INTERNO)" nao sao pessoas/supervisores (decisao do Vitorio, 04/10/2026)
    return not (n.startswith('GERENTE ') or n.startswith('RCAS INATIVOS') or n.startswith('VENDA EMPRESA'))
# CANAL DO SUPERVISOR = o da MAIORIA dos vendedores dele (Vitorio, 13/10/2026: "Alessandro e supervisor de AS, de onde colocou ele no Varejo?"): ele tem 4 vendedores AS e 1 VJ
# e aparecia nas duas ligas. Cada supervisor joga em UMA liga so; o vendedor minoritario continua na tabela de vendedores, mas nao entra no time do supervisor.
_cont_canal = {}
for v in vendedores_lista:
    if v['supervisor'] and eh_supervisor_de_verdade(v['supervisor']):
        _k = (v['filial'], v['supervisor'])
        _cont_canal.setdefault(_k, {}).setdefault(v['canal'], 0)
        _cont_canal[_k][v['canal']] += 1
def _canal_do_supervisor(k):
    c = CANAL_EQUIPE_TODOS.get(k) or _cont_canal[k]
    return max(c.items(), key=lambda kv: (kv[1], kv[0] == 'VAREJO'))[0]   # empate: Varejo
sups_set = set((k[0], k[1], _canal_do_supervisor(k)) for k in _cont_canal)
for fil, s, canal_s in sorted(sups_set):
    vends = [v for v in vendedores_lista if v['filial'] == fil and v['supervisor'] == s and v['canal'] == canal_s]
    if not vends:
        continue
    rcas_sup = [v['rca'] for v in vends]
    vitorias, empates, derrotas, pts_tabela, forma = agrega_por_maioria(rcas_sup, s)
    tot_gp = sum(v['gp'] for v in vends)
    plus_total, plus_detalhe, plus_pendente = calcula_plus(fil, s)
    tot_gc = sum(v['gc'] for v in vends)
    sups_tabela.append({
        'supervisor': s, 'filial': fil, 'canal': canal_s, 'gerente': vends[0]['gerente'], 'total_vendedores': len(vends),
        'jogos': len(DIAS_RODADA) - forma.count('J'), 'pts_tabela': pts_tabela, 'vitorias': vitorias, 'empates': empates,
        'derrotas': derrotas, 'gp': tot_gp, 'gc': tot_gc, 'sg': tot_gp - tot_gc,
        'aprov': round((pts_tabela / max(1, pts_possiveis_forma(forma))) * 100, 1) if DIAS_RODADA else 0, 'forma': forma,
        'plus_lideranca': plus_total, 'plus_detalhe': plus_detalhe, 'plus_pendente': plus_pendente
    })
# ACOES ESPECIAIS (28/11/2026, Vitorio: Goleada Relampago — supervisor ganha +1 ponto NA TABELA a cada 20 clientes da equipe que nao tinham comprado no mes).
# Fonte: /api/acao-especial?bonus=1 (calculado no site, so dias uteis). Sem a API: segue sem bonus (nunca inventa).
try:
    _bonus = _fetch_json_retry('https://ceven-cftv-matrix.pages.dev/api/acao-especial?bonus=1', timeout=30, tentativas=3, label='acoes especiais').get('supervisores', {})
except Exception as _e:
    print('Acoes especiais indisponiveis:', _e)
    _bonus = {}
for _s in sups_tabela:
    _b = int(_bonus.get(f"{_s['filial']}|{_s['supervisor']}", 0) or 0)
    _s['bonus_acoes'] = _b
    if _b:
        _s['pts_tabela'] += _b
print('Acoes especiais: bonus de tabela para', sum(1 for _s in sups_tabela if _s.get('bonus_acoes')), 'supervisores')
# O PLUS NAO SOMA PONTOS: e criterio de DESEMPATE (decisao do Vitorio, 04/10/2026). Ordem: pontos do time (V/E/D),
# depois Plus de Lideranca acumulado, depois vitorias, depois saldo de gols. Supervisor sem Plus (sem dado) conta 0.
sups_tabela.sort(key=lambda x: (x['pts_tabela'], x['plus_lideranca'] or 0, x['vitorias'], x['sg']), reverse=True)
_pos_canal = {}
for s in sups_tabela:
    _pos_canal[s['canal']] = _pos_canal.get(s['canal'], 0) + 1
    s['pos'] = _pos_canal[s['canal']]  # posicao dentro do canal

# =====================================================================================================================
# LIGA AS (Autosservico) — SEMANAL, MESMO RACIOCINIO DO VAREJO (Vitorio e o Diretor, 07/10/2026: "o AS vai contar os gols por semana, mesmo racional").
# A SEMANA e o jogo (1: dias 1-7 · 2: dias 8-14 · 3: dias 15-20 · 4: dias 21-fim). Placar da semana = lances da semana + faseamento da semana (20/40/60/110% = 10/20/30/40)
# + bonus que caiu nela (100% da meta ate o dia 15 = +50; ate o dia 25 = +25). Resultado pelas MESMAS faixas do Varejo: mais de 10 = Vitoria (3 pts de tabela), 1 a 10 = Empate (1), 0 ou menos = Derrota (0).
# Supervisor AS = pela MAIORIA da equipe em Vitoria na semana (igual ao Varejo); o faseamento/bonus da equipe aparece como desempate e informacao. O faseamento vem de /api/liga-as.
# Lances que NAO valem no AS (dependem do horario ou das visitas do DIA; o AS visita um dia e vende em outro): amarelo 10h, vermelho de abandono, relampago, acrescimos, meta do 1o tempo,
# hat-trick diario, maquina de conversao e goleada. Ver docs/LIGA_AS_DECISOES.md.
# =====================================================================================================================
import calendar
AS_SEMANAS_FIXAS = [(1, 1, 7), (2, 8, 14), (3, 15, 20), (4, 21, 31)]  # (n, dia inicial, dia final) — ate outubro/2026
AS_LANCES_FORA = ('ven10', 'vis10', 'vis11', 'gol_relampago', 'gol_acrescimos', 'gol_meta1t', 'gol_hattrick', 'hattrick', 'gol_conversao', 'gol_goleada', 'gol_campeao')
def semana_as(dia_iso):
    d = int(dia_iso[8:10])
    for n, di, df in AS_SEMANAS:
        if d <= df:
            return n
    return AS_SEMANAS[-1][0]
MES_AS = (datetime.now(timezone.utc) - timedelta(hours=3)).strftime('%Y-%m')
_HOJE_BR = (datetime.now(timezone.utc) - timedelta(hours=3)).date().isoformat()
_ULT_MES_AS = calendar.monthrange(int(MES_AS[:4]), int(MES_AS[5:7]))[1]
# SEMANAS DE TRABALHO DO AS (Vitorio, 15/10/2026 — vale ja, desde o inicio da liga). Mesma conta de functions/_lib/liga_as.js (semanasAS):
# semana = segunda a sexta sem feriado; pedaco com 3 dias uteis ou menos se junta a vizinha (o primeiro com o seguinte, os demais com o anterior);
# vitoria da semana = placar acima de 2 pontos por dia util (5 dias = acima de 10). Faseamento proporcional vem pronto de /api/liga-as.
AS_SEMANAS_NOVAS_DESDE = '2026-10'   # Vitorio, 15/10/2026: vale ja nesta semana
def semanas_as_do_mes(mes):
    a, m = int(mes[:4]), int(mes[5:7]); ult = calendar.monthrange(a, m)[1]
    blocos, atual = [], None
    for d in range(1, ult + 1):
        dt = date(a, m, d); iso = dt.isoformat()
        if dt.weekday() == 0 or atual is None:
            atual = {'dias': [], 'de': d, 'ate': d}; blocos.append(atual)
        atual['ate'] = d
        if dt.weekday() < 5 and iso not in FERIADOS_2026:
            atual['dias'].append(iso)
    L = [b for b in blocos if b['dias']]
    i = 0
    while i < len(L) and len(L) > 1:
        if len(L[i]['dias']) >= 4:
            i += 1; continue
        j = 1 if i == 0 else i - 1
        alvo, b = L[j], L[i]
        alvo['dias'] = alvo['dias'] + b['dias'] if j < i else b['dias'] + alvo['dias']
        alvo['de'] = min(alvo['de'], b['de']); alvo['ate'] = max(alvo['ate'], b['ate'])
        L.pop(i); i = 0
    return [(n + 1, b['de'], (ult if n == len(L) - 1 else b['ate']), len(b['dias'])) for n, b in enumerate(L)]
def meses_entre(m_ini, m_fim):
    out, a, m = [], int(m_ini[:4]), int(m_ini[5:7])
    af, mf = int(m_fim[:4]), int(m_fim[5:7])
    while (a, m) <= (af, mf):
        out.append(f"{a:04d}-{m:02d}")
        m += 1
        if m > 12: a, m = a + 1, 1
    return out
def semana_as_na_lista(sems, dia_iso):
    d = int(dia_iso[8:10])
    for n, di, df, _du in sems:
        if d <= df:
            return n
    return sems[-1][0]
def julgar_semana_as_lim(score, lim):
    if lim is None:
        return julgar_pelo_score(score)
    if score > lim:
        return 'V', FAIXAS['vitoria']['pontos_tabela']
    if score >= FAIXAS['empate']['min_pontos']:
        return 'E', FAIXAS['empate']['pontos_tabela']
    return 'D', FAIXAS['derrota']['pontos_tabela']
def tipo_do_lance(chave):
    return re.sub(r'^[A-Z]{3}\|', '', str(chave or '')).split('|')[0]
MESES_AS = meses_entre(INICIO_OFICIAL[:7], MES_AS)
_SEM_ATUAL = semanas_as_do_mes(MES_AS)
AS_SEMANAS = [(n, di, df) for n, di, df, _du in _SEM_ATUAL]
AS_VITORIA_ACIMA = {n: 2 * du for n, di, df, du in _SEM_ATUAL}
bloco_as = {'mes': MES_AS, 'meses': MESES_AS, 'vale_desde': INICIO_OFICIAL, 'lances_fora': list(AS_LANCES_FORA), 'semanas': [
    {'n': n, 'de': di, 'ate': df, 'vitoria_acima_de': AS_VITORIA_ACIMA.get(n, 10)} for n, di, df in AS_SEMANAS]}
try:
    # ACUMULADO DA TEMPORADA AS (desde out/2026, INICIO_OFICIAL 13/10): soma todos os meses da temporada sem perder os pontos do mes passado
    _vend_acc = {}
    _sup_meta = {}
    _sup_sems_acc = {}
    _seq_sem = 0
    for _m_as in MESES_AS:
        req = urllib.request.Request(f'https://ceven-cftv-matrix.pages.dev/api/liga-as?mes={_m_as}', headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=60) as resp:
            _api_as = json.loads(resp.read().decode('utf-8'))
        if 'vendedores' not in _api_as:
            raise RuntimeError(f"{_m_as}: " + str(_api_as)[:160])
        if _m_as == MES_AS:
            bloco_as['regras'] = _api_as.get('regras')
        _sems_m = semanas_as_do_mes(_m_as) if _m_as >= AS_SEMANAS_NOVAS_DESDE else [(n, di, df, 5) for n, di, df in AS_SEMANAS_FIXAS]
        _ult_m = calendar.monthrange(int(_m_as[:4]), int(_m_as[5:7]))[1]
        _lan_sem = {}
        for _rca, _dias in rca_dia_lances.items():
            for _d, _ls in _dias.items():
                if _d not in DIAS_RODADA or not _d.startswith(_m_as):
                    continue
                _n = semana_as_na_lista(_sems_m, _d)
                _dev_cli = {}
                for _l in _ls:
                    if _l.get('nivel') in ('golcontra', 'vermelho') and tipo_do_lance(_l.get('chave')) not in AS_LANCES_FORA and _l.get('cliente') and isinstance(_l.get('pontos'), (int, float)):
                        _kc = str(_l.get('cliente_id') or _l.get('cliente'))
                        if _kc not in _dev_cli or _l['pontos'] < _dev_cli[_kc]['pontos']:
                            _dev_cli[_kc] = _l
                _dev_vale = set(id(x) for x in _dev_cli.values())
                for _l in _ls:
                    if tipo_do_lance(_l.get('chave')) in AS_LANCES_FORA:
                        continue
                    if _l.get('nivel') in ('golcontra', 'vermelho') and _l.get('cliente') and id(_l) not in _dev_vale:
                        continue
                    _p = _l.get('pontos')
                    if isinstance(_p, (int, float)):
                        _lan_sem.setdefault(_rca, {})[_n] = _lan_sem.setdefault(_rca, {}).get(_n, 0) + _p
        _sem_info_m = []
        for _n, _di, _df, _du in _sems_m:
            _ini = f"{_m_as}-{_di:02d}"; _fim = f"{_m_as}-{min(_df, _ult_m):02d}"
            _jogada = (_ini <= _HOJE_BR and _fim >= INICIO_OFICIAL)
            _aberta = (HOJE_BR < _fim or (HOJE_BR == _fim and DIA_ABERTO_AGORA))
            _lim = (2 * _du) if _m_as >= AS_SEMANAS_NOVAS_DESDE else None
            _sem_info_m.append((_n, _di, _df, _du, _jogada, _aberta, _lim))
        _seq_base = _seq_sem
        for v in _api_as['vendedores']:
            _m = rca_map.get(str(v['rca']))
            if not _m or _m['canal'] != 'AS' or v['filial'] not in FILIAIS_VALIDAS:
                continue
            _kv = f"{v['filial']}|{v['rca']}"
            _fases, _bonus = v.get('fases') or [], v.get('bonus') or []
            _acc = _vend_acc.setdefault(_kv, {
                'rca': str(v['rca']), 'nome': v['nome'], 'filial': v['filial'], 'supervisor': _m['sup'], 'gerente': _m['gerente'],
                'semanas': [], 'pts_lances': 0, 'pts_faseamento': 0, 'pts_bonus': 0, 'meta_mes': None, 'pct_hoje': None, 'fases': [], 'bonus': []
            })
            if _m_as == MES_AS:
                _acc['nome'] = v['nome']; _acc['supervisor'] = _m['sup']; _acc['gerente'] = _m['gerente']
                _acc['meta_mes'] = v.get('meta_mes'); _acc['pct_hoje'] = v.get('pct_hoje'); _acc['fases'] = _fases; _acc['bonus'] = _bonus
            for _loc_i, (_n, _di, _df, _du, _jogada, _aberta, _lim) in enumerate(_sem_info_m):
                if not _jogada and _m_as != MES_AS:
                    continue
                pl = _lan_sem.get(str(v['rca']), {}).get(_n, 0)
                pf = sum(f['ganhou'] for f in _fases if f.get('data') and str(f['data']).startswith(_m_as) and semana_as_na_lista(_sems_m, f['data']) == _n)
                pb = sum(b['ganhou'] for b in _bonus if b.get('quando') and str(b['quando']).startswith(_m_as) and semana_as_na_lista(_sems_m, b['quando']) == _n)
                score = pl + pf + pb
                res, pt = (julgar_semana_as_lim(score, _lim) if _jogada else (None, 0))
                if _jogada and res == 'D' and _aberta:
                    res, pt = 'J', 0
                _acc['semanas'].append({
                    'n': _seq_base + _loc_i + 1, 'mes': _m_as, 'semana_mes': _n, 'de': _di, 'ate': _df,
                    'pts_lances': pl, 'pts_faseamento': pf, 'pts_bonus': pb, 'score': score,
                    'jogada': _jogada, 'resultado': res, 'pts_tabela': pt
                })
                _acc['pts_lances'] += pl; _acc['pts_faseamento'] += pf; _acc['pts_bonus'] += pb
        _seq_sem += sum(1 for _x in _sem_info_m if _x[4] or _m_as == MES_AS)
        for sp in _api_as.get('supervisores', []):
            _cc = CANAL_EQUIPE_TODOS.get((sp['filial'], sp['supervisor'])) or _cont_canal.get((sp['filial'], sp['supervisor'])) or {}
            if _cc.get('VAREJO', 0) > _cc.get('AS', 0):
                continue
            _ks = f"{sp['filial']}|{sp['supervisor']}"
            _sm = _sup_meta.setdefault(_ks, {'filial': sp['filial'], 'supervisor': sp['supervisor'], 'vendedores': sp.get('vendedores', 0), 'com_meta': sp.get('com_meta', 0), 'meta_mes': None, 'pct_hoje': None, 'fases': [], 'bonus': [], 'pontos_faseamento_total': 0})
            _sm['pontos_faseamento_total'] += sp.get('pontos', 0) or 0
            if _m_as == MES_AS:
                _sm['vendedores'] = sp.get('vendedores', _sm['vendedores']); _sm['com_meta'] = sp.get('com_meta', _sm['com_meta'])
                _sm['meta_mes'] = sp.get('meta_mes'); _sm['pct_hoje'] = sp.get('pct_hoje'); _sm['fases'] = sp.get('fases'); _sm['bonus'] = sp.get('bonus')
            _eq_m = [x for x in _vend_acc.values() if x['filial'] == sp['filial'] and x['supervisor'] == sp['supervisor']]
            _slist = _sup_sems_acc.setdefault(_ks, [])
            for _n, _di, _df, _du, _jogada, _aberta, _lim in _sem_info_m:
                if not _jogada:
                    continue
                rs = [sw['resultado'] for x in _eq_m for sw in x['semanas'] if sw.get('mes') == _m_as and sw.get('semana_mes') == _n and sw['resultado'] is not None]
                nv = sum(1 for r in rs if r == 'V')
                if (not rs or nv == 0) and _aberta:
                    res, pt = 'J', 0
                elif not rs or nv == 0:
                    res, pt = 'D', FAIXAS['derrota']['pontos_tabela']
                elif nv > len(rs) / 2:
                    res, pt = 'V', FAIXAS['vitoria']['pontos_tabela']
                else:
                    res, pt = 'E', FAIXAS['empate']['pontos_tabela']
                _slist.append({'n': len(_slist) + 1, 'mes': _m_as, 'semana_mes': _n, 'resultado': res, 'vitorias_equipe': nv, 'total': len(rs), 'pts_tabela': pt})

    _vend_as = []
    for _acc in _vend_acc.values():
        _jog = [s for s in _acc['semanas'] if s['jogada'] and s['resultado'] != 'J']
        _pts_tab = sum(s['pts_tabela'] for s in _jog)
        _vend_as.append({
            **_acc,
            'jogos': len(_jog),
            'vitorias': sum(1 for s in _jog if s['resultado'] == 'V'),
            'empates': sum(1 for s in _jog if s['resultado'] == 'E'),
            'derrotas': sum(1 for s in _jog if s['resultado'] == 'D'),
            'pts_tabela': _pts_tab,
            'aprov': round(_pts_tab / (len(_jog) * 3) * 100, 1) if _jog else 0,
            'forma': [s['resultado'] for s in _acc['semanas'] if s['jogada']],
            'pontos': sum(s['score'] for s in _jog),
        })
    _vend_as.sort(key=lambda x: (x['pts_tabela'], x['vitorias'], x['pontos'], x['pct_hoje'] if x['pct_hoje'] is not None else -999), reverse=True)
    for idx, v in enumerate(_vend_as):
        v['pos_brasil'] = idx + 1
    for fil in FILIAIS_VALIDAS:
        for idx, v in enumerate([x for x in _vend_as if x['filial'] == fil]):
            v['pos_filial'] = idx + 1
    _sup_as = []
    for _ks, _sm in _sup_meta.items():
        _eq = [v for v in _vend_as if v['filial'] == _sm['filial'] and v['supervisor'] == _sm['supervisor']]
        _sems = _sup_sems_acc.get(_ks, [])
        _jog_s = [s for s in _sems if s['resultado'] != 'J']
        _pts = sum(s['pts_tabela'] for s in _jog_s)
        _vit = sum(1 for s in _jog_s if s['resultado'] == 'V')
        _emp = sum(1 for s in _jog_s if s['resultado'] == 'E')
        _der = sum(1 for s in _jog_s if s['resultado'] == 'D')
        _sup_as.append({
            'supervisor': _sm['supervisor'], 'filial': _sm['filial'], 'gerente': (_eq[0]['gerente'] if _eq else ''),
            'total_vendedores': _sm['vendedores'], 'com_meta': _sm['com_meta'],
            'meta_mes': _sm['meta_mes'], 'pct_hoje': _sm['pct_hoje'], 'fases': _sm['fases'], 'bonus': _sm['bonus'],
            'pontos_faseamento': _sm['pontos_faseamento_total'],
            'jogos': len(_jog_s), 'vitorias': _vit, 'empates': _emp, 'derrotas': _der, 'pts_tabela': _pts,
            'forma': [s['resultado'] for s in _sems], 'semanas': _sems,
            'aprov': round(_pts / (len(_jog_s) * 3) * 100, 1) if _jog_s else 0,
            'pts_lances_equipe': sum(v['pts_lances'] for v in _eq)
        })
    _sup_as.sort(key=lambda x: (x['pts_tabela'], x['pontos_faseamento'], x['vitorias'], x['pct_hoje'] if x['pct_hoje'] is not None else -999), reverse=True)
    for idx, x in enumerate(_sup_as):
        x['pos'] = idx + 1
    bloco_as['vendedores'] = _vend_as
    bloco_as['supervisores'] = _sup_as
    print(f"Liga AS: {len(_vend_as)} vendedores e {len(_sup_as)} supervisores (temporada {'+'.join(MESES_AS)})")
except Exception as _e:
    bloco_as['erro'] = str(_e)[:200]
    print('Aviso: nao consegui montar o bloco da Liga AS (as tabelas do AS ficam vazias):', _e)

# Exportar JSON Final
resultado_final = {
    'gerado_em': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
    'conceito': 'Cada Dia é um Jogo — pontuação real por tipo de lance (config/pontuacao_brasileirao.json)',
    'config_pontuacao_versao': CONFIG_PONTOS.get('atualizado_em'),
    'dias_rodada': DIAS_RODADA,
    'dias_pontuacao_dobro': sorted(k for k, m in MULTIPLICADORES_DIA.items() if m >= 2),
    'multiplicadores_dia': MULTIPLICADORES_DIA,
    'inicio_oficial': INICIO_OFICIAL,
    'pre_temporada': PRE_TEMPORADA,
    'total_lances_auditados': len(d1_data),
    'filiais': filiais_tabela,
    'gerentes': gerentes_tabela,
    'supervisores': sups_tabela,
    'vendedores': vendedores_lista,
    'as': bloco_as
}

# POSICAO NO JOGO ANTERIOR (Vitorio, 21/10/2026: "em todos os rankings, como estava ontem e como esta hoje; se subiu ou caiu quantas posicoes, sempre contra o ultimo jogo").
# Guarda a foto das posicoes de cada dia de jogo em public/brasileirao_posicoes.json (a ultima geracao do dia vale como fechamento)
# e compara com a foto do dia de jogo anterior. Pre-temporada e saidas de teste nao mexem no historico.
def _foto(r):
    a = r.get('as') or {}
    return {
        'f': {x['sigla']: x['pos'] for x in r.get('filiais') or []},
        'g': {x['nome']: x['pos'] for x in r.get('gerentes') or []},
        's': {f"{x['filial']}|{x['supervisor']}|{x.get('canal', '')}": x['pos'] for x in r.get('supervisores') or []},
        'vb': {f"{x['filial']}|{x['rca']}": x.get('pos_brasil') for x in r.get('vendedores') or []},
        'vf': {f"{x['filial']}|{x['rca']}": x.get('pos_filial') for x in r.get('vendedores') or []},
        'ab': {f"{x['filial']}|{x['rca']}": x.get('pos_brasil') for x in a.get('vendedores') or []},
        'af': {f"{x['filial']}|{x['rca']}": x.get('pos_filial') for x in a.get('vendedores') or []},
        'as': {f"{x['filial']}|{x['supervisor']}": x.get('pos') for x in a.get('supervisores') or []},
    }
def _aplica_anterior(r, ant):
    a = r.get('as') or {}
    for x in r.get('filiais') or []: x['pos_ant'] = ant['f'].get(x['sigla'])
    for x in r.get('gerentes') or []: x['pos_ant'] = ant['g'].get(x['nome'])
    for x in r.get('supervisores') or []: x['pos_ant'] = ant['s'].get(f"{x['filial']}|{x['supervisor']}|{x.get('canal', '')}")
    for x in r.get('vendedores') or []:
        k = f"{x['filial']}|{x['rca']}"; x['pos_brasil_ant'] = ant['vb'].get(k); x['pos_filial_ant'] = ant['vf'].get(k)
    for x in a.get('vendedores') or []:
        k = f"{x['filial']}|{x['rca']}"; x['pos_brasil_ant'] = ant['ab'].get(k); x['pos_filial_ant'] = ant['af'].get(k)
    for x in a.get('supervisores') or []: x['pos_ant'] = ant['as'].get(f"{x['filial']}|{x['supervisor']}")
if not PRE_TEMPORADA and not os.environ.get('BRASILEIRAO_SAIDA') and DIAS_RODADA:
    _hp = 'public/brasileirao_posicoes.json'
    try:
        with open(_hp, 'r', encoding='utf-8') as _fh: _hist = json.load(_fh)
    except Exception:
        _hist = {}
    _hoje = DIAS_RODADA[-1]
    _hist[_hoje] = _foto(resultado_final)
    _antes = sorted(d for d in _hist if d < _hoje)
    if _antes:
        _aplica_anterior(resultado_final, _hist[_antes[-1]])
        resultado_final['pos_anterior_de'] = _antes[-1]
    _hist = {d: _hist[d] for d in sorted(_hist)[-30:]}
    with open(_hp, 'w', encoding='utf-8') as _fh: json.dump(_hist, _fh, ensure_ascii=False)
    print('posicoes do jogo anterior:', resultado_final.get('pos_anterior_de', 'sem historico ainda'))

if os.environ.get('BRASILEIRAO_EXTRATO'):
    with open(os.environ['BRASILEIRAO_EXTRATO'], 'w', encoding='utf-8') as _fx: json.dump(_EXTRATO, _fx, ensure_ascii=False)
with open(os.environ.get('BRASILEIRAO_SAIDA') or 'public/dados_brasileirao.json', 'w', encoding='utf-8') as f:  # BRASILEIRAO_SAIDA so para teste
    json.dump(resultado_final, f, ensure_ascii=False, indent=2)

print("✅ Novo dataset do Brasileirão gerado com sucesso (100% online, pontuação real)!")
