/* Coletor de Inventário Florestal — app offline (PWA)
   Fazenda/Talhão → Parcela → Covas (fila, cova, fuste, CAP/DAP, altura, códigos) */
'use strict';
{
// ---------- utilidades ----------
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const fmt = (v, d = 1) => v == null || !isFinite(v) ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const agora = () => { const d = new Date(); return `${hoje()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const ICON = {
  dados: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
  nav: '<svg viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z"/></svg>',
  covas: '<svg viewBox="0 0 24 24"><path d="M12 3l5 8h-3l4 6H6l4-6H7z"/><path d="M12 17v4"/></svg>',
  resumo: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>'
};

// ---------- estado e armazenamento (IndexedDB, com reserva em localStorage) ----------
const CODIGOS_PADRAO = [
  ['A', 'Árvore suprimida (HT<1,50 m) – apenas IFQ12', 1], ['B', 'Bifurcada > 1,3 m', 1], ['C', 'Cancro', 1], ['D', 'Dominante', 1],
  ['E', 'Remanescente', 1], ['F', 'Falha', 0], ['G', 'Galha', 1], ['H', 'Caída', 0], ['I', 'Inclinada', 1], ['K', 'Ponteiro perfilhado', 1],
  ['L', 'Bifurcada < 1,3 m', 1], ['M', 'Morta ou seca', 1], ['N', 'Normal', 1], ['O', 'Quebra de ponteiro (Lw11)', 1], ['P', 'Pau preto', 1],
  ['Q', 'Quebrada', 1], ['R', 'Formiga', 1], ['S', 'Toco', 0], ['T', 'Torta', 1], ['U', 'CAP deformado', 1], ['V', 'Ponteiro seco', 1],
  ['Y', 'Anomalia', 1], ['W', 'TO-', 1]
].map(([cd, dc, ex]) => ({ cd, dc, exigeDap: !!ex }));
// códigos que não podem ser dominantes (sem copa inteira / sem árvore)
const NAO_DOMINANTE = ['A', 'F', 'H', 'M', 'O', 'Q', 'S', 'V'];
const NOVO = () => ({
  v: 2,
  params: { coletor: '01', capdap: 'C', dapMin: 4, alturasMedir: 10, dominantes: 4, equipes: ['E01'], equipe: 'E01', codigos: CODIGOS_PADRAO, mapa: 'sat' },
  talhoes: [], parcelas: [], covas: {}
});
let S = NOVO();
let db = null;
function abrirDB() {
  return new Promise(res => {
    try {
      const r = indexedDB.open('inventario', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
async function carregar() {
  db = await abrirDB();
  let dado = null;
  if (db) dado = await new Promise(res => { try { const q = db.transaction('kv').objectStore('kv').get('estado'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch (e) { res(null); } });
  if (!dado) { try { dado = JSON.parse(localStorage.getItem('inventario') || 'null'); } catch (e) {} }
  if (dado) {
    S = Object.assign(NOVO(), dado); S.params = Object.assign(NOVO().params, dado.params || {});
    if (!dado.v || dado.v < 2) { S.params.codigos = CODIGOS_PADRAO; S.params.dominantes = 4; S.params.alturasMedir = 10; S.v = 2; salvar(); }
  }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
}
let tSalvar = null;
function salvar() {
  clearTimeout(tSalvar);
  tSalvar = setTimeout(() => {
    const txt = JSON.parse(JSON.stringify(S));
    if (db) { try { db.transaction('kv', 'readwrite').objectStore('kv').put(txt, 'estado'); } catch (e) {} }
    else { try { localStorage.setItem('inventario', JSON.stringify(S)); } catch (e) { toast('Sem espaço para salvar! Exporte um backup.'); } }
  }, 250);
}
window.addEventListener('pagehide', () => { clearTimeout(tSalvar); if (db) { try { db.transaction('kv', 'readwrite').objectStore('kv').put(JSON.parse(JSON.stringify(S)), 'estado'); } catch (e) {} } });

const talhao = id => S.talhoes.find(t => t.id === id);
const parcela = id => S.parcelas.find(p => p.id === id);
const covasDe = pid => (S.covas[pid] = S.covas[pid] || []);
const codigo = cd => S.params.codigos.find(c => c.cd === cd);
const areaParcela = p => p.forma === 'R' ? (num(p.larg) || 0) * (num(p.comp) || 0) : Math.PI * (num(p.raio) || 0) ** 2;

// ---------- toast / diálogos ----------
let toastFn = null, toastT = null;
function toast(msg, desfazer) {
  const t = $('#toast'); t.querySelector('span').textContent = msg;
  const b = t.querySelector('button'); b.hidden = !desfazer; toastFn = desfazer || null;
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), desfazer ? 6000 : 2800);
}
$('#toast button').onclick = () => { if (toastFn) toastFn(); $('#toast').classList.remove('on'); };
function confirmar(msg, ok = 'Confirmar', perigo = false, itens = null, pergunta = '') {
  return new Promise(res => {
    const d = $('#dlg');
    d.innerHTML = `<p style="margin-top:0">${esc(msg)}</p>${itens ? `<ul style="padding-left:20px">${itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul><p><b>${esc(pergunta)}</b></p>` : ''}<div class="row" style="justify-content:flex-end"><button class="btn" data-r="0">Cancelar</button><button class="btn ${perigo ? 'dan' : 'g'}" data-r="1">${esc(ok)}</button></div>`;
    d.onclick = e => { const r = e.target.closest('[data-r]'); if (r) { d.close(); res(r.dataset.r === '1'); } };
    d.showModal();
  });
}

// ---------- rotas (botão voltar do Android funciona) ----------
let rota = {};
function ir(h) { if ((location.hash || '#') === h) render(); else location.hash = h; }
function lerRota() {
  const h = location.hash.slice(1); const r = {};
  h.split('&').forEach(kv => { const [k, v] = kv.split('='); if (k) r[k] = decodeURIComponent(v || ''); });
  return r;
}
window.addEventListener('hashchange', render);
$('#voltar').onclick = () => history.back();
$('#btnSol').onclick = () => { document.body.classList.toggle('sol'); try { localStorage.setItem('sol', document.body.classList.contains('sol') ? '1' : ''); } catch (e) {} };
$('#btnMenu').onclick = () => ir('#menu');

function topo(t, sub, voltar) {
  $('#titulo').innerHTML = `${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  $('#voltar').hidden = !voltar;
}

let mapa = null, watchId = null, wake = null;
function limparVista() {
  app.onclick = app.oninput = app.onchange = null;
  if (wake) { wake.release().catch(() => {}); wake = null; }
  if (mapa) { mapa.remove(); mapa = null; }
  if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  window.removeEventListener('deviceorientationabsolute', onOri); window.removeEventListener('deviceorientation', onOri);
}

function render() {
  limparVista();
  rota = lerRota();
  $('#tabs').hidden = true;
  if (rota.menu !== undefined) return vMenu();
  if (rota.p) return vParcela(rota.p, rota.aba || 'dados');
  if (rota.t) return vTalhao(rota.t);
  vInicio();
}

// ---------- tela inicial ----------
function progressoTalhao(t) {
  const ps = S.parcelas.filter(p => p.talhaoId === t.id);
  return { n: ps.length, f: ps.filter(p => p.status === 'F').length, a: ps.filter(p => p.status === 'A').length };
}
function vInicio() {
  topo('Inventário florestal', `Coletor ${S.params.coletor} · ${S.parcelas.length} parcelas`);
  if (!S.talhoes.length) {
    app.innerHTML = `<div class="card empty">
      <svg viewBox="0 0 96 96"><rect x="44" y="64" width="8" height="18" fill="#7a5a3a"/><path d="M48 10 28 40h10L22 62h52L58 40h10z" fill="#1f6b45"/><circle cx="74" cy="72" r="10" fill="#ff6b00"/></svg>
      <h2>Nenhum talhão carregado</h2>
      <p class="mut">Importe a planilha de cadastro (talhões e parcelas) em .xlsx ou .csv. Baixe o modelo para ver as colunas.</p>
      <div class="grid2"><button class="btn pri" id="imp">Importar cadastro</button><button class="btn" id="mod">Baixar modelo</button></div>
      <p><button class="btn w" id="ex">Carregar dados de exemplo</button></p></div>`;
    $('#imp').onclick = () => escolherArquivo('cadastro');
    $('#mod').onclick = baixarModelo;
    $('#ex').onclick = () => { importarLinhas(EXEMPLO()); toast('Exemplo carregado'); render(); };
    return;
  }
  const faz = {};
  S.talhoes.forEach(t => { (faz[t.cd_lc1 + '|' + t.dc_lc1] = faz[t.cd_lc1 + '|' + t.dc_lc1] || []).push(t); });
  const tot = S.parcelas.length, fin = S.parcelas.filter(p => p.status === 'F').length;
  app.innerHTML = `<div class="card"><div class="row"><div style="flex:1"><span class="mut">Progresso geral</span><div class="big">${fin} / ${tot} parcelas</div></div>
      <button class="btn g sm" id="exp">Exportar</button></div><div class="bar"><i style="width:${tot ? fin / tot * 100 : 0}%"></i></div></div>
    <label class="f" style="margin-bottom:12px">Buscar talhão<input id="busca" type="search" placeholder="Ex.: 012" autocomplete="off"></label>
    <div id="lista"></div>`;
  const desenhar = q => {
    $('#lista').innerHTML = Object.entries(faz).map(([k, ts]) => {
      const [cd, dc] = k.split('|');
      const vis = ts.filter(t => !q || (t.talhao + ' ' + t.cd_lc2 + ' ' + t.dc_lc2).toLowerCase().includes(q));
      if (!vis.length) return '';
      return `<div class="card" style="padding:0"><h2 style="padding:12px 14px 0">${esc(cd)} · ${esc(dc)}</h2><ul class="list">${vis.map(t => {
        const pr = progressoTalhao(t);
        return `<li class="it" data-t="${esc(t.id)}"><div class="t"><b>Talhão ${esc(t.talhao)}</b><span class="mut">${esc(t.cd_lc2 ? t.cd_lc2 + ' · ' : '')}${fmt(t.area, 2)} ha · ${esc(t.matgen || '—')}</span>
          <div class="bar"><i style="width:${pr.n ? pr.f / pr.n * 100 : 0}%"></i></div></div><span class="pill ${pr.f === pr.n && pr.n ? 'F' : pr.a || pr.f ? 'A' : ''}">${pr.f}/${pr.n}</span></li>`;
      }).join('')}</ul></div>`;
    }).join('') || '<p class="mut">Nenhum talhão encontrado.</p>';
  };
  desenhar('');
  $('#busca').oninput = e => desenhar(e.target.value.trim().toLowerCase());
  $('#lista').onclick = e => { const li = e.target.closest('[data-t]'); if (li) ir('#t=' + li.dataset.t); };
  $('#exp').onclick = exportarXlsx;
}

// ---------- mapa ----------
const CAMADAS = {
  sat: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Imagens © Esri'],
  osm: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© OpenStreetMap']
};
function criarMapa(el) {
  const m = L.map(el, { zoomControl: true, attributionControl: true }).setView([-20.8, -51.7], 13);
  const base = {};
  for (const [k, [u, a]] of Object.entries(CAMADAS)) base[k === 'sat' ? 'Satélite' : 'Ruas'] = L.tileLayer(u, { maxZoom: 19, maxNativeZoom: k === 'sat' ? 18 : 19, attribution: a });
  (S.params.mapa === 'osm' ? base['Ruas'] : base['Satélite']).addTo(m);
  L.control.layers(base, null, { position: 'topright' }).addTo(m);
  m.on('baselayerchange', e => { S.params.mapa = e.name === 'Ruas' ? 'osm' : 'sat'; salvar(); });
  return m;
}
const corStatus = s => s === 'F' ? '#1f7a3f' : s === 'A' ? '#ff6b00' : '#ffffff';
function baixarMapaOffline(pontos) {
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return toast('Instale/abra o app pelo endereço publicado para usar mapa offline.');
  if (!pontos.length) return toast('Sem coordenadas para baixar.');
  const lat = pontos.map(p => p[0]), lon = pontos.map(p => p[1]), pad = 0.01;
  const b = [Math.min(...lat) - pad, Math.min(...lon) - pad, Math.max(...lat) + pad, Math.max(...lon) + pad];
  const t = (la, lo, z) => { const n = 2 ** z, x = Math.floor((lo + 180) / 360 * n), r = la * Math.PI / 180; return [x, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; };
  const urls = [], tpl = CAMADAS[S.params.mapa === 'osm' ? 'osm' : 'sat'][0];
  for (let z = 12; z <= 17; z++) {
    const [x0, y0] = t(b[2], b[1], z), [x1, y1] = t(b[0], b[3], z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y));
  }
  if (urls.length > 3000) return toast(`Área grande demais (${urls.length} blocos). Baixe por talhão.`);
  navigator.serviceWorker.controller.postMessage({ tipo: 'baixarTiles', urls });
  toast(`Baixando ${urls.length} blocos de mapa…`);
}
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data && e.data.tipo === 'progressoTiles') toast(e.data.n >= e.data.total ? 'Mapa offline pronto ✓' : `Mapa offline: ${e.data.n}/${e.data.total}`);
});

// ---------- talhão ----------
function vTalhao(id) {
  const t = talhao(id); if (!t) return ir('#');
  const ps = S.parcelas.filter(p => p.talhaoId === id).sort((a, b) => a.nm - b.nm);
  topo('Talhão ' + t.talhao, `${t.cd_lc1} ${t.dc_lc1}`, true);
  const idade = t.plantio ? ((Date.now() - new Date(t.plantio + 'T12:00')) / 31557600000) : null;
  app.innerHTML = `<div class="card"><div class="grid3">
      <div><span class="mut">Área</span><div class="big">${fmt(t.area, 2)}</div><span class="mut">ha</span></div>
      <div><span class="mut">Idade</span><div class="big">${fmt(idade, 1)}</div><span class="mut">anos</span></div>
      <div><span class="mut">Parcelas</span><div class="big">${ps.length}</div><span class="mut">${ps.filter(p => p.status === 'F').length} feitas</span></div></div>
      <p class="mut" style="margin-bottom:0">${esc(t.matgen || 'Material —')} · Espaç. ${esc(t.espac || '—')} · Ciclo ${esc(t.ciclo ?? '—')} / Rot. ${esc(t.rotacao ?? '—')} · Plantio ${esc(t.plantio || '—')}</p></div>
    <div id="map" class="map"></div>
    <div class="row" style="margin:10px 0 12px"><button class="btn sm" id="off">Baixar mapa offline</button><button class="btn sm" id="nova">+ Parcela</button></div>
    <div class="card" style="padding:0"><ul class="list" id="lp">${ps.map(p => `<li class="it" data-p="${esc(p.id)}"><div class="t"><b>Parcela ${esc(p.nm)}</b>
      <span class="mut">${p.forma === 'R' ? 'Retangular' : 'Circular'} · ${fmt(areaParcela(p), 0)} m² · ${covasDe(p.id).length} covas${p.latAlvo == null ? ' · sem coordenada' : ''}</span></div>
      <span class="pill ${esc(p.status)}">${p.status === 'F' ? 'Concluída' : p.status === 'A' ? 'Em coleta' : 'Pendente'}</span></li>`).join('') || '<li class="it mut">Nenhuma parcela.</li>'}</ul></div>`;
  $('#lp').onclick = e => { const li = e.target.closest('[data-p]'); if (li) ir('#p=' + li.dataset.p); };
  $('#nova').onclick = () => {
    const nm = Math.max(0, ...ps.map(p => +p.nm || 0)) + 1;
    const ref = ps[0] || {};
    const p = { id: uid(), talhaoId: id, nm, tipo: ref.tipo || 'IPC', forma: ref.forma || 'C', raio: ref.raio ?? 12.62, larg: ref.larg, comp: ref.comp, latAlvo: null, lonAlvo: null, status: 'P', equipe: S.params.equipe };
    S.parcelas.push(p); salvar(); ir('#p=' + p.id);
  };
  mapa = criarMapa($('#map'));
  const pts = [];
  ps.forEach(p => {
    const la = p.lat ?? p.latAlvo, lo = p.lon ?? p.lonAlvo; if (la == null || lo == null) return;
    pts.push([la, lo]);
    L.circleMarker([la, lo], { radius: 11, color: '#123d2a', weight: 3, fillColor: corStatus(p.status), fillOpacity: 1 }).addTo(mapa)
      .bindTooltip(String(p.nm), { permanent: true, direction: 'center', className: 'lbl' }).on('click', () => ir('#p=' + p.id));
  });
  if (pts.length) mapa.fitBounds(pts, { padding: [40, 40], maxZoom: 17 });
  $('#off').onclick = () => baixarMapaOffline(pts);
}

// ---------- parcela ----------
function abas(pid, aba) {
  const tabs = $('#tabs'); tabs.hidden = false;
  tabs.innerHTML = [['dados', 'Dados'], ['nav', 'Navegar'], ['covas', 'Covas'], ['resumo', 'Resumo']]
    .map(([k, n]) => `<button class="${k === aba ? 'on' : ''}" data-a="${k}">${ICON[k]}${n}</button>`).join('');
  tabs.onclick = e => { const b = e.target.closest('[data-a]'); if (b) location.replace('#p=' + pid + '&aba=' + b.dataset.a); };
}
function vParcela(pid, aba) {
  const p = parcela(pid); if (!p) return ir('#');
  const t = talhao(p.talhaoId);
  topo(`Parcela ${p.nm}`, `Talhão ${t ? t.talhao : '?'} · ${t ? t.dc_lc1 : ''}`, true);
  abas(pid, aba);
  ({ dados: aDados, nav: aNav, covas: aCovas, resumo: aResumo }[aba] || aDados)(p, t);
}

function aDados(p) {
  const eq = S.params.equipes;
  app.innerHTML = `<div class="card"><h2>Identificação</h2><div class="grid2">
      <label class="f">Tipo<select id="tipo">${['IPC', 'IFC', 'IFQ', 'Outro'].map(x => `<option ${p.tipo === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Equipe<select id="equipe">${eq.map(x => `<option ${p.equipe === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
      <label class="f">Data início<input id="dtIni" type="date" value="${esc(p.dtIni || hoje())}"></label>
      <label class="f">Forma<select id="forma"><option value="C" ${p.forma !== 'R' ? 'selected' : ''}>Circular</option><option value="R" ${p.forma === 'R' ? 'selected' : ''}>Retangular</option></select></label></div></div>
    <div class="card"><h2>Dimensões</h2><div class="grid2" id="dim"></div><p class="mut" id="area"></p></div>
    <div class="card"><h2>Coordenada</h2>
      <p class="mut" style="margin-top:0">Planejada: ${p.latAlvo != null ? `${fmt(p.latAlvo, 6)}, ${fmt(p.lonAlvo, 6)}` : 'não informada'}<br>
      Coletada: <b id="gpsTxt">${p.lat != null ? `${fmt(p.lat, 6)}, ${fmt(p.lon, 6)} (±${fmt(p.prec, 0)} m)` : '—'}</b></p>
      <button class="btn g w" id="gps">Gravar posição GPS aqui</button></div>
    <div class="card"><label class="f">Observações<textarea id="obs">${esc(p.obs || '')}</textarea></label></div>
    <button class="btn pri w" id="ir">Ir para coleta de covas</button>`;
  const dim = () => {
    $('#dim').innerHTML = p.forma === 'R'
      ? `<label class="f">Largura (m)<input id="larg" inputmode="decimal" value="${esc(p.larg ?? '')}"></label><label class="f">Comprimento (m)<input id="comp" inputmode="decimal" value="${esc(p.comp ?? '')}"></label>`
      : `<label class="f">Raio (m)<input id="raio" inputmode="decimal" value="${esc(p.raio ?? '')}"></label>`;
    $('#area').textContent = `Área da parcela: ${fmt(areaParcela(p), 1)} m²`;
  };
  dim();
  app.oninput = app.onchange = e => {
    const id = e.target.id;
    if (['larg', 'comp', 'raio'].includes(id)) { p[id] = num(e.target.value); $('#area').textContent = `Área da parcela: ${fmt(areaParcela(p), 1)} m²`; }
    else if (['tipo', 'equipe', 'dtIni', 'obs'].includes(id)) { p[id] = e.target.value; if (id === 'equipe') S.params.equipe = p.equipe; }
    else if (id === 'forma') { p.forma = e.target.value; dim(); }
    else return;
    salvar();
  };
  $('#gps').onclick = () => gravarGPS(p);
  $('#ir').onclick = () => location.replace('#p=' + p.id + '&aba=covas');
}
function gravarGPS(p) {
  if (!navigator.geolocation) return toast('GPS indisponível neste aparelho');
  toast('Obtendo posição… aguarde a precisão melhorar');
  let melhor = null, n = 0;
  const w = navigator.geolocation.watchPosition(pos => {
    n++;
    if (!melhor || pos.coords.accuracy < melhor.coords.accuracy) melhor = pos;
    if (melhor.coords.accuracy <= 5 || n >= 8) fim();
  }, err => { navigator.geolocation.clearWatch(w); toast('GPS: ' + (err.code === 1 ? 'permissão negada' : 'sem sinal')); }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
  const tm = setTimeout(fim, 20000);
  function fim() {
    navigator.geolocation.clearWatch(w); clearTimeout(tm); if (!melhor) return;
    const c = melhor.coords; p.lat = c.latitude; p.lon = c.longitude; p.alt = c.altitude; p.prec = c.accuracy; p.dtGps = agora(); p.dtIni = p.dtIni || hoje();
    if (p.status === 'P') p.status = 'A';
    salvar(); const el = $('#gpsTxt'); if (el) el.textContent = `${fmt(p.lat, 6)}, ${fmt(p.lon, 6)} (±${fmt(p.prec, 0)} m)`;
    toast(`Posição gravada (±${fmt(c.accuracy, 0)} m)`);
  }
}

// --- navegação até a parcela ---
let heading = null;
function onOri(e) {
  let h = null;
  if (e.webkitCompassHeading != null) h = e.webkitCompassHeading;
  else if (e.absolute && e.alpha != null) h = 360 - e.alpha;
  if (h != null) { heading = h; atualizarSeta(); }
}
let navAlvo = null, navPos = null;
function distRumo(a, b) {
  const R = 6371000, r = Math.PI / 180, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r;
  const h = Math.sin(dla / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlo / 2) ** 2;
  const y = Math.sin(dlo) * Math.cos(b[0] * r), x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos(dlo);
  return [2 * R * Math.asin(Math.sqrt(h)), (Math.atan2(y, x) / r + 360) % 360];
}
const card8 = g => ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(g / 45) % 8];
function atualizarSeta() {
  if (!navAlvo || !navPos) return;
  const [d, rumo] = distRumo(navPos, navAlvo);
  const s = $('#seta'); if (!s) return;
  s.style.transform = `rotate(${heading != null ? rumo - heading : rumo}deg)`;
  $('#dist').textContent = d >= 1000 ? fmt(d / 1000, 2) + ' km' : fmt(d, 0) + ' m';
  $('#rumo').textContent = `Rumo ${fmt(rumo, 0)}° ${card8(rumo)}${heading != null ? ' · seta segue a bússola' : ' · seta em relação ao Norte'}`;
  if (d < 10) $('#rumo').textContent += ' — você chegou!';
}
function aNav(p) {
  navAlvo = p.latAlvo != null ? [p.latAlvo, p.lonAlvo] : p.lat != null ? [p.lat, p.lon] : null;
  navPos = null; heading = null;
  app.innerHTML = `<div class="card">${navAlvo ? `<div class="nav-big"><div class="arrow"><svg id="seta" viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z" fill="#ff6b00" stroke="#fff" stroke-width="1.2"/></svg></div>
      <div><div class="dist" id="dist">…</div><div class="mut" id="rumo">Aguardando GPS</div><div class="mut" id="prec"></div></div></div>`
      : '<p>Esta parcela não tem coordenada planejada. Use o mapa e grave a posição na aba Dados.</p>'}</div>
    <div id="map" class="map"></div>
    <div class="grid2" style="margin-top:10px"><button class="btn g" id="gps">Gravar posição</button>
      ${navAlvo ? `<a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${navAlvo[0]},${navAlvo[1]}">Rota no Google Maps</a>` : '<span></span>'}</div>
    <p class="mut">Dica: em aparelhos com bússola, a seta aponta direto para a parcela. Segure o celular na horizontal.</p>`;
  mapa = criarMapa($('#map'));
  const t = talhao(p.talhaoId);
  S.parcelas.filter(q => q.talhaoId === p.talhaoId).forEach(q => {
    const la = q.latAlvo ?? q.lat, lo = q.lonAlvo ?? q.lon; if (la == null) return;
    L.circleMarker([la, lo], { radius: q.id === p.id ? 14 : 9, color: q.id === p.id ? '#ff6b00' : '#123d2a', weight: 3, fillColor: corStatus(q.status), fillOpacity: 1 }).addTo(mapa).bindTooltip(String(q.nm), { permanent: true, direction: 'center', className: 'lbl' });
  });
  if (navAlvo) {
    mapa.setView(navAlvo, 17);
    const raio = p.forma === 'R' ? Math.sqrt(areaParcela(p) / Math.PI) : num(p.raio);
    if (raio) L.circle(navAlvo, { radius: raio, color: '#ff6b00', weight: 2, fill: false, dashArray: '6 6' }).addTo(mapa);
  }
  let eu = null, circ = null, linha = null, primeira = true;
  if (navigator.geolocation) watchId = navigator.geolocation.watchPosition(pos => {
    const c = pos.coords; navPos = [c.latitude, c.longitude];
    if (!eu) { eu = L.circleMarker(navPos, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(mapa); circ = L.circle(navPos, { radius: c.accuracy, color: '#1a73e8', weight: 1, fillOpacity: .12 }).addTo(mapa); }
    else { eu.setLatLng(navPos); circ.setLatLng(navPos).setRadius(c.accuracy); }
    if (navAlvo) { if (linha) linha.setLatLngs([navPos, navAlvo]); else linha = L.polyline([navPos, navAlvo], { color: '#ff6b00', weight: 3 }).addTo(mapa); }
    if (primeira) { primeira = false; mapa.fitBounds(navAlvo ? [navPos, navAlvo] : [navPos], { padding: [50, 50], maxZoom: 18 }); }
    const pr = $('#prec'); if (pr) pr.textContent = `Precisão GPS ±${fmt(c.accuracy, 0)} m`;
    atualizarSeta();
  }, err => { const r = $('#rumo'); if (r) r.textContent = 'GPS: ' + (err.code === 1 ? 'permissão negada' : 'sem sinal'); }, { enableHighAccuracy: true, maximumAge: 2000 });
  window.addEventListener('deviceorientationabsolute', onOri); window.addEventListener('deviceorientation', onOri);
  $('#gps').onclick = () => gravarGPS(p);
}

// --- coleta de covas ---
let edita = null; // id da cova em edição
function proximaPos(lista) {
  if (!lista.length) return { fila: 1, cova: 1, fuste: 1 };
  const u = lista[lista.length - 1];
  return { fila: u.fila, cova: u.cova + 1, fuste: 1 };
}
const codsDe = c => [c.cod1, c.cod2, c.cod3].filter(Boolean);
const rotulo = c => `${c.fila}/${c.cova}/${c.fuste}`;
// normal = árvore viva sem código (ou só N); dominante = D; quebrada = Q
function contAlturas(lista) {
  const normais = lista.filter(c => c.dap > 0 && codsDe(c).every(x => x === 'N'));
  const dom = lista.filter(c => codsDe(c).includes('D')), queb = lista.filter(c => codsDe(c).includes('Q'));
  const semH = l => l.filter(c => !(c.altura > 0));
  return { norm: normais.filter(c => c.altura > 0).length, dom: dom.length, domH: dom.length - semH(dom).length, queb: queb.length, quebH: queb.length - semH(queb).length, domSem: semH(dom), quebSem: semH(queb) };
}
function pendencias(p) {
  const l = covasDe(p.id), a = contAlturas(l), P = S.params, out = [];
  if (!l.length) out.push('Nenhuma cova registrada');
  if (p.lat == null) out.push('Posição GPS não gravada');
  if (a.norm < P.alturasMedir) out.push(`Alturas normais (sem código): ${a.norm} de ${P.alturasMedir}`);
  if (a.dom < P.dominantes) out.push(`Dominantes identificados: ${a.dom} de ${P.dominantes}`);
  if (a.domSem.length) out.push(`Dominantes sem altura: ${a.domSem.map(rotulo).join(', ')}`);
  if (a.quebSem.length) out.push(`Quebradas sem altura: ${a.quebSem.map(rotulo).join(', ')}`);
  return out;
}
function aCovas(p) {
  const lista = covasDe(p.id);
  const ehCap = S.params.capdap === 'C';
  let pos = proximaPos(lista), cods = ['N'];
  if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(w => { wake = w; w.addEventListener('release', () => wake = null); }).catch(() => {});
  app.innerHTML = `<div class="pos">${['fila', 'cova', 'fuste'].map(k => `<div class="step"><span>${k[0].toUpperCase() + k.slice(1)}</span><div class="v"><button data-m="${k}" aria-label="menos">−</button><b id="v_${k}"></b><button data-p="${k}" aria-label="mais">+</button></div></div>`).join('')}</div>
    <div class="card"><div class="grid2">
      <label class="f num">${ehCap ? 'CAP (cm)' : 'DAP (cm)'}<input id="med" inputmode="decimal" autocomplete="off"></label>
      <label class="f num">Altura (m)<input id="alt" inputmode="decimal" autocomplete="off"></label></div>
      <p class="mut" id="conv" style="margin:6px 0 0"></p><div id="avisos"></div>
      <button class="btn pri w" id="salvar" style="min-height:64px;font-size:20px;margin-top:10px">Salvar e próxima cova</button>
      <div class="grid3" style="margin-top:8px"><button class="btn sm" id="fuste">+ Fuste</button><button class="btn sm" id="fila">Nova fila</button><button class="btn sm dan" id="cancel" hidden>Excluir</button></div>
      <h2 style="margin-top:14px">Códigos <span class="mut">(até 3)</span></h2>
      <div class="codes" id="chips">${S.params.codigos.map(c => `<button class="chip" data-c="${esc(c.cd)}" title="${esc(c.dc)}" aria-label="${esc(c.cd + ' ' + c.dc)}">${esc(c.cd)}</button>`).join('')}</div>
      <p class="mut" id="legenda" style="margin:6px 0 0"></p>
      <label class="f" style="margin-top:10px">Nota<input id="nota" autocomplete="off"></label>
      <div class="counter" id="cont"></div></div>
    <div class="card" id="pend" hidden></div>
    <button class="btn g w" id="idDom" style="margin-bottom:12px">Finalizar CAPs e identificar dominantes</button>
    <div class="card" style="padding:8px"><div class="scroll"><table class="tb"><thead><tr><th>F/C/Fu</th><th>${ehCap ? 'CAP' : 'DAP'}</th><th>DAP</th><th>Alt</th><th>Cód</th></tr></thead><tbody id="tb"></tbody></table></div>
      <p class="mut" style="margin:6px">Toque numa linha para corrigir.</p></div>`;
  const med = $('#med'), alt = $('#alt');
  const pintaPos = () => { for (const k of ['fila', 'cova', 'fuste']) $('#v_' + k).textContent = pos[k]; };
  const exigeDap = () => cods.every(c => (codigo(c) || { exigeDap: true }).exigeDap);
  const pintaChips = () => {
    document.querySelectorAll('#chips .chip').forEach(b => b.classList.toggle('on', cods.includes(b.dataset.c)));
    const ex = exigeDap(); med.disabled = !ex; if (!ex) med.value = '';
    $('#legenda').textContent = cods.map(c => `${c} = ${(codigo(c) || { dc: '?' }).dc}`).join(' · ');
    validar();
  };
  const pintaCont = () => {
    const a = contAlturas(lista), m = S.params.alturasMedir, d = S.params.dominantes;
    $('#cont').innerHTML = `<span class="pill ${a.norm >= m ? 'F' : 'A'}">Alt. normais ${a.norm}/${m}</span><span class="pill ${a.dom >= d && a.domH >= a.dom ? 'F' : 'A'}">Dominantes ${a.domH}/${d}</span>${a.queb ? `<span class="pill ${a.quebH >= a.queb ? 'F' : 'A'}">Quebradas ${a.quebH}/${a.queb}</span>` : ''}<span class="pill">${lista.length} registros</span>`;
    const pend = a.domSem.concat(a.quebSem.filter(c => !a.domSem.includes(c)));
    const el = $('#pend'); el.hidden = !pend.length;
    el.innerHTML = pend.length ? `<h2>Alturas pendentes (${pend.length})</h2><p class="mut" style="margin-top:0">Toque para medir a altura.</p><div class="chips">${pend.map(c => `<button class="chip" data-h="${esc(c.id)}">${rotulo(c)} <small>${codsDe(c).filter(x => x === 'D' || x === 'Q').join('')} · ${ehCap ? 'CAP' : 'DAP'} ${fmt(ehCap ? c.cap : c.dap, 1)}</small></button>`).join('')}</div>` : '';
  };
  const pintaTabela = () => {
    $('#tb').innerHTML = lista.slice().reverse().slice(0, 60).map(c => `<tr data-id="${esc(c.id)}" class="${c.id === edita ? 'sel' : ''}"><td>${c.fila}/${c.cova}/${c.fuste}</td><td>${fmt(ehCap ? c.cap : c.dap, 1)}</td><td>${fmt(c.dap, 1)}</td><td>${fmt(c.altura, 1)}</td><td>${esc([c.cod1, c.cod2, c.cod3].filter(Boolean).join(' '))}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhuma cova ainda.</td></tr>';
  };
  const dapAtual = () => { const v = num(med.value); return v == null ? null : ehCap ? v / Math.PI : v; };
  function validar() {
    const d = dapAtual(), h = num(alt.value), av = [];
    $('#conv').textContent = ehCap && d != null ? `DAP = ${fmt(d, 1)} cm` : '';
    const ds = lista.map(c => c.dap).filter(x => x > 0).sort((a, b) => a - b);
    const med50 = ds.length >= 5 ? ds[Math.floor(ds.length / 2)] : null;
    if (exigeDap() && d != null && d < S.params.dapMin) av.push(`DAP abaixo do mínimo (${S.params.dapMin} cm)`);
    if (d != null && med50 && (d > med50 * 2.2 || d < med50 * 0.3)) av.push(`DAP muito diferente da mediana da parcela (${fmt(med50, 1)} cm)`);
    if (h != null && (h < 1.3 || h > 60)) av.push('Altura fora do intervalo esperado');
    $('#avisos').innerHTML = av.map(a => `<div class="alert">⚠ ${esc(a)}</div>`).join('');
  }
  function carregarEdicao(c, focoAlt) {
    edita = c.id; pos = { fila: c.fila, cova: c.cova, fuste: c.fuste };
    med.value = (ehCap ? c.cap : c.dap) ?? ''; alt.value = c.altura ?? ''; $('#nota').value = c.nota || '';
    cods = [c.cod1, c.cod2, c.cod3].filter(Boolean);
    $('#salvar').textContent = 'Atualizar cova'; $('#cancel').hidden = false;
    pintaPos(); pintaChips(); pintaTabela(); window.scrollTo({ top: 0, behavior: 'smooth' });
    if (focoAlt) setTimeout(() => alt.focus(), 300);
  }
  function limpar(novaPos) {
    edita = null; med.value = ''; alt.value = ''; $('#nota').value = ''; cods = ['N'];
    $('#salvar').textContent = 'Salvar e próxima cova'; $('#cancel').hidden = true;
    pos = novaPos || proximaPos(lista); pintaPos(); pintaChips(); pintaTabela(); pintaCont();
  }
  function salvarCova() {
    const ex = exigeDap(), v = num(med.value);
    if (ex && v == null) { toast(`Informe o ${ehCap ? 'CAP' : 'DAP'} ou marque um código sem DAP (ex.: F)`); med.focus(); return; }
    if (!edita && lista.some(c => c.fila === pos.fila && c.cova === pos.cova && c.fuste === pos.fuste)) { toast('Já existe essa fila/cova/fuste. Toque na linha para editar.'); return; }
    const dados = {
      fila: pos.fila, cova: pos.cova, fuste: pos.fuste,
      cap: ex && ehCap ? v : ex && v != null ? +(v * Math.PI).toFixed(1) : null,
      dap: ex && v != null ? +(ehCap ? v / Math.PI : v).toFixed(2) : null,
      altura: num(alt.value), cod1: cods[0] || null, cod2: cods[1] || null, cod3: cods[2] || null,
      nota: $('#nota').value.trim(), ts: agora()
    };
    if (edita) { Object.assign(lista.find(c => c.id === edita), dados); toast('Cova atualizada'); limpar(); }
    else {
      lista.push(Object.assign({ id: uid() }, dados));
      if (p.status === 'P') { p.status = 'A'; p.dtIni = p.dtIni || hoje(); }
      limpar({ fila: pos.fila, cova: pos.cova + 1, fuste: 1 });
    }
    lista.sort((a, b) => a.fila - b.fila || a.cova - b.cova || a.fuste - b.fuste);
    salvar(); med.focus();
  }
  app.onclick = e => {
    const m = e.target.closest('[data-m]'), pl = e.target.closest('[data-p]'), ch = e.target.closest('[data-c]'), tr = e.target.closest('tr[data-id]');
    if (m) { pos[m.dataset.m] = Math.max(1, pos[m.dataset.m] - 1); pintaPos(); }
    else if (pl) { pos[pl.dataset.p]++; pintaPos(); }
    else if (ch) {
      const c = ch.dataset.c;
      if (cods.includes(c)) cods = cods.filter(x => x !== c);
      else { if (c === 'N') cods = []; else cods = cods.filter(x => x !== 'N'); if (cods.length < 3) cods.push(c); else toast('Máximo de 3 códigos'); }
      pintaChips();
    } else if (tr) { const c = lista.find(x => x.id === tr.dataset.id); if (c) carregarEdicao(c); }
    else { const h = e.target.closest('[data-h]'); if (h) { const c = lista.find(x => x.id === h.dataset.h); if (c) carregarEdicao(c, true); } }
  };
  $('#salvar').onclick = salvarCova;
  $('#fuste').onclick = () => { if (!lista.length && !edita) return; pos = lista.length ? { fila: lista[lista.length - 1].fila, cova: lista[lista.length - 1].cova, fuste: Math.max(...lista.filter(c => c.fila === lista[lista.length - 1].fila && c.cova === lista[lista.length - 1].cova).map(c => c.fuste)) + 1 } : pos; pintaPos(); med.focus(); };
  $('#fila').onclick = () => { pos = { fila: pos.fila + 1, cova: 1, fuste: 1 }; pintaPos(); med.focus(); };
  $('#cancel').onclick = () => {
    const i = lista.findIndex(c => c.id === edita); if (i < 0) return;
    const [rem] = lista.splice(i, 1); salvar(); limpar();
    toast(`Cova ${rem.fila}/${rem.cova}/${rem.fuste} excluída`, () => { lista.push(rem); lista.sort((a, b) => a.fila - b.fila || a.cova - b.cova || a.fuste - b.fuste); salvar(); limpar(); });
  };
  $('#idDom').onclick = async () => {
    const n = S.params.dominantes;
    const eleg = lista.filter(c => c.dap > 0 && !codsDe(c).some(x => NAO_DOMINANTE.includes(x))).sort((a, b) => b.dap - a.dap);
    if (!eleg.length) return toast('Nenhuma árvore apta a dominante.');
    const sel = eleg.slice(0, n);
    const jaTem = lista.some(c => codsDe(c).includes('D'));
    if (jaTem && !(await confirmar(`Remarcar os ${n} dominantes pelos maiores ${ehCap ? 'CAPs' : 'DAPs'}? As marcações D atuais serão substituídas.`, 'Remarcar'))) return;
    const setC = (c, l) => { l = l.slice(0, 3); c.cod1 = l[0] || null; c.cod2 = l[1] || null; c.cod3 = l[2] || null; };
    lista.forEach(c => { if (codsDe(c).includes('D') && !sel.includes(c)) { const l = codsDe(c).filter(x => x !== 'D'); setC(c, l.length ? l : ['N']); } });
    sel.forEach(c => { if (!codsDe(c).includes('D')) { const l = codsDe(c).filter(x => x !== 'N'); setC(c, ['D'].concat(l)); } });
    salvar(); limpar(); edita = null;
    toast(`${sel.length} dominantes: ${sel.map(rotulo).join(', ')}${sel.length < n ? ' (faltam árvores aptas)' : ''}`);
    $('#pend').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  med.oninput = alt.oninput = validar;
  med.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); alt.focus(); } };
  alt.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); salvarCova(); } };
  edita = null; limpar(pos);
}

// --- resumo da parcela ---
function estat(p) {
  const l = covasDe(p.id), a = areaParcela(p);
  const vivos = l.filter(c => c.dap > 0), ds = vivos.map(c => c.dap), hs = l.map(c => c.altura).filter(x => x > 0);
  const covas = new Set(l.map(c => c.fila + '/' + c.cova)).size;
  const falhas = new Set(l.filter(c => [c.cod1, c.cod2, c.cod3].some(x => x === 'F' || x === 'M')).map(c => c.fila + '/' + c.cova)).size;
  const g = ds.reduce((s, d) => s + Math.PI * d * d / 40000, 0);
  const media = v => v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  const dg = ds.length ? Math.sqrt(ds.reduce((s, d) => s + d * d, 0) / ds.length) : null;
  return { reg: l.length, covas, fustes: vivos.length, falhas, pf: covas ? falhas / covas * 100 : null, dap: media(ds), dg, dmin: ds.length ? Math.min(...ds) : null, dmax: ds.length ? Math.max(...ds) : null, h: media(hs), nh: hs.length, gha: a ? g / a * 10000 : null, nha: a ? vivos.length / a * 10000 : null, area: a };
}
function aResumo(p) {
  const e = estat(p), pend = pendencias(p);
  app.innerHTML = `<div class="kpis">
      ${[['Covas', e.covas, 0], ['Fustes vivos', e.fustes, 0], ['Falhas/mortas', e.pf, 1, '%'], ['DAP médio', e.dap, 1, 'cm'], ['Dg (quadrático)', e.dg, 1, 'cm'], ['DAP mín–máx', null, 0, '', `${fmt(e.dmin, 1)}–${fmt(e.dmax, 1)}`], ['Altura média', e.h, 1, 'm'], ['Área basal', e.gha, 2, 'm²/ha'], ['Fustes por ha', e.nha, 0], ['Área da parcela', e.area, 0, 'm²']]
        .map(([n, v, d, u, txt]) => `<div class="kpi"><span>${n}</span><div class="big">${txt || fmt(v, d)}</div><span>${u || '&nbsp;'}</span></div>`).join('')}</div>
    <div class="card" style="margin-top:12px"><h2>Checagem antes de concluir</h2>
      ${pend.length ? `<ul style="margin:0;padding-left:20px;color:var(--warn);font-weight:600">${pend.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p style="margin:0;color:var(--ok);font-weight:700">✓ Tudo completo: GPS, alturas normais, dominantes e quebradas.</p>'}</div>
    ${p.status === 'F'
      ? `<div class="card"><b>Parcela concluída</b> em ${esc(p.dtFim || '')}.</div><button class="btn w" id="reabrir">Reabrir parcela</button>`
      : '<button class="btn pri w" id="concluir" style="min-height:64px">Concluir parcela</button>'}`;
  const c = $('#concluir'), r = $('#reabrir');
  if (c) c.onclick = async () => {
    if (pend.length && !(await confirmar('As informações desta parcela estão incompletas:', 'Finalizar mesmo assim', true, pend, 'Deseja finalizar a parcela mesmo assim?'))) return;
    p.status = 'F'; p.dtFim = agora(); salvar(); toast('Parcela concluída ✓');
    const t = talhao(p.talhaoId); const prox = S.parcelas.filter(q => q.talhaoId === p.talhaoId && q.status !== 'F').sort((x, y) => x.nm - y.nm)[0];
    ir(prox ? '#p=' + prox.id + '&aba=nav' : '#t=' + t.id);
  };
  if (r) r.onclick = () => { p.status = 'A'; salvar(); render(); };
}

// ---------- importação ----------
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = {
  cd_lc1: ['cdlc1', 'fazenda', 'codfazenda', 'cdfazenda', 'codigofazenda', 'lc1'], dc_lc1: ['dclc1', 'nomefazenda', 'descfazenda', 'dcfazenda', 'descricaofazenda'],
  cd_lc2: ['cdlc2', 'projeto', 'regiao', 'lc2', 'nucleo'], dc_lc2: ['dclc2', 'nomeprojeto', 'descprojeto'],
  talhao: ['talhao', 'cdtalhao', 'dctalhao', 'talh'], area: ['area', 'nmarea', 'areaha', 'areatalhao'], plantio: ['plantio', 'dtplantio', 'dataplantio'],
  matgen: ['matgen', 'dcmatgen', 'materialgenetico', 'material', 'clone'], ciclo: ['ciclo', 'nmciclo'], rotacao: ['rotacao', 'nmrotacao'],
  espac: ['espacamento', 'cdespacamento', 'espac'], parcela: ['parcela', 'nmparcela', 'numparcela', 'nparcela'], tipo: ['tipo', 'tipoparcela', 'dctipoparcela', 'inventario'],
  forma: ['forma', 'formaparcela', 'dcformaparcela'], raio: ['raio', 'nmraioparcela', 'raioparcela'], larg: ['largura', 'nmlargparcela', 'larg'],
  comp: ['comprimento', 'nmcompparcela', 'comp'], lat: ['latitude', 'lat', 'nmlatitude', 'y'], lon: ['longitude', 'lon', 'long', 'nmlongitude', 'x']
};
function mapearCols(cab) {
  const m = {};
  cab.forEach((c, i) => { const n = norm(c); for (const [k, al] of Object.entries(ALIAS)) if (m[k] == null && al.includes(n)) m[k] = i; });
  return m;
}
function dataISO(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : ''; }
  const s = String(v).trim(), br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return br ? `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}` : s.slice(0, 10);
}
function importarLinhas(linhas) {
  const cab = linhas[0], m = mapearCols(cab);
  if (m.talhao == null) throw new Error('Coluna "talhao" não encontrada. Use o modelo.');
  let nt = 0, np = 0;
  for (const l of linhas.slice(1)) {
    const g = k => m[k] == null ? null : l[m[k]];
    if (g('talhao') == null || g('talhao') === '') continue;
    const cd1 = String(g('cd_lc1') ?? '').trim(), tl = String(g('talhao')).trim();
    let t = S.talhoes.find(x => x.cd_lc1 === cd1 && x.talhao === tl);
    if (!t) { t = { id: uid(), cd_lc1: cd1, talhao: tl }; S.talhoes.push(t); nt++; }
    Object.assign(t, {
      dc_lc1: String(g('dc_lc1') ?? t.dc_lc1 ?? ''), cd_lc2: String(g('cd_lc2') ?? t.cd_lc2 ?? ''), dc_lc2: String(g('dc_lc2') ?? t.dc_lc2 ?? ''),
      area: num(g('area')) ?? t.area ?? null, plantio: dataISO(g('plantio')) || t.plantio || '', matgen: String(g('matgen') ?? t.matgen ?? ''),
      ciclo: num(g('ciclo')) ?? t.ciclo ?? null, rotacao: num(g('rotacao')) ?? t.rotacao ?? null, espac: String(g('espac') ?? t.espac ?? '')
    });
    const nm = num(g('parcela'));
    if (nm == null) continue;
    let p = S.parcelas.find(x => x.talhaoId === t.id && +x.nm === nm);
    const fr = String(g('forma') ?? '').toUpperCase().startsWith('R') ? 'R' : 'C';
    if (!p) { p = { id: uid(), talhaoId: t.id, nm, status: 'P', equipe: S.params.equipe }; S.parcelas.push(p); np++; }
    Object.assign(p, { tipo: String(g('tipo') ?? p.tipo ?? 'IPC'), forma: fr, raio: num(g('raio')) ?? p.raio ?? (fr === 'C' ? 12.62 : null), larg: num(g('larg')) ?? p.larg ?? null, comp: num(g('comp')) ?? p.comp ?? null, latAlvo: num(g('lat')) ?? p.latAlvo ?? null, lonAlvo: num(g('lon')) ?? p.lonAlvo ?? null });
  }
  salvar();
  return { nt, np };
}
let modoArq = 'cadastro';
function escolherArquivo(modo) { modoArq = modo; const a = $('#arq'); a.value = ''; a.click(); }
$('#arq').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    if (modoArq === 'backup' || f.name.toLowerCase().endsWith('.json')) {
      const d = JSON.parse(await f.text());
      if (!d.talhoes || !d.parcelas) throw new Error('Arquivo de backup inválido');
      if (!(await confirmar(`Restaurar backup com ${d.parcelas.length} parcelas? Os dados atuais serão substituídos.`, 'Restaurar', true))) return;
      S = Object.assign(NOVO(), d); salvar(); toast('Backup restaurado'); ir('#'); return;
    }
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false });
    let tot = { nt: 0, np: 0 }, achou = false;
    for (const nome of wb.SheetNames) {
      const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
      if (!linhas.length || mapearCols(linhas[0]).talhao == null) continue;
      achou = true; const r = importarLinhas(linhas); tot.nt += r.nt; tot.np += r.np;
    }
    if (!achou) throw new Error('Nenhuma aba com a coluna "talhao". Use o modelo.');
    toast(`Importado: ${tot.nt} talhões novos, ${tot.np} parcelas novas`); ir('#');
  } catch (err) { toast('Erro: ' + err.message); }
};
function baixarModelo() {
  const ws = XLSX.utils.aoa_to_sheet(EXEMPLO());
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'cadastro');
  baixar(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'modelo_cadastro_inventario.xlsx');
}
function EXEMPLO() {
  const cab = ['cd_lc1', 'dc_lc1', 'cd_lc2', 'talhao', 'area', 'plantio', 'mat_gen', 'ciclo', 'rotacao', 'espacamento', 'parcela', 'tipo', 'forma', 'raio', 'largura', 'comprimento', 'latitude', 'longitude'];
  const L0 = [-20.4512, -52.0231], rows = [cab];
  [['012', 18.4, 'CLONE-A', '2023-03-15'], ['013', 22.7, 'CLONE-B', '2022-11-02']].forEach(([tl, a, mg, pl], ti) => {
    for (let i = 1; i <= 4; i++) rows.push(['1001', 'Faz. Exemplo', 'P01', tl, a, pl, mg, 1, 1, '3,0x2,5', i, 'IPC', 'C', 12.62, null, null, +(L0[0] - ti * 0.012 - Math.floor((i - 1) / 2) * 0.0035).toFixed(6), +(L0[1] + ((i - 1) % 2) * 0.0042).toFixed(6)]);
  });
  return rows;
}

// ---------- exportação ----------
function baixar(dados, nome, tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const blob = dados instanceof Blob ? dados : new Blob([dados], { type: tipo });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
  ultimoArquivo = new File([blob], nome, { type: blob.type });
}
let ultimoArquivo = null;
function montarPlanilha() {
  const P = [], C = [], R = [];
  for (const p of S.parcelas) {
    const t = talhao(p.talhaoId) || {}, e = estat(p);
    const base = { cd_coletor: S.params.coletor, cd_lc1: t.cd_lc1, dc_lc1: t.dc_lc1, cd_lc2: t.cd_lc2, cd_talhao: t.talhao, nm_ciclo: t.ciclo, nm_rotacao: t.rotacao, dc_mat_gen: t.matgen, nm_parcela: p.nm };
    P.push(Object.assign({}, base, { dc_tipo_parcela: p.tipo, dc_forma_parcela: p.forma === 'R' ? 'R' : 'C', nm_raio_parcela: p.raio, nm_larg_parcela: p.larg, nm_comp_parcela: p.comp, nm_area_parcela: +areaParcela(p).toFixed(2), cd_equipe: p.equipe, dt_inicial: p.dtIni, dt_final: p.dtFim, status: p.status === 'F' ? 'Concluída' : p.status === 'A' ? 'Em coleta' : 'Pendente', nm_latitude_plan: p.latAlvo, nm_longitude_plan: p.lonAlvo, nm_latitude: p.lat, nm_longitude: p.lon, nm_altitude: p.alt, nm_precisao_m: p.prec, tx_observacao: p.obs }));
    for (const c of covasDe(p.id)) C.push(Object.assign({}, base, { nm_fila: c.fila, nm_cova: c.cova, nm_fuste: c.fuste, nm_cap: c.cap, nm_dap: c.dap, nm_altura: c.altura, cd_01: c.cod1, cd_02: c.cod2, cd_03: c.cod3, nm_nota: c.nota, dt_registro: c.ts }));
    if (e.reg) R.push(Object.assign({}, base, { covas: e.covas, fustes_vivos: e.fustes, falhas_pct: e.pf && +e.pf.toFixed(1), dap_medio: e.dap && +e.dap.toFixed(2), dg: e.dg && +e.dg.toFixed(2), altura_media: e.h && +e.h.toFixed(2), n_alturas: e.nh, area_basal_m2ha: e.gha && +e.gha.toFixed(3), fustes_ha: e.nha && Math.round(e.nha) }));
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(P), 'PARCELAS');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(C.length ? C : [{ aviso: 'sem covas' }]), 'COVAS');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(R.length ? R : [{ aviso: 'sem dados' }]), 'RESUMO');
  return { wb, nc: C.length };
}
function exportarXlsx() {
  const { wb, nc } = montarPlanilha();
  baixar(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), `inventario_coletor${S.params.coletor}_${hoje()}.xlsx`);
  toast(`Planilha exportada (${nc} covas)`);
}
function exportarCsv() {
  const { wb } = montarPlanilha();
  baixar(XLSX.utils.sheet_to_csv(wb.Sheets.COVAS, { FS: ';' }), `covas_coletor${S.params.coletor}_${hoje()}.csv`, 'text/csv');
}
async function compartilhar() {
  if (!ultimoArquivo) { exportarXlsx(); }
  try {
    if (navigator.canShare && navigator.canShare({ files: [ultimoArquivo] })) await navigator.share({ files: [ultimoArquivo], title: ultimoArquivo.name });
    else toast('Compartilhamento indisponível; use o arquivo baixado.');
  } catch (e) {}
}

// ---------- menu / parâmetros ----------
function vMenu() {
  const P = S.params;
  topo('Menu e parâmetros', 'Configuração do coletor', true);
  app.innerHTML = `<div class="card"><h2>Dados</h2><div class="grid2">
      <button class="btn pri" id="imp">Importar cadastro</button><button class="btn" id="mod">Modelo .xlsx</button>
      <button class="btn g" id="xl">Exportar Excel</button><button class="btn" id="csv">Exportar CSV covas</button>
      <button class="btn" id="sh">Compartilhar arquivo</button><button class="btn" id="bk">Backup (.json)</button>
      <button class="btn" id="rs">Restaurar backup</button><button class="btn dan" id="lp">Limpar dados…</button></div></div>
    <div class="card"><h2>Coleta</h2><div class="grid2">
      <label class="f">Nº do coletor<input id="coletor" value="${esc(P.coletor)}"></label>
      <label class="f">Medida no campo<select id="capdap"><option value="C" ${P.capdap === 'C' ? 'selected' : ''}>CAP (cm)</option><option value="D" ${P.capdap === 'D' ? 'selected' : ''}>DAP (cm)</option></select></label>
      <label class="f">DAP mínimo (cm)<input id="dapMin" inputmode="decimal" value="${esc(P.dapMin)}"></label>
      <label class="f">Alturas por parcela<input id="alturasMedir" inputmode="numeric" value="${esc(P.alturasMedir)}"></label>
      <label class="f">Dominantes por parcela<input id="dominantes" inputmode="numeric" value="${esc(P.dominantes)}"></label>
      <label class="f">Equipes (vírgula)<input id="equipes" value="${esc(P.equipes.join(', '))}"></label></div></div>
    <div class="card"><h2>Códigos de ocorrência</h2><p class="mut" style="margin-top:0">Um por linha: <b>código;descrição;S/N</b> (S = exige DAP)</p>
      <label class="f"><textarea id="codigos" rows="8">${esc(P.codigos.map(c => `${c.cd};${c.dc};${c.exigeDap ? 'S' : 'N'}`).join('\n'))}</textarea></label></div>
    <p class="mut">Os dados ficam só neste aparelho. Exporte e faça backup ao fim de cada dia de campo.</p>
    <p class="mut" id="arm"></p>`;
  app.onchange = e => {
    const id = e.target.id, v = e.target.value;
    if (id === 'coletor' || id === 'capdap') P[id] = v;
    else if (['dapMin', 'alturasMedir', 'dominantes'].includes(id)) P[id] = num(v) ?? P[id];
    else if (id === 'equipes') { P.equipes = v.split(',').map(s => s.trim()).filter(Boolean); if (!P.equipes.length) P.equipes = ['E01']; }
    else if (id === 'codigos') {
      const cs = v.split('\n').map(l => l.split(';').map(s => s.trim())).filter(x => x[0]).map(([cd, dc, ex]) => ({ cd: cd.toUpperCase().slice(0, 3), dc: dc || cd, exigeDap: !/^n/i.test(ex || 'S') }));
      if (cs.length) P.codigos = cs;
    } else return;
    salvar(); toast('Parâmetros salvos');
  };
  $('#imp').onclick = () => escolherArquivo('cadastro');
  $('#mod').onclick = baixarModelo;
  $('#xl').onclick = exportarXlsx; $('#csv').onclick = exportarCsv; $('#sh').onclick = compartilhar;
  $('#bk').onclick = () => baixar(JSON.stringify(S), `backup_inventario_${hoje()}.json`, 'application/json');
  $('#rs').onclick = () => escolherArquivo('backup');
  $('#lp').onclick = async () => {
    const d = $('#dlg');
    d.innerHTML = `<h2 style="margin-top:0">Limpar dados</h2><p class="mut">Exporte antes. Esta ação não pode ser desfeita.</p>
      <div style="display:grid;gap:8px"><button class="btn" data-l="fin">Apagar parcelas concluídas</button><button class="btn dan" data-l="tudo">Apagar tudo (cadastro e coletas)</button><button class="btn" data-l="">Cancelar</button></div>`;
    d.onclick = async e => {
      const b = e.target.closest('[data-l]'); if (!b) return; d.close();
      if (b.dataset.l === 'fin') { S.parcelas.filter(p => p.status === 'F').forEach(p => delete S.covas[p.id]); S.parcelas = S.parcelas.filter(p => p.status !== 'F'); salvar(); toast('Parcelas concluídas apagadas'); }
      if (b.dataset.l === 'tudo' && await confirmar('Apagar TODOS os dados deste aparelho?', 'Apagar tudo', true)) { const pr = S.params; S = NOVO(); S.params = pr; salvar(); toast('Dados apagados'); ir('#'); }
    };
    d.showModal();
  };
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { const el = $('#arm'); if (el) el.textContent = `Armazenamento usado: ${fmt(e.usage / 1048576, 1)} MB · ${S.parcelas.length} parcelas · ${Object.values(S.covas).reduce((s, l) => s + l.length, 0)} covas`; });
}

// ---------- início ----------
try { if (localStorage.getItem('sol')) document.body.classList.add('sol'); } catch (e) {}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && rota.aba === 'covas' && navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(w => wake = w).catch(() => {}); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
carregar().then(render);
}
