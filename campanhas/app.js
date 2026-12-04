'use strict';
const DADOS_URL = 'https://raw.githubusercontent.com/mggastal/lindenberg-consolidado/campanhas-data/dados.enc.json';
const COR = { meta: '#1877F2', google: '#E69500', atend: '#1a8a5a' };
const QUALIF = ['Qualificado', 'Visita Agendada', 'Visita Realizada', 'Proposta', 'Venda'];
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('pt-BR');
const nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = v => v == null ? 'n/d' : nf.format(Math.round(v));
const brl = v => v == null || !isFinite(v) ? 'n/d' : 'R$ ' + nf.format(Math.round(v));
const brlK = v => v == null || !isFinite(v) ? '' : v >= 10000 ? nf1.format(v / 1000) + ' mil' : nf.format(Math.round(v));
const pct = (a, b) => b ? a / b * 100 : null;
const fp = v => v == null || !isFinite(v) ? 'n/d' : nf1.format(v) + '%';
const div = (a, b) => a != null && b ? a / b : null;

let B, D, L, M, G, TODAS, CONTATOS, idQual, ID = {};
let minLead, maxLead, maxMeta, maxGoogle, maxSpend;

/* ---------- datas ---------- */
const dataDe = i => new Date(B + i * 864e5);
const iso = i => dataDe(i).toISOString().slice(0, 10);
const deIso = s => Math.round((Date.parse(s + 'T00:00:00Z') - B) / 864e5);
const br = i => iso(i).split('-').reverse().join('/');
const brc = i => br(i).slice(0, 5);
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesKey = i => iso(i).slice(0, 7);
const mesNome = k => MESES[+k.slice(5) - 1] + '/' + k.slice(2, 4);
const mesIni = k => deIso(k + '-01');
const mesFim = k => { const [a, m] = k.split('-').map(Number); return Math.round((Date.UTC(a, m, 0) - B) / 864e5); };

/* ---------- estado ---------- */
const DIMS = [['emp', 'Produto'], ['ca', 'Canal'], ['cp', 'Campanha'], ['cj', 'Conjunto'], ['an', 'Anúncio'], ['pl', 'Plataforma'], ['ti', 'Tipo'], ['eq', 'Equipe'], ['co', 'Corretor'], ['mo', 'Motivo']];
const ABAS = [['geral', 'Visão geral'], ['alertas', 'Alertas'], ['campanhas', 'Campanhas'], ['descartes', 'Descartes'], ['parados', 'Em aberto +30 dias'], ['times', 'Produtos e equipes'], ['safra', 'Safra'], ['notas', 'Como ler']];
const S = {
  aba: 'geral', preset: '30d', ini: 0, fim: 0, comparar: true, modo: 'exato',
  f: Object.fromEntries(DIMS.map(d => [d[0], new Set()])),
  ordem: {}, abertos: new Set(), limite: {},
  nivel: 'cp', busca: '', minCamp: 1,
  alNivel: 'cp', alTipo: 'todos', alMin: 15, qual: 'periodo', parDias: 30, contar: 'pessoa', funil: 'acum', qlPer: 'tudo', qlIni: null, qlFim: null, qlSit: '',
  linhas: 'cp', valor: 'pct', minDesc: 20, motivoTend: null,
};
const motCol = () => S.modo === 'grupo' ? 'gr' : 'mo';
const motNomes = () => D[motCol()];
const colDe = k => k === 'mo' ? motCol() : k;
const dimNomes = k => D[colDe(k)];

/* ---------- contagem ---------- */
/* O Sigavi repete a mesma FAC a cada nova entrada. Sem repetidos: entradas da mesma FAC e
   produto com até 1 hora entre elas viram uma (a primeira). Retornos depois disso contam, e a
   qualificação conta junto, porque as duas campanhas trouxeram a pessoa. Proposta e venda são
   uma só por FAC, na primeira entrada, e parado também. */
const semRepetir = () => S.contar === 'pessoa' && !!TODAS.nova;
const unica = i => !semRepetir() || !!L.pri[i];
function usarContagem() {
  if (!semRepetir()) { L = TODAS; return; }
  L = Object.fromEntries(Object.entries(TODAS).map(([k, v]) => [k, v.filter((_, i) => TODAS.nova[i])]));
}

/* ---------- filtro de leads ---------- */
function leads(ini, fim, ignora) {
  const ativos = DIMS.map(d => d[0]).filter(k => S.f[k].size && k !== ignora).map(k => [L[colDe(k)], S.f[k]]);
  const out = [];
  for (let i = 0; i < L.d.length; i++) {
    if (L.d[i] < ini || L.d[i] > fim) continue;
    let ok = true;
    for (const [col, set] of ativos) if (!set.has(col[i])) { ok = false; break; }
    if (ok) out.push(i);
  }
  return out;
}

function agg(ids) {
  const m = { n: ids.length, novos: 0, emAt: 0, fin: 0, contato: 0, tentando: 0, naoAt: 0, qual: 0, soQual: 0, visitas: 0, agend: 0, realiz: 0, prop: 0, venda: 0, desc: 0, mot: new Map() };
  const col = L[motCol()], aberto = ID.aberto[motCol()];
  for (const i of ids) {
    const st = L.st[i], at = L.at[i];
    if (L.ti[i] === ID.novo) m.novos++;
    if (at === ID.emAt) m.emAt++;
    if (at === ID.fin) m.fin++;
    if (st === ID.contato) m.contato++;
    if (st === ID.tentando) m.tentando++;
    if (st === ID.naoAt) m.naoAt++;
    if (idQual.has(st)) m.qual++;
    if (st === ID.qualificado) m.soQual++;
    if (st === ID.agendada) m.agend++;
    if (st === ID.realizada) m.realiz++;
    if (st === ID.agendada || st === ID.realizada || st === ID.proposta || st === ID.venda) m.visitas++;
    if (st === ID.proposta && unica(i)) m.prop++;
    if (st === ID.venda && unica(i)) m.venda++;
    if (col[i] !== aberto) { m.desc++; m.mot.set(col[i], (m.mot.get(col[i]) || 0) + 1); }
  }
  return m;
}
/* parado: atendimento ainda aberto, sem qualificação, e com mais de N dias na data da última listagem */
function parados(dias) {
  const base = leads(minLead, maxLead - dias - 1).filter(unica);
  return { base, ids: base.filter(i => L.at[i] !== ID.fin && !idQual.has(L.st[i])) };
}

const topMot = m => [...m.mot].sort((a, b) => b[1] - a[1]);

/* ---------- investimento ---------- */
function regraInvest() {
  const fora = ['ti', 'eq', 'co', 'mo', 'pl'].filter(k => S.f[k].size);
  if (fora.length) return { meta: false, google: false, motivo: 'O investimento não existe por ' + fora.map(k => DIMS.find(d => d[0] === k)[1].toLowerCase()).join(', ') + '.' };
  let meta = true, google = true;
  if (S.f.ca.size) {
    const nomes = [...S.f.ca].map(i => D.ca[i]);
    meta = nomes.includes('Meta formulário');
    google = nomes.includes('Google');
    if (!meta && !google) return { meta, google, motivo: 'Esse canal não tem investimento separado.' };
  }
  if (S.f.cp.size || S.f.cj.size || S.f.an.size) google = false;
  return { meta, google };
}

function metaLinhas(ini, fim) {
  const r = regraInvest(), out = [];
  if (!r.meta) return out;
  const f = ['emp', 'cp', 'cj', 'an'].filter(k => S.f[k].size).map(k => [M[k], S.f[k]]);
  for (let i = 0; i < M.d.length; i++) {
    if (M.d[i] < ini || M.d[i] > fim) continue;
    let ok = true;
    for (const [col, set] of f) if (!set.has(col[i])) { ok = false; break; }
    if (ok) out.push(i);
  }
  return out;
}

/* Linhas do Google já recortadas no período: [dia, produto, gasto, conversões, estimado] */
function googleLinhas(ini, fim) {
  const r = regraInvest(), out = [];
  if (!r.google) return out;
  for (let i = 0; i < G.d.length; i++) {
    if (S.f.emp.size && !S.f.emp.has(G.emp[i])) continue;
    if (G.diario) { if (G.d[i] >= ini && G.d[i] <= fim) out.push([G.d[i], G.emp[i], G.sp[i], G.cv[i], false]); continue; }
    const k = mesKey(G.d[i]), a = mesIni(k), z = Math.min(mesFim(k), maxGoogle);
    const x = Math.max(a, ini), y = Math.min(z, fim);
    if (y < x) continue;
    const dias = z - a + 1, parcial = x > a || y < z;
    for (let d = x; d <= y; d++) out.push([d, G.emp[i], G.sp[i] / dias, G.cv[i] / dias, parcial]);
  }
  return out;
}

function invest(ini, fim) {
  const r = regraInvest();
  if (!r.meta && !r.google) return { total: null, meta: null, google: null, ld: null, est: false, motivo: r.motivo };
  let meta = 0, ld = 0, google = 0, gcv = 0, est = false;
  for (const i of metaLinhas(ini, fim)) { meta += M.sp[i]; ld += M.ld[i]; }
  for (const g of googleLinhas(ini, fim)) { google += g[2]; gcv += g[3]; if (g[4]) est = true; }
  return { total: meta + google, meta: r.meta ? meta : null, google: r.google ? google : null, ld: r.meta ? ld : null, gld: r.google && G.diario && G.temConversoes ? gcv : null, est, soMeta: !r.google, motivo: r.motivo };
}

/* ---------- tabelas ordenáveis ---------- */
const TAB = {};
function tabela(id, cols, linhas, op = {}) {
  TAB[id] = { cols, linhas, op };
  return `<div class="rolagem" data-tab="${id}">${corpoTabela(id)}</div>`;
}
function corpoTabela(id) {
  const { cols, linhas, op } = TAB[id];
  const o = S.ordem[id] || op.ordem || { k: cols[1].k, asc: false };
  const c = cols.find(x => x.k === o.k) || cols[1];
  const ord = (arr) => [...arr].sort((a, b) => {
    const x = c.s ? c.s(a) : a[c.k], y = c.s ? c.s(b) : b[c.k];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * (o.asc ? 1 : -1);
  });
  const lim = S.limite[id] || op.limite || 60;
  const topo = ord(linhas), vis = topo.slice(0, lim), todas = [];
  const desce = (r, n) => { todas.push([r, n]); if (r.filhos && S.abertos.has(r.chave)) ord(r.filhos()).forEach(f => desce(f, n + 1)); };
  vis.forEach(r => desce(r, 0));
  const cel = (c, r, n) => `<td class="${c.cls || ''} ${c.k === 'nome' && n ? 'n' + n : ''}"${c.st ? ` style="${c.st(r)}"` : ''}${c.dica ? ` data-dica="${esc(c.dica(r) || '')}"` : ''}>${c.h(r, n)}</td>`;
  if (!linhas.length) return '<div class="vazio">Nada neste recorte.</div>';
  return `<table class="${op.cls || ''}"><thead><tr>${cols.map(x => `<th class="${x.esq ? 'esq' : ''} ${x.k === o.k ? 'on' + (o.asc ? ' asc' : '') : ''}" data-ord="${x.k}"${x.t ? ` title="${esc(x.t)}"` : ''}>${x.r}</th>`).join('')}</tr></thead>
  <tbody>${todas.map(([r, n]) => `<tr class="f${n}">${cols.map(c => cel(c, r, n)).join('')}</tr>`).join('')}</tbody>
  ${op.total ? `<tfoot><tr>${cols.map(c => cel(c, op.total, 0)).join('')}</tr></tfoot>` : ''}</table>
  ${topo.length > lim ? `<button class="mais" data-mais="${id}">Mostrar mais (${int(topo.length - lim)} restantes)</button>` : ''}`;
}

/* ---------- gráficos ---------- */
function barras(el, rot, series, op = {}) {
  const W = Math.max(el.clientWidth, 300), H = op.h || 210, topo = 18, base = H - 20;
  const n = rot.length;
  if (!n) { el.innerHTML = '<div class="vazio">Sem dados no período.</div>'; return; }
  const tot = rot.map((_, i) => series.reduce((s, x) => s + (x.v[i] || 0), 0));
  const max = Math.max(...tot, 1), passo = W / n, bw = Math.min(passo * .72, 46);
  const y = v => (v / max) * (base - topo);
  const fmt = v => String((op.fmt || int)(v));
  const larg = Math.max(...tot.map(v => fmt(v).length)) * 6.2 + 4;
  const salto = Math.max(1, Math.ceil(larg / passo)), saltoR = Math.max(1, Math.ceil(38 / passo));
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = i * passo + (passo - bw) / 2;
    let yy = base;
    series.forEach(sr => {
      const h = y(sr.v[i] || 0);
      if (h <= 0) return;
      yy -= h;
      s += `<rect x="${x}" y="${yy}" width="${bw}" height="${Math.max(h - (series.length > 1 ? 1.5 : 0), .5)}" fill="${sr.c}" rx="2"/>`;
      if (series.length > 1 && bw >= larg - 4 && h >= 14) s += `<text class="${sr.claro ? 'v' : 'in'}" x="${x + bw / 2}" y="${yy + h / 2 + 3}" text-anchor="middle">${fmt(sr.v[i])}</text>`;
    });
    if (tot[i] && (n - 1 - i) % salto === 0) s += `<text class="v" x="${x + bw / 2}" y="${yy - 4}" text-anchor="middle">${fmt(tot[i])}</text>`;
    if ((n - 1 - i) % saltoR === 0) s += `<text x="${x + bw / 2}" y="${H - 5}" text-anchor="middle">${rot[i]}</text>`;
    const dica = rot[i] + '\n' + series.map(sr => `${sr.nome}: ${(op.fmtDica || fmt)(sr.v[i])}`).join('\n') + (series.length > 1 ? `\nTotal: ${(op.fmtDica || fmt)(tot[i])}` : '') + (op.extra ? '\n' + op.extra(i) : '');
    s += `<rect class="alvo" x="${i * passo}" y="0" width="${passo}" height="${base}" data-dica="${esc(dica)}"/>`;
  }
  el.innerHTML = (series.length > 1 ? `<div class="legenda">${series.map(x => `<span style="--c:${x.c}">${x.nome}</span>`).join('')}</div>` : '') +
    `<svg viewBox="0 0 ${W} ${H}" height="${H}"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#D5CCCA"/>${s}</svg>`;
}
function linha(el, rot, v, op = {}) {
  const W = Math.max(el.clientWidth, 300), H = op.h || 170, topo = 20, base = H - 20;
  const n = rot.length, vals = v.filter(x => x != null && isFinite(x));
  if (!vals.length) { el.innerHTML = '<div class="vazio">Sem dados no período.</div>'; return; }
  const max = Math.max(...vals, 1) * 1.08, passo = W / n, fmt = v => String((op.fmt || int)(v));
  const px = i => i * passo + passo / 2, py = x => base - (x / max) * (base - topo);
  const larg = Math.max(...vals.map(x => fmt(x).length)) * 6.2 + 8;
  const salto = Math.max(1, Math.ceil(larg / passo)), saltoR = Math.max(1, Math.ceil(38 / passo));
  let d = '', s = '', aberto = false;
  v.forEach((x, i) => {
    if (x != null && isFinite(x)) {
      d += (aberto ? 'L' : 'M') + px(i) + ' ' + py(x); aberto = true;
      s += `<circle cx="${px(i)}" cy="${py(x)}" r="3.2" fill="${op.c || '#C8102E'}" stroke="#fff" stroke-width="1.5"/>`;
      if ((n - 1 - i) % salto === 0) s += `<text class="v" x="${px(i)}" y="${py(x) - 8}" text-anchor="middle">${fmt(x)}</text>`;
    } else aberto = false;
    if ((n - 1 - i) % saltoR === 0) s += `<text x="${px(i)}" y="${H - 5}" text-anchor="middle">${rot[i]}</text>`;
    s += `<rect class="alvo" x="${i * passo}" y="0" width="${passo}" height="${base}" data-dica="${esc(rot[i] + '\n' + (op.nome || '') + ': ' + (x == null || !isFinite(x) ? 'n/d' : fmt(x)) + (op.extra ? '\n' + op.extra(i) : ''))}"/>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#D5CCCA"/><path d="${d}" fill="none" stroke="${op.c || '#C8102E'}" stroke-width="2"/>${s}</svg>`;
}

/* baldes de tempo: dia, semana ou mês conforme o tamanho do período */
function baldes(ini, fim) {
  const dias = fim - ini + 1, tipo = dias <= 62 ? 'dia' : dias <= 200 ? 'semana' : 'mês';
  const lista = [], mapa = new Map();
  for (let d = ini; d <= fim; d++) {
    const k = tipo === 'dia' ? d : tipo === 'semana' ? d - ((dataDe(d).getUTCDay() + 6) % 7) : mesKey(d);
    if (!mapa.has(k)) { mapa.set(k, lista.length); lista.push({ k, rot: tipo === 'mês' ? mesNome(k) : brc(Math.max(k, ini)) }); }
  }
  const de = d => mapa.get(tipo === 'dia' ? d : tipo === 'semana' ? d - ((dataDe(d).getUTCDay() + 6) % 7) : mesKey(d));
  return { tipo, rot: lista.map(x => x.rot), n: lista.length, de };
}

/* ---------- telas ---------- */
function periodoAnterior() {
  if (S.preset.startsWith('m:') || S.preset === 'mes' || S.preset === 'mesant') {
    const k = mesKey(S.ini), ant = mesKey(mesIni(k) - 1);
    const cheio = S.fim >= mesFim(k);
    return [mesIni(ant), cheio ? mesFim(ant) : Math.min(mesIni(ant) + (S.fim - S.ini), mesFim(ant))];
  }
  const n = S.fim - S.ini + 1;
  return [S.ini - n, S.ini - 1];
}

function delta(a, b, melhor, pp) {
  if (!S.comparar || a == null || b == null || !isFinite(a) || !isFinite(b) || (!pp && !b)) return '';
  const v = pp ? a - b : (a / b - 1) * 100;
  if (Math.abs(v) < .05) return '<span class="delta neutro">estável</span>';
  const cls = !melhor ? 'neutro' : (v > 0) === (melhor > 0) ? 'bom' : 'ruim';
  return `<span class="delta ${cls}">${v > 0 ? '▲' : '▼'} ${nf1.format(Math.abs(v))}${pp ? ' p.p.' : '%'}</span>`;
}
const kpi = (rot, val, sub, d) => `<div class="kpi"><small>${rot}</small><b>${val}</b><i>${d || ''} ${sub || ''}</i></div>`;

function kpis() {
  const m = agg(leads(S.ini, S.fim)), v = invest(S.ini, S.fim);
  const [a, z] = periodoAnterior(), temAnt = S.comparar && a >= minLead;
  const p = temAnt ? agg(leads(a, z)) : null, q = temAnt ? invest(a, z) : null;
  const d = (x, y, melhor, pp) => temAnt ? delta(x, y, melhor, pp) : '';
  const aprox = v.est ? '≈ ' : '';
  const par = parados(30);
  return `<div class="kpis">
  ${kpi('Leads Sigavi', int(m.n), fp(pct(m.novos, m.n)) + ' novos', d(m.n, p?.n, 1))}
  ${kpi('Em atendimento', fp(pct(m.emAt, m.n)), int(m.emAt) + ' leads', d(pct(m.emAt, m.n), p && pct(p.emAt, p.n), 1, true))}
  ${kpi('Qualificados', int(m.qual), `${fp(pct(m.qual, m.n))} dos leads · ${int(m.soQual)} na situação Qualificado`, d(m.qual, p?.qual, 1))}
  <button class="kpi ir" data-aba="parados"><small>Em atendimento há +30 dias</small><b>${int(par.ids.length)}</b><i>${fp(pct(par.ids.length, par.base.length))} dos leads antigos · todo o histórico</i></button>
  ${kpi('Visitas', int(m.visitas), `${int(m.realiz + m.prop + m.venda)} realizadas ou além · ${int(m.agend)} agendadas · ${int(m.venda)} venda(s)`, d(m.visitas, p?.visitas, 1))}
  ${kpi('Investimento', aprox + brl(v.total), v.total == null ? '' : v.soMeta ? 'só Meta' : `Meta ${brlK(v.meta)} · Google ${aprox}${brlK(v.google)}`, d(v.total, q?.total, 0))}
  ${kpi('Custo por lead', aprox + brl(div(v.total, m.n)), 'investimento ÷ leads Sigavi', d(div(v.total, m.n), q && div(q.total, p.n), -1))}
  ${kpi('CPL Meta', brl(div(v.meta, v.ld)), v.ld == null ? '' : int(v.ld) + ' cadastros Meta', d(div(v.meta, v.ld), q && div(q.meta, q.ld), -1))}
  ${kpi('CPL Google', brl(div(v.google, v.gld)), v.gld == null ? '' : int(v.gld) + ' conversões Google', d(div(v.google, v.gld), q && div(q.google, q.gld), -1))}
  ${kpi('Custo por qualificado', aprox + brl(div(v.total, m.qual)), '', d(div(v.total, m.qual), q && div(q.total, p.qual), -1))}
  </div>`;
}

function listaMotivos(m, op = {}) {
  const t = topMot(m);
  if (!t.length) return '<div class="vazio">Nenhum lead descartado neste recorte.</div>';
  const nomes = motNomes(), max = Math.max(...t.map(x => pct(x[1], m.desc)), ...(op.media ? t.map(x => pct(op.media.mot.get(x[0]) || 0, op.media.desc)) : []));
  return `<div class="barras">${t.slice(0, op.n || 12).map(([id, q]) => {
    const p = pct(q, m.desc), md = op.media ? pct(op.media.mot.get(id) || 0, op.media.desc) : null;
    return `<button class="bl" data-filtra="mo:${id}" data-dica="${esc(nomes[id] + '\n' + int(q) + ' leads · ' + fp(p) + ' dos descartados' + (md != null ? '\nMédia do recorte: ' + fp(md) : ''))}"><span>${esc(nomes[id])}</span><span class="tr"><i style="width:${p / max * 100}%"></i>${md != null ? `<u style="left:${md / max * 100}%"></u>` : ''}</span><em>${fp(p)} <small>${int(q)}</small></em></button>`;
  }).join('')}</div>`;
}

/* duas leituras do mesmo funil: acumulada (cada etapa contém as seguintes) e situação atual
   (cada lead em um lugar só) */
function funil(m, ids) {
  const linhaF = (r, v, cor, op = 1) => `<div><span>${r}</span><span><i style="width:${m.n ? v / m.n * 100 : 0}%;opacity:${op}${cor ? ';background:' + cor : ''}"></i></span><span><b>${int(v)}</b> <span class="mini">${fp(pct(v, m.n))}</span></span></div>`;
  if (S.funil === 'acum') {
    const et = [['Leads', m.n], ['Qualificados', m.qual], ['Com visita (agendada ou além)', m.visitas], ['Visita realizada ou além', m.realiz + m.prop + m.venda], ['Proposta ou venda', m.prop + m.venda], ['Venda', m.venda]];
    return `<div class="funil">${et.map(([r, v], i) => linhaF(r, v, '', 1 - i * .11)).join('')}</div>`;
  }
  const q = id => ids.filter(i => L.st[i] === id).length;
  const abertos = new Map(); let desc = 0;
  for (const i of ids) if (!idQual.has(L.st[i])) { if (descartado(i)) desc++; else abertos.set(L.st[i], (abertos.get(L.st[i]) || 0) + 1); }
  const grupo = (t, v) => `<div class="fgrupo"><span>${t}</span><b>${int(v)}</b></div>`;
  const nAb = [...abertos.values()].reduce((a, b) => a + b, 0);
  return `<div class="funil">${linhaF('Leads', m.n)}
    ${grupo('Descartados', desc)}${linhaF('Finalizados sem qualificar', desc, '#B9AEAC')}
    ${grupo('Em aberto, sem qualificar', nAb)}${[...abertos].sort((a, b) => b[1] - a[1]).map(([k, v]) => linhaF(esc(D.st[k]), v, COR.atend)).join('')}
    ${grupo('Qualificados, pela situação atual', m.qual)}${linhaF('Qualificado', m.soQual)}${linhaF('Visita agendada', q(ID.agendada))}${linhaF('Visita realizada', q(ID.realizada))}${linhaF('Proposta', m.prop)}${linhaF('Venda', m.venda)}</div>`;
}

/* grupos de leads e investimento por uma dimensão */
function agrupar(ids, col) {
  const g = new Map();
  for (const i of ids) { const k = L[col][i]; if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
  return g;
}
function somaMeta(linhas, col) {
  const g = new Map();
  for (const i of linhas) { const k = M[col][i]; const a = g.get(k) || { sp: 0, ld: 0, emp: new Map(), ids: [] }; a.sp += M.sp[i]; a.ld += M.ld[i]; a.emp.set(M.emp[i], (a.emp.get(M.emp[i]) || 0) + M.sp[i]); a.ids.push(i); g.set(k, a); }
  return g;
}
const maisDe = mapa => { let k = null, v = -Infinity; for (const [a, b] of mapa) if (b > v) { k = a; v = b; } return k; };

function linhaMetricas(nome, ids, gasto, cadastros) {
  const m = agg(ids), t = topMot(m)[0];
  return {
    nome, ids, m, leads: m.n, inv: gasto, cad: cadastros,
    cpl: gasto ? div(gasto, m.n) : null, cplm: gasto ? div(gasto, cadastros) : null,
    novos: pct(m.novos, m.n), emAt: pct(m.emAt, m.n), tent: pct(m.tentando, m.n), nat: pct(m.naoAt, m.n),
    cap: gasto ? div(gasto, ids.filter(i => !descartado(i)).length || null) : null,
    qual: m.qual, pq: pct(m.qual, m.n), cq: gasto && m.qual ? gasto / m.qual : null,
    vis: m.visitas, vendas: m.venda, pdesc: pct(m.desc, m.n),
    motId: t ? t[0] : null, motP: t ? pct(t[1], m.desc) : null,
  };
}

function colunas(rotNome, op = {}) {
  const nomes = motNomes();
  const c = [
    { k: 'nome', r: rotNome, esq: true, cls: 'esq nome', s: r => r.nome, h: r => r.total ? 'Total' : (r.filhos ? `<button class="abre" data-abre="${r.chave}">${S.abertos.has(r.chave) ? '▾' : '▸'}</button>` : '') + `<span class="lk" data-det="${r.det}">${esc(r.nome)}</span>` + (r.sub ? `<div class="mini">${esc(r.sub)}</div>` : '') },
    { k: 'leads', r: 'Leads', h: r => int(r.leads) },
    { k: 'inv', r: 'Invest.', h: r => r.inv == null ? 'n/d' : brl(r.inv) },
    { k: 'cpl', r: 'Custo por lead', t: 'Investimento ÷ leads do Sigavi', h: r => brl(r.cpl) },
    { k: 'cplm', r: 'CPL Meta', t: 'Gasto Meta ÷ cadastros que o Meta contou', h: r => brl(r.cplm) },
    { k: 'cap', r: 'Custo por aproveitado', t: 'Investimento ÷ leads não descartados (ou qualificados)', h: r => brl(r.cap) },
    { k: 'emAt', r: '% em atend.', h: r => fp(r.emAt), st: r => r.total || r.emAt == null ? '' : `background:rgba(42,120,214,${Math.min(r.emAt, 60) / 200})` },
    { k: 'tent', r: '% tentando contato', h: r => fp(r.tent) },
    { k: 'nat', r: '% não atendido', h: r => fp(r.nat) },
    { k: 'qual', r: 'Qualif.', h: r => int(r.qual) },
    { k: 'pq', r: '% qualif.', h: r => fp(r.pq), st: r => r.total || !r.pq ? '' : `background:rgba(26,122,67,${Math.min(r.pq, 8) / 28})` },
    { k: 'cq', r: 'Custo por qualif.', h: r => brl(r.cq) },
    { k: 'vis', r: 'Visitas', h: r => int(r.vis) },
    { k: 'vendas', r: 'Vendas', h: r => int(r.vendas) },
    { k: 'pdesc', r: '% descart.', h: r => fp(r.pdesc) },
    { k: 'motP', r: 'Motivo nº 1', esq: true, cls: 'motivo', h: r => r.motId == null ? 'n/d' : `${esc(nomes[r.motId])} <b>${fp(r.motP)}</b>` },
  ];
  return op.semInvest ? c.filter(x => !['inv', 'cpl', 'cplm', 'cap', 'cq'].includes(x.k)) : c;
}

const DET = [];
const regDet = d => DET.push(d) - 1;

function linhasCampanha() {
  const ids = leads(S.ini, S.fim), ml = metaLinhas(S.ini, S.fim);
  const niveis = ['cp', 'cj', 'an'].slice(['cp', 'cj', 'an'].indexOf(S.nivel));
  const monta = (ids, ml, nivel, prefixo) => {
    const col = niveis[nivel], gl = agrupar(ids, col), gm = somaMeta(ml, col), temMeta = regraInvest().meta;
    return [...new Set([...gl.keys(), ...gm.keys()])].map(k => {
      const x = gl.get(k) || [], s = gm.get(k);
      const r = linhaMetricas(D[col][k], x, temMeta && s ? s.sp : null, s ? s.ld : null);
      const emp = new Map(); x.forEach(i => emp.set(L.emp[i], (emp.get(L.emp[i]) || 0) + 1));
      const base = s ? s.emp : emp, e = maisDe(base);
      const soma = [...base.values()].reduce((a, b) => a + b, 0);
      r.sub = nivel === 0 && e != null ? (base.get(e) / soma >= .8 ? D.emp[e] : 'Vários produtos') : '';
      r.chave = prefixo + '/' + col + k;
      r.det = regDet({ col, k, nome: D[col][k], ids: x, inv: r.inv, cad: r.cad });
      if (nivel + 1 < niveis.length) r.filhos = () => monta(x, s ? s.ids : [], nivel + 1, r.chave);
      return r;
    });
  };
  let linhas = monta(ids, ml, 0, '');
  const q = S.busca.trim().toLowerCase();
  linhas = linhas.filter(r => (r.leads >= S.minCamp || (S.minCamp <= 1 && r.inv)) && (!q || r.nome.toLowerCase().includes(q) || r.sub.toLowerCase().includes(q)));
  const v = invest(S.ini, S.fim);
  const tIds = linhas.flatMap(r => r.ids);
  const tot = linhaMetricas('Total', tIds, v.meta == null ? null : linhas.reduce((s, r) => s + (r.inv || 0), 0), linhas.reduce((s, r) => s + (r.cad || 0), 0));
  tot.total = true;
  return { linhas, tot };
}

function tCampanhas(el) {
  el.innerHTML = kpis() + `<div class="card"><h2>Campanhas, conjuntos e anúncios</h2>
  <div class="sub">Clique em ▸ para abrir o nível de baixo e no nome para ver os descartes. Investimento e custos desta tabela são do Meta; o Google entra por produto.</div>
  <div class="ctrl"><div class="seg" id="nivel">${[['cp', 'Campanha'], ['cj', 'Conjunto'], ['an', 'Anúncio']].map(([k, r]) => `<button data-nivel="${k}" class="${S.nivel === k ? 'on' : ''}">${r}</button>`).join('')}</div>
  <input type="search" id="busca" placeholder="Buscar por nome ou produto" value="${esc(S.busca)}" style="min-width:260px">
  <label class="chk">Mínimo de leads <input type="number" id="minCamp" value="${S.minCamp}" min="0" style="width:70px"></label></div>
  <div id="tcamp"></div></div>`;
  const pinta = () => {
    const { linhas, tot } = linhasCampanha();
    $('#tcamp', el).innerHTML = tabela('camp', colunas({ cp: 'Campanha', cj: 'Conjunto de anúncios', an: 'Anúncio' }[S.nivel]), linhas, { total: tot, ordem: { k: 'leads', asc: false } });
  };
  pinta();
  $('#busca', el).oninput = e => { S.busca = e.target.value; pinta(); };
  $('#minCamp', el).onchange = e => { S.minCamp = +e.target.value || 0; pinta(); };
}

function tGeral(el) {
  const ids = leads(S.ini, S.fim), m = agg(ids), b = baldes(S.ini, S.fim);
  el.innerHTML = kpis() + `<div class="grid3">
    <div class="card"><h2>Funil</h2><div class="sub">${S.funil === 'acum' ? 'Cada etapa está dentro da anterior: não some as linhas. Qualificado inclui visita, proposta e venda.' : 'Cada lead aparece em uma situação só, a atual no Sigavi.'}</div>
      <div class="ctrl"><div class="seg">${[['acum', 'Acumulado'], ['sit', 'Por situação']].map(([k, r]) => `<button data-funil="${k}" class="${S.funil === k ? 'on' : ''}">${r}</button>`).join('')}</div></div>${funil(m, ids)}</div>
    <div class="card"><h2>Motivos de descarte</h2><div class="sub">% sobre os ${int(m.desc)} leads descartados. Clique para filtrar.</div>${listaMotivos(m, { n: 10 })}</div>
    <div class="card"><h2>Leads por ${b.tipo}</h2><div class="sub">Pela data de entrada no Sigavi</div><div id="g1"></div></div>
    <div class="card"><h2>% ainda em atendimento por ${b.tipo}</h2><div class="sub">Safras recentes tendem a ter mais leads abertos</div><div id="g2"></div></div>
    <div class="card"><h2>Investimento por ${b.tipo}</h2><div class="sub" id="s3"></div><div id="g3"></div></div>
    <div class="card"><h2>Custo por lead por ${b.tipo}</h2><div class="sub">Investimento ÷ leads do Sigavi</div><div id="g4"></div></div>
    <div class="card"><h2>Cadastros das plataformas por ${b.tipo}</h2><div class="sub">O que Meta e Google contaram. Vai além da data da última listagem do Sigavi se o período alcançar.</div><div id="g5"></div></div>
    <div class="card"><h2>CPL das plataformas por ${b.tipo}</h2><div class="sub">Investimento ÷ cadastros de Meta e Google</div><div id="g6"></div></div>
    <div class="card"><h2>% de leads qualificados</h2><div class="sub">Qualificado, visita, proposta ou venda. Safras recentes ainda amadurecem.</div>
      <div class="ctrl"><div class="seg">${[['periodo', 'No período do filtro'], ['mes', '12 meses, por mês']].map(([k, r]) => `<button data-qual="${k}" class="${S.qual === k ? 'on' : ''}">${r}</button>`).join('')}</div></div><div id="g7"></div></div>
  </div>
  <div class="card"><h2>Por produto</h2><div class="sub">Clique no nome para detalhar</div><div id="tp"></div></div>`;
  const em = Array(b.n).fill(0), out = Array(b.n).fill(0), q = Array(b.n).fill(0);
  for (const i of ids) { const k = b.de(L.d[i]); (L.at[i] === ID.fin ? out : em)[k]++; if (idQual.has(L.st[i])) q[k]++; }
  barras($('#g1'), b.rot, [{ nome: 'Em atendimento', c: COR.atend, v: em }, { nome: 'Finalizados', c: '#D5CCCA', v: out, claro: true }], { extra: i => 'Qualificados: ' + q[i] });
  linha($('#g2'), b.rot, em.map((v, i) => pct(v, v + out[i])), { fmt: v => Math.round(v) + '%', c: COR.atend, nome: 'Em atendimento' });
  const r = regraInvest();
  const vm = Array(b.n).fill(0), vg = Array(b.n).fill(0);
  const fimInv = Math.min(S.fim, maxSpend);
  for (const i of metaLinhas(S.ini, fimInv)) vm[b.de(M.d[i])] += M.sp[i];
  const gl = googleLinhas(S.ini, fimInv);
  for (const g of gl) vg[b.de(g[0])] += g[2];
  const cm = Array(b.n).fill(0), cg = Array(b.n).fill(0), temG = r.google && G.diario && G.temConversoes;
  for (const i of metaLinhas(S.ini, fimInv)) cm[b.de(M.d[i])] += M.ld[i];
  if (temG) for (const g of gl) cg[b.de(g[0])] += g[3];
  if (!r.meta && !r.google) { ['#g3', '#g4', '#g5', '#g6'].forEach(x => $(x).innerHTML = `<div class="vazio">${r.motivo}</div>`); }
  else {
    const est = !G.diario && r.google && b.tipo !== 'mês';
    $('#s3').textContent = !r.google ? 'Só Meta neste recorte' : est ? 'Meta é diário. Google ainda é mensal: o valor por ' + b.tipo + ' é rateio estimado.' : 'Meta + Google';
    barras($('#g3'), b.rot, [{ nome: 'Meta', c: COR.meta, v: vm }, ...(r.google ? [{ nome: est ? 'Google (estimado)' : 'Google', c: COR.google, claro: true, v: vg }] : [])], { fmt: brlK, fmtDica: brl, h: 230 });
    linha($('#g4'), b.rot, vm.map((v, i) => em[i] + out[i] ? (v + vg[i]) / (em[i] + out[i]) : null), { fmt: v => 'R$ ' + Math.round(v), nome: 'Custo por lead' });
    barras($('#g5'), b.rot, [{ nome: 'Meta', c: COR.meta, v: cm }, ...(temG ? [{ nome: 'Google', c: COR.google, claro: true, v: cg }] : [])], { h: 220 });
    linha($('#g6'), b.rot, vm.map((v, i) => cm[i] + cg[i] ? (v + (temG ? vg[i] : 0)) / (cm[i] + cg[i]) : null), { fmt: v => 'R$ ' + Math.round(v), nome: 'CPL das plataformas' });
  }
  const porMes = S.qual === 'mes', bq = porMes ? baldes(Math.max(minLead, mesIni(mesKey(maxLead)) - 335), maxLead) : b;
  const ni = porMes ? Math.max(minLead, mesIni(mesKey(maxLead)) - 335) : S.ini;
  const tl = Array(bq.n).fill(0), tq = Array(bq.n).fill(0);
  for (const i of porMes ? leads(ni, maxLead) : ids) { const k = bq.de(L.d[i]); tl[k]++; if (idQual.has(L.st[i])) tq[k]++; }
  linha($('#g7'), bq.rot, tl.map((n, i) => pct(tq[i], n)), { fmt: v => nf1.format(v) + '%', c: COR.atend, nome: 'Qualificados', h: 190, extra: i => `${int(tq[i])} de ${int(tl[i])} leads` });
  el.querySelectorAll('[data-qual]').forEach(x => x.onclick = () => { S.qual = x.dataset.qual; desenhar(); });
  $('#tp').innerHTML = tabelaDim('prod', 'emp', ids);
}

function tabelaDim(id, col, ids, op = {}) {
  const gl = agrupar(ids, col), r = regraInvest(), usa = col === 'emp' || col === 'ca';
  const gm = col === 'emp' ? somaMeta(metaLinhas(S.ini, S.fim), 'emp') : null;
  const gg = new Map(), glinhas = usa ? googleLinhas(S.ini, S.fim) : [];
  if (col === 'emp') for (const g of glinhas) gg.set(g[1], (gg.get(g[1]) || 0) + g[2]);
  const v = invest(S.ini, S.fim);
  const chaves = new Set([...gl.keys(), ...(gm ? gm.keys() : []), ...gg.keys()]);
  const linhas = [...chaves].map(k => {
    let gasto = null, cad = null;
    if (col === 'emp' && (r.meta || r.google)) { gasto = (gm.get(k)?.sp || 0) + (gg.get(k) || 0) || null; cad = gm.get(k)?.ld || null; }
    if (col === 'ca') { if (D.ca[k] === 'Meta formulário') { gasto = v.meta; cad = v.ld; } if (D.ca[k] === 'Google') gasto = v.google; }
    const x = linhaMetricas(D[col][k], gl.get(k) || [], gasto, cad);
    if (col === 'emp') x.cplm = gm.get(k)?.ld ? gm.get(k).sp / gm.get(k).ld : null;
    if (col === 'ca' && D.ca[k] !== 'Meta formulário') x.cplm = null;
    x.det = regDet({ col, k, nome: D[col][k], ids: x.ids, inv: x.inv, cad });
    return x;
  }).filter(x => x.leads >= (op.min || 0) && (x.leads || x.inv));
  const tot = linhaMetricas('Total', ids, usa ? v.total : null, v.ld);
  tot.total = true;
  if (usa) tot.cplm = div(v.meta, v.ld);
  return tabela(id, colunas(DIMS.find(d => d[0] === col)[1], { semInvest: !usa }), linhas, { total: op.min > 1 ? null : tot, ordem: { k: 'leads', asc: false }, limite: op.limite });
}

function tTimes(el) {
  const ids = leads(S.ini, S.fim);
  const bloco = (t, s, id, col, op) => `<div class="card"><h2>${t}</h2><div class="sub">${s}</div>${tabelaDim(id, col, ids, op)}</div>`;
  el.innerHTML = kpis() +
    bloco('Produtos', 'Investimento Meta + Google por produto', 'd-emp', 'emp') +
    bloco('Canal de origem', 'Meta formulário, Lais IA, Google e site. Lais IA sem campanha identificada fica separada.', 'd-ca', 'ca') +
    bloco('Plataforma', 'Instagram, Facebook e site', 'd-pl', 'pl') +
    bloco('Novo lead x retorno', '', 'd-ti', 'ti') +
    bloco('Equipes', '', 'd-eq', 'eq') +
    bloco('Corretores', 'Quem está como corretor atual. Mínimo de 10 leads no período.', 'd-co', 'co', { min: 10, limite: 30 });
}

function tParados(el) {
  const dias = S.parDias, { base, ids } = parados(dias);
  const corte = maxLead - dias - 1;
  const conta = (x, st) => x.filter(i => L.st[i] === st).length;
  const idade = i => maxLead - L.d[i];
  const tab = (titulo, col, sub) => {
    const gb = agrupar(base, col);
    const linhas = [...agrupar(ids, col)].map(([k, x]) => ({
      k, nome: D[col][k], par: x.length, base: gb.get(k).length, pp: pct(x.length, gb.get(k).length),
      contato: conta(x, ID.contato), tentando: conta(x, ID.tentando), nat: conta(x, ID.naoAt),
      m90: x.filter(i => idade(i) > 90).length, m180: x.filter(i => idade(i) > 180).length,
      media: x.reduce((s, i) => s + idade(i), 0) / x.length,
    }));
    const n = (k, r, t) => ({ k, r, t, h: l => int(l[k]) });
    const cols = [
      { k: 'nome', r: DIMS.find(d => d[0] === col)[1], esq: true, cls: 'esq nome', s: l => l.nome, h: l => `<button class="lk limpo" data-filtra="${col}:${l.k}">${esc(l.nome)}</button>` },
      n('par', 'Parados'), n('base', `Leads com +${dias} dias`),
      { k: 'pp', r: '% parado', h: l => fp(l.pp), st: l => !l.pp ? '' : `background:rgba(200,16,46,${Math.min(l.pp, 30) / 75})` },
      n('contato', 'Em contato'), n('tentando', 'Tentando contato'), n('nat', 'Não atendido'),
      n('m90', 'Há +90 dias'), n('m180', 'Há +180 dias'),
      { k: 'media', r: 'Idade média', t: 'Dias desde a entrada', h: l => int(l.media) + ' dias' },
    ];
    return `<div class="card"><h2>${titulo}</h2><div class="sub">${sub}</div>${tabela('par-' + col, cols, linhas, { ordem: { k: 'par', asc: false }, limite: 25 })}</div>`;
  };
  const kp = (rot, st) => { const q = conta(ids, st); return kpi(rot, int(q), fp(pct(q, ids.length)) + ' dos parados'); };
  el.innerHTML = `<div class="card"><h2>Em atendimento há mais de ${dias} dias</h2>
    <div class="sub">Leads que entraram até ${br(corte)} e seguem com atendimento aberto, sem qualificação e sem descarte, na listagem do Sigavi de ${br(maxLead)}. Aqui vale todo o histórico (desde ${br(minLead)}) com os filtros; o período do topo não se aplica. Clique em um nome para filtrar.</div>
    <div class="ctrl"><div class="seg">${[30, 60, 90, 180].map(d => `<button data-pardias="${d}" class="${dias === d ? 'on' : ''}">+${d} dias</button>`).join('')}</div></div></div>
    <div class="kpis">${kpi('Parados', int(ids.length), fp(pct(ids.length, base.length)) + ` dos ${int(base.length)} leads com +${dias} dias`)}${kp('Em contato', ID.contato)}${kp('Tentando contato', ID.tentando)}${kp('Não atendido', ID.naoAt)}</div>
    <div class="card"><h2>Parados por mês de entrada</h2><div class="sub">Quando entraram os leads que continuam abertos</div><div id="gp"></div></div>` +
    tab('Por corretor', 'co', 'Corretor atual de cada lead') + tab('Por equipe', 'eq', '') + tab('Por produto', 'emp', '') + tab('Por campanha', 'cp', 'Campanha de origem do lead');
  const meses = base.length ? [...new Set(base.map(i => mesKey(L.d[i])))].sort() : [];
  if (!meses.length) { $('#gp').innerHTML = '<div class="vazio">Sem leads com essa idade.</div>'; return; }
  const pos = new Map(meses.map((k, i) => [k, i])), v = [0, 1, 2, 3].map(() => Array(meses.length).fill(0));
  for (const i of ids) v[L.st[i] === ID.contato ? 0 : L.st[i] === ID.tentando ? 1 : L.st[i] === ID.naoAt ? 2 : 3][pos.get(mesKey(L.d[i]))]++;
  const series = [{ nome: 'Em contato', c: COR.atend, v: v[0] }, { nome: 'Tentando contato', c: '#E69500', v: v[1] }, { nome: 'Não atendido', c: '#C8102E', v: v[2] }];
  if (v[3].some(Boolean)) series.push({ nome: 'Outros', c: '#D5CCCA', v: v[3], claro: true });
  barras($('#gp'), meses.map(mesNome), series, { h: 220 });
}

function tDescartes(el) {
  const ids = leads(S.ini, S.fim), m = agg(ids), nomes = motNomes(), col = motCol();
  const top = topMot(m).slice(0, 8).map(x => x[0]);
  const gl = agrupar(ids, S.linhas);
  const linhas = [...gl].map(([k, x]) => {
    const a = agg(x), o = { nome: D[S.linhas][k], leads: a.n, desc: a.desc, pdesc: pct(a.desc, a.n), a };
    top.forEach(t => o['m' + t] = pct(a.mot.get(t) || 0, a.desc));
    o.outros = pct(a.desc - top.reduce((s, t) => s + (a.mot.get(t) || 0), 0), a.desc);
    o.det = regDet({ col: S.linhas, k, nome: o.nome, ids: x });
    return o;
  }).filter(o => o.leads >= S.minDesc);
  const total = { total: true, nome: 'Média do recorte', leads: m.n, desc: m.desc, pdesc: pct(m.desc, m.n), a: m };
  top.forEach(t => total['m' + t] = pct(m.mot.get(t) || 0, m.desc));
  total.outros = pct(m.desc - top.reduce((s, t) => s + (m.mot.get(t) || 0), 0), m.desc);
  const celula = (k, id) => ({
    k, r: id == null ? 'Outros' : esc(nomes[id]), cls: 'c',
    h: r => {
      if (r[k] == null) return 'n/d';
      if (S.valor === 'qtd') return int(id == null ? r.desc - top.reduce((s, t) => s + (r.a.mot.get(t) || 0), 0) : r.a.mot.get(id) || 0);
      if (S.valor === 'dif' && !r.total) { const v = r[k] - total[k]; return (v > 0 ? '+' : '') + nf1.format(v); }
      return fp(r[k]);
    },
    st: r => {
      if (r.total || r[k] == null) return '';
      if (S.valor === 'dif') { const v = r[k] - total[k], a = Math.min(Math.abs(v) / 22, 1) * .55; return `background:rgba(${v > 0 ? '200,16,46' : '42,120,214'},${a})`; }
      const a = Math.min(r[k] / 55, 1) * .6; return `background:rgba(200,16,46,${a})` + (a > .45 ? ';color:#fff' : '');
    },
    dica: r => `${r.nome}\n${id == null ? 'Outros motivos' : nomes[id]}: ${fp(r[k])} dos descartados\nMédia do recorte: ${fp(total[k])}`,
  });
  const cols = [
    { k: 'nome', r: DIMS.find(d => d[0] === S.linhas)[1], esq: true, cls: 'esq nome', s: r => r.nome, h: r => r.total ? r.nome : `<span class="lk" data-det="${r.det}">${esc(r.nome)}</span>` },
    { k: 'leads', r: 'Leads', h: r => int(r.leads) },
    { k: 'pdesc', r: '% descart.', h: r => fp(r.pdesc) },
    ...top.map(t => celula('m' + t, t)),
    celula('outros', null),
  ];
  if (S.motivoTend == null || S.motivoTend[0] !== col || !m.mot.has(S.motivoTend[1])) S.motivoTend = top.length ? [col, top[0]] : null;
  el.innerHTML = `<div class="card"><h2>Mapa de descartes</h2><div class="sub">De cada linha, quanto dos descartados caiu em cada motivo. Em "diferença", vermelho está acima da média e azul abaixo (em pontos percentuais).</div>
    <div class="ctrl"><label class="chk">Linhas <select id="linhas">${['cp', 'cj', 'an', 'emp', 'eq', 'co', 'ca', 'pl', 'ti'].map(k => `<option value="${k}" ${S.linhas === k ? 'selected' : ''}>${DIMS.find(d => d[0] === k)[1]}</option>`).join('')}</select></label>
    <div class="seg">${[['pct', '% dos descartados'], ['dif', 'Diferença vs média'], ['qtd', 'Quantidade']].map(([k, r]) => `<button data-valor="${k}" class="${S.valor === k ? 'on' : ''}">${r}</button>`).join('')}</div>
    <label class="chk">Mínimo de leads <input type="number" id="minDesc" value="${S.minDesc}" min="1" style="width:70px"></label></div>
    ${tabela('mapa', cols, linhas, { total, cls: 'mapa', ordem: { k: 'leads', asc: false }, limite: 40 })}</div>
  <div class="grid2"><div class="card"><h2>Todos os motivos</h2><div class="sub">Clique para filtrar o dash por um motivo</div>${listaMotivos(m, { n: 40 })}</div>
  <div class="card"><h2>Motivo ao longo dos meses</h2><div class="sub">% dos descartados de cada mês de entrada, com os filtros atuais (ignora o período). O Sigavi mudou a lista de motivos em ago/26: em "Agrupados" a série fica comparável.</div>
  <div class="ctrl"><select id="mtend" style="max-width:100%">${[...m.mot].sort((a, b) => b[1] - a[1]).map(([id]) => `<option value="${id}" ${S.motivoTend && S.motivoTend[1] === id ? 'selected' : ''}>${esc(nomes[id])}</option>`).join('')}</select></div><div id="gt"></div></div></div>`;
  $('#linhas').onchange = e => { S.linhas = e.target.value; desenhar(); };
  $('#minDesc').onchange = e => { S.minDesc = +e.target.value || 1; desenhar(); };
  const sel = $('#mtend');
  const tend = () => {
    if (!S.motivoTend) { $('#gt').innerHTML = '<div class="vazio">Sem descartes.</div>'; return; }
    const meses = [...new Set(L.d.map(mesKey))].sort(), t = meses.map(() => [0, 0]), pos = new Map(meses.map((k, i) => [k, i]));
    for (const i of leads(minLead, maxLead, 'mo')) if (L[col][i] !== ID.aberto[col]) { const x = t[pos.get(mesKey(L.d[i]))]; x[1]++; if (L[col][i] === S.motivoTend[1]) x[0]++; }
    linha($('#gt'), meses.map(mesNome), t.map(x => pct(x[0], x[1])), { fmt: v => nf1.format(v) + '%', nome: nomes[S.motivoTend[1]], h: 220, extra: i => `${t[i][0]} de ${t[i][1]} descartados` });
  };
  sel.onchange = () => { S.motivoTend = [col, +sel.value]; tend(); };
  tend();
}

function tSafra(el) {
  const ids = leads(minLead, maxLead), g = new Map();
  for (const i of ids) { const k = mesKey(L.d[i]); if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
  const meses = [...new Set(L.d.map(mesKey))].sort();
  const linhas = meses.map(k => {
    const m = agg(g.get(k) || []), v = invest(mesIni(k), Math.min(mesFim(k), maxSpend));
    return { nome: mesNome(k), k, leads: m.n, sq: m.soQual, ag: m.agend, re: m.realiz, pr: m.prop, ve: m.venda, qual: m.qual, inv: v.total, cq: div(v.total, m.qual), lq: div(m.n, m.qual), lv: div(m.n, m.visitas), cv: div(v.total, m.visitas) };
  });
  const n = (k, r, f = int) => ({ k, r, h: x => f(x[k]) });
  const dec = v => v == null ? 'n/d' : nf1.format(v);
  el.innerHTML = `<div class="grid2"><div class="card"><h2>Leads para gerar um qualificado</h2><div class="sub">Por mês de entrada do lead. Quanto menor, melhor.</div><div id="s1"></div></div>
  <div class="card"><h2>Custo por qualificado</h2><div class="sub">Investimento do mês ÷ qualificados daquela safra</div><div id="s2"></div></div></div>
  <div class="card"><h2>Qualificados por etapa</h2><div class="sub">Situação atual de cada safra. Meses recentes ainda evoluem. Proposta e venda contam uma vez por pessoa, então as etapas podem somar um pouco menos que o total de qualificados.</div><div id="s3"></div></div>
  <div class="card"><h2>Tabela de safra</h2><div class="sub">Usa os filtros de cima, menos o período. Cada mês é um número vivo: muda conforme o CRM anda.</div>
  ${tabela('safra', [{ k: 'k', r: 'Mês', esq: true, cls: 'esq', s: x => x.k, h: x => x.nome }, n('leads', 'Leads'), n('sq', 'Qualificado'), n('ag', 'Visita agendada'), n('re', 'Visita realizada'), n('pr', 'Proposta'), n('ve', 'Venda'), n('qual', 'Total qualif.'), n('inv', 'Invest.', brl), n('cq', 'Custo por qualif.', brl), n('lq', 'Leads por qualif.', dec), n('cv', 'Custo por visita gerada', brl), n('lv', 'Leads por visita gerada', dec)], linhas, { ordem: { k: 'k', asc: false } })}</div>
  <div class="card" id="qlista"></div>`;
  if (TODAS.fac) pintarQualificados(); else $('#qlista').innerHTML = '<div class="vazio">A lista aparece na próxima atualização dos dados.</div>';
  const rot = linhas.map(x => x.nome);
  barras($('#s1'), rot, [{ nome: 'Leads por qualificado', c: '#C8102E', v: linhas.map(x => x.lq || 0) }], { fmt: v => v ? Math.round(v) : '' });
  const r = regraInvest();
  if (!r.meta && !r.google) $('#s2').innerHTML = `<div class="vazio">${r.motivo}</div>`;
  else barras($('#s2'), rot, [{ nome: 'Custo por qualificado', c: '#8B0C1F', v: linhas.map(x => x.cq || 0) }], { fmt: v => v ? brlK(v) : '', fmtDica: brl });
  const s = (nome, k, c, claro) => ({ nome, c, claro, v: linhas.map(x => x[k]) });
  barras($('#s3'), rot, [s('Venda', 've', '#4a0510'), s('Proposta', 'pr', '#8B0C1F'), s('Visita realizada', 're', '#C8102E'), s('Visita agendada', 'ag', '#e8808f', true), s('Qualificado', 'sq', '#f6cdd3', true)], { h: 240 });
}

/* lista dos qualificados da safra, com período próprio (data de entrada do lead) */
function contato(fac) {
  const c = CONTATOS && CONTATOS[fac];
  return c ? { nome_: c[0], tel: c[1], mail: c[2] } : {};
}
function pintarQualificados() {
  const alvo = $('#qlista'); if (!alvo) return;
  const meses = [...new Set(L.d.map(mesKey))].sort().reverse();
  let ini = minLead, fim = maxLead;
  if (S.qlPer === 'topo') [ini, fim] = [S.ini, S.fim];
  else if (S.qlPer === 'datas') [ini, fim] = [S.qlIni ?? minLead, S.qlFim ?? maxLead];
  else if (S.qlPer !== 'tudo') [ini, fim] = [mesIni(S.qlPer), mesFim(S.qlPer)];
  const todos = leads(ini, fim).filter(i => idQual.has(L.st[i]));
  const sits = QUALIF.map(n => D.st.indexOf(n)).filter(k => k >= 0);
  const ids = S.qlSit === '' ? todos : todos.filter(i => L.st[i] === +S.qlSit);
  const repetida = i => (L.st[i] === ID.proposta || L.st[i] === ID.venda) && !unica(i);
  const linhas = ids.map(i => ({
    data: L.d[i], fac: L.fac[i], ...contato(L.fac[i]), emp: D.emp[L.emp[i]], sit: D.st[L.st[i]], rep: repetida(i), at: D.at[L.at[i]],
    mot: L.mo[i] === ID.aberto.mo ? '' : D.mo[L.mo[i]], ca: D.ca[L.ca[i]], cp: D.cp[L.cp[i]], cj: D.cj[L.cj[i]], an: D.an[L.an[i]],
    ti: D.ti[L.ti[i]], eq: D.eq[L.eq[i]], co: D.co[L.co[i]],
  }));
  const t = (k, r, cls = '') => ({ k, r, esq: true, cls: 'esq ' + cls, h: x => esc(x[k] || '-') });
  const longa = (k, r) => ({ ...t(k, r), h: x => `<div class="ql">${esc(x[k] || '-')}</div>` });
  const cols = [
    { k: 'data', r: 'Entrada', h: x => `<div class="q1">${br(x.data)}</div>` },
    { k: 'fac', r: 'FAC', h: x => `<div class="q2">${x.fac || '-'}</div>` },
    ...(CONTATOS ? [{ ...t('nome_', 'Nome'), h: x => `<div class="q3">${esc(x.nome_ || '-')}</div>` }, t('tel', 'Telefone'), t('mail', 'E-mail')] : []),
    t('emp', 'Empreendimento'),
    { ...t('sit', 'Situação'), h: x => esc(x.sit) + (x.rep ? '<div class="mini">mesma FAC, já contada</div>' : '') },
    { ...t('at', 'Atendimento'), h: x => esc(x.at) + (x.mot ? `<div class="mini">${esc(x.mot)}</div>` : '') },
    t('ca', 'Canal'), longa('cp', 'Campanha de origem'), longa('cj', 'Conjunto'), longa('an', 'Anúncio'),
    t('ti', 'Tipo'), t('eq', 'Equipe'), t('co', 'Corretor'),
  ];
  const pessoas = new Set(ids.map(i => L.fac[i])).size;
  const op = (v, r) => `<option value="${v}" ${String(S.qlPer) === v ? 'selected' : ''}>${r}</option>`;
  alvo.innerHTML = `<h2>Leads qualificados considerados</h2>
    <div class="sub">${int(ids.length)} entrada(s) de ${int(pessoas)} FAC(s), de ${br(ini)} a ${br(fim)}, pela data de entrada do lead. A situação é a atual no Sigavi. Os filtros de cima também valem.${CONTATOS ? '' : ' Nome, telefone e e-mail aparecem depois que o painel passar a usar uma senha forte.'}</div>
    <div class="ctrl"><select id="qlPer">${op('tudo', 'Todo o histórico')}${op('topo', 'Período do topo')}${meses.map(k => op(k, mesNome(k))).join('')}${op('datas', 'Escolher datas')}</select>
    ${S.qlPer === 'datas' ? `<input type="date" id="qlIni" value="${iso(ini)}"><span class="ate">até</span><input type="date" id="qlFim" value="${iso(fim)}">` : ''}
    <select id="qlSit"><option value="">Todas as situações (${int(todos.length)})</option>${sits.map(k => `<option value="${k}" ${S.qlSit === String(k) ? 'selected' : ''}>${esc(D.st[k])} (${int(todos.filter(i => L.st[i] === k).length)})</option>`).join('')}</select></div>
    ${tabela('qlista', cols, linhas, { ordem: { k: 'data', asc: false }, limite: 50, cls: CONTATOS ? 'comnome' : '' })}`;
  $('#qlPer').onchange = e => { S.qlPer = e.target.value; if (S.qlPer === 'datas') { S.qlIni = ini; S.qlFim = fim; } pintarQualificados(); };
  $('#qlSit').onchange = e => { S.qlSit = e.target.value; pintarQualificados(); };
  const datas = () => { const a = $('#qlIni').value, z = $('#qlFim').value; if (!a || !z) return; S.qlIni = Math.min(deIso(a), deIso(z)); S.qlFim = Math.max(deIso(a), deIso(z)); pintarQualificados(); };
  if ($('#qlIni')) { $('#qlIni').onchange = datas; $('#qlFim').onchange = datas; }
}

function tNotas(el) {
  el.innerHTML = `<div class="card"><h2>Como ler este painel</h2><div class="notas">
  <p><b>Sem repetidos</b> (padrão): o Sigavi repete a mesma FAC a cada entrada. Linhas da mesma FAC e do mesmo produto com até 1 hora de intervalo contam uma vez. Retornos depois disso contam como lead e levam junto a qualificação e a visita, porque cada campanha trouxe a pessoa. <b>Proposta e venda</b> contam uma única vez por FAC, na primeira entrada dos últimos 12 meses, e o mesmo vale para os <b>parados há +30 dias</b>. "Todas as entradas" conta cada linha, como o Looker.</p>
  <p><b>Leads Sigavi</b>: linhas da aba "Sigavi Relatório", pela data de entrada. Vai até ${br(maxLead)} e só anda quando a aba é atualizada.</p>
  <p><b>Campanha de cada lead</b>: o último formulário do Meta do mesmo empreendimento da FAC, preenchido por aquele e-mail nos 2 dias anteriores; se não houver, o último de qualquer empreendimento até a data da FAC. A coluna "Campanha no Meta" da planilha (e o Looker) usa o primeiro, de qualquer data, por isso os números por campanha podem diferir.</p>
  <p><b>Qualificado</b>: situação Qualificado, Visita Agendada, Visita Realizada, Proposta ou Venda (igual ao Looker). <b>Visitas</b>: as mesmas, sem "Qualificado".</p>
  <p><b>Em atendimento há +30 dias</b>: atendimento ainda aberto, sem qualificação nem descarte, em lead que entrou há mais de 30 dias contados da última listagem. Considera todo o histórico, não o período do filtro.</p>
  <p><b>Em atendimento</b> e <b>descartado</b>: campo Atendimento e Motivo Finalização. O % de cada motivo é sobre os descartados.</p>
  <p><b>Investimento Meta</b>: aba "Campanhas Dados", diário, por anúncio. O produto sai do nome da campanha. Nas campanhas [LV] (conta Lindenberg Vendas, "Institucional" no Histórico) vale o produto em que os leads delas entram no CRM, como Duarte Jota e Duarte Ibirapuera.</p>
  <p><b>Investimento Google</b>: ${G.diario ? 'aba diária por campanha.' : 'aba "Google ADS", mensal por conta. Em recortes que cortam um mês, o valor é rateado por dia e aparece com ≈. Nesta aba a conta Jota não separa Studios de Residencial (tudo em Jota Residencial).'} O Google não se liga a uma campanha específica do CRM, então entra só por produto, canal e total.</p>
  <p><b>Custo por lead</b>: investimento ÷ leads do Sigavi. <b>CPL Meta</b>: gasto Meta ÷ cadastros que o próprio Meta contou.</p>
  <p><b>Alertas</b>: Descarte acima do normal exige pelo menos 8 pontos acima do esperado e diferença que não pareça acaso. Escalar: com verba nos últimos 7 dias, R$ 1.000 ou mais no período, 8+ aproveitados, custo por aproveitado 25% abaixo da referência e descarte não pior que o esperado. Caro: R$ 2.000+ e custo 40% acima. Motivo concentrado: o dobro do resto do produto. No nível de anúncio, o mesmo anúncio é somado em todos os conjuntos e campanhas do produto e só entram alertas de custo (por aproveitado e por qualificado, este a partir de 2 qualificados). As sugestões são ponto de partida, não diagnóstico.</p>
  <p><b>Sem investimento (n/d)</b>: filtros por equipe, corretor, tipo, motivo ou plataforma, porque o gasto não existe nesses cortes.</p>
  <p>Dados pessoais: FAC, nome, telefone e e-mail aparecem só na lista de qualificados, na aba Safra, dentro do arquivo cifrado. Nome, telefone e e-mail só entram quando a senha do painel é forte. Mensagens dos leads nunca são publicadas.</p></div></div>`;
}

/* ---------- gaveta de detalhe ---------- */
function detalhar(i) {
  const x = DET[i], m = agg(x.ids), media = agg(leads(S.ini, S.fim));
  const sit = agrupar(x.ids, 'st');
  const g = $('#gaveta'), a = $('aside', g);
  const mini = col => {
    const gl = agrupar(x.ids, col);
    return tabela('g-' + col, [
      { k: 'nome', r: DIMS.find(d => d[0] === col)[1], esq: true, cls: 'esq nome', s: r => r.nome, h: r => esc(r.nome) },
      { k: 'leads', r: 'Leads', h: r => int(r.leads) }, { k: 'emAt', r: '% em atend.', h: r => fp(r.emAt) }, { k: 'qual', r: 'Qualif.', h: r => int(r.qual) },
      { k: 'motP', r: 'Motivo nº 1', esq: true, cls: 'motivo', h: r => r.motId == null ? 'n/d' : `${esc(motNomes()[r.motId])} <b>${fp(r.motP)}</b>` },
    ], [...gl].map(([k, ids]) => linhaMetricas(D[col][k], ids, null, null)), { limite: 8, ordem: { k: 'leads', asc: false } });
  };
  a.innerHTML = `<div class="gcab"><div><div class="mini">${DIMS.find(d => d[0] === x.col)[1]} · ${br(S.ini)} a ${br(S.fim)}</div><h2>${esc(x.nome)}</h2></div><button class="btn sec" data-fecha>Fechar</button></div>
  <div><button class="btn" data-filtra="${x.col}:${x.k}">Filtrar o painel por isto</button></div>
  <div class="kpis">${kpi('Leads', int(m.n))}${kpi('Em atendimento', fp(pct(m.emAt, m.n)), 'média ' + fp(pct(media.emAt, media.n)))}${kpi('Qualificados', int(m.qual), fp(pct(m.qual, m.n)) + ' · média ' + fp(pct(media.qual, media.n)))}${x.inv != null ? kpi('Investimento', brl(x.inv), 'por lead ' + brl(div(x.inv, m.n))) : ''}</div>
  <div class="card"><h2>Por que foi descartado</h2><div class="sub">${int(m.desc)} descartados. O traço preto marca a média do recorte.</div>${listaMotivos(m, { media, n: 14 })}</div>
  <div class="card"><h2>Situação atual</h2><div class="barras">${[...sit].sort((p, q) => q[1].length - p[1].length).map(([k, v]) => `<div class="bl"><span>${esc(D.st[k])}</span><span class="tr"><i style="width:${v.length / m.n * 100}%;background:#2a78d6"></i></span><em>${fp(pct(v.length, m.n))} <small>${v.length}</small></em></div>`).join('')}</div></div>
  <div class="card"><h2>Por equipe</h2>${mini('eq')}</div>
  <div class="card"><h2>Por corretor</h2>${mini('co')}</div>
  ${x.col === 'cp' ? `<div class="card"><h2>Por anúncio</h2>${mini('an')}</div>` : ''}`;
  g.hidden = false; a.scrollTop = 0;
}

/* ---------- barra de filtros ---------- */
function presets() {
  const meses = [...new Set([...L.d, ...M.d.filter(d => d >= minLead)].map(mesKey))].sort().reverse();
  return [['7d', 'Últimos 7 dias do Sigavi'], ['30d', 'Últimos 30 dias do Sigavi'], ['90d', 'Últimos 90 dias'], ['mes', 'Mês atual'], ['mesant', 'Mês passado'], ['tudo', 'Tudo (12 meses)'], ...meses.map(k => ['m:' + k, mesNome(k)]), ['custom', 'Datas escolhidas']];
}
function aplicaPreset(p) {
  S.preset = p;
  const hoje = mesKey(maxSpend);
  const mes = k => { S.ini = mesIni(k); S.fim = Math.min(mesFim(k), Math.max(maxLead, maxSpend)); };
  if (p === '7d' || p === '30d' || p === '90d') { S.fim = maxLead; S.ini = maxLead - (parseInt(p) - 1); }
  else if (p === 'mes') mes(hoje);
  else if (p === 'mesant') mes(mesKey(mesIni(hoje) - 1));
  else if (p === 'tudo') { S.ini = minLead; S.fim = Math.max(maxLead, maxSpend); }
  else if (p.startsWith('m:')) mes(p.slice(2));
}
function pintarBarra() {
  $('#preset').value = S.preset; $('#ini').value = iso(S.ini); $('#fim').value = iso(S.fim);
  $('#comparar').checked = S.comparar;
  document.querySelectorAll('#modo button').forEach(b => b.classList.toggle('on', b.dataset.m === S.modo));
  document.querySelectorAll('#contar button').forEach(b => b.classList.toggle('on', b.dataset.c === S.contar));
  $('#filtros').innerHTML = DIMS.map(([k, r]) => `<button class="fbtn ${S.f[k].size ? 'on' : ''}" data-dim="${k}">${r}${S.f[k].size ? ' (' + S.f[k].size + ')' : ''} ▾</button>`).join('');
  const chips = DIMS.flatMap(([k, r]) => [...S.f[k]].map(v => `<button class="chip" data-tira="${k}:${v}" title="Remover">${r}: ${esc(dimNomes(k)[v])} ×</button>`));
  $('#chips').innerHTML = chips.join('') + (chips.length ? '<button class="chip limpar" data-limpa>Limpar filtros</button>' : '');
  const av = [];
  if (S.fim > maxLead) av.push(`Os leads do Sigavi vão até ${br(maxLead)}; o investimento vai até ${br(maxSpend)}. Os custos por lead depois dessa data ficam distorcidos.`);
  const r = regraInvest();
  if (r.motivo) av.push(r.motivo);
  $('#aviso').textContent = av.join(' ');
}

let popDim = null;
function abrirPop(k, botao) {
  const pop = $('#pop');
  if (popDim === k && !pop.hidden) { fecharPop(); return; }
  popDim = k;
  const col = colDe(k), cont = new Map();
  for (const i of leads(S.ini, S.fim, k)) cont.set(L[col][i], (cont.get(L[col][i]) || 0) + 1);
  S.f[k].forEach(v => cont.has(v) || cont.set(v, 0));
  const itens = [...cont].sort((a, b) => b[1] - a[1]);
  pop.innerHTML = `<input type="search" placeholder="Buscar"><div class="lista"></div>`;
  const pinta = q => $('.lista', pop).innerHTML = itens.filter(([v]) => D[col][v].toLowerCase().includes(q)).map(([v, n]) => `<label><input type="checkbox" value="${v}" ${S.f[k].has(v) ? 'checked' : ''}><span>${esc(D[col][v])}</span><em>${int(n)}</em></label>`).join('') || '<div class="vazio">Nada encontrado</div>';
  pinta('');
  $('input[type=search]', pop).oninput = e => pinta(e.target.value.toLowerCase());
  $('.lista', pop).onchange = e => { const v = +e.target.value; e.target.checked ? S.f[k].add(v) : S.f[k].delete(v); desenhar(); };
  const r = botao.getBoundingClientRect();
  pop.hidden = false;
  pop.style.top = Math.min(r.bottom + 6, innerHeight - 320) + 'px';
  pop.style.left = Math.max(12, Math.min(r.left, innerWidth - pop.offsetWidth - 12)) + 'px';
  $('input[type=search]', pop).focus();
}
function fecharPop() { $('#pop').hidden = true; popDim = null; }

function desenhar() {
  DET.length = 0;
  pintarBarra();
  document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('on', b.dataset.aba === S.aba));
  const el = document.createElement('div');
  el.style.display = 'contents';
  const tela = $('#tela'), y = scrollY;
  tela.replaceChildren(el);
  ({ alertas: tAlertas, geral: tGeral, campanhas: tCampanhas, descartes: tDescartes, parados: tParados, times: tTimes, safra: tSafra, notas: tNotas })[S.aba](el);
  scrollTo(0, y);
}

function eventos() {
  $('#abas').innerHTML = ABAS.map(([k, r]) => `<button data-aba="${k}">${r}</button>`).join('');
  $('#preset').innerHTML = presets().map(([k, r]) => `<option value="${k}">${r}</option>`).join('');
  $('#preset').onchange = e => { aplicaPreset(e.target.value); desenhar(); };
  const datas = () => { const a = $('#ini').value, z = $('#fim').value; if (!a || !z) return; S.preset = 'custom'; S.ini = Math.min(deIso(a), deIso(z)); S.fim = Math.max(deIso(a), deIso(z)); desenhar(); };
  $('#ini').onchange = datas; $('#fim').onchange = datas;
  $('#comparar').onchange = e => { S.comparar = e.target.checked; desenhar(); };
  document.addEventListener('click', e => {
    const q = s => e.target.closest(s);
    let t;
    if ((t = q('[data-dim]'))) return abrirPop(t.dataset.dim, t);
    if (!$('#pop').hidden && !e.target.closest('#pop') && e.target.isConnected) fecharPop();
    if ((t = q('[data-aba]'))) { S.aba = t.dataset.aba; scrollTo(0, 0); return desenhar(); }
    if ((t = q('#modo button'))) { if (S.modo !== t.dataset.m) { S.modo = t.dataset.m; S.f.mo.clear(); desenhar(); } return; }
    if ((t = q('#contar button'))) { if (S.contar !== t.dataset.c) { S.contar = t.dataset.c; usarContagem(); $('#gaveta').hidden = true; desenhar(); } return; }
    if ((t = q('[data-tira]'))) { const [k, v] = t.dataset.tira.split(':'); S.f[k].delete(+v); return desenhar(); }
    if (q('[data-limpa]')) { Object.values(S.f).forEach(s => s.clear()); return desenhar(); }
    if ((t = q('[data-filtra]'))) { const [k, v] = t.dataset.filtra.split(':'); S.f[k].has(+v) && !t.closest('#gaveta') ? S.f[k].delete(+v) : S.f[k].add(+v); $('#gaveta').hidden = true; return desenhar(); }
    if (q('[data-fecha]') || q('#gaveta .fundo')) { $('#gaveta').hidden = true; return; }
    if ((t = q('[data-det]'))) return detalhar(+t.dataset.det);
    if ((t = q('[data-abre]'))) { const k = t.dataset.abre; S.abertos.has(k) ? S.abertos.delete(k) : S.abertos.add(k); const w = t.closest('[data-tab]'); w.innerHTML = corpoTabela(w.dataset.tab); return; }
    if ((t = q('[data-ord]'))) { const w = t.closest('[data-tab]'), id = w.dataset.tab, o = S.ordem[id] || TAB[id].op.ordem; const k = t.dataset.ord; S.ordem[id] = { k, asc: o && o.k === k ? !o.asc : k === 'nome' }; w.innerHTML = corpoTabela(id); return; }
    if ((t = q('[data-mais]'))) { const id = t.dataset.mais; S.limite[id] = (S.limite[id] || TAB[id].op.limite || 60) + 60; const w = t.closest('[data-tab]'); w.innerHTML = corpoTabela(id); return; }
    if ((t = q('[data-nivel]'))) { S.nivel = t.dataset.nivel; S.abertos.clear(); return desenhar(); }
    if ((t = q('[data-valor]'))) { S.valor = t.dataset.valor; return desenhar(); }
    if ((t = q('[data-funil]'))) { S.funil = t.dataset.funil; return desenhar(); }
    if ((t = q('[data-pardias]'))) { S.parDias = +t.dataset.pardias; return desenhar(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#gaveta').hidden = true; fecharPop(); } });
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
  D = dados.dims; TODAS = dados.leads; M = dados.meta; G = dados.google; CONTATOS = dados.contatos || null;
  usarContagem();
  $('#contar').hidden = !TODAS.nova;
  const acha = (dim, nome) => D[dim].findIndex(v => v.toLowerCase() === nome.toLowerCase());
  ID = { novo: acha('ti', 'Novo Lead'), emAt: acha('at', 'Em Atendimento'), fin: acha('at', 'Atendimento Finalizado'), contato: acha('st', 'Em Contato'), tentando: acha('st', 'Tentando Contato'), naoAt: acha('st', 'Não Atendido'), qualificado: acha('st', 'Qualificado'), agendada: acha('st', 'Visita Agendada'), realizada: acha('st', 'Visita Realizada'), proposta: acha('st', 'Proposta'), venda: acha('st', 'Venda'), aberto: { mo: acha('mo', '(em aberto)'), gr: acha('gr', '(em aberto)') } };
  idQual = new Set(QUALIF.map(n => acha('st', n)));
  const ext = a => a.reduce((r, v) => [Math.min(r[0], v), Math.max(r[1], v)], [Infinity, -Infinity]);
  [minLead, maxLead] = ext(TODAS.d);
  maxMeta = ext(M.d)[1];
  const geradoEm = deIso(dados.gerado.slice(0, 10).split('/').reverse().join('-'));
  maxGoogle = G.diario ? ext(G.d)[1] : geradoEm - 1;
  maxSpend = Math.max(maxMeta, maxGoogle);
  $('#frescor').textContent = `Sigavi até ${br(maxLead)} · Meta até ${br(maxMeta)} · Google até ${br(maxGoogle)} · gerado ${dados.gerado}`;
  $('#carregando').hidden = true; $('#porta').hidden = true; $('#app').hidden = false;
  aplicaPreset('30d');
  eventos();
  desenhar();
}

/* ---------- acesso ---------- */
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
      const r = await fetch('dados_local.json', { cache: 'no-store' });
      if (r.ok) return iniciar(await r.json());
    }
    const rk = await fetch('chave.json?t=' + Date.now(), { cache: 'no-store' });
    if (!rk.ok) throw new Error('A senha deste painel ainda não foi definida.');
    const chave = await rk.json();
    const rd = await fetch((local ? 'dados_local.enc.json' : DADOS_URL) + '?t=' + Math.floor(Date.now() / 6e5), { cache: 'no-store' });
    if (!rd.ok) throw new Error('Os dados ainda não foram gerados.');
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
