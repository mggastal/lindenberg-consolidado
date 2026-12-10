#!/usr/bin/env python3
"""
Gera os dados do painel "Base total" (campanhas/base): todas as FACs do CRM, de
todos os canais, lidas da aba "base total ..." da planilha Leadform.

Só entram as colunas de gestão e contato. Documentos, renda, endereço, cônjuge,
observações e follow-up nunca são lidos para o arquivo. Nome, telefone e e-mail
seguem a mesma regra do dash de campanhas: só com senha forte na chave.json (ou
--contatos, para teste local).

  python3 gerar_base.py --saida base_local.json
  python3 gerar_base.py --xlsx arquivo.xlsx --saida x.json

Se a aba não existir, sai com código 3 e não grava nada (o painel mantém o que
já foi publicado).
"""
import argparse, collections, datetime as dt, json, os, re, sys, tempfile, unicodedata, urllib.request
import openpyxl

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from gerar_dados import SHEET_URL, PRODUTOS, GRUPOS, txt, chave_forte  # noqa: E402

BASE = dt.date(2022, 1, 1)
PREFIXO_ABA = 'base total'
MOTIVOS_EXTRA = {'Exclusão dados (sem interesse)': 'Sem interesse', 'Sem perfil - Preço não atende': 'Sem perfil'}
EXTRA_PRODUTOS = {'PRAÇA LINDENBERG MACURAPÉ': 'Praça Itaim (Macurapé)', 'PRAÇA LINDENBERG CLODOMIRO': 'Praça Itaim (Clodomiro)'}


def semacento(s):
    return unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower().strip()


def produto(v):
    v = txt(v)
    if not v or v.lower().startswith('teste'):
        return '(sem empreendimento)'
    if v in EXTRA_PRODUTOS:
        return EXTRA_PRODUTOS[v]
    return PRODUTOS.get(v) or ' '.join(p.lower() if p in ('DE', 'DA', 'DAS', 'DOS', 'DO', 'BY') else p.capitalize() for p in v.split())


class Dim:
    """Dicionário de textos; grafias que só mudam acento ou caixa viram uma."""
    def __init__(self):
        self.v, self.i = [], {}

    def __call__(self, texto, vazio='(vazio)'):
        texto = txt(texto) or vazio
        k = semacento(texto)
        if k not in self.i:
            self.i[k] = len(self.v)
            self.v.append(texto)
        return self.i[k]


def fone_chave(v):
    """Chaves de telefone: DDD + últimos 8 dígitos (ignora o 9º dígito e o 55)."""
    out = []
    for parte in re.split(r'[|;/,]', str(v or '')):
        d = re.sub(r'\D', '', parte)
        if len(d) > 11 and d.startswith('55'):
            d = d[2:]
        if len(d) in (10, 11) and len(set(d[2:])) > 2:
            out.append(d[:2] + d[-8:])
    return out


def mail_chave(v):
    return [m for m in re.findall(r'[\w.+-]+@[\w-]+\.[\w.-]+', str(v or '').lower())]


def pessoas(linhas):
    """Une fichas com o mesmo e-mail ou telefone (o número da FAC se repete entre
    pessoas diferentes neste export, então não entra). Um contato usado por muitos nomes
    diferentes (e-mail de corretor, número genérico) não liga ninguém."""
    nomes = collections.defaultdict(set)
    for r in linhas:
        primeiro = (semacento(txt(r['Cliente'])).split() or [''])[0]
        for k in r['_ch']:
            nomes[k].add(primeiro)
    pai = list(range(len(linhas)))

    def raiz(i):
        while pai[i] != i:
            pai[i] = pai[pai[i]]
            i = pai[i]
        return i

    dono = {}
    for i, r in enumerate(linhas):
        for k in [k for k in r['_ch'] if len(nomes[k]) <= 4]:
            if k in dono:
                a, b = raiz(i), raiz(dono[k])
                if a != b:
                    pai[a] = b
            else:
                dono[k] = i
    ids, out = {}, []
    for i in range(len(linhas)):
        out.append(ids.setdefault(raiz(i), len(ids)))
    return out


COLUNAS = ['Fac', 'Cadastro', 'Cliente', 'Email', 'Telefone', 'Empreendimento', 'Canal', 'Midia', 'Campanha', 'Equipe', 'Corretor', 'Situação', 'Situação do Atendimento', 'Motivo da Finalização', 'Temperatura']


def montar(caminho, com_contatos):
    wb = openpyxl.load_workbook(caminho, read_only=True, data_only=True)
    abas = [n for n in wb.sheetnames if n.lower().startswith(PREFIXO_ABA)]
    if not abas:
        print('::notice::A planilha não tem aba "base total": nada foi gerado.')
        sys.exit(3)
    it = wb[abas[-1]].iter_rows(values_only=True)
    cab = [txt(c) for c in next(it)]
    pos = {c: cab.index(c) for c in COLUNAS if c in cab}
    faltam = [c for c in ('Fac', 'Cadastro', 'Cliente', 'Telefone', 'Email') if c not in pos]
    if faltam:
        sys.exit('Colunas ausentes na aba: ' + ', '.join(faltam))
    linhas = []
    for row in it:
        r = {c: (row[i] if i < len(row) else None) for c, i in pos.items()}
        d = r.get('Cadastro')
        if isinstance(d, str):
            try:
                d = dt.datetime.strptime(d.strip()[:10], '%d/%m/%Y')
            except ValueError:
                d = None
        if not isinstance(d, dt.datetime):
            continue
        r['Cadastro'] = d
        f = r.get('Fac')
        r['Fac'] = int(f) if isinstance(f, (int, float)) else txt(f)
        r['_ch'] = [('m', k) for k in mail_chave(r.get('Email'))] + [('t', k) for k in fone_chave(r.get('Telefone'))]
        linhas.append(r)
    if not linhas:
        sys.exit('A aba está vazia.')
    linhas.sort(key=lambda r: r['Cadastro'])
    dims = {k: Dim() for k in ('emp', 'ca', 'mi', 'cp', 'eq', 'co', 'si', 'et', 'mo', 'te')}
    L = {k: [] for k in list(dims) + ['d', 'fac', 'pe']}
    nome, tel, mail = [], [], []
    pe = pessoas(linhas)
    for r, p in zip(linhas, pe):
        L['d'].append((r['Cadastro'].date() - BASE).days)
        L['fac'].append(r['Fac'])
        L['pe'].append(p)
        L['emp'].append(dims['emp'](produto(r.get('Empreendimento'))))
        L['ca'].append(dims['ca'](r.get('Canal')))
        L['mi'].append(dims['mi'](r.get('Midia')))
        L['cp'].append(dims['cp'](r.get('Campanha')))
        L['eq'].append(dims['eq'](r.get('Equipe'), '(sem equipe)'))
        L['co'].append(dims['co'](r.get('Corretor'), '(sem corretor)'))
        L['si'].append(dims['si'](r.get('Situação')))
        L['et'].append(dims['et'](r.get('Situação do Atendimento'), '(sem etapa)'))
        m = txt(r.get('Motivo da Finalização'))
        L['mo'].append(dims['mo'](GRUPOS.get(m) or MOTIVOS_EXTRA.get(m) or ('Outros' if m else '(sem motivo)')))
        L['te'].append(dims['te'](r.get('Temperatura')))
        if com_contatos:
            nome.append(txt(r.get('Cliente')))
            tel.append(txt(r.get('Telefone')))
            mail.append(txt(r.get('Email')))
    agora = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3)))
    out = {'base': BASE.isoformat(), 'gerado': agora.strftime('%d/%m/%Y %H:%M'), 'aba': abas[-1],
           'dims': {k: d.v for k, d in dims.items()}, 'f': L}
    if com_contatos:
        out['contatos'] = {'nome': nome, 'tel': tel, 'mail': mail}
    print(f'fichas {len(linhas)} · pessoas {len(set(pe))} · de {linhas[0]["Cadastro"]:%d/%m/%Y} a {linhas[-1]["Cadastro"]:%d/%m/%Y} · '
          + ('com contatos' if com_contatos else 'sem contatos (a senha do painel não é forte)'))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--xlsx')
    ap.add_argument('--saida', required=True)
    ap.add_argument('--contatos', action='store_true', help='só para teste local: inclui nome, telefone e e-mail')
    a = ap.parse_args()
    caminho, tmp = a.xlsx, None
    if not caminho:
        tmp = caminho = os.path.join(tempfile.mkdtemp(), 'leadform.xlsx')
        with urllib.request.urlopen(SHEET_URL, timeout=600) as resp, open(tmp, 'wb') as f:
            f.write(resp.read())
    try:
        out = montar(caminho, a.contatos or chave_forte())
    finally:
        if tmp and os.path.exists(tmp):
            os.remove(tmp)
    with open(a.saida, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'gravado {a.saida} ({os.path.getsize(a.saida) / 1e6:.1f} MB)')


if __name__ == '__main__':
    main()
