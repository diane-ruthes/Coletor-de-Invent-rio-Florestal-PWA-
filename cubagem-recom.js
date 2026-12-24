/* Distribuição de cubagem a partir do IPC — mesmas regras do cubagem_engine.py.
   6 árvores por classe de DAP (por estrato), máx. 4 por célula DAP × altura, talhão elegível com ≥ 10 árvores D/N na célula,
   cota repartida entre até 3 talhões (os com mais árvores), classes por Sturges ou amplitude manual. */
(function () {
  const ARVORES_POR_CLASSE_DAP = 6, MAX_POR_CLASSE_DAP_ALT = 4, MIN_ARV = 10, MIN_TALHOES_POR_CLASSE = 3, LIMITE_ALTURA_MAX = 40;

  function sturges(vals, ampManual, minAmp = 1) {
    const n = vals.length, mn = Math.min(...vals), mx = Math.max(...vals), vmin = Math.floor(mn), vmax = Math.ceil(mx);
    const k = Math.ceil(1 + 3.322 * Math.log10(n));
    const hS = Math.max(Math.ceil((vmax - vmin) / k), minAmp);
    const h = Math.max(ampManual ? Math.trunc(ampManual) : hS, minAmp);
    const kr = Math.max(1, Math.ceil((vmax - vmin) / h)), br = [];
    for (let i = 0; i <= kr; i++) br.push(vmin + i * h);
    return { br, labels: br.slice(0, -1).map((a, i) => `${a} - ${br[i + 1]}`), info: { n, min: mn, max: mx, k_sturges: k, h_sturges: hS, h_usado: h, k_real: kr, metodo: ampManual ? `Manual (${h} em ${h})` : `Sturges automático (${h} em ${h})` } };
  }
  // índice da classe [a, b); o valor igual ao último limite fica na última classe
  const classe = (v, br) => { for (let i = 0; i < br.length - 1; i++) if (v >= br[i] && v < br[i + 1]) return i; return v === br[br.length - 1] ? br.length - 2 : -1; };

  function distribuirCotaAlturas(disp, cota = ARVORES_POR_CLASSE_DAP, maxC = MAX_POR_CLASSE_DAP_ALT) {
    const n = disp.length, alloc = new Array(n).fill(0), soma = disp.reduce((s, x) => s + x, 0);
    if (!n || soma <= 0) return alloc;
    const teto = disp.map(d => Math.trunc(Math.min(maxC, d))), c = Math.min(cota, teto.reduce((s, x) => s + x, 0));
    const alvo = disp.map(d => c * d / soma), ordem = [...Array(n).keys()].sort((a, b) => disp[b] - disp[a] || a - b);
    let rest = c;
    for (const i of ordem) { if (!rest) break; if (teto[i] > 0) { alloc[i] = 1; rest--; } }
    while (rest > 0) {
      const cand = [...Array(n).keys()].filter(i => alloc[i] < teto[i]); if (!cand.length) break;
      let best = cand[0]; for (const j of cand) { const a = [alvo[j] - alloc[j], disp[j]], b = [alvo[best] - alloc[best], disp[best]]; if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) best = j; }
      alloc[best]++; rest--;
    }
    return alloc;
  }

  /* arvs: [{faz, tal, parc, cod, dap, cap, ht, estrato, idade}]  (uma linha por árvore com altura)
     opc: {ampDap, ampAlt} — vazio = Sturges */
  function recomendar(arvs, opc = {}) {
    const avisos = [];
    let l = arvs.map(a => Object.assign({}, a));
    // CORREÇÃO 9: DAP igual ao CAP → CAP/π
    const dc = l.filter(a => a.dap > 0 && a.cap != null && Math.abs(a.dap - a.cap) < 1e-8);
    if (dc.length) { dc.forEach(a => a.dap = a.cap / Math.PI); avisos.push(`${dc.length} árvore(s) com DAP igual ao CAP: DAP recalculado como CAP/π.`); }
    // CORREÇÃO 12: linhas 100% duplicadas
    const vistas = new Set(), n0 = l.length; l = l.filter(a => { const k = JSON.stringify([a.faz, a.tal, a.parc, a.fila, a.cova, a.fuste, a.cod, a.dap, a.ht]); if (vistas.has(k)) return false; vistas.add(k); return true; });
    if (l.length < n0) avisos.push(`${n0 - l.length} linha(s) 100% duplicada(s) removida(s).`);
    // filtros: sem quebradas, com altura, altura ≤ 40 m (CORREÇÃO 6)
    l = l.filter(a => a.cod !== 'Q' && a.ht > 0 && a.dap > 0);
    const alt = l.filter(a => a.ht > LIMITE_ALTURA_MAX);
    if (alt.length) { avisos.push(`${alt.length} árvore(s) com altura > ${LIMITE_ALTURA_MAX} m excluídas (erro de digitação?): ${alt.slice(0, 8).map(a => `${a.tal} p${a.parc} ${a.ht} m`).join(', ')}`); l = l.filter(a => a.ht <= LIMITE_ALTURA_MAX); }
    const semE = new Set(l.filter(a => !a.estrato).map(a => a.tal)); if (semE.size) avisos.push(`Talhões sem material genético no cadastro: ${[...semE].join(', ')}`);
    if (!l.length) return { sel: [], completa: [], dados: [], avisos: avisos.concat('Nenhuma árvore com DAP e altura para calcular.'), infoDap: null, infoAlt: null };
    const D = sturges(l.map(a => a.dap), opc.ampDap), H = sturges(l.map(a => a.ht), opc.ampAlt);
    l.forEach(a => { a.cd = classe(a.dap, D.br); a.ch = classe(a.ht, H.br); a.estrato = a.estrato || ''; });
    l = l.filter(a => a.cd >= 0 && a.ch >= 0);
    // contagem por talhão (só D e N)
    const porTal = new Map();
    l.filter(a => a.cod === 'D' || a.cod === 'N').forEach(a => { const k = [a.faz, a.tal, a.estrato, a.cd, a.ch].join('|'), o = porTal.get(k) || { faz: a.faz, tal: a.tal, estrato: a.estrato, cd: a.cd, ch: a.ch, n: 0 }; o.n++; porTal.set(k, o); });
    const cel = o => `${o.estrato}|${o.cd}|${o.ch}`;
    // disponibilidade por célula, só talhões qualificados
    const disp = new Map(); [...porTal.values()].filter(o => o.n >= MIN_ARV).forEach(o => disp.set(cel(o), (disp.get(cel(o)) || 0) + o.n));
    const cota = new Map(), grupos = new Map();
    [...disp.keys()].forEach(k => { const [e, cd, ch] = k.split('|'); const g = e + '|' + cd; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push({ k, ch: +ch, n: disp.get(k) }); });
    grupos.forEach(g => { g.sort((a, b) => a.ch - b.ch); const al = distribuirCotaAlturas(g.map(x => x.n)); g.forEach((x, i) => { if (al[i] > 0) cota.set(x.k, al[i]); }); });
    // repartição entre até 3 talhões
    const cand = [...porTal.values()].filter(o => cota.has(cel(o))), sel = new Map();
    const porCel = new Map(); cand.filter(o => o.n >= MIN_ARV).forEach(o => { if (!porCel.has(cel(o))) porCel.set(cel(o), []); porCel.get(cel(o)).push(o); });
    porCel.forEach((g, k) => {
      const c = cota.get(k); g.sort((a, b) => b.n - a.n);
      const kk = Math.max(0, Math.min(MIN_TALHOES_POR_CLASSE, g.length, c)); if (!kk) return;
      const pesos = g.slice(0, kk).map(o => o.n), tp = pesos.reduce((s, x) => s + x, 0), exatos = pesos.map(p => c * p / tp);
      const piso = new Array(kk).fill(1), resto = exatos.map(x => x - 1), ordem = [...Array(kk).keys()].sort((a, b) => resto[b] - resto[a] || a - b);
      let r = c - kk, j = 0; while (r > 0) { piso[ordem[j % kk]]++; r--; j++; }
      g.slice(0, kk).forEach((o, i) => sel.set(o, piso[i]));
    });
    const idadeTal = new Map(); l.forEach(a => { if (!idadeTal.has(a.tal)) idadeTal.set(a.tal, a.idade); });
    const lab = (br, i) => [br[i], br[i + 1]], capLab = d => `${(d[0] * Math.PI).toFixed(1)} - ${(d[1] * Math.PI).toFixed(1)}`.replace(/\./g, ',');
    const linha = o => ({ estrato: o.estrato, d: lab(D.br, o.cd), h: lab(H.br, o.ch), cap: capLab(lab(D.br, o.cd)), disp: o.n, cubar: sel.get(o) || 0, faz: o.faz, tal: o.tal, idade: idadeTal.get(o.tal) != null ? Math.round(idadeTal.get(o.tal)) : null });
    const ord = (a, b) => String(a.estrato).localeCompare(String(b.estrato)) || a.d[0] - b.d[0] || a.h[0] - b.h[0] || b.disp - a.disp;
    const completa = cand.map(linha).sort(ord);
    return { sel: completa.filter(x => x.cubar > 0), completa, dados: l, avisos, infoDap: D.info, infoAlt: H.info, D, H };
  }
  window.RECOM = { recomendar, sturges, distribuirCotaAlturas, regras: { ARVORES_POR_CLASSE_DAP, MAX_POR_CLASSE_DAP_ALT, MIN_ARV, MIN_TALHOES_POR_CLASSE } };
})();
