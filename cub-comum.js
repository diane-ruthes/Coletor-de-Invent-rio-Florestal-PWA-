/* Cubagem: regras comuns ao app de campo e ao painel da administração.
   Classes da recomendação, seções do fuste, verificações do perfil, GPS → UTM e Excel no modelo "dados". */
(function () {
  const p2 = n => String(n).padStart(2, '0');
  const nrm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const n = v => { if (v === '' || v == null) return null; const x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };
  const faixa = s => { const m = String(s ?? '').match(/(-?\d+(?:[.,]\d+)?)\s*[-–a]\s*(-?\d+(?:[.,]\d+)?)/); return m ? [n(m[1]), n(m[2])] : null; };
  const vg = (v, d = 1) => v == null || !isFinite(v) ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

  // ---------- leitura do Excel de recomendação (abas Recomendacao_Cubagem e Coordenadas) ----------
  function lerRecomendacao(wb, XLSX) {
    const abas = wb.SheetNames.map(nm => ({ nm, l: XLSX.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: true, defval: null }) }));
    const itens = [], coords = {}, avisos = [];
    for (const a of abas) {
      let hi = a.l.findIndex(r => r && r.some(c => ['arvoresacubar', 'pointx'].includes(nrm(c))));
      if (hi < 0) continue;
      const cab = a.l[hi].map(nrm), col = (...ns) => { for (const x of ns) { const i = cab.indexOf(x); if (i >= 0) return i; } return -1; };
      if (cab.includes('arvoresacubar')) {
        const ix = { e: col('estrato', 'materialgenetico', 'clone'), d: col('classedap'), cp: col('classecap'), h: col('classealtura', 'classeht'), disp: col('arvoresdisponiveis'), m: col('arvoresacubar'), f: col('fazenda'), c: col('talhao', 'talhaoselecionado', 'chave'), i: col('idade') };
        a.l.slice(hi + 1).forEach((r, k) => {
          if (!r || r[ix.c] == null || r[ix.m] == null) return;
          const d = faixa(r[ix.d]), h = faixa(r[ix.h]), m = n(r[ix.m]);
          if (!d || !h || !m) { avisos.push(`${a.nm} linha ${hi + k + 2}: classe ou quantidade inválida`); return; }
          const c = String(r[ix.c]).trim();
          itens.push({ f: String(ix.f >= 0 && r[ix.f] != null ? r[ix.f] : c.slice(0, 4)).trim(), c, e: ix.e >= 0 ? String(r[ix.e] ?? '').trim() : '', i: ix.i >= 0 ? n(r[ix.i]) : null, d, h, m, disp: ix.disp >= 0 ? n(r[ix.disp]) : null });
        });
      } else {
        const iC = col('talhaoselecionado', 'talhao', 'chave'), iX = col('pointx'), iY = col('pointy');
        if (iC < 0) continue;
        a.l.slice(hi + 1).forEach(r => { if (r && r[iC] != null && n(r[iX]) != null) coords[String(r[iC]).trim()] = [n(r[iX]), n(r[iY])]; });
      }
    }
    return { itens, coords, avisos };
  }

  // ---------- classes ----------
  const capFaixa = d => `${vg(d[0] * Math.PI)} – ${vg(d[1] * Math.PI)}`;
  const dentro = (v, f) => v != null && v >= f[0] && v < f[1];
  // classe genérica (mesma largura das classes programadas; padrão 2 cm e 2 m com início ímpar)
  function classePadrao(v, ref) {
    const w = ref ? ref[1] - ref[0] : 2, o = ref ? ((ref[0] % w) + w) % w : 1;
    const a = Math.floor((v - o) / w) * w + o; return [+a.toFixed(4), +(a + w).toFixed(4)];
  }
  // itens: programação do talhão; devolve a linha da programação em que a árvore cai (ou null)
  function classeDe(itens, dap, ht, estrato) {
    const l = itens.filter(i => dentro(dap, i.d) && dentro(ht, i.h));
    return l.find(i => !estrato || !i.e || i.e === estrato) || null;
  }

  // ---------- seções ----------
  const FIXAS = [0.1, 0.3, 0.7, 1.3, 2];
  function secoes(ht, s0) {
    const l = s0 ? [0] : [];
    if (!(ht > 0)) return l;
    FIXAS.forEach(h => { if (h < ht) l.push(h); });
    for (let k = 3; k < ht; k++) l.push(k);
    return l;
  }
  const dSec = s => s.a != null && s.b != null ? Math.sqrt(s.a * s.b) : (s.a ?? s.b ?? null);

  // ---------- verificações do perfil do fuste ----------
  // a = { cap, ht, s:[{h,a(d1),b(d2),c(casca mm)}] } → { porSec: Map(h → [avisos]), gerais: [] }
  function verificar(a) {
    const porSec = new Map(), gerais = [], add = (h, t) => { if (!porSec.has(h)) porSec.set(h, []); porSec.get(h).push(t); };
    const dap = a.cap ? a.cap / Math.PI : null, l = (a.s || []).slice().sort((x, y) => x.h - y.h);
    let ant = null, faltam = 0;
    for (const s of l) {
      const d = dSec(s);
      if (s.a == null || s.b == null) { faltam++; continue; }
      if (Math.max(s.a, s.b) > 0 && Math.abs(s.a - s.b) / Math.max(s.a, s.b) > 0.2 && Math.abs(s.a - s.b) > 1) add(s.h, 'd1 e d2 muito diferentes');
      if (s.c != null && d > 1 && s.c / 10 > 0.4 * d / 2) add(s.h, s.c / 10 >= d / 2 ? 'casca maior que o raio (casca é em mm)' : 'casca muito grossa para o diâmetro');
      if (s.c == null) add(s.h, 'sem casca');
      if (ant && s.h > 1.3 && d > ant.d + 0.3) add(s.h, `diâmetro aumentou (${vg(ant.d)} → ${vg(d)})`);
      if (ant && s.h >= 2 && ant.d - d > 2 && d < ant.d * 0.7) add(s.h, `queda brusca (${vg(ant.d)} → ${vg(d)})`);
      if (s.h === 1.3 && dap && Math.abs(d - dap) / dap > 0.1) add(s.h, `difere do DAP do CAP (${vg(dap)})`);
      ant = { h: s.h, d };
    }
    if (!a.cap) gerais.push('falta o CAP');
    if (!a.ht) gerais.push('falta a altura total');
    if (faltam) gerais.push(`${faltam} seção(ões) sem d1/d2`);
    return { porSec, gerais, total: gerais.length + [...porSec.values()].reduce((t, x) => t + x.length, 0) };
  }

  // ---------- GPS (lat/lon) → UTM SIRGAS 2000 (fuso 22 Sul por padrão) ----------
  function ll2utm(lat, lon, zona = 22) {
    const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996;
    const fi = lat * Math.PI / 180, l0 = (zona * 6 - 183) * Math.PI / 180, la = lon * Math.PI / 180;
    const N = a / Math.sqrt(1 - e2 * Math.sin(fi) ** 2), T = Math.tan(fi) ** 2, C = ep2 * Math.cos(fi) ** 2, A = Math.cos(fi) * (la - l0);
    const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * fi - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * fi) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * fi) - (35 * e2 ** 3 / 3072) * Math.sin(6 * fi));
    const x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
    let y = k0 * (M + N * Math.tan(fi) * (A ** 2 / 2 + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24 + (61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6 / 720));
    if (lat < 0) y += 10000000;
    return [+x.toFixed(3), +y.toFixed(3)];
  }

  // ---------- Excel no modelo "dados" ----------
  const COLS = ['fase_id', 'cd_fazenda', 'dt_inicial', 'cd_equipe', 'cd_talhao', 'Point_X', 'Point_Y', 'nm_arvore', 'nm_d_c', 'nm_cap_1_30', 'nm_altura', 'posicao_relativa', 'nm_seccao', 'd1', 'd2', 'nm_casca', 'd', 'Clone', 'id_arv'];
  const LARG = [8, 16, 11, 14, 12, 12, 12, 9, 9, 11, 9, 14, 9, 7, 7, 9, 9, 11, 7];
  const serial = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? (Date.UTC(+m[1], m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000 : null; };
  const cel = v => v == null || v === '' ? null : typeof v === 'number' ? { t: 'n', v } : { t: 's', v: String(v) };
  // arvs: [{f, c, n, e, dt, cap, ht, clone, x, y, s0, s:[{h,a,b,c}]}]; renumerar: nm_arvore 1.. por talhão na ordem de medição
  function linhas(arvs, nomeFz, renumerar) {
    const l = arvs.filter(a => a.cap && a.ht && (a.s || []).length).slice()
      .sort((a, b) => String(a.f).localeCompare(String(b.f)) || String(a.c).localeCompare(String(b.c)) || (renumerar ? String(a.dt || '').localeCompare(String(b.dt || '')) || String(a.cr || '').localeCompare(String(b.cr || '')) : 0) || (a.n || 0) - (b.n || 0));
    const aoa = [COLS.map(c => ({ t: 's', v: c }))], seq = {};
    let id = 0;
    for (const a of l) {
      id++; seq[a.c] = (seq[a.c] || 0) + 1;
      const nm = renumerar ? seq[a.c] : a.n, dt = serial(a.dt), fid = /^\d+$/.test(String(a.f)) ? +a.f : a.f;
      for (const s of a.s.slice().sort((x, y) => x.h - y.h)) {
        if (s.h === 0 && !a.s0) continue;
        const d = dSec(s);
        aoa.push([cel(fid), cel(nomeFz(a.f) || ''), dt == null ? null : { t: 'n', v: dt, z: 'dd/mm/yyyy' }, cel(a.e || ''), cel(a.c), cel(a.x ?? null), cel(a.y ?? null), cel(nm),
          cel(a.cap / Math.PI), cel(a.cap), cel(a.ht), cel(s.h / a.ht), cel(s.h), cel(s.a), cel(s.b), cel(s.c), cel(d), cel(a.clone || ''), cel(id)]);
      }
    }
    return { aoa, n: l.length };
  }
  function planilha(aoa, XLSX) {
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = LARG.map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'dados');
    return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  }
  const nomeCurto = nome => String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+-\s+[A-Z]{2,4}$/i, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase();
  const nomeArquivo = (nomeFz, data) => { const d = data || new Date(); return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_CUB_${nomeCurto(nomeFz) || 'FAZENDA'}.xlsx`; };

  window.CUB = { lerRecomendacao, faixa, capFaixa, classePadrao, classeDe, dentro, secoes, dSec, verificar, ll2utm, linhas, planilha, nomeArquivo, vg };
})();
