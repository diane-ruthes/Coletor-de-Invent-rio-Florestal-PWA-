// Equipes: código (ex.: INVACL01), líder e nomes antigos que devem contar como a mesma equipe.
// Lista guardada no banco em config/equipes ({ lista: [{ c, l, a: [] }] }); equipes.txt é a reserva.
(function () {
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  // texto "CÓDIGO; Líder; nome antigo, outro nome" (uma equipe por linha) → lista
  function parse(txt) {
    const out = [], vistos = new Set();
    String(txt || '').replace(/^\ufeff/, '').split(/\r?\n/).forEach(l => {
      const p = l.split(/[;\t]/).map(s => s.trim());
      const c = (p[0] || '').replace(/\s+/g, ' ').toUpperCase();
      if (!c || norm(c) === 'cdequipe' || norm(c) === 'codigo' || vistos.has(c)) return;
      vistos.add(c);
      out.push({ c, l: (p[1] || '').replace(/\s+/g, ' '), a: (p[2] || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean) });
    });
    return out;
  }
  const texto = lista => (lista || []).map(e => [e.c, e.l || '', (e.a || []).join(', ')].join('; ').replace(/(; )+$/, '')).join('\n');
  function montar(lista) {
    lista = (lista || []).filter(e => e && e.c);
    const porNome = new Map(), lider = new Map();
    lista.forEach(e => { porNome.set(norm(e.c), e.c); lider.set(e.c, e.l || ''); (e.a || []).forEach(a => { if (!porNome.has(norm(a))) porNome.set(norm(a), e.c); }); });
    // o nome do líder também leva à equipe, quando ele é líder de uma equipe só
    const cont = {}; lista.forEach(e => { if (e.l) cont[norm(e.l)] = (cont[norm(e.l)] || 0) + 1; });
    lista.forEach(e => { if (e.l && cont[norm(e.l)] === 1 && !porNome.has(norm(e.l))) porNome.set(norm(e.l), e.c); });
    const canon = e => { if (!e) return e; return porNome.get(norm(e)) || String(e).trim(); };
    const lid = e => lider.get(canon(e)) || '';
    const rotulo = e => { const c = canon(e), l = lider.get(c); return l ? `${c} · ${l}` : c; };
    return { lista, codigos: lista.map(e => e.c), canon, lider: lid, rotulo };
  }
  window.EQP = { parse, texto, montar, norm };
})();
