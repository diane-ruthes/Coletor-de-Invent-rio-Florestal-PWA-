/* Jornada das equipes: estados, motivos de parada e cálculo dos tempos (app de campo e painel). */
(function () {
  const ESTADOS = {
    desl: { nome: 'Deslocamento', cor: '#1a73e8' },
    parc: { nome: 'Em parcela', cor: '#1f7a3f' },
    apo: { nome: 'Apoio', cor: '#00897b' },
    par: { nome: 'Parada', cor: '#ff6b00' }
  };
  // atividades de apoio: necessárias, não são perda (entram no total da jornada)
  const APOIO = ['DDS', 'Aferição de equipamentos', 'Manutenção / limpeza de equipamentos', 'Carregar / organizar o veículo', 'Treinamento', 'Outro'];
  const MOTIVOS = ['Abastecimento', 'Problema no veículo', 'Chuva', 'Refeição', 'Acesso bloqueado / atolado', 'Aguardando orientação', 'Problema no equipamento', 'Mal-estar / acidente', 'Outro'];
  const p2 = n => String(n).padStart(2, '0');
  const hm = ms => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const dur = ms => { if (!(ms > 0)) return '0 min'; const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${p2(m % 60)}`; };
  const horas = ms => Math.round(ms / 36e5 * 100) / 100;
  // ev: [{k:'desl'|'parc'|'par'|'fim', t:ms, m:motivo, x:texto, ref}] → segmentos com início e fim
  // ateMs: até quando vai o último estado se a jornada não foi encerrada (agora, se for hoje)
  function segmentos(ev, ateMs) {
    const l = (ev || []).slice().sort((a, b) => a.t - b.t), seg = [];
    l.forEach((e, i) => {
      if (e.k === 'fim') return;
      const prox = l[i + 1], fim = prox ? prox.t : (ateMs != null ? Math.max(e.t, ateMs) : e.t);
      seg.push({ k: e.k, m: e.m || '', x: e.x || '', ref: e.ref || '', ini: e.t, fim, ms: fim - e.t });
    });
    return seg;
  }
  // "AAAA-MM-DD HH:MM" (hora local) → ms
  const msDe = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime() : null; };
  // horários reais das parcelas: [{di, df, ref}] → intervalos válidos (finalizadas, até 6 h)
  const intervalos = ps => (ps || []).map(p => ({ ini: msDe(p.di), fim: msDe(p.df), ref: p.ref || '' })).filter(p => p.ini && p.fim && p.fim > p.ini && p.fim - p.ini <= 6 * 36e5);
  // junta a jornada com os horários reais das parcelas: parada > parcela (horário real) > o que a equipe marcou
  function combinar(ev, parcelas, ateMs) {
    const J = segmentos(ev, ateMs).map(s => s.k === 'parc' ? Object.assign({}, s, { k: 'desl', ref: '' }) : s), P = intervalos(parcelas);
    if (!P.length) return segmentos(ev, ateMs);
    const cortes = [...new Set(J.flatMap(s => [s.ini, s.fim]).concat(P.flatMap(p => [p.ini, p.fim])))].sort((a, b) => a - b), out = [];
    for (let i = 0; i < cortes.length - 1; i++) {
      const a = cortes[i], b = cortes[i + 1], meio = (a + b) / 2;
      const j = J.find(s => s.ini <= meio && s.fim > meio), p = P.find(x => x.ini <= meio && x.fim > meio);
      let s = null;
      if (j && (j.k === 'par' || j.k === 'apo')) s = { k: j.k, m: j.m, x: j.x, ref: '' };
      else if (p) s = { k: 'parc', m: '', x: '', ref: p.ref };
      else if (j) s = { k: j.k, m: j.m, x: j.x, ref: '' };
      if (!s) continue;
      const u = out[out.length - 1];
      if (u && u.fim === a && u.k === s.k && u.m === s.m && u.ref === s.ref && u.x === s.x) { u.fim = b; u.ms = b - u.ini; }
      else out.push(Object.assign(s, { ini: a, fim: b, ms: b - a }));
    }
    return out;
  }
  function resumo(ev, ateMs, parcelas) {
    const seg = parcelas ? combinar(ev, parcelas, ateMs) : segmentos(ev, ateMs), l = (ev || []).slice().sort((a, b) => a.t - b.t);
    const r = { ini: seg.length ? Math.min(...seg.map(s => s.ini)) : (l.length ? l[0].t : null), fim: l.length && l[l.length - 1].k === 'fim' ? l[l.length - 1].t : (seg.length ? Math.max(...seg.map(s => s.fim)) : null), encerrada: !!(l.length && l[l.length - 1].k === 'fim'), desl: 0, parc: 0, apo: 0, par: 0, motivos: {}, apoios: {}, seg };
    seg.forEach(s => { r[s.k] += s.ms; if (s.k === 'par') { const m = s.m || 'Sem motivo'; r.motivos[m] = (r.motivos[m] || 0) + s.ms; } if (s.k === 'apo') { const m = s.m || 'Apoio'; r.apoios[m] = (r.apoios[m] || 0) + s.ms; } });
    r.total = r.desl + r.parc + r.apo + r.par;
    return r;
  }
  window.JOR = { ESTADOS, MOTIVOS, APOIO, segmentos, combinar, resumo, msDe, hm, dur, horas };
})();
