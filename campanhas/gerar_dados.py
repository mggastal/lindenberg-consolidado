#!/usr/bin/env python3
"""
Gera os dados do dash de campanhas (lindenberg-consolidado/campanhas).

Baixa a planilha Leadform Lindenberg (a mesma que alimenta o Looker) e grava um
JSON compacto. A mensagem do lead nunca vai. O número da FAC é usado aqui para
marcar entradas repetidas (campo "nova") e a primeira de cada pessoa ("pri"), e
só vai no arquivo (cifrado) para os leads qualificados, para a lista de
conferência. Nome, telefone e e-mail, também só dos qualificados, entram apenas
se a chave.json foi criada com senha forte (o repositório é público: senha curta
se descobre por tentativa) ou, para testar no próprio computador, com --contatos.

Uso:
  python3 gerar_dados.py --saida dados_local.json          # baixa a planilha
  python3 gerar_dados.py --xlsx arquivo.xlsx --saida x.json

Independente do Revenue Board semanal: não lê nem altera nada dele.
"""
import argparse, datetime as dt, json, os, re, sys, tempfile, urllib.request
import openpyxl

SHEET_ID = '18HDMPHpp4Ug-jWYx2PpWG_boAqUSvnnHxKwvLU69Org'
SHEET_URL = f'https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=xlsx'
BASE = dt.date(2025, 1, 1)

PRODUTOS = {
    'EDIFÍCIO ADOLPHO LINDENBERG': 'Canário (Adolpho)',
    'PRAÇA LINDENBERG CLODOMIRO': 'Praça Itaim',
    'LINDENBERG MOEMA': 'Moema',
    'LINDENBERG GUARARÁ': 'Guarará',
    'VISTA ALTO DE PINHEIROS': 'Vista Alto de Pinheiros',
    'JOTA VILA MARIANA RESIDENCIAL': 'Jota Residencial',
    'LINDENBERG RESERVA PARAÍSO RESIDENCIAL': 'Mário Amaral',
    'STUDIOS PARAÍSO BY LINDENBERG': 'Studios Paraíso',
    'LINDENBERG ALTO DE PINHEIROS': 'Alto de Pinheiros',
    'JOTA VILA MARIANA STUDIOS': 'Jota Studio',
    'CAMPANHA DUARTE JOTA': 'Duarte Jota',
    'LINDENBERG GROENLÂNDIA 77': 'Groenlandia',
    'CAMPANHA DUARTE IBIRAPUERA': 'Duarte Ibirapuera',
    'LINDENBERG VILA MARIANA': 'Vila Mariana',
    'LINDENBERG CAMBUÍ': 'Cambuí',
}
GRUPOS = {
    'Sem perfil': 'Sem perfil', 'Sem Perfil de Compra para Produtos Lindenberg': 'Sem perfil', 'Sem Perfil': 'Sem perfil',
    'Sem interesse': 'Sem interesse', 'Desistiu da compra': 'Sem interesse', 'Não deseja receber contato': 'Sem interesse',
    'Falta de Interação': 'Sem interação', 'Não interage': 'Sem interação',
    'Não clicou na campanha': 'Não clicou',
    'Contato inválido ou errado': 'Contato inválido', 'Dados de contato inválido': 'Contato inválido', 'Dados inválidos': 'Contato inválido',
    'Fornecedor': 'Fora do público', 'Corretor de Imóveis': 'Fora do público', 'Locação': 'Fora do público',
    'Fora do Estado de SP': 'Fora do público', 'Fora do estado de SP': 'Fora do público', 'Já é cliente': 'Fora do público',
    'Comprou do concorrente': 'Com perfil, sem fit', 'Com perfil mas produto não atende': 'Com perfil, sem fit',
    'Com perfil mas fora do momento de compra': 'Com perfil, sem fit', 'Fora do momento de compra': 'Com perfil, sem fit',
    'A validade expirou': 'Expirou',
}


def txt(v):
    if v is None:
        return ''
    return ' '.join(str(v).replace('\xa0', ' ').split())


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def dia(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    s = txt(v)
    for fmt, n in (('%Y-%m-%d', 10), ('%d/%m/%Y', 10), ('%Y-%m', 7)):
        try:
            return dt.datetime.strptime(s[:n], fmt).date()
        except ValueError:
            pass
    return None


QUALIFICADAS = {'Qualificado', 'Visita Agendada', 'Visita Realizada', 'Proposta', 'Venda'}
JANELA_MIN = 60  # mesma FAC e produto até este intervalo é a mesma entrada (regra do Novos x Retorno)


def minuto(d, hora):
    m = re.search(r'(\d{1,2}):(\d\d)', hora)
    return d.toordinal() * 1440 + (int(m[1]) * 60 + int(m[2]) if m else 0)


def idx(d):
    return (d - BASE).days


class Dim:
    """Dicionário de valores; chave sem diferença de caixa/espaços."""
    def __init__(self):
        self.vals, self.pos = [], {}

    def __call__(self, v):
        v = txt(v) or '(vazio)'
        k = v.upper()
        if k not in self.pos:
            self.pos[k] = len(self.vals)
            self.vals.append(v)
        return self.pos[k]


def produto_campanha(campanha, da_planilha=''):
    """Produto a partir do nome da campanha Meta (mesmas regras do Histórico)."""
    c = campanha.upper()
    if 'CANARIO' in c or 'CANÁRIO' in c or 'ADOPLHO' in c or 'ADOLPHO' in c:
        return 'Canário (Adolpho)'
    if 'VISTA ADP' in c or 'VISTA_ADP' in c:
        return 'Vista Alto de Pinheiros'
    if 'INHAMBU' in c:
        return 'Moema'
    if 'PRAÇA ITAIM' in c or 'PRACA ITAIM' in c:
        return 'Praça Itaim'
    if 'MARIO AMARAL' in c or 'MÁRIO AMARAL' in c:
        return 'Studios Paraíso' if 'STUDIOS' in c else 'Mário Amaral'
    if 'JOTA' in c:
        return 'Jota Studio' if 'STUDIOS' in c else 'Jota Residencial'
    if 'PRONTOS NO JARDINS' in c or 'GUARARA' in c or 'GUARARÁ' in c:
        return 'Guarará'
    if '[ADP]' in c:
        return 'Alto de Pinheiros'
    if 'GROELANDIA' in c or 'GROENL' in c:
        return 'Groenlandia'
    p = txt(da_planilha).upper()
    if p:
        if 'VISTA BROOKLIN' in p: return 'Vista Brooklin'
        if 'MOEMA' in p: return 'Moema'
        if 'CLODOMIRO' in p: return 'Praça Itaim'
        if 'VISTA ALTO' in p: return 'Vista Alto de Pinheiros'
        if 'GUARAR' in p: return 'Guarará'
        if 'JOTA' in p: return 'Jota Studio' if 'STUDIOS' in p else 'Jota Residencial'
        if 'STUDIO PARA' in p: return 'Studios Paraíso'
        if 'RESERVA PARA' in p: return 'Mário Amaral'
        if 'CANÁRIO' in p or 'ADOLPHO' in p: return 'Canário (Adolpho)'
        return txt(da_planilha).title()
    return '(sem produto)'


def produto_google(conta, campanha=''):
    c = (campanha + ' | ' + conta).upper()
    if 'CANARIO' in c: return 'Canário (Adolpho)'
    if 'VISTA' in c or 'ADP2' in c: return 'Vista Alto de Pinheiros'
    if 'MOEMA' in c or 'INHAMBU' in c: return 'Moema'
    if 'CLODOMIRO' in c or 'ITAIM' in c: return 'Praça Itaim'
    if 'GUARAR' in c: return 'Guarará'
    if 'MARIO AMARAL' in c: return 'Studios Paraíso' if 'STUDIOS' in campanha.upper() else 'Mário Amaral'
    if 'JOTA' in c: return 'Jota Studio' if 'STUDIOS' in campanha.upper() else 'Jota Residencial'
    if 'ALTO DE PINHEIROS' in c: return 'Alto de Pinheiros'
    if 'CAMBU' in c: return 'Cambuí'
    if 'VILA MARIANA' in c: return 'Vila Mariana'
    return '(sem produto)'


def canal_lead(campanha, midia, plataforma, campanhas_meta):
    c = campanha.upper()
    if 'LAIS' in c or midia.upper().startswith('LAIS'):
        return 'Lais IA'
    if 'GOOGLE' in c:
        return 'Google'
    if c in campanhas_meta or c.startswith('[') or 'FORMULARIO' in c or c.startswith('CANARIO'):
        return 'Meta formulário'
    return 'Site e outros'


def ler(wb, nome):
    it = wb[nome].iter_rows(values_only=True)
    cab = [txt(h) for h in next(it)]
    col = {}
    for i, h in enumerate(cab):
        col.setdefault(h, i)
    return cab, col, it


def achar(cab, *termos):
    for i, h in enumerate(cab):
        if any(t in h.lower() for t in termos):
            return i
    return None


def dia_formulario(v):
    """Data da aba "Leads", que mistura formatos: ISO, texto americano (9/27/26) e células
    que a planilha leu como dia/mês quando o dia era até 12 (9/12 virou 9 de dezembro)."""
    if isinstance(v, dt.datetime):
        d = v.date()
        return d.replace(month=d.day, day=d.month) if d.day <= 12 else d
    s = txt(v)
    m = re.match(r'^(\d{4})-(\d\d)-(\d\d)', s)
    try:
        if m:
            hora = re.match(r'^\d{4}-\d\d-\d\dT(\d\d):(\d\d)', s)
            if hora:  # carimbo em UTC: converte para o horário de Brasília
                return (dt.datetime(int(m[1]), int(m[2]), int(m[3]), int(hora[1]), int(hora[2])) - dt.timedelta(hours=3)).date()
            return dt.date(int(m[1]), int(m[2]), int(m[3]))
        m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{2,4})', s)
        if m:
            ano = int(m[3]) + (2000 if int(m[3]) < 100 else 0)
            return dt.date(ano, int(m[1]), int(m[2]))
    except ValueError:
        pass
    return None


def ler_formularios(wb):
    """E-mail -> formulários do Meta (data, ordem, campanha, conjunto, anúncio, plataforma).
    Só é usado aqui na geração: nenhum e-mail vai para o arquivo publicado."""
    cab, col, it = ler(wb, 'Leads')
    forms = {}
    for n, r in enumerate(it):
        email = txt(r[col['Email']]).lower()
        d = dia_formulario(r[col['Data Created']])
        if email and d:
            forms.setdefault(email, []).append(
                (d, n, txt(r[col['Campaign Name']]), txt(r[col['Adset Name']]), txt(r[col['Ad Name']]), txt(r[col['Plataform']])))
    return forms


def produto_formulario(campanha):
    """Empreendimento de um formulário, pelo nome da campanha (inclui as [LV] com destino próprio).
    As mesmas regras estão na aba "Leads_idx" da planilha."""
    c = campanha.upper()
    if '[LV]' in c:
        if 'IBIRAPUERA' in c:
            return 'Duarte Ibirapuera'
        if 'JOTA' in c and 'JUL 2026' in c:
            return 'Duarte Jota'
        if 'PRONTOS' in c:
            return 'Groenlandia'
    return produto_campanha(campanha)


def formulario_da_fac(meus, d, produto):
    """O formulário que gerou a FAC: o último do MESMO empreendimento nos 2 dias anteriores;
    se não houver, o último de qualquer empreendimento até a data (1 dia de folga)."""
    antes = [x for x in meus if x[0] <= d + dt.timedelta(days=1)]
    if not antes:
        return None
    mesmo = [x for x in antes if (d - x[0]).days <= 2 and produto_formulario(x[2]) == produto]
    return max(mesmo or antes, key=lambda x: (x[0], x[1]))


def chave_forte():
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'chave.json'), encoding='utf-8') as f:
            return json.load(f).get('forte') is True
    except (OSError, ValueError):
        return False


def montar(caminho, com_contatos=False):
    wb = openpyxl.load_workbook(caminho, read_only=True, data_only=True)
    D = {k: Dim() for k in ('emp', 'mi', 'ca', 'cp', 'cj', 'an', 'pl', 'ti', 'eq', 'co', 'st', 'at', 'mo', 'gr', 'gc')}

    # ---------- Meta (investimento diário por anúncio) ----------
    cab, col, it = ler(wb, 'Campanhas Dados')
    c_emp = col.get('Empreendimento')
    agg = {}
    for r in it:
        d = dia(r[col['Date']])
        if not d:
            continue
        sp, ld = num(r[col['Spend (Cost, Amount Spent)']]), num(r[col['Action Leads']])
        if not sp and not ld:
            continue
        camp = txt(r[col['Campaign Name']])
        emp = produto_campanha(camp, r[c_emp] if c_emp is not None else '')
        k = (idx(d), D['cp'](camp), D['cj'](r[col['Adset Name']]), D['an'](r[col['Ad Name']]), D['emp'](emp))
        a = agg.setdefault(k, [0.0, 0.0])
        a[0] += sp
        a[1] += ld
    meta = {n: [] for n in ('d', 'cp', 'cj', 'an', 'emp', 'sp', 'ld')}
    for k, (sp, ld) in sorted(agg.items()):
        for n, v in zip(('d', 'cp', 'cj', 'an', 'emp'), k):
            meta[n].append(v)
        meta['sp'].append(round(sp, 2))
        meta['ld'].append(int(ld))
    campanhas_meta = {D['cp'].vals[i].upper() for i in set(meta['cp'])}

    # ---------- Google: diário se a aba existir, senão mensal ----------
    diaria = next((n for n in wb.sheetnames if n.lower().replace('á', 'a') in ('google diario', 'google daily')), None)
    google = {n: [] for n in ('d', 'emp', 'gc', 'sp', 'cv')}
    cab, col, it = ler(wb, diaria or 'Google ADS')
    i_data = achar(cab, 'date') if diaria else achar(cab, 'month')
    i_conta, i_camp, i_custo = achar(cab, 'account'), achar(cab, 'campaign'), achar(cab, 'cost')
    # "All Conversions" da aba mensal infla o Canário (conta eventos secundários): só usamos "Conversions".
    i_conv = next((i for i, h in enumerate(cab) if h.lower().startswith('conversions')), None)
    if None in (i_data, i_conta, i_custo):
        sys.exit(f'Aba do Google com colunas inesperadas: {cab}')
    for r in it:
        d = dia(r[i_data])
        if not d:
            continue
        sp = num(r[i_custo])
        cv = num(r[i_conv]) if i_conv is not None else 0
        if not sp and not cv:
            continue
        conta = txt(r[i_conta])
        camp = txt(r[i_camp]) if i_camp is not None else ''
        google['d'].append(idx(d))
        google['emp'].append(D['emp'](produto_google(conta, camp)))
        google['gc'].append(D['gc'](camp or conta))
        google['sp'].append(round(sp, 2))
        google['cv'].append(round(cv, 2))
    google['diario'] = bool(diaria)
    google['temConversoes'] = i_conv is not None

    # ---------- Leads do Sigavi (sem dados pessoais) ----------
    formularios = ler_formularios(wb)
    atrib = {'formulario': 0, 'mudou': 0, 'anterior': 0}
    cab, col, it = ler(wb, 'Sigavi Relatório')
    campos = ('d', 'emp', 'mi', 'ca', 'cp', 'cj', 'an', 'pl', 'ti', 'eq', 'co', 'st', 'at', 'mo', 'gr', 'fl', 'fac')
    L = {n: [] for n in campos}
    entradas = {}  # FAC -> [(minuto, não é "Novo Lead", linha, produto)]; o Sigavi repete a FAC a cada retorno
    contatos = {}  # FAC qualificada -> [nome, telefone, e-mail]
    plataformas = {'ig': 'Instagram', 'fb': 'Facebook', 'an': 'Audience Network', 'site': 'Site'}

    def g(r, nome):
        i = col.get(nome)
        return txt(r[i]) if i is not None and i < len(r) else ''

    for r in it:
        d = dia(r[col['Data Lead']])
        if not d:
            continue
        emp = g(r, 'Empreendimento')
        if 'TESTE' in emp.upper():
            continue
        camp = g(r, 'Campanha no Meta') or g(r, 'Campanha')
        midia, plat = g(r, 'Midia'), g(r, 'Plataforma Meta')
        conjunto, anuncio = g(r, 'Conjunto de Anúncios Meta'), g(r, 'Anúncio Meta')
        # A planilha (AB:AE) atribui pelo PRIMEIRO formulário do e-mail. Aqui vale a regra
        # de formulario_da_fac (a mesma das colunas "Última Origem").
        meus = formularios.get(g(r, 'Contato').lower())
        if meus:
            escolhido = formulario_da_fac(meus, d, PRODUTOS.get(emp.upper(), ''))
            if escolhido:
                _, _, nova, conjunto, anuncio, plat = escolhido
                atrib['formulario'] += 1
                atrib['mudou'] += nova.upper() != camp.upper()
                camp = nova
            else:
                # todos os formulários são posteriores à FAC: não foram eles que a geraram
                camp = conjunto = anuncio = g(r, 'Campanha') or '(vazio)'
                plat = 'Site'
                atrib['anterior'] += 1
        motivo = g(r, 'Motivo Finalização')
        fac = g(r, 'Fac') or f'sem-fac-{len(L["d"])}'
        entradas.setdefault(fac, []).append((minuto(d, g(r, 'Hora Lead')), g(r, 'Tipo') != 'Novo Lead', len(L['d']), emp.upper()))
        flag = lambda n: g(r, n).upper() in ('VERDADEIRO', 'TRUE')
        L['d'].append(idx(d))
        L['emp'].append(D['emp'](PRODUTOS.get(emp.upper(), emp.title() or '(sem produto)')))
        L['mi'].append(D['mi'](midia))
        L['ca'].append(D['ca'](canal_lead(camp, midia, plat, campanhas_meta)))
        L['cp'].append(D['cp'](camp))
        L['cj'].append(D['cj'](conjunto))
        L['an'].append(D['an'](anuncio))
        L['pl'].append(D['pl'](plataformas.get(plat.lower(), plat or '(vazio)')))
        L['ti'].append(D['ti'](g(r, 'Tipo')))
        L['eq'].append(D['eq'](g(r, 'Equipe') or '(sem equipe)'))
        L['co'].append(D['co'](g(r, 'Corretor Atual') or '(sem corretor)'))
        L['st'].append(D['st'](g(r, 'Situação Atendimento') or '(sem situação)'))
        L['at'].append(D['at'](g(r, 'Atendimento') or '(sem atendimento)'))
        L['mo'].append(D['mo'](motivo or '(em aberto)'))
        L['gr'].append(D['gr'](GRUPOS.get(motivo, 'Outros') if motivo else '(em aberto)'))
        qualificado = g(r, 'Situação Atendimento') in QUALIFICADAS
        L['fac'].append(int(num(r[col['Fac']])) if qualificado else 0)
        if com_contatos and qualificado and L['fac'][-1]:
            contatos.setdefault(str(L['fac'][-1]), [g(r, 'Cliente'), g(r, 'Telefone'), g(r, 'Contato')])
        L['fl'].append((1 if flag('Visita') else 0) | (2 if flag('Proposta') else 0) | (4 if flag('Venda') else 0))

    L['pri'], L['nova'] = [0] * len(L['d']), [0] * len(L['d'])
    for linhas in entradas.values():
        linhas.sort()
        L['pri'][linhas[0][2]] = 1
        ultima = {}  # produto -> minuto da entrada anterior
        for quando, _, i, produto in linhas:
            if produto not in ultima or quando - ultima[produto] > JANELA_MIN:
                L['nova'][i] = 1
            ultima[produto] = quando

    # Campanhas da conta Lindenberg Vendas ("[LV]" no nome): o produto é aquele em que os leads
    # delas caem no CRM (é assim que Duarte Jota e Duarte Ibirapuera recebem o investimento).
    destino = {}
    for cp, emp in zip(L['cp'], L['emp']):
        if '[LV]' in D['cp'].vals[cp].upper():
            cont = destino.setdefault(cp, {})
            cont[emp] = cont.get(emp, 0) + 1
    for i, cp in enumerate(meta['cp']):
        cont = destino.get(cp)
        if cont:
            emp, q = max(cont.items(), key=lambda x: x[1])
            # com menos de 5 leads não dá para concluir o destino: fica a regra pelo nome
            if q >= 5 and q >= sum(cont.values()) / 2:
                meta['emp'][i] = emp

    n = len(L['d'])
    if n < 5000 or len(meta['d']) < 1000:
        sys.exit(f'Planilha incompleta ({n} leads, {len(meta["d"])} linhas de Meta): não gerei nada.')

    agora = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3)))
    print(f"atribuição: {atrib['formulario']} FACs ligadas a formulário | {atrib['mudou']} mudaram em relação à planilha | "
          f"{atrib['anterior']} anteriores a qualquer formulário")
    return {
        'gerado': agora.strftime('%d/%m/%Y %H:%M'),
        'base': BASE.isoformat(),
        'dims': {k: v.vals for k, v in D.items()},
        'leads': L,
        'meta': meta,
        'google': google,
        **({'contatos': contatos} if com_contatos else {}),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--xlsx')
    ap.add_argument('--saida', required=True)
    ap.add_argument('--contatos', action='store_true', help='só para teste local: inclui nome, telefone e e-mail')
    a = ap.parse_args()
    caminho = a.xlsx
    tmp = None
    if not caminho:
        tmp = tempfile.NamedTemporaryFile(suffix='.xlsx', delete=False).name
        with urllib.request.urlopen(SHEET_URL, timeout=600) as resp, open(tmp, 'wb') as f:
            f.write(resp.read())
        if os.path.getsize(tmp) < 1_000_000:
            sys.exit('Download inesperado (arquivo muito pequeno).')
        caminho = tmp
    try:
        dados = montar(caminho, a.contatos or chave_forte())
    finally:
        if tmp:
            os.unlink(tmp)
    with open(a.saida, 'w', encoding='utf-8') as f:
        json.dump(dados, f, ensure_ascii=False, separators=(',', ':'))
    L, M, G = dados['leads'], dados['meta'], dados['google']
    print(f"{len(L['d'])} linhas | {sum(L['nova'])} entradas sem repetição | {sum(L['pri'])} pessoas (FAC única)")
    print(f"contatos dos qualificados: {len(dados['contatos'])} FACs" if 'contatos' in dados else 'contatos fora do arquivo (a senha do painel não é forte)')
    ult = lambda s: (BASE + dt.timedelta(days=max(s))).strftime('%d/%m/%Y')
    print(f"leads {len(L['d'])} (até {ult(L['d'])}) | meta {len(M['d'])} linhas (até {ult(M['d'])}) | "
          f"google {'diário' if G['diario'] else 'mensal'} {len(G['d'])} linhas | "
          f"{os.path.getsize(a.saida) / 1e6:.1f} MB")


if __name__ == '__main__':
    main()
