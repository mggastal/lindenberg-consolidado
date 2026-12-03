'use strict';
/* Aba de alertas: compara cada campanha, conjunto ou anúncio com o resto do mesmo produto.
   A comparação de descarte considera a semana de entrada de cada lead, porque lead novo
   ainda teve menos tempo para ser descartado. */
const REGRA = {
  difDesc: 8, z: 2, motivoMin: 8, motivoX: 2, motivoPp: 15,
  escalarGasto: 1000, escalarLeads: 8, escalarCusto: .75,
  caroGasto: 2000, caroCusto: 1.4, semLeadGasto: 500, naoAt: 15,
};
const SUGESTAO = {
  'Sem perfil': 'Revisar público e deixar preço, metragem e bairro explícitos no criativo.',
  'Sem interesse': 'Revisar a promessa do anúncio: quem chega pode estar esperando outra coisa.',
  'Sem interação': 'Testar formulário de maior intenção e conferir o tempo até o primeiro contato.',
  'Não clicou': 'Usar formulário de maior intenção (com tela de confirmação).',
  'Contato inválido': 'Exigir confirmação de telefone no formulário.',
  'Fora do público': 'Revisar exclusões de público (corretores, fornecedores, outras regiões, locação).',
  'Com perfil, sem fit': 'Público bom para outro produto ou momento: avaliar remarketing.',
};
const TIPOS = { revisar: ['Revisar', '#C8102E'], atencao: ['Atenção', '#B86E00'], oportunidade: ['Oportunidade', '#1a7a43'] };

const descartado = i => L.mo[i] !== ID.aberto.mo && !idQual.has(L.st[i]);
const semana = d => Math.floor((d + 2) / 7);

function leadsProduto(ini, fim) {
  const out = [];
  for (let i = 0; i < L.d.length; i++) if (L.d[i] >= ini && L.d[i] <= fim && (!S.f.emp.size || S.f.emp.has(L.emp[i]))) out.push(i);
  return out;
}

function analisar(ini, fim, nivel, minLeads) {
  const ids = leadsProduto(ini, fim);
  /* no nível de anúncio, o mesmo anúncio é somado em todas as campanhas e conjuntos do produto */
  const empCp = new Map();
  if (nivel === 'an') {
    const verbaCp = new Map(), leadsCp = new Map();
    const mais = (m, cp, emp, v) => { let x = m.get(cp); if (!x) m.set(cp, x = new Map()); x.set(emp, (x.get(emp) || 0) + v); };
    for (let i = 0; i < M.d.length; i++) mais(verbaCp, M.cp[i], M.emp[i], M.sp[i]);
    for (let i = 0; i < L.d.length; i++) mais(leadsCp, L.cp[i], L.emp[i], 1);
    for (const m of [leadsCp, verbaCp]) for (const [cp, x] of m) empCp.set(cp, maisDe(x));
  }
  const chave = (T, i) => nivel === 'cp' ? String(T.cp[i]) : (nivel === 'an' ? empCp.get(T.cp[i]) : T.cp[i]) + '|' + T[nivel][i];
  const parte = (g, cp, cj) => { const k = cp + '|' + cj; let p = g.partes.get(k); if (!p) g.partes.set(k, p = { cp, cj, sp: 0, n: 0, apr: 0, q: 0 }); return p; };
  const soma = (m, k) => { let a = m.get(k); if (!a) m.set(k, a = { n: 0, d: 0, mot: new Map() }); return a; };
  const conta = (a, i) => { a.n++; if (descartado(i)) { a.d++; a.mot.set(L.gr[i], (a.mot.get(L.gr[i]) || 0) + 1); } };

  const grupos = new Map(), prodSem = new Map(), prodTot = new Map(), tudoSem = new Map();
  const grupo = k => { let g = grupos.get(k); if (!g) grupos.set(k, g = { k, ids: [], sp: 0, ld: 0, rec: 0, empSp: new Map(), partes: new Map() }); return g; };
  for (const i of ids) {
    conta(soma(prodSem, L.emp[i] + ':' + semana(L.d[i])), i);
    conta(soma(prodTot, L.emp[i]), i);
    conta(soma(tudoSem, semana(L.d[i])), i);
    grupo(chave(L, i)).ids.push(i);
  }
  for (let i = 0; i < M.d.length; i++) {
    if (S.f.emp.size && !S.f.emp.has(M.emp[i])) continue;
    const dentro = M.d[i] >= ini && M.d[i] <= fim, recente = M.d[i] > maxMeta - 7;
    if (!dentro && !recente) continue;
    const g = grupo(chave(M, i));
    if (dentro) {
      g.sp += M.sp[i]; g.ld += M.ld[i]; g.empSp.set(M.emp[i], (g.empSp.get(M.emp[i]) || 0) + M.sp[i]);
      if (nivel === 'an') parte(g, M.cp[i], M.cj[i]).sp += M.sp[i];
    }
    if (recente) g.rec += M.sp[i];
  }

  for (const g of grupos.values()) {
    const [cp, sub] = g.k.split('|').map(Number);
    g.col = nivel; g.id = nivel === 'cp' ? cp : sub;
    g.nome = nivel === 'cp' ? D.cp[cp] : D[nivel][sub];
    g.campanha = nivel === 'cj' ? D.cp[cp] : '';
    const emps = new Map(); g.ids.forEach(i => emps.set(L.emp[i], (emps.get(L.emp[i]) || 0) + 1));
    g.emp = nivel === 'an' ? cp : g.empSp.size ? maisDe(g.empSp) : maisDe(emps);
    g.meu = { n: 0, d: 0, mot: new Map() }; g.apr = 0; g.q = 0; g.novos = 0;
    const porSem = new Map(), porProd = new Map();
    for (const i of g.ids) {
      conta(g.meu, i);
      conta(soma(porSem, L.emp[i] + ':' + semana(L.d[i])), i);
      conta(soma(porProd, L.emp[i]), i);
      if (!descartado(i)) g.apr++;
      if (idQual.has(L.st[i])) g.q++;
      if (L.d[i] > fim - 7) g.novos++;
      if (nivel === 'an') { const p = parte(g, L.cp[i], L.cj[i]); p.n++; if (!descartado(i)) p.apr++; if (idQual.has(L.st[i])) p.q++; }
    }
    let E = 0, V = 0, base = 0;
    for (const i of g.ids) {
      const ks = L.emp[i] + ':' + semana(L.d[i]), ps = prodSem.get(ks), eu = porSem.get(ks);
      let n = ps.n - eu.n, d = ps.d - eu.d;
      if (n < 10) { const pt = prodTot.get(L.emp[i]), ep = porProd.get(L.emp[i]); n = pt.n - ep.n; d = pt.d - ep.d; }
      if (n < 20) { const t = tudoSem.get(semana(L.d[i])); n = t.n - eu.n; d = t.d - eu.d; }
      if (n <= 0) continue;
      const p = d / n; E += p; V += p * (1 - p); base++;
    }
    const n = g.meu.n;
    g.pd = pct(g.meu.d, n);
    g.pe = base ? E / base * 100 : null;
    g.z = V > 0 && base === n ? (g.meu.d - E) / Math.sqrt(V) : 0;
    g.ativa = g.rec > 0;
  }

  /* custo por lead não descartado e por qualificado: cada grupo contra os outros grupos com verba do mesmo produto */
  const verba = new Map(), geral = { sp: 0, apr: 0, q: 0 };
  for (const g of grupos.values()) if (g.sp > 0) {
    const a = verba.get(g.emp) || { sp: 0, apr: 0, q: 0 }; for (const x of [a, geral]) { x.sp += g.sp; x.apr += g.apr; x.q += g.q; } verba.set(g.emp, a);
  }
  for (const g of grupos.values()) if (g.sp > 0) {
    const a = verba.get(g.emp); let sp = a.sp - g.sp, apr = a.apr - g.apr;
    g.contra = 'do resto do produto';
    if (sp < 1000 || apr < 5) { sp = geral.sp - g.sp; apr = geral.apr - g.apr; g.contra = 'da média geral'; }
    g.cap = g.apr ? g.sp / g.apr : null;
    g.ref = apr ? sp / apr : null;
    let spq = a.sp - g.sp, q = a.q - g.q;
    if (q < 3) { spq = geral.sp - g.sp; q = geral.q - g.q; }
    g.cpq = g.q ? g.sp / g.q : null;
    g.refq = q ? spq / q : null;
  }

  const alertas = [];
  const novo = (g, tipo, titulo, texto, sugestao, peso) => alertas.push({ emp: g.emp, g, tipo, titulo, texto, sugestao, peso });
  /* anúncio: um cartão por anúncio, julgado só pelo custo por aproveitado e por qualificado */
  if (nivel === 'an') for (const g of grupos.values()) {
    const n = g.meu.n;
    if (!g.sp) continue;
    const campanhas = [...g.partes.values()].map(p => D.cp[p.cp]).join(' ');
    if (!n) {
      if (g.sp >= REGRA.semLeadGasto && !/alcance|video view|tr[aá]fego/i.test(g.nome + ' ' + campanhas)) novo(g, 'revisar', 'Gasto sem lead no CRM', `${brl(g.sp)} no período e nenhum lead no Sigavi com esse anúncio (o Meta contou ${int(g.ld)}).`, 'Conferir a integração do formulário e o nome do anúncio.', g.sp);
      continue;
    }
    if (!g.ativa || !g.ref) continue;
    const poucoTempo = g.novos / n > .5 ? ' Mais da metade dos leads é dos últimos 7 dias: confirmar na próxima semana.' : '';
    const top = [...g.meu.mot].sort((a, b) => b[1] - a[1])[0];
    const desc = ` Descarte de ${fp(g.pd)}` + (top && g.meu.d >= 5 ? `, principal motivo: ${D.gr[top[0]]} (${fp(pct(top[1], g.meu.d))}).` : '.');
    const contra = g.contra.replace(/^d/, '');
    const caro = g.sp >= REGRA.caroGasto && (!g.apr || g.cap >= REGRA.caroCusto * g.ref);
    const barato = g.sp >= REGRA.escalarGasto && g.apr >= REGRA.escalarLeads && g.cap <= REGRA.escalarCusto * g.ref && g.pe != null && g.pd <= g.pe;
    const qualBarato = g.sp >= REGRA.escalarGasto && g.q >= 2 && g.refq && g.cpq <= REGRA.escalarCusto * g.refq && g.cap <= 1.1 * g.ref;
    const custoCaro = g.apr ? `Lead aproveitado custa ${nf1.format(g.cap / g.ref)} vezes o d${contra}.` : `Nenhum lead aproveitado: ${int(n)} no Sigavi, todos descartados.`;
    if (caro && g.q >= 2 && g.refq && g.cpq <= g.refq)
      novo(g, 'atencao', 'Caro por aproveitado, mas qualifica', custoCaro + ' Por qualificado está dentro ou abaixo da referência.' + desc, 'Não cortar de imediato: testar outro público mantendo o criativo.' + poucoTempo, g.sp);
    else if (caro)
      novo(g, 'revisar', g.apr ? 'Lead aproveitado caro' : 'Nenhum lead aproveitado', custoCaro + desc, 'Reduzir verba ou trocar o criativo.' + poucoTempo, g.sp);
    else if (barato || qualBarato)
      novo(g, 'oportunidade', 'Bom para escalar', (barato ? `Lead aproveitado ${fp((1 - g.cap / g.ref) * 100)} mais barato que o d${contra}.` : `Lead qualificado ${fp((1 - g.cpq / g.refq) * 100)} mais barato que a referência.`) + desc, 'Subir verba aos poucos (cerca de 20% por vez) e acompanhar o descarte.' + poucoTempo, g.sp);
  }

  if (nivel !== 'an') for (const g of grupos.values()) {
    const n = g.meu.n, google = /google/i.test(D.cp[+g.k.split('|')[0]]);
    if (!g.sp && !google) continue;
    if (g.sp >= REGRA.semLeadGasto && !n) {
      if (!/alcance|video view|tr[aá]fego/i.test(g.nome + ' ' + g.campanha)) novo(g, 'revisar', 'Gasto sem lead no CRM', `${brl(g.sp)} no período e nenhum lead no Sigavi com esse nome (o Meta contou ${int(g.ld)}).`, 'Conferir a integração do formulário e o nome da campanha.', g.sp);
      continue;
    }
    const poucoTempo = n && g.novos / n > .5 ? ' Mais da metade dos leads é dos últimos 7 dias: confirmar na próxima semana.' : '';
    const dif = g.pe == null ? 0 : g.pd - g.pe;
    if (n >= minLeads && dif >= REGRA.difDesc && g.z >= REGRA.z) {
      const t = [...g.meu.mot].sort((a, b) => b[1] - a[1])[0];
      novo(g, 'revisar', 'Descarte muito acima do normal', `${fp(g.pd)} dos ${int(n)} leads descartados, contra ${fp(g.pe)} esperado para o produto nas mesmas semanas.` + (t ? ` Principal motivo: ${D.gr[t[0]]} (${fp(pct(t[1], g.meu.d))}).` : ''), t ? SUGESTAO[D.gr[t[0]]] || '' : '', g.sp || n);
    }
    if (g.ativa && g.sp >= REGRA.caroGasto && g.ref && (!g.apr || g.cap >= REGRA.caroCusto * g.ref))
      novo(g, 'revisar', 'Lead aproveitado caro', g.apr ? `${brl(g.cap)} por lead não descartado, ${nf1.format(g.cap / g.ref)} vezes o custo ${g.contra} (${brl(g.ref)}). Gasto de ${brl(g.sp)} e ${int(g.apr)} aproveitado(s) em ${int(n)} leads.` : `${brl(g.sp)} gastos e nenhum lead aproveitado: ${int(n)} no Sigavi, todos descartados (o Meta contou ${int(g.ld)}).`, 'Reduzir verba ou trocar criativo e público.' + poucoTempo, g.sp);
    if (g.ativa && g.sp >= REGRA.escalarGasto && g.apr >= REGRA.escalarLeads && g.ref && g.cap <= REGRA.escalarCusto * g.ref && g.pe != null && g.pd <= g.pe) {
      novo(g, 'oportunidade', 'Bom para escalar', `${brl(g.cap)} por lead não descartado, ${fp((1 - g.cap / g.ref) * 100)} abaixo ${g.contra} (${brl(g.ref)}). ${int(g.apr)} aproveitados, ${int(g.q)} qualificado(s), descarte de ${fp(g.pd)} contra ${fp(g.pe)} esperado.`, 'Subir verba aos poucos (cerca de 20% por vez) e acompanhar o descarte.' + poucoTempo, g.sp);
    } else if (n >= minLeads && dif <= -REGRA.difDesc && g.z <= -REGRA.z)
      novo(g, 'oportunidade', 'Descarte bem abaixo do normal', `${fp(g.pd)} descartados contra ${fp(g.pe)} esperado, em ${int(n)} leads.` + (g.ativa || !g.sp ? '' : ' Está sem verba nos últimos 7 dias.'), g.ativa ? 'Boa referência de público e criativo.' + poucoTempo : 'Avaliar reativar.', g.sp || n);
    const pt = prodTot.get(g.emp);
    if (pt && g.meu.d >= REGRA.motivoMin) {
      const outrosD = pt.d - g.meu.d;
      if (outrosD >= 30) for (const [m, q] of g.meu.mot) {
        const meu = pct(q, g.meu.d), outro = pct((pt.mot.get(m) || 0) - q, outrosD);
        if (D.gr[m] !== 'Outros' && q >= REGRA.motivoMin && meu >= REGRA.motivoX * outro && meu - outro >= REGRA.motivoPp)
          novo(g, 'atencao', `Motivo concentrado: ${D.gr[m]}`, `${fp(meu)} dos descartes (${int(q)} leads), contra ${fp(Math.max(outro, 0))} no resto do produto.`, SUGESTAO[D.gr[m]] || '', g.sp || q);
      }
    }
  }

  /* atendimento: problema do time, não da mídia */
  const naoAtGeral = pct(ids.filter(i => L.st[i] === ID.naoAt).length, ids.length);
  if (nivel === 'cp') for (const [emp] of prodTot) {
    const doProd = ids.filter(i => L.emp[i] === emp);
    for (const [eq, x] of agrupar(doProd, 'eq')) {
      const q = x.filter(i => L.st[i] === ID.naoAt).length, p = pct(q, x.length);
      if (x.length >= 20 && p >= REGRA.naoAt && p >= 1.8 * naoAtGeral)
        alertas.push({ emp, tipo: 'atencao', titulo: 'Leads sem atendimento', equipe: eq, ids: x, texto: `Equipe ${D.eq[eq]}: ${fp(p)} dos ${int(x.length)} leads como "Não Atendido" (média geral ${fp(naoAtGeral)}).`, sugestao: 'Cobrar o primeiro contato: é atendimento, não campanha.', peso: q * 100 });
    }
  }
  return { alertas, ids, grupos };
}

function tAlertas(el) {
  const fim = Math.min(S.fim, maxLead), ini = Math.min(S.ini, fim);
  const { alertas, ids, grupos } = analisar(ini, fim, S.alNivel, S.alMin);
  const [pa, pz] = periodoAnterior(), antes = S.comparar && pa >= minLead ? leadsProduto(pa, Math.min(pz, maxLead)) : null;
  const semFiltro = Object.entries(S.f).some(([k, v]) => k !== 'emp' && v.size);
  const gastoProd = (a, z) => {
    const m = new Map();
    for (let i = 0; i < M.d.length; i++) if (M.d[i] >= a && M.d[i] <= z) m.set(M.emp[i], (m.get(M.emp[i]) || 0) + M.sp[i]);
    for (let i = 0; i < G.d.length; i++) {
      if (G.diario) { if (G.d[i] >= a && G.d[i] <= z) m.set(G.emp[i], (m.get(G.emp[i]) || 0) + G.sp[i]); continue; }
      const k = mesKey(G.d[i]), ma = mesIni(k), mz = Math.min(mesFim(k), maxGoogle), x = Math.max(ma, a), y = Math.min(mz, z);
      if (y >= x) m.set(G.emp[i], (m.get(G.emp[i]) || 0) + G.sp[i] * (y - x + 1) / (mz - ma + 1));
    }
    return m;
  };
  const gasto = gastoProd(ini, fim), gastoAntes = antes ? gastoProd(pa, Math.min(pz, maxLead)) : null;
  const resumo = (lista, emp, g) => {
    const x = lista.filter(i => L.emp[i] === emp), apr = x.filter(i => !descartado(i)).length;
    const q = x.filter(i => idQual.has(L.st[i])).length, sp = g.get(emp) || 0;
    return { n: x.length, pd: pct(x.length - apr, x.length), sp, apr, q, cap: apr && sp ? sp / apr : null, cpq: q && sp ? sp / q : null };
  };
  const prods = [...new Set([...ids.map(i => L.emp[i]), ...alertas.map(a => a.emp)])].map(e => ({ e, r: resumo(ids, e, gasto), p: antes ? resumo(antes, e, gastoAntes) : null, a: alertas.filter(a => a.emp === e && (S.alTipo === 'todos' || a.tipo === S.alTipo)) }))
    .filter(x => x.r.n >= 10 || x.a.length).sort((a, b) => b.r.sp - a.r.sp || b.r.n - a.r.n);
  const quantos = t => alertas.filter(a => a.tipo === t).length;
  const ordem = { revisar: 0, atencao: 1, oportunidade: 2 };
  const custos = g => g && g.sp ? `<div class="al-nums">
      <span>Por aproveitado<b>${g.apr ? brl(g.cap) : 'nenhum'}</b><small>ref. ${g.ref ? brl(g.ref) : 'n/d'}</small></span>
      <span>Por qualificado<b>${g.q ? brl(g.cpq) : 'nenhum'}</b><small>ref. ${g.refq ? brl(g.refq) : 'n/d'}</small></span>
      <span>Investimento<b>${brl(g.sp)}</b><small>${int(g.meu.n)} leads · ${int(g.apr)} aprov. · ${int(g.q)} qualif.</small></span></div>` : '';
  const ondeRoda = g => {
    if (!g || g.col !== 'an') return '';
    const ps = [...g.partes.values()].sort((a, b) => b.sp - a.sp || b.n - a.n);
    const cps = new Set(ps.map(p => p.cp)).size;
    return `<details class="al-onde"><summary>Somado de ${int(ps.length)} conjunto(s) em ${int(cps)} campanha(s)</summary><div class="rolagem"><table>
      <thead><tr><th>Conjunto</th><th>Investimento</th><th>Leads</th><th>Aprov.</th><th>Por aprov.</th><th>Qualif.</th></tr></thead><tbody>${ps.map(p => `<tr><td title="${esc(D.cp[p.cp])}">${esc(D.cj[p.cj])}<small>${esc(D.cp[p.cp])}</small></td><td>${p.sp ? brl(p.sp) : '-'}</td><td>${int(p.n)}</td><td>${int(p.apr)}</td><td>${p.sp && p.apr ? brl(p.sp / p.apr) : '-'}</td><td>${int(p.q)}</td></tr>`).join('')}</tbody></table></div></details>`;
  };
  const item = a => {
    const [rot, cor] = TIPOS[a.tipo];
    const det = a.g ? regDet({ col: a.g.col, k: a.g.id, nome: a.g.nome, ids: a.g.ids, inv: a.g.sp || null }) : regDet({ col: 'eq', k: a.equipe, nome: D.eq[a.equipe], ids: a.ids, inv: null });
    return `<div class="al" style="--c:${cor}"><div class="al-cab"><span class="tag">${rot}</span><b>${esc(a.titulo)}</b>${a.g && a.g.sp && !a.g.ativa ? '<span class="tag off">sem verba há 7 dias</span>' : ''}</div>
      <button class="al-nome" data-det="${det}">${esc(a.g ? a.g.nome : 'Equipe ' + D.eq[a.equipe])}</button>${a.g && a.g.campanha ? `<div class="mini">${esc(a.g.campanha)}</div>` : ''}
      ${custos(a.g)}<p>${esc(a.texto)}</p>${a.sugestao ? `<p class="sug">${esc(a.sugestao)}</p>` : ''}${ondeRoda(a.g)}</div>`;
  };
  el.innerHTML = `<div class="card"><h2>Alertas de ${br(ini)} a ${br(fim)}</h2>
    <div class="sub">Cada linha é comparada com o resto do mesmo produto. O descarte é ajustado pela semana em que o lead entrou. "Lead aproveitado" é o que não foi descartado ou está qualificado. Aqui valem o período e o filtro de produto.${semFiltro ? ' Os outros filtros estão ignorados nesta aba.' : ''}</div>
    <div class="ctrl"><div class="seg">${[['cp', 'Campanha'], ['cj', 'Conjunto (público)'], ['an', 'Anúncio']].map(([k, r]) => `<button data-alnivel="${k}" class="${S.alNivel === k ? 'on' : ''}">${r}</button>`).join('')}</div>
    <div class="seg">${[['todos', `Todos (${alertas.length})`], ['revisar', `Revisar (${quantos('revisar')})`], ['atencao', `Atenção (${quantos('atencao')})`], ['oportunidade', `Oportunidades (${quantos('oportunidade')})`]].map(([k, r]) => `<button data-altipo="${k}" class="${S.alTipo === k ? 'on' : ''}">${r}</button>`).join('')}</div>
    ${S.alNivel === 'an' ? '' : `<label class="chk">Mínimo de leads <input type="number" id="alMin" value="${S.alMin}" min="5" style="width:70px"></label>`}</div>
    ${S.alNivel === 'an' ? '<div class="mini">Cada anúncio aparece uma vez, somando todos os conjuntos e campanhas do produto, e é avaliado só pelo custo por lead não descartado e por qualificado.</div>' : ''}</div>` +
    (prods.map(({ e, r, p, a }) => `<div class="card"><div class="cab"><h2>${esc(D.emp[e])}</h2><div class="prod-nums">
      <span>Leads <b>${int(r.n)}</b> ${p ? delta(r.n, p.n, 1) : ''}</span>
      <span>Descarte <b>${fp(r.pd)}</b></span>
      <span>Investimento <b>${r.sp ? brl(r.sp) : 'n/d'}</b> ${p && p.sp ? delta(r.sp, p.sp, 0) : ''}</span>
      <span>Custo por aproveitado <b>${brl(r.cap)}</b></span>
      <span>Custo por qualificado <b>${r.cpq ? brl(r.cpq) : 'n/d'}</b> <small>(${int(r.q)})</small></span></div></div>
      ${a.length ? `<div class="als">${a.sort((x, y) => ordem[x.tipo] - ordem[y.tipo] || y.peso - x.peso).map(item).join('')}</div>` : '<div class="mini">Nada fora do padrão neste recorte.</div>'}</div>`).join('') || '<div class="card vazio">Sem leads neste período.</div>');
  document.querySelectorAll('[data-alnivel]').forEach(b => b.onclick = () => { S.alNivel = b.dataset.alnivel; desenhar(); });
  document.querySelectorAll('[data-altipo]').forEach(b => b.onclick = () => { S.alTipo = b.dataset.altipo; desenhar(); });
  if ($('#alMin')) $('#alMin').onchange = e => { S.alMin = Math.max(+e.target.value || 15, 5); desenhar(); };
}
