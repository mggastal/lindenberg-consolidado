'use strict';
const DADOS_URL = 'https://raw.githubusercontent.com/mggastal/lindenberg-consolidado/base-data/base.enc.json';
const QUALIF = ['Qualificado', 'Visita Agendada', 'Visita Realizada', 'Proposta', 'Venda'];
const VISITOU = ['Visita Realizada', 'Proposta', 'Venda'];
const ONLINE = ['Web to lead', 'Fale Conosco', 'Chat', 'WhatsApp', 'Inbound', 'Email'];
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('pt-BR');
const nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = v => v == null ? 'n/d' : nf.format(Math.round(v));
const pct = (a, b) => b ? a / b * 100 : null;
const fp = v => v == null || !isFinite(v) ? 'n/d' : nf1.format(v) + '%';
const sem = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

let B, D, F, C, N, ANO, MES, PESSOA, BUSCAVEL, MIN, MAX, qualif, visitou, online, idVenda, idProposta, idFechado;
const dataDe = i => new Date(B + i * 864e5);
const iso = i => dataDe(i).toISOString().slice(0, 10);
const deIso = s => Math.round((Date.parse(s + 'T00:00:00Z') - B) / 864e5);
const br = i => iso(i).split('-').reverse().join('/');

const DIMS = [['emp', 'Empreendimento'], ['ca', 'Canal'], ['mi', 'Mídia'], ['cp', 'Campanha'], ['et', 'Etapa'], ['eq', 'Equipe'], ['co', 'Corretor']];
const ABAS = [['painel', 'Painel'], ['vendas', 'Origem das vendas'], ['dados', 'Base de dados'], ['notas', 'Como ler']];
const S = { aba: 'painel', ini: 0, fim: 0, preset: 'tudo', f: Object.fromEntries(DIMS.map(d => [d[0], new Set()])), ordem: {}, limite: {}, busca: '', porPessoa: false };

/* ---------- recorte ---------- */
function recorte(ignora) {
  const ativos = DIMS.map(d => d[0]).filter(k => S.f[k].size && k !== ignora).map(k => [F[k], S.f[k]]);
  const out = [];
  for (let i = 0; i < N; i++) {
    if (F.d[i] < S.ini || F.d[i] > S.fim) continue;
    let ok = true;
    for (const [col, set] of ativos) if (!set.has(col[i])) { ok = false; break; }
    if (ok) out.push(i);
  }
  return out;
}
function soma(ids) {
  const m = { n: ids.length, pes: new Set(), qual: 0, vis: 0, prop: 0, venda: 0, aberto: 0 };
  for (const i of ids) {
    const e = F.et[i];
    m.pes.add(F.pe[i]);
    if (qualif.has(e)) m.qual++;
    if (visitou.has(e)) m.vis++;
    if (e === idProposta) m.prop++;
    if (e === idVenda) m.venda++;
    if (F.si[i] !== idFechado) m.aberto++;
  }
  m.p = m.pes.size;
  return m;
}
const agrupar = (ids, chave) => { const m = new Map(); for (const i of ids) { const k = chave(i); let a = m.get(k); if (!a) m.set(k, a = []); a.push(i); } return m; };

/* ---------- tabelas ordenáveis ---------- */
const TAB = {};
function tabela(id, cols, linhas, op = {}) {
  TAB[id] = { cols, linhas, op };
  return `<div class="rolagem" data-tab="${id}">${corpo(id)}</div>`;
}
function corpo(id) {
  const { cols, linhas, op } = TAB[id];
  const o = S.ordem[id] || op.ordem || { k: cols[1].k, asc: false };
  const c = cols.find(x => x.k === o.k) || cols[1];
  const val = c.s || (r => r[c.k]);
  const ord = [...linhas].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;
    if (y == null || y === '') return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * (o.asc ? 1 : -1);
  });
  if (!linhas.length) return '<div class="vazio">Nada neste recorte.</div>';
  const lim = S.limite[id] || op.limite || 30;
  const cel = (c, r) => `<td class="${c.cls || ''}">${c.h ? c.h(r) : esc(r[c.k])}</td>`;
  return `<table><thead><tr>${cols.map(x => `<th class="${x.esq ? 'esq' : ''} ${x.k === o.k ? 'on' + (o.asc ? ' asc' : '') : ''}" data-ord="${x.k}">${x.r}</th>`).join('')}</tr></thead>
  <tbody>${ord.slice(0, lim).map(r => `<tr>${cols.map(c => cel(c, r)).join('')}</tr>`).join('')}</tbody>
  ${op.total ? `<tfoot><tr>${cols.map(c => cel(c, op.total)).join('')}</tr></tfoot>` : ''}</table>
  ${ord.length > lim ? `<button class="mais" data-mais="${id}">Mostrar mais (${int(ord.length - lim)} restantes)</button>` : ''}`;
}
const nomeCol = (rot, dim) => ({ k: 'nome', r: rot, esq: true, cls: 'esq nome', h: r => r.k == null || !dim ? esc(r.nome) : `<span class="lk" data-filtra="${dim}:${r.k}">${esc(r.nome)}</span>` });
const num = (k, r) => ({ k, r, h: x => int(x[k]) });
const per = (k, r) => ({ k, r, h: x => fp(x[k]) });
const METRICAS = [num('n', 'Fichas'), num('p', 'Pessoas'), num('qual', 'Qualificados+'), per('pq', '% qualif.'), num('vis', 'Visitas'), num('prop', 'Propostas'), num('venda', 'Vendas'), { k: 'fv', r: 'Fichas por venda', h: x => x.fv == null ? 'n/d' : int(x.fv) }, num('aberto', 'Em aberto')];
function linhaMetricas(nome, ids, k) {
  const m = soma(ids);
  return { nome, k, ...m, pq: pct(m.qual, m.n), fv: m.venda ? m.n / m.venda : null };
}
function porDim(id, rot, dim, ids, op) {
  const linhas = [...agrupar(ids, i => F[dim][i])].map(([k, v]) => linhaMetricas(D[dim][k], v, k));
  return tabela(id, [nomeCol(rot, DIMS.some(d => d[0] === dim) ? dim : null), ...METRICAS], linhas, { ordem: { k: 'n', asc: false }, total: linhaMetricas('Total', ids), ...op });
}

/* ---------- gráficos ---------- */
function barras(el, rot, series) {
  const W = Math.max(el.clientWidth, 300), H = 230, topo = 18, base = H - 20, n = rot.length;
  if (!n) { el.innerHTML = '<div class="vazio">Sem dados.</div>'; return; }
  const tot = rot.map((_, i) => series.reduce((s, x) => s + x.v[i], 0));
  const max = Math.max(...tot, 1), passo = W / n, bw = Math.min(passo * .74, 46);
  const larg = Math.max(...tot.map(v => int(v).length)) * 6.2 + 2;
  const vertical = larg > passo, saltoR = Math.max(1, Math.ceil(40 / passo));
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = i * passo + (passo - bw) / 2;
    let y = base;
    for (const sr of series) { const h = sr.v[i] / max * (base - topo - (vertical ? 26 : 0)); y -= h; if (h) s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${sr.c}"/>`; }
    const cx = x + bw / 2;
    if (tot[i]) s += vertical ? `<text class="v" transform="translate(${cx + 3.5} ${y - 4}) rotate(-90)">${int(tot[i])}</text>` : `<text class="v" x="${cx}" y="${y - 5}" text-anchor="middle">${int(tot[i])}</text>`;
    if (i % saltoR === 0) s += `<text x="${cx}" y="${H - 5}" text-anchor="middle">${rot[i]}</text>`;
    s += `<rect class="alvo" x="${i * passo}" y="0" width="${passo}" height="${base}" data-dica="${esc(rot[i] + '\n' + series.map(sr => sr.n + ': ' + int(sr.v[i])).join('\n') + (series.length > 1 ? '\nTotal: ' + int(tot[i]) : ''))}"/>`;
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#D5CCCA"/>${s}</svg>`;
}
function ranking(dim, ids, n = 12) {
  const t = [...agrupar(ids, i => F[dim][i])].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]);
  if (!t.length) return '<div class="vazio">Sem dados.</div>';
  const max = t[0][1], filtravel = DIMS.some(d => d[0] === dim);
  return `<div class="barras">${t.slice(0, n).map(([k, q]) => `<button class="bl" ${filtravel ? `data-filtra="${dim}:${k}"` : ''} data-dica="${esc(D[dim][k] + '\n' + int(q) + ' · ' + fp(pct(q, ids.length)))}"><span>${esc(D[dim][k])}</span><span class="tr"><i style="width:${q / max * 100}%"></i></span><em>${int(q)} <small>${fp(pct(q, ids.length))}</small></em></button>`).join('')}</div>`;
}
const kpi = (rot, val, sub) => `<div class="kpi"><small>${rot}</small><b>${val}</b><i>${sub || ''}</i></div>`;
const cartao = (tit, sub, miolo, extra = '') => `<section class="card ${extra}"><h2>${tit}</h2><div class="sub">${sub || ''}</div>${miolo}</section>`;

/* ---------- telas ---------- */
function tPainel(el) {
  const ids = recorte(), m = soma(ids);
  let tel = 0, mail = 0;
  if (C) { const vt = new Set(), vm = new Set(); for (const i of ids) { if (C.tel[i]) vt.add(F.pe[i]); if (C.mail[i]) vm.add(F.pe[i]); } tel = vt.size; mail = vm.size; }
  const anos = [...agrupar(ids, i => ANO[i])].sort((a, b) => a[0] - b[0]);
  const linhasAno = anos.map(([a, v]) => linhaMetricas(String(a), v));
  el.innerHTML = `<div class="kpis">
    ${kpi('Fichas', int(m.n), 'cadastros no CRM')}
    ${kpi('Pessoas únicas', int(m.p), 'por e-mail ou telefone')}
    ${C ? kpi('Com telefone', int(tel), fp(pct(tel, m.p)) + ' das pessoas') + kpi('Com e-mail', int(mail), fp(pct(mail, m.p)) + ' das pessoas') : ''}
    ${kpi('Qualificados ou além', int(m.qual), fp(pct(m.qual, m.n)) + ' das fichas')}
    ${kpi('Visitas realizadas', int(m.vis), 'inclui proposta e venda')}
    ${kpi('Na etapa Proposta', int(m.prop), 'situação atual da ficha')}
    ${kpi('Vendas no CRM', int(m.venda), m.venda ? '1 a cada ' + int(m.n / m.venda) + ' fichas' : '')}
    ${kpi('Em aberto', int(m.aberto), 'atendimento não finalizado')}
  </div>
  ${cartao('Fichas por mês', '<span class="legenda"><span style="--c:#C8102E">Online</span><span style="--c:#D5CCCA">Outros canais</span></span>', '<div id="gmes"></div>')}
  ${cartao('Ano a ano', 'Pelo ano de cadastro da ficha.', tabela('ano', [nomeCol('Ano'), ...METRICAS], linhasAno, { ordem: { k: 'nome', asc: true }, total: linhaMetricas('Total', ids) }))}
  <div class="grid3">
    ${cartao('Canal de entrada', 'Clique para filtrar.', ranking('ca', ids))}
    ${cartao('Mídia', 'Clique para filtrar.', ranking('mi', ids))}
    ${cartao('Motivo de finalização', 'Agrupado.', ranking('mo', ids.filter(i => F.si[i] === idFechado)))}
  </div>
  ${cartao('Empreendimentos', 'Clique no nome para filtrar, no cabeçalho para ordenar.', porDim('emp', 'Empreendimento', 'emp', ids))}
  ${cartao('Canais: o que rende', '', porDim('canal', 'Canal', 'ca', ids, { limite: 20 }))}
  ${cartao('Campanhas', 'Campo "Campanha" do CRM.', porDim('camp', 'Campanha', 'cp', ids, { limite: 15 }))}
  ${cartao('Equipes', '', porDim('equipe', 'Equipe', 'eq', ids, { limite: 15 }))}
  ${cartao('Corretores', '', porDim('corretor', 'Corretor', 'co', ids, { limite: 15 }))}`;
  const meses = [...agrupar(ids, i => MES[i])].sort((a, b) => a[0].localeCompare(b[0]));
  barras($('#gmes', el), meses.map(([k]) => MESES[+k.slice(5) - 1] + '/' + k.slice(2, 4)), [
    { n: 'Online', c: '#C8102E', v: meses.map(([, v]) => v.filter(i => online.has(F.ca[i])).length) },
    { n: 'Outros canais', c: '#D5CCCA', v: meses.map(([, v]) => v.filter(i => !online.has(F.ca[i])).length) }]);
}

function origem(i) {
  const todas = PESSOA[F.pe[i]].filter(j => F.d[j] <= F.d[i]);
  const pri = todas[0] ?? i;
  const on = todas.find(j => online.has(F.ca[j]));
  return { pri, on, fichas: PESSOA[F.pe[i]].length };
}
function tVendas(el) {
  const vendas = recorte().filter(i => F.et[i] === idVenda);
  const linhas = vendas.map(i => {
    const o = origem(i), r = o.on ?? o.pri;
    return { i, o, r, d: F.d[i], nome: C ? C.nome[i] : 'FAC ' + F.fac[i], emp: D.emp[F.emp[i]], cv: D.ca[F.ca[i]], mv: D.mi[F.mi[i]], d1: F.d[r], c1: D.ca[F.ca[r]], m1: D.mi[F.mi[r]], cp1: D.cp[F.cp[r]], dias: F.d[i] - F.d[r], fichas: o.fichas, on: o.on != null ? 'Sim' : 'Não' };
  });
  const comOnline = linhas.filter(x => x.o.on != null), antes = linhas.filter(x => x.o.pri !== x.i);
  const virou = linhas.filter(x => x.o.on != null && !online.has(F.ca[x.i]));
  const conta = campo => { const m = new Map(); for (const x of linhas) m.set(x[campo], (m.get(x[campo]) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const lista = t => { const max = t[0]?.[1] || 1; return `<div class="barras">${t.slice(0, 12).map(([k, q]) => `<button class="bl"><span>${esc(k)}</span><span class="tr"><i style="width:${q / max * 100}%"></i></span><em>${int(q)} <small>${fp(pct(q, linhas.length))}</small></em></button>`).join('') || '<div class="vazio">Sem vendas no recorte.</div>'}</div>`; };
  el.innerHTML = `<div class="kpis">
    ${kpi('Vendas no CRM', int(linhas.length), 'fichas na etapa Venda')}
    ${kpi('Passaram pelo online', int(comOnline.length), fp(pct(comOnline.length, linhas.length)) + ' das vendas')}
    ${kpi('Fecharam fora, entraram online', int(virou.length), 'a ficha da venda é de outro canal')}
    ${kpi('Já estavam na base antes', int(antes.length), fp(pct(antes.length, linhas.length)) + ' tinham ficha anterior')}
  </div>
  <div class="grid3">
    ${cartao('Canal da ficha da venda', 'Como o CRM registrou a venda.', lista(conta('cv')))}
    ${cartao('Canal de origem', 'Primeiro contato online; sem online, a primeira ficha.', lista(conta('c1')))}
    ${cartao('Mídia de origem', '', lista(conta('m1')))}
  </div>
  ${cartao('Venda a venda', 'Datas são de cadastro da ficha, não da assinatura. Clique no nome para ver o histórico.', tabela('vendas', [
    { k: 'nome', r: 'Comprador', h: x => `<button class="pessoa" data-pessoa="${F.pe[x.i]}">${esc(x.nome)}</button>` },
    { k: 'd', r: 'Ficha da venda', h: x => br(x.d) }, { k: 'emp', r: 'Empreendimento', cls: 'quebra' }, { k: 'cv', r: 'Canal da venda' }, { k: 'mv', r: 'Mídia da venda' },
    { k: 'on', r: 'Passou pelo online' }, { k: 'd1', r: 'Origem em', h: x => br(x.d1) }, { k: 'c1', r: 'Canal de origem' }, { k: 'm1', r: 'Mídia de origem' }, { k: 'cp1', r: 'Campanha de origem', cls: 'quebra' },
    { k: 'dias', r: 'Dias até a venda', h: x => int(x.dias) }, { k: 'fichas', r: 'Fichas da pessoa' }], linhas, { ordem: { k: 'd', asc: false }, limite: 60 }), 'grande')}`;
}

function filtraBusca(ids) {
  const q = sem(S.busca.trim());
  if (!q) return ids;
  const dig = q.replace(/\D/g, '');
  const soNumero = dig.length >= 4 && /^[\d\s()+.-]+$/.test(q);
  if (!BUSCAVEL) BUSCAVEL = Array.from({ length: N }, (_, i) => C ? sem(C.nome[i] + ' ' + C.mail[i]) : '');
  if (soNumero) return ids.filter(i => String(F.fac[i]) === dig || (C && C.tel[i].replace(/\D/g, '').includes(dig)));
  const termos = q.split(/\s+/);
  return ids.filter(i => termos.every(t => BUSCAVEL[i].includes(t)));
}
function linhasDados() {
  let ids = filtraBusca(recorte());
  if (S.porPessoa) { const ult = new Map(); for (const i of ids) ult.set(F.pe[i], i); ids = [...ult.values()]; }
  return ids;
}
const colunasDados = () => [
  { k: 'd', r: 'Cadastro', s: i => F.d[i], h: i => br(F.d[i]) },
  ...(C ? [{ k: 'nome', r: 'Cliente', s: i => C.nome[i], h: i => `<button class="pessoa" data-pessoa="${F.pe[i]}">${esc(C.nome[i] || '(sem nome)')}</button>` },
    { k: 'tel', r: 'Telefone', s: i => C.tel[i], h: i => esc(C.tel[i]) }, { k: 'mail', r: 'E-mail', cls: 'quebra', s: i => C.mail[i], h: i => esc(C.mail[i]) }] : []),
  ...[['emp', 'Empreendimento', 'quebra'], ['ca', 'Canal'], ['mi', 'Mídia'], ['cp', 'Campanha', 'quebra'], ['et', 'Etapa'], ['si', 'Situação'], ['co', 'Corretor']].map(([k, r, cls]) => ({ k, r, cls, s: i => D[k][F[k][i]], h: i => esc(D[k][F[k][i]]) })),
  { k: 'fac', r: 'FAC', s: i => F.fac[i], h: i => C ? esc(F.fac[i]) : `<button class="pessoa" data-pessoa="${F.pe[i]}">${esc(F.fac[i])}</button>` }];
function pintarDados() {
  const ids = linhasDados();
  $('#conta').textContent = `${int(ids.length)} ${S.porPessoa ? 'pessoas' : 'fichas'}`;
  $('#lista').innerHTML = tabela('dados', colunasDados(), ids, { ordem: { k: 'd', asc: false }, limite: 100 });
}
function tDados(el) {
  el.innerHTML = cartao('Base de dados', C ? 'Busque por nome, e-mail, telefone ou FAC. Os filtros de cima também valem.' : 'Os contatos só aparecem com a senha forte do painel.',
    `<div class="ctrl"><input id="busca" type="search" placeholder="Nome, e-mail, telefone ou FAC" value="${esc(S.busca)}">
     <label class="chk"><input type="checkbox" id="porPessoa" ${S.porPessoa ? 'checked' : ''}> Uma linha por pessoa (ficha mais recente)</label>
     <b id="conta"></b><button class="btn sec" id="csv">Baixar CSV deste recorte</button></div><div id="lista"></div>`, 'grande');
  let t;
  $('#busca', el).oninput = e => { clearTimeout(t); t = setTimeout(() => { S.busca = e.target.value; delete S.limite.dados; pintarDados(); }, 250); };
  $('#porPessoa', el).onchange = e => { S.porPessoa = e.target.checked; pintarDados(); };
  $('#csv', el).onclick = baixarCsv;
  pintarDados();
}
function baixarCsv() {
  const campo = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const cab = ['Cadastro', ...(C ? ['Cliente', 'Telefone', 'Email'] : []), 'Empreendimento', 'Canal', 'Midia', 'Campanha', 'Etapa', 'Situacao', 'Corretor', 'FAC'];
  const linhas = linhasDados().map(i => [br(F.d[i]), ...(C ? [C.nome[i], C.tel[i], C.mail[i]] : []), ...['emp', 'ca', 'mi', 'cp', 'et', 'si', 'co'].map(k => D[k][F[k][i]]), F.fac[i]].map(campo).join(';'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + [cab.join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `lindenberg_base_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function tNotas(el) {
  el.innerHTML = cartao('Como ler', '', `<div class="notas">
  <p><b>Fonte.</b> A aba "base total" da planilha: todas as fichas do CRM de 2022 em diante, de todos os canais (web, plantão, oferta ativa, carteira, telefone). É um retrato do dia em que a lista foi baixada; para atualizar, troque a aba.</p>
  <p><b>Ficha x pessoa.</b> A mesma pessoa pode ter várias fichas. Juntamos por e-mail ou telefone iguais. Um contato usado por muitos nomes diferentes não é usado para juntar. Quem trocou de e-mail e telefone aparece como duas pessoas. A grande maioria das pessoas tem uma ficha só, então a origem registrada é a que está nessa ficha.</p>
  <p><b>Etapas.</b> É a situação atual da ficha, não o histórico. Qualificados ou além: Qualificado, Visita Agendada, Visita Realizada, Proposta e Venda. Visitas realizadas: Visita Realizada, Proposta e Venda.</p>
  <p><b>Vendas.</b> São as fichas marcadas como Venda no CRM. Não substituem o número oficial de vendas e VGV do Revenue Board.</p>
  <p><b>Online.</b> Canais ${ONLINE.join(', ')}. Na origem da venda, vale o primeiro contato online até a data da ficha da venda.</p>
  <p><b>O que não está aqui.</b> CPF, RG, renda, endereço, cônjuge e observações não entram no painel.</p></div>`);
}

/* ---------- barra e desenho ---------- */
function presets() {
  const anos = [...new Set(ANO)].sort((a, b) => b - a);
  return [['tudo', 'Todo o período'], ...anos.map(a => ['a' + a, String(a)]), ['12m', 'Últimos 12 meses'], ['90d', 'Últimos 90 dias'], ['custom', 'Personalizado']];
}
function aplicaPreset(p) {
  S.preset = p;
  if (p === 'tudo') { S.ini = MIN; S.fim = MAX; }
  else if (p[0] === 'a') { S.ini = deIso(p.slice(1) + '-01-01'); S.fim = Math.min(deIso(p.slice(1) + '-12-31'), MAX); }
  else if (p === '12m') { S.ini = MAX - 364; S.fim = MAX; }
  else if (p === '90d') { S.ini = MAX - 89; S.fim = MAX; }
}
function pintarBarra() {
  $('#preset').value = S.preset; $('#ini').value = iso(S.ini); $('#fim').value = iso(S.fim);
  $('#filtros').innerHTML = DIMS.map(([k, r]) => `<button class="fbtn ${S.f[k].size ? 'on' : ''}" data-dim="${k}">${r}${S.f[k].size ? ` (${S.f[k].size})` : ''}</button>`).join('');
  const chips = DIMS.flatMap(([k]) => [...S.f[k]].map(v => `<button class="chip" data-tira="${k}:${v}">${esc(D[k][v])} ✕</button>`));
  $('#chips').innerHTML = chips.join('') + (chips.length > 1 ? '<button class="chip limpar" data-limpa>Limpar filtros</button>' : '');
}
function desenhar() {
  pintarBarra();
  document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('on', b.dataset.aba === S.aba));
  const el = document.createElement('div');
  el.style.display = 'contents';
  const y = scrollY;
  $('#tela').replaceChildren(el);
  ({ painel: tPainel, vendas: tVendas, dados: tDados, notas: tNotas })[S.aba](el);
  scrollTo(0, y);
}

function abrirPop(k, botao) {
  const pop = $('#pop');
  const qtd = new Map();
  for (const i of recorte(k)) qtd.set(F[k][i], (qtd.get(F[k][i]) || 0) + 1);
  for (const v of S.f[k]) if (!qtd.has(v)) qtd.set(v, 0);
  const itens = [...qtd].sort((a, b) => b[1] - a[1]);
  pop.innerHTML = '<input type="search" placeholder="Buscar…"><div class="lista"></div>';
  const pinta = q => {
    const f = itens.filter(([v]) => !q || sem(D[k][v]).includes(q)).slice(0, 200);
    $('.lista', pop).innerHTML = f.map(([v, n]) => `<label><input type="checkbox" value="${v}" ${S.f[k].has(v) ? 'checked' : ''}><span>${esc(D[k][v])}</span><em>${int(n)}</em></label>`).join('');
  };
  pinta('');
  $('input', pop).oninput = e => pinta(sem(e.target.value));
  $('.lista', pop).onchange = e => { const v = +e.target.value; e.target.checked ? S.f[k].add(v) : S.f[k].delete(v); desenhar(); };
  pop.hidden = false;
  const r = botao.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = (r.bottom + 6) + 'px';
  $('input', pop).focus();
}

function historico(p) {
  const ids = PESSOA[p], ult = ids[ids.length - 1];
  $('#gaveta aside').innerHTML = `<div class="gcab"><h2>${esc(C ? C.nome[ult] || '(sem nome)' : 'Histórico')}</h2><button class="btn sec" data-fecha>Fechar</button></div>
    <div class="mini">${ids.length} ficha(s)</div>` + ids.map(i => `<div class="ficha ${F.et[i] === idVenda ? 'venda' : ''}"><b>${br(F.d[i])} · ${esc(D.et[F.et[i]])}</b>
    <div>${esc(D.emp[F.emp[i]])} · FAC ${esc(F.fac[i])}</div><div>${esc(D.ca[F.ca[i]])} · ${esc(D.mi[F.mi[i]])} · ${esc(D.cp[F.cp[i]])}</div>
    <div>Corretor: ${esc(D.co[F.co[i]])} (${esc(D.eq[F.eq[i]])}) · ${esc(D.si[F.si[i]])}${F.si[i] === idFechado ? ' · ' + esc(D.mo[F.mo[i]]) : ''}</div>
    ${C ? `<div>${esc(C.nome[i])} · ${esc(C.tel[i])} · ${esc(C.mail[i])}</div>` : ''}</div>`).join('');
  $('#gaveta').hidden = false;
}

function eventos() {
  $('#abas').innerHTML = ABAS.map(([k, r]) => `<button data-aba="${k}">${r}</button>`).join('');
  $('#preset').innerHTML = presets().map(([k, r]) => `<option value="${k}">${r}</option>`).join('');
  $('#preset').onchange = e => { aplicaPreset(e.target.value); desenhar(); };
  const datas = () => { const a = $('#ini').value, z = $('#fim').value; if (!a || !z) return; S.preset = 'custom'; S.ini = Math.min(deIso(a), deIso(z)); S.fim = Math.max(deIso(a), deIso(z)); desenhar(); };
  $('#ini').onchange = datas; $('#fim').onchange = datas;
  document.addEventListener('click', e => {
    const q = s => e.target.closest(s);
    let t;
    if ((t = q('[data-dim]'))) return abrirPop(t.dataset.dim, t);
    if (!$('#pop').hidden && !q('#pop') && e.target.isConnected) $('#pop').hidden = true;
    if ((t = q('[data-aba]'))) { S.aba = t.dataset.aba; scrollTo(0, 0); return desenhar(); }
    if ((t = q('[data-tira]'))) { const [k, v] = t.dataset.tira.split(':'); S.f[k].delete(+v); return desenhar(); }
    if (q('[data-limpa]')) { Object.values(S.f).forEach(s => s.clear()); return desenhar(); }
    if ((t = q('[data-filtra]'))) { const [k, v] = t.dataset.filtra.split(':'); S.f[k].has(+v) ? S.f[k].delete(+v) : S.f[k].add(+v); return desenhar(); }
    if (q('[data-fecha]') || q('#gaveta .fundo')) { $('#gaveta').hidden = true; return; }
    if ((t = q('[data-pessoa]'))) return historico(+t.dataset.pessoa);
    if ((t = q('[data-ord]'))) { const w = t.closest('[data-tab]'), id = w.dataset.tab, o = S.ordem[id] || TAB[id].op.ordem, k = t.dataset.ord; S.ordem[id] = { k, asc: o && o.k === k ? !o.asc : k === 'nome' }; w.innerHTML = corpo(id); return; }
    if ((t = q('[data-mais]'))) { const id = t.dataset.mais; S.limite[id] = (S.limite[id] || TAB[id].op.limite || 30) + (TAB[id].op.limite || 30); const w = t.closest('[data-tab]'); const y = $('.rolagem', w)?.scrollTop; w.innerHTML = corpo(id); if (y) w.scrollTop = y; return; }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#gaveta').hidden = true; $('#pop').hidden = true; } });
  const dica = $('#dica');
  document.addEventListener('mousemove', e => {
    const t = e.target.closest?.('[data-dica]');
    if (!t || !t.dataset.dica) { dica.hidden = true; return; }
    dica.textContent = t.dataset.dica; dica.hidden = false;
    dica.style.left = Math.min(e.clientX + 14, innerWidth - dica.offsetWidth - 8) + 'px';
    dica.style.top = (e.clientY + 16 + dica.offsetHeight > innerHeight ? e.clientY - dica.offsetHeight - 10 : e.clientY + 16) + 'px';
  });
  let rt, larg = innerWidth;
  addEventListener('resize', () => { if (innerWidth === larg) return; larg = innerWidth; clearTimeout(rt); rt = setTimeout(desenhar, 200); });
}

function iniciar(dados) {
  B = Date.parse(dados.base + 'T00:00:00Z');
  D = dados.dims; F = dados.f; C = dados.contatos || null; N = F.d.length;
  ANO = new Array(N); MES = new Array(N); PESSOA = [];
  for (let i = 0; i < N; i++) {
    const s = iso(F.d[i]);
    ANO[i] = +s.slice(0, 4); MES[i] = s.slice(0, 7);
    const p = F.pe[i];
    (PESSOA[p] || (PESSOA[p] = [])).push(i);
  }
  MIN = F.d[0]; MAX = F.d[N - 1];
  const ids = (dim, nomes) => new Set(nomes.map(n => D[dim].findIndex(v => sem(v) === sem(n))).filter(i => i >= 0));
  qualif = ids('et', QUALIF); visitou = ids('et', VISITOU); online = ids('ca', ONLINE);
  idVenda = [...ids('et', ['Venda'])][0]; idProposta = [...ids('et', ['Proposta'])][0]; idFechado = [...ids('si', ['Atendimento Finalizado'])][0];
  $('#frescor').textContent = `Fichas de ${br(MIN)} a ${br(MAX)} · ${int(N)} no total · gerado ${dados.gerado}`;
  $('#carregando').hidden = true; $('#porta').hidden = true; $('#app').hidden = false;
  eventos();
  aplicaPreset('tudo');
  desenhar();
}

/* ---------- acesso (mesma chave e mesmo cofre do dash de campanhas) ---------- */
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function cofre(modo, fn) {
  return new Promise((ok, falha) => {
    const r = indexedDB.open('lindenberg-campanhas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onerror = () => falha(r.error);
    r.onsuccess = () => { const req = fn(r.result.transaction('k', modo).objectStore('k')); req.onsuccess = () => ok(req.result); req.onerror = () => falha(req.error); };
  });
}
async function abrirSenha(chave, senha) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  const aes = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes(chave.priv.salt), iterations: chave.priv.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pk = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(chave.priv.iv) }, aes, bytes(chave.priv.data));
  return crypto.subtle.importKey('pkcs8', pk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
}
async function decifrar(pacote, priv) {
  const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, priv, bytes(pacote.k));
  const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(pacote.iv) }, aes, bytes(pacote.data));
  return new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

(async () => {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  try {
    if (local && !location.search.includes('cifrado')) {
      const r = await fetch('base_local.json', { cache: 'no-store' });
      if (r.ok) return iniciar(await r.json());
    }
    const rk = await fetch('../chave.json?t=' + Date.now(), { cache: 'no-store' });
    if (!rk.ok) throw new Error('A senha deste painel ainda não foi definida.');
    const chave = await rk.json();
    const rd = await fetch((local ? 'base_local.enc.json' : DADOS_URL) + '?t=' + Math.floor(Date.now() / 6e5), { cache: 'no-store' });
    if (!rd.ok) throw new Error('A base ainda não foi gerada.');
    const pacote = await rd.json();
    $('#sair').onclick = async () => { try { await cofre('readwrite', s => s.delete('priv')); } catch (e) { /* sem cofre */ } location.reload(); };
    const entrar = dados => { $('#sair').hidden = false; iniciar(dados); };
    try { const g = await cofre('readonly', s => s.get('priv')); if (g) return entrar(await decifrar(pacote, g)); } catch (e) { /* pede a senha */ }
    $('#carregando').hidden = true; $('#porta').hidden = false; $('#senha').focus();
    $('#fsenha').onsubmit = async ev => {
      ev.preventDefault();
      $('#erro').textContent = 'Conferindo…';
      let priv;
      try { priv = await abrirSenha(chave, $('#senha').value); } catch (e) { $('#erro').textContent = 'Senha incorreta.'; return; }
      try {
        const dados = await decifrar(pacote, priv);
        if ($('#lembrar').checked) try { await cofre('readwrite', s => s.put(priv, 'priv')); await navigator.storage?.persist?.(); } catch (e) { /* navegação privada */ }
        entrar(dados);
      } catch (e) { $('#erro').textContent = 'Não consegui abrir os dados. Tente de novo mais tarde.'; console.error(e); }
    };
  } catch (e) {
    $('#carregando').hidden = false; $('#carregando').textContent = e.message; console.error(e);
  }
})();
