/* Auditoria de parcelas — mesmas regras do auditoria_florestal.py (equivalente ao app.R v5.1), níveis árvore e parcela.
   Auditora = medição da equipe de auditoria (referência). Auditada = medição da equipe de campo.
   Diferença = auditada − auditora. Faixa do erro admissível da altura pela média da auditora. */
(function () {
  const PARAMS = {
    IFC: { tol_alt_arvore: 2.00, lim_alt: [15, 25], erro_alt: [0.50, 1.00, 1.50], tol_dia_arvore: 3.0, tol_dia_media: 1.5, rotulo: 'DAP', avalia_dia: true },
    IPC: { tol_alt_arvore: 2.00, lim_alt: [15, 25], erro_alt: [0.50, 1.00, 1.50], tol_dia_arvore: 3.0, tol_dia_media: 1.5, rotulo: 'DAP', avalia_dia: true },
    IFQ12: { tol_alt_arvore: 0.50, lim_alt: [6, 7], erro_alt: [0.25, 0.50, 0.75], tol_dia_arvore: 0.5, tol_dia_media: 1.5, rotulo: 'CAP', avalia_dia: true },
    IFQ6: { tol_alt_arvore: 0.15, lim_alt: [6, 7], erro_alt: [0.25, 0.50, 0.75], tol_dia_arvore: null, tol_dia_media: null, rotulo: 'CAP', avalia_dia: false }
  };
  const CODIGOS_VALIDOS = 'LMFOBIKHQRTV'.split('');
  const br = (x, d = 2) => x == null || !isFinite(x) ? '-' : x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pos = v => v != null && isFinite(v) && v > 0;
  const mediaPos = l => { const v = l.filter(pos); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const faixaTexto = (m, p) => m == null ? null : m <= p.lim_alt[0] ? `<= ${p.lim_alt[0]} m` : m <= p.lim_alt[1] ? `${p.lim_alt[0]} - ${p.lim_alt[1]} m` : `> ${p.lim_alt[1]} m`;

  // covas do app → linhas {k: fila-cova-fuste, alt, dia, cd01}; diâmetro = DAP (IFC/IPC) ou CAP (IFQ)
  function linhas(covas, p, log, lado) {
    let l = (covas || []).map(c => ({ fila: String(c.f ?? ''), cova: String(c.c ?? ''), fuste: String(c.u ?? ''), alt: c.h, cap: c.cap, dap: c.dap, cd01: c.c1 || '' }));
    // como no script: o diâmetro comparado é o DAP (nm_dap) em todos os inventários
    if (p.avalia_dia) {
      // DAP com o valor do CAP (razão CAP/DAP < 3) → recalcula DAP = CAP/π para a parcela toda
      const susp = l.filter(x => pos(x.cap) && x.cap > 1 && pos(x.dap) && x.cap / x.dap < 3);
      if (susp.length) { log.push(`${lado}: ${susp.length} registro(s) com DAP igual ao CAP — DAP recalculado como CAP/π`); l.forEach(x => { x.dap = pos(x.cap) ? x.cap / Math.PI : null; }); }
    }
    l.forEach(x => { x.dia = pos(x.dap) ? x.dap : pos(x.cap) ? x.cap / Math.PI : null; });
    l.forEach(x => { x.k = `${x.fila}-${x.cova}-${x.fuste}`; });
    return l;
  }

  /* Diâmetro: DAP do app (ou CAP/π). auditora/auditada: { covas, equipe, data }   modo: IFC | IPC | IFQ6 | IFQ12 */
  function avaliar(auditora, auditada, modo) {
    const p = PARAMS[modo] || PARAMS.IFC, rot = p.rotulo, avd = p.avalia_dia, log = [];
    const A = linhas(auditora.covas, p, log, 'Auditora'), B = linhas(auditada.covas, p, log, 'Auditada');
    const ia = new Map(); A.forEach(x => { if (!ia.has(x.k)) ia.set(x.k, x); });
    // nível árvore (pares fila-cova-fuste)
    const dm = [];
    B.forEach(b => { const a = ia.get(b.k); if (!a) return;
      const dAlt = pos(a.alt) && pos(b.alt) ? b.alt - a.alt : null, dDia = avd && pos(a.dia) && pos(b.dia) ? b.dia - a.dia : null;
      dm.push({ fila: b.fila, cova: b.cova, fuste: b.fuste, altA: a.alt, altB: b.alt, difAlt: dAlt, resAlt: dAlt == null ? 'Sem medição' : Math.abs(dAlt) > p.tol_alt_arvore ? 'Não conforme' : 'Conforme',
        diaA: a.dia, diaB: b.dia, difDia: dDia, resDia: !avd ? 'Não avaliado' : dDia == null ? 'Sem medição' : Math.abs(dDia) > p.tol_dia_arvore ? 'Não conforme' : 'Conforme',
        cdA: a.cd01, cdB: b.cd01, cd: !a.cd01 && !b.cd01 ? 'Sem código' : a.cd01 === b.cd01 ? 'Igual' : 'Divergente' }); });
    const kB = new Set(B.map(x => x.k)), soA = A.filter(x => !kB.has(x.k)).length, soB = B.filter(x => !ia.has(x.k)).length;
    // nível parcela
    const r = { n: dm.length, medAltB: mediaPos(dm.map(x => x.altB)), medAltA: mediaPos(dm.map(x => x.altA)), medDiaB: mediaPos(dm.map(x => x.diaB)), medDiaA: mediaPos(dm.map(x => x.diaA)) };
    const absMax = l => { const v = l.filter(x => x != null).map(Math.abs); return v.length ? Math.max(...v) : null; };
    r.nAltNC = dm.filter(x => x.resAlt === 'Não conforme').length; r.maxAlt = absMax(dm.map(x => x.difAlt));
    r.nDiaNC = dm.filter(x => x.resDia === 'Não conforme').length; r.maxDia = absMax(dm.map(x => x.difDia));
    r.fustesA = A.length; r.fustesB = B.length; r.covasA = new Set(A.map(x => x.cova)).size; r.covasB = new Set(B.map(x => x.cova)).size;
    r.difFustes = r.fustesB - r.fustesA; r.difCovas = r.covasB - r.covasA;
    r.faixa = faixaTexto(r.medAltA, p); r.difAlt = r.medAltB != null && r.medAltA != null ? r.medAltB - r.medAltA : null;
    r.erroAdm = r.medAltA == null ? null : r.medAltA <= p.lim_alt[0] ? p.erro_alt[0] : r.medAltA <= p.lim_alt[1] ? p.erro_alt[1] : p.erro_alt[2];
    r.resAlt = r.difAlt == null || r.erroAdm == null ? 'Sem medição' : Math.abs(r.difAlt) <= r.erroAdm ? 'Conforme' : 'Não conforme';
    r.difDia = r.medDiaB != null && r.medDiaA != null ? r.medDiaB - r.medDiaA : null;
    r.resDia = !avd ? 'Não avaliado' : r.difDia == null ? 'Sem medição' : Math.abs(r.difDia) <= p.tol_dia_media ? 'Conforme' : 'Não conforme';
    r.resDiaArv = !avd ? 'Não avaliado' : r.maxDia == null ? 'Sem medição' : r.nDiaNC > 0 ? 'Não conforme' : 'Conforme';
    r.resAltArv = !dm.length ? 'Sem medição' : r.nAltNC > 0 ? 'Não conforme' : 'Conforme';
    const nc = [r.resAlt, r.resAltArv, r.resDia, r.resDiaArv].includes('Não conforme'), cf = r.resAlt === 'Conforme' || r.resAltArv === 'Conforme';
    r.resultado = nc ? 'Não conforme' : cf ? 'Conforme' : 'Sem medição';
    const m = [];
    if (r.resAlt === 'Não conforme') m.push(`Média de altura difere ${br(Math.abs(r.difAlt))} m (faixa ${r.faixa}: limite ± ${br(r.erroAdm)} m)`);
    if (r.resAltArv === 'Não conforme') m.push(`${r.nAltNC} árvore(s) com altura fora de ± ${br(p.tol_alt_arvore)} m (máx. ${br(r.maxAlt)} m)`);
    if (avd && r.resDia === 'Não conforme') m.push(`Média de ${rot} difere ${br(Math.abs(r.difDia))} cm (limite ± ${br(p.tol_dia_media)} cm)`);
    if (avd && r.resDiaArv === 'Não conforme') m.push(`${r.nDiaNC} árvore(s) com ${rot} fora de ± ${br(p.tol_dia_arvore)} cm (máx. ${br(r.maxDia)} cm)`);
    if (r.difFustes) m.push(`Diferença de ${r.difFustes} fuste(s)`);
    if (r.difCovas) m.push(`Diferença de ${r.difCovas} cova(s)`);
    r.motivo = m.length ? m.join(' | ') : r.resultado === 'Sem medição' ? 'Sem medição válida para avaliar' : 'Dentro de todos os limites';
    // códigos (CD01) agregados
    const cont = l => { const o = {}; l.forEach(x => { if (CODIGOS_VALIDOS.includes(x.cd01)) o[x.cd01] = (o[x.cd01] || 0) + 1; }); return o; };
    const cA = cont(A), cB = cont(B);
    r.cd01 = [...new Set(Object.keys(cA).concat(Object.keys(cB)))].sort().map(c => ({ cd: c, auditora: cA[c] || 0, auditada: cB[c] || 0, dif: (cB[c] || 0) - (cA[c] || 0) }));
    return Object.assign(r, { modo, rot, p, arvores: dm, soAuditora: soA, soAuditada: soB, log, equipeA: auditora.equipe, equipeB: auditada.equipe, dataA: auditora.data, dataB: auditada.data });
  }
  window.AUD = { PARAMS, avaliar, CODIGOS_VALIDOS, br };
})();
