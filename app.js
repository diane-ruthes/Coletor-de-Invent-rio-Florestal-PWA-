/* Coletor de Inventário Florestal — app offline (PWA)
   Fazenda → Talhão → Parcela → Covas (fila, cova, fuste, CAP/DAP, altura, códigos)
   Cadastro, equipes e códigos vêm dos arquivos cadastro.txt, equipes.txt e codigos.txt do repositório. */
'use strict';
{
// ---------- utilidades ----------
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const fmt = (v, d = 1) => v == null || !isFinite(v) ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const p2 = n => String(n).padStart(2, '0');
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const agora = () => { const d = new Date(); return `${hoje()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = s => semAcento(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const ICON = {
  dados: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
  nav: '<svg viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z"/></svg>',
  covas: '<svg viewBox="0 0 24 24"><path d="M12 3l5 8h-3l4 6H6l4-6H7z"/><path d="M12 17v4"/></svg>',
  resumo: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>'
};

// ---------- listas padrão (substituídas pelos arquivos do repositório) ----------
const CODIGOS_PADRAO = [
  ['A', 'Árvore suprimida (HT<1,50 m) – apenas IFQ12', 1], ['B', 'Bifurcada > 1,3 m', 1], ['C', 'Cancro', 1], ['D', 'Dominante', 1],
  ['E', 'Remanescente', 1], ['F', 'Falha', 0], ['G', 'Galha', 1], ['H', 'Caída', 0], ['I', 'Inclinada', 1], ['K', 'Ponteiro perfilhado', 1],
  ['L', 'Bifurcada < 1,3 m', 1], ['M', 'Morta ou seca', 1], ['N', 'Normal', 1], ['O', 'Quebra de ponteiro (Lw11)', 1], ['P', 'Pau preto', 1],
  ['Q', 'Quebrada', 1], ['R', 'Formiga', 1], ['S', 'Toco', 0], ['T', 'Torta', 1], ['U', 'CAP deformado', 1], ['V', 'Ponteiro seco', 1],
  ['Y', 'Anomalia', 1], ['W', 'TO-', 1]
].map(([cd, dc, ex]) => ({ cd, dc, exigeDap: !!ex }));
const TIPOS = ['IPC', 'IFC', 'IFQ6', 'IFQ12', 'Auditoria'];
// dominante só pode ser árvore normal (sem nenhum outro código além de N)
const ehNormal = c => [c.cod1, c.cod2, c.cod3].filter(Boolean).every(x => x === 'N');

// ---------- estado e armazenamento (IndexedDB, reserva em localStorage) ----------
const NOVO = () => ({
  v: 3,
  params: { coletor: '01', capdap: 'C', dapMin: 4, alturasMedir: 10, dominantes: 4, equipe: '', areaPadrao: 400, inventario: 'IPC', tipo: 'IPC', decLar: null, mapa: 'sat' },
  parcelas: [], covas: {}, cub: [], cubDel: [], jor: {}
});
let S = NOVO();
let CAD = null;
let PROG = null;             // programação publicada pela administração (programacao.json)              // { hash, data, projetos:{id:{nome,local}}, talhoes:[...] }
let LS = { codigos: CODIGOS_PADRAO, equipes: [], eqLista: [], hCod: '', hEq: '', dCod: '', dEq: '' };
let EQ = EQP.montar([]);
// equipe com código e líder; nomes antigos (ex.: VALDEMAR) passam a ser o código da equipe (INVACL01)
function aplicarEquipes() {
  EQ = EQP.montar(LS.eqLista || []);
  if (EQ.codigos.length) LS.equipes = EQ.codigos;
  const e = S && S.params && S.params.equipe; if (e && EQ.canon(e) !== e) { S.params.equipe = EQ.canon(e); salvar(); toast('Equipe agora é ' + EQ.rotulo(S.params.equipe)); }
}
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
const dbGet = k => new Promise(res => { if (!db) { try { return res(JSON.parse(localStorage.getItem('inv_' + k) || 'null')); } catch (e) { return res(null); } } try { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch (e) { res(null); } });
const dbPut = (k, v) => { if (db) { try { db.transaction('kv', 'readwrite').objectStore('kv').put(JSON.parse(JSON.stringify(v)), k); } catch (e) {} } else { try { localStorage.setItem('inv_' + k, JSON.stringify(v)); } catch (e) { toast('Sem espaço para salvar! Exporte um backup.'); } } };

async function carregar() {
  db = await abrirDB();
  const dado = await dbGet('estado');
  if (dado) {
    S = Object.assign(NOVO(), dado); S.params = Object.assign(NOVO().params, dado.params || {});
    if (!dado.v || dado.v < 3) migrarV3(dado);
    S.parcelas.forEach(p => { if (!TIPOS.includes(p.tipo)) p.tipo = 'IPC'; });
    if (!TIPOS.includes(S.params.tipo)) S.params.tipo = 'IPC';
    S.parcelas.forEach(p => { if (p.enviado && !p.envSig) p.envSig = assinatura(p); });
  }
  CAD = await dbGet('cadastro');
  PROG = await dbGet('prog');
  const l = await dbGet('listas'); if (l) LS = Object.assign(LS, l);
  if (!(LS.eqLista || []).length && LS.equipes.length) LS.eqLista = LS.equipes.map(c => ({ c, l: '', a: [] }));
  if (!LS.codigos || !LS.codigos.length) LS.codigos = CODIGOS_PADRAO;
  EQ = EQP.montar(LS.eqLista || []);
  await carregarCub();
  JORCFG = await dbGet('jorcfg'); if (!S.jor) S.jor = {};
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
}
function migrarV3(dado) {
  const ts = dado.talhoes || [];
  S.parcelas.forEach(p => {
    if (p.chave) return;
    const t = ts.find(x => x.id === p.talhaoId) || {};
    p.projId = String(t.cd_lc1 || '?'); p.chave = String(t.talhao || '?');
    p.tal = { projNome: t.dc_lc1 || '', talhao: t.talhao || '', ciclo: t.ciclo, rot: t.rotacao, matgen: t.matgen, plantio: t.plantio, area: t.area, espac: t.espac };
    p.areaM2 = p.forma === 'R' ? null : Math.round(Math.PI * (num(p.raio) || 11.28) ** 2);
    if (p.dtIni && p.dtIni.length === 10) p.dtIni += ' 00:00';
  });
  delete S.talhoes; S.params.dominantes = 4; S.params.alturasMedir = 10; S.v = 3; salvar();
}
let tSalvar = null;
function salvar() { clearTimeout(tSalvar); tSalvar = setTimeout(() => { dbPut('estado', S); pintarNuvem(); }, 250); agendarNuvem(); }
window.addEventListener('pagehide', () => { clearTimeout(tSalvar); dbPut('estado', S); });

const parcela = id => S.parcelas.find(p => p.id === id);
const covasDe = pid => (S.covas[pid] = S.covas[pid] || []);
const codigo = cd => LS.codigos.find(c => c.cd === cd);
const areaParcela = p => p.forma === 'R' ? (num(p.larg) || 0) * (num(p.comp) || 0) : (num(p.areaM2) ?? S.params.areaPadrao);
const talhaoCad = chave => CAD && CAD.talhoes.find(t => t.chave === chave);
const nomeProj = id => (CAD && CAD.projetos[id] && CAD.projetos[id].nome) || (S.parcelas.find(p => p.projId === id) || { tal: {} }).tal.projNome || id;

// ---------- arquivos do repositório (cadastro, equipes, códigos) ----------
function hashTxt(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + '_' + t.length; }
function parseCadastro(linhas) {
  const cab = linhas[0].map(norm), col = n => cab.indexOf(n);
  const ix = { proj: col('idprojeto'), chave: col('chave'), nome: col('projeto'), local: col('localidade'), tal: col('talhao'), ciclo: col('ciclo'), rot: col('rotacao'), tipo: col('tipo'), uso: col('descricaodeusodosolo'), espac: col('espacamento'), matgen: col('matgenetico'), especie: col('especie'), plantio: col('dataplantio'), regime: col('regime'), area: col('areaha') };
  if (ix.chave < 0 || ix.proj < 0) throw new Error('Cadastro sem as colunas "Id Projeto" e "Chave"');
  const projetos = {}, talhoes = [];
  for (const l of linhas.slice(1)) {
    const g = k => ix[k] < 0 ? '' : String(l[ix[k]] ?? '').trim();
    if (!g('chave')) continue;
    if (ix.tipo >= 0 && g('tipo') && norm(g('tipo')) !== 'plantio') continue; // só áreas de plantio
    const pid = g('proj');
    projetos[pid] = projetos[pid] || { nome: g('nome'), local: g('local').split('\\').pop().trim() };
    const pl = g('plantio').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    talhoes.push({ chave: g('chave'), projId: pid, talhao: g('tal'), ciclo: num(g('ciclo')), rot: num(g('rot')), uso: g('uso'), espac: g('espac'), matgen: g('matgen'), especie: g('especie'), plantio: pl ? `${pl[3]}-${p2(pl[2])}-${p2(pl[1])}` : '', regime: g('regime'), area: num(g('area')) });
  }
  talhoes.sort((a, b) => a.projId.localeCompare(b.projId) || a.talhao.localeCompare(b.talhao));
  return { projetos, talhoes };
}
const tsvLinhas = txt => txt.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim()).map(l => l.split('\t'));
function parseCodigos(txt) {
  return txt.replace(/^﻿/, '').split(/\r?\n/).map(l => l.split(';').map(s => s.trim())).filter(x => x[0] && norm(x[0]) !== 'cdcodigo')
    .map(([cd, dc, ex]) => ({ cd: cd.toUpperCase().slice(0, 3), dc: dc || cd, exigeDap: !/^n/i.test(ex || 'S') }));
}
function parseEquipes(txt) {
  return [...new Set(txt.replace(/^﻿/, '').split(/\r?\n/).map(s => s.split(/[;\t]/)[0].trim().replace(/\s+/g, ' ').toUpperCase()).filter(s => s && norm(s) !== 'cdequipe'))];
}
async function buscarTxt(nome) {
  const r = await fetch(nome + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error(nome + ': HTTP ' + r.status);
  return await r.text();
}
let sincronizando = false, repetirSync = false;
async function sincronizar(avisar) {
  if (!location.protocol.startsWith('http')) return;
  if (sincronizando) { repetirSync = true; return; }   // pedido durante outra leitura (ex.: login concluído): roda de novo no fim
  sincronizando = true; const msgs = [];
  try {
    try {
      // cadastro: vem do banco de dados (coleção cadastro); o cadastro.txt antigo fica só como reserva
      let ok = false;
      if (FB && FB.uid) {
        const m = await FB.db.collection('cadastro').doc('meta').get();
        if (m.exists) {
          ok = true; const meta = m.data();
          if (!CAD || CAD.hash !== meta.versao) {
            const ps = await Promise.all(Array.from({ length: meta.partes || 0 }, (_, i) => FB.db.collection('cadastro').doc('parte_' + i).get()));
            const t = ps.map(d => d.exists ? d.data().txt : '').join('');
            if (hashTxt(t) === meta.versao) { CAD = Object.assign({ hash: meta.versao, data: meta.atualizado || agora() }, parseCadastro(tsvLinhas(t))); dbPut('cadastro', CAD); msgs.push(`cadastro (${CAD.talhoes.length} talhões)`); }
          }
        }
      }
      if (!ok) {
        const t = await buscarTxt('cadastro.txt'), h = hashTxt(t);
        if (!CAD || CAD.hash !== h) { CAD = Object.assign({ hash: h, data: agora() }, parseCadastro(tsvLinhas(t))); dbPut('cadastro', CAD); msgs.push(`cadastro (${CAD.talhoes.length} talhões)`); }
      }
    } catch (e) { if (avisar) msgs.push('cadastro indisponível'); }
    try {
      // lista do painel (banco); sem ela, o arquivo equipes.txt
      let lst = null;
      if (FB && FB.uid) { try { const d = await FB.db.collection('config').doc('equipes').get(); if (d.exists && (d.data().lista || []).length) lst = d.data().lista; } catch (e) {} }
      if (!lst) lst = EQP.parse(await buscarTxt('equipes.txt'));
      const h = hashTxt(JSON.stringify(lst));
      if (lst.length && LS.hEq !== h) { LS.eqLista = lst; LS.equipes = lst.map(x => x.c); LS.hEq = h; LS.dEq = agora(); msgs.push(`equipes (${lst.length})`); }
      aplicarEquipes();
    } catch (e) {}
    try {
      const t = await buscarTxt('codigos.txt'), h = hashTxt(t);
      if (LS.hCod !== h) { const cs = parseCodigos(t); if (cs.length) { LS.codigos = cs; LS.hCod = h; LS.dCod = agora(); msgs.push(`códigos (${cs.length})`); } }
    } catch (e) {}
    dbPut('listas', LS);
    try {
      const nv = FB ? await lerNuvem().catch(e => { console.warn(e); return null; }) : null;
      if (nv) { if (!PROG || PROG.hash !== nv.hash) { const novo = !PROG || PROG.itens.length !== nv.itens.length; PROG = nv; RHASH = null; dbPut('prog', PROG); if (novo) msgs.push(`programação (${PROG.itens.length} parcelas)`); } throw 'ok'; }
      const t = await buscarTxt('programacao.json'), h = hashTxt(t);
      if (!PROG || PROG.hash !== h) { const d = JSON.parse(t); PROG = { hash: h, atualizado: d.atualizado || '', itens: d.itens || [], recebidas: d.recebidas || [], email: d.email || '', lotes: d.lotes || [], dist: d.dist || null }; dbPut('prog', PROG); msgs.push(`programação (${PROG.itens.length} parcelas)`); }
    } catch (e) {}
    try { const m = FB ? await lerCub() : ''; if (m) msgs.push(m); } catch (e) {}
    try { if (FB) await lerJorCfg(); } catch (e) {}
  } finally { sincronizando = false; if (repetirSync) { repetirSync = false; setTimeout(() => sincronizar(false), 50); } }
  if (msgs.length) { toast('Atualizado: ' + msgs.join(', ')); if (!rota.p && !rota.ca) render(); }
  else if (avisar) toast(navigator.onLine ? 'Cadastro já está atualizado' : 'Sem internet: usando o cadastro salvo');
}
window.addEventListener('online', () => sincronizar(false));
// ao voltar para o app, busca programação e distribuição do dia atualizadas
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(false); });

// ---------- Firebase: envio automático das coletas e programação central ----------
// Ativa quando firebase-config.js tiver a configuração do projeto. Sem ela, o app funciona como antes (Excel e programacao.json).
let FB = null;
async function iniciarFirebase() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !window.firebase) return;
  try {
    firebase.initializeApp(cfg);
    const db = firebase.firestore();
    try { await db.enablePersistence({ synchronizeTabs: true }); } catch (e) {}   // fila offline guardada no celular
    const auth = firebase.auth();
    FB = { db, auth, uid: null };
    const entrar = () => { if (!auth.currentUser && navigator.onLine) auth.signInAnonymously().catch(() => {}); };
    auth.onAuthStateChanged(u => { FB.uid = u ? u.uid : null; if (u) { agendarNuvem(500); sincronizar(false); } else entrar(); pintarNuvem(); });
    window.addEventListener('online', () => { entrar(); agendarNuvem(1000); });
    entrar();
  } catch (e) { console.warn('Firebase', e); FB = null; }
}
const limpo = o => JSON.parse(JSON.stringify(o, (k, v) => v === undefined ? null : v));
const chaveDoc = p => `${p.chave}_${p.nm}_${p.tipo}_${FB.uid}`.replace(/[\/\s]/g, '-');
function docColeta(p) {
  const t = talhaoCad(p.chave) || {}, l = covasDe(p.id);
  return limpo({ uid: FB.uid, coletor: S.params.coletor, equipe: p.equipe || '', projId: p.projId, projNome: (p.tal && p.tal.projNome) || nomeProj(p.projId), chave: p.chave, talhao: (p.tal && p.tal.talhao) || '',
    nm: +p.nm, tipo: p.tipo, forma: p.forma === 'R' ? 'R' : 'C', areaM2: areaParcela(p), larg: num(p.larg), comp: num(p.comp), decLar: num(p.decLar), dtIni: p.dtIni || null, dtFim: p.dtFim || null, status: p.status,
    lat: p.lat ?? null, lon: p.lon ?? null, alt: p.alt ?? null, prec: p.prec ?? null, matgen: t.matgen || (p.tal && p.tal.matgen) || null, mesProg: p.prog ? p.prog.m : null, tipoOrig: p.prog && p.prog.orig ? p.prog.orig : null, capdap: S.params.capdap,
    covas: l.map(c => ({ f: c.fila, c: c.cova, u: c.fuste, cap: c.cap ?? null, dap: c.dap ?? null, h: c.altura ?? null, c1: c.cod1 || null, c2: c.cod2 || null, c3: c.cod3 || null, nota: c.nota || null })) });
}
function docStatus(p) {
  const l = covasDe(p.id), a = contAlturas(l);
  return limpo({ uid: FB.uid, c: p.chave, n: +p.nm, t: p.tipo, o: p.prog && p.prog.orig ? p.prog.orig : null, p: p.projId, f: (p.tal && p.tal.projNome) || nomeProj(p.projId), e: p.equipe || '', st: p.status,
    m: p.prog ? p.prog.m : null, d: (p.dtFim || p.dtIni || '').slice(0, 10), di: p.dtIni || null, df: p.dtFim || null,
    q: l.length, h: l.filter(c => c.altura > 0).length, cv: new Set(l.map(c => c.fila + '/' + c.cova)).size, fa: l.filter(c => codsDe(c).includes('F')).length, hn: a.norm, hd: a.domH, a: 'app', r: hoje() });
}
const pendNuvem = () => S.parcelas.filter(p => covasDe(p.id).length && p.nuvemSig !== assinatura(p));
let tNuvem = null, enviandoNuvem = false;
// envio ao banco: cada documento tem no máximo UMA gravação a caminho. Antes, cada salvamento reenviava a parcela
// inteira enquanto a anterior não tinha sido confirmada, e sem sinal a fila do celular crescia com dezenas de cópias.
// Sem internet nada é enfileirado: os dados ficam no celular e sobem de uma vez quando o sinal volta.
const VOO = new Set();
function subir(chave, gravar, ok) {
  if (VOO.has(chave)) return;
  VOO.add(chave);
  gravar().then(() => { VOO.delete(chave); ok(); agendarNuvem(1500); pintarNuvem(); })
    .catch(e => { VOO.delete(chave); console.warn('nuvem', chave, e); });
}
function agendarNuvem(ms = 8000) { if (!FB) return; clearTimeout(tNuvem); tNuvem = setTimeout(enviarNuvem, ms); }
async function enviarNuvem() {
  if (!FB || !FB.uid || enviandoNuvem || !navigator.onLine) return;
  enviarCub(); enviarJor();
  const lst = pendNuvem(); if (!lst.length) { pintarNuvem(); return; }
  enviandoNuvem = true; pintarNuvem();
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  for (const p of lst) {
    const sig = assinatura(p), id = chaveDoc(p);
    subir('col:' + id, () => { const b = FB.db.batch();
      b.set(FB.db.collection('coletas').doc(id), Object.assign(docColeta(p), { ts }));
      b.set(FB.db.collection('status').doc(id), Object.assign(docStatus(p), { ts }));
      return b.commit(); }, () => { if (assinatura(p) === sig) { p.nuvemSig = sig; dbPut('estado', S); } });
  }
  enviandoNuvem = false; pintarNuvem();
}
function pintarNuvem() {
  if (ENDERECO_ANTIGO && $('#cMigra')) { const c = $('#cMigra'), n = document.createElement('div'); n.innerHTML = cardMigra(); if (n.firstElementChild && c.outerHTML !== n.firstElementChild.outerHTML) c.replaceWith(n.firstElementChild); }
  const el = $('#nuvem'); if (!el) return;
  if (!FB) { el.hidden = true; return; }
  const n = pendNuvem().length + cubPend() + jorPend(); el.hidden = false;
  el.className = 'ib nuvem ' + (n ? 'pend' : 'ok');
  el.title = n ? `${n} registro(s) aguardando envio automático` : 'Tudo enviado para o banco de dados';
  el.querySelector('i').textContent = n || '';
}
// programação, e-mail e parcelas já medidas por outras equipes vindos do banco
async function lerNuvem() {
  if (!FB || !FB.uid) return null;
  const [pg, cfg] = await Promise.all([FB.db.collection('programacao').get(), FB.db.collection('config').doc('geral').get()]);
  if (pg.empty) return null;
  const itens = [], lotes = []; let atual = '';
  pg.forEach(d => { const x = d.data(); (x.itens || []).forEach(i => itens.push(i)); (x.lotes || []).forEach(l => lotes.push(l)); if ((x.atualizado || '') > atual) atual = x.atualizado; });
  // retornos: só o que mudou desde a última leitura
  const desde = (PROG && PROG.fbTs) || 0;
  let rec = (PROG && PROG.fb && PROG.recebidas) ? PROG.recebidas.slice() : [], maxTs = desde;
  const q = await FB.db.collection('status').where('ts', '>', firebase.firestore.Timestamp.fromMillis(desde)).orderBy('ts').get();
  const mapa = new Map(rec.map(r => [r.id, r]));
  q.forEach(d => { const x = d.data(); const t = x.ts ? x.ts.toMillis() : 0; if (t > maxTs) maxTs = t; if (x.st === 'F') mapa.set(d.id, { id: d.id, c: x.c, n: x.n, t: x.t, e: x.e, d: x.d }); else mapa.delete(d.id); });
  rec = [...mapa.values()];
  let dist = null; try { const dd = await FB.db.collection('config').doc('dist_' + hoje()).get(); if (dd.exists) dist = dd.data(); } catch (e) {}
  return { hash: 'fb_' + atual + '_' + maxTs + '_' + rec.length + '_' + (dist ? dist.atualizado || '' : ''), fb: true, fbTs: maxTs, atualizado: atual, itens, lotes, recebidas: rec, email: cfg.exists ? (cfg.data().email || '') : '', dist };
}

// ---------- toast / diálogos ----------
let toastFn = null, toastT = null;
function toast(msg, desfazer) {
  const t = $('#toast'); t.querySelector('span').textContent = msg;
  const b = t.querySelector('button'); b.hidden = !desfazer; toastFn = desfazer || null;
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), desfazer ? 6000 : 3200);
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
const optsEquipe = atual => {
  const l = LS.equipes.slice(); if (atual && !l.includes(atual)) l.unshift(atual);
  return `<option value="">— selecione —</option>` + l.map(x => `<option value="${esc(x)}" ${x === atual ? 'selected' : ''}>${esc(EQ.rotulo(x))}</option>`).join('');
};

// ---------- rotas ----------
let rota = {};
function ir(h) { if ((location.hash || '#') === h) render(); else location.hash = h; }
function lerRota() {
  const r = {};
  location.hash.slice(1).split('&').forEach(kv => { const [k, v] = kv.split('='); if (k) r[k] = decodeURIComponent(v || ''); });
  return r;
}
window.addEventListener('hashchange', render);
$('#voltar').onclick = () => history.back();
$('#btnSol').onclick = () => { document.body.classList.toggle('sol'); try { localStorage.setItem('sol', document.body.classList.contains('sol') ? '1' : ''); } catch (e) {} };
$('#btnMenu').onclick = () => ir('#menu');
$('#nuvem').onclick = () => { const n = pendNuvem().length + cubPend() + jorPend(); toast(!FB ? 'Banco de dados não configurado' : !FB.uid ? 'Aguardando internet para conectar ao banco de dados' : n ? `${n} registro(s) na fila: sobem sozinhos quando houver internet` : 'Tudo enviado para o banco de dados ✓'); agendarNuvem(100); };
function topo(t, sub, voltar) { $('#titulo').innerHTML = `${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}`; $('#voltar').hidden = !voltar; }

let mapa = null, watchId = null, wake = null;
function limparVista() {
  $('#titulo').onclick = null;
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
  if (rota.f) return vFazenda(rota.f);
  if (rota.hoje !== undefined) return vHoje();
  if (rota.pf) return vProgFazenda(rota.pf);
  if (rota.mes) return vProgMes(rota.mes);
  if (rota.livre !== undefined) return vInicio();
  if (rota.coleta !== undefined) return vColeta();
  if (rota.equipe !== undefined) return vEquipe();
  if (rota.enviar !== undefined) return vEnviar();
  if (rota.jornada !== undefined) return vJornada();
  if (rota.ca) return vCubArv(rota.ca);
  if (rota.ct) return vCubTal(rota.ct);
  if (rota.cub !== undefined) return vCub();
  vHome();
}

// ---------- menu inicial ----------
// ---------- mudança de endereço (GitHub → Firebase Hosting) ----------
const NOVO_END = 'https://inventario-florestal-f364b.web.app/';
const ENDERECO_ANTIGO = /github\.io$/i.test(location.hostname);
function situacaoMigra() {
  const emColeta = S.parcelas.filter(p => p.status === 'A' && covasDe(p.id).length), pend = (FB ? pendNuvem().length + cubPend() + jorPend() : 0);
  const jorAberta = Object.values(S.jor || {}).some(j => j.ev.length && estadoJor(j).k !== 'fim');
  return { emColeta, pend, jorAberta, ok: !emColeta.length && !pend && !jorAberta && navigator.onLine };
}
function cardMigra() {
  if (!ENDERECO_ANTIGO) return '';
  const m = situacaoMigra(), falta = [];
  if (m.emColeta.length) falta.push(`Finalize ${m.emColeta.length === 1 ? 'a parcela' : 'as parcelas'} em coleta: ${m.emColeta.map(p => esc(p.chave) + ' P' + p.nm).join(', ')}.`);
  if (m.jorAberta) falta.push('Encerre a jornada do dia.');
  if (m.pend) falta.push(`Espere enviar ${m.pend} item(ns) ao banco (nuvem verde no topo). Deixe o app aberto com internet.`);
  if (!navigator.onLine) falta.push('Conecte o celular à internet.');
  return `<div class="card" id="cMigra" style="border:2px solid #b45309;background:#fff7ed">
    <h2 style="margin-top:0;color:#9a4d00">O app mudou de endereço</h2>
    <p style="margin:0 0 8px">A partir de agora use o endereço novo. Os dados deste celular que já estão no banco continuam lá; a programação e o cadastro vêm sozinhos.</p>
    ${m.ok ? '<p style="margin:0 0 8px;color:#1f7a3f"><b>Tudo enviado. Pode trocar.</b></p>' : `<p style="margin:0 0 6px"><b>Antes de trocar:</b></p><ul style="margin:0 0 8px;padding-left:20px">${falta.map(f => `<li>${f}</li>`).join('')}</ul>`}
    <a class="btn pri w" id="migBtn" href="${NOVO_END}" style="display:flex;align-items:center;justify-content:center;min-height:54px;text-decoration:none;${m.ok ? '' : 'opacity:.45;pointer-events:none'}">Abrir o novo endereço</a>
    <p class="mut" style="margin:8px 0 0;font-size:13px">No endereço novo: escolha a equipe, toque no menu do navegador e em "Adicionar à tela inicial". Depois pode apagar o ícone antigo.</p></div>`;
}
function vHome() {
  topo('Inventário florestal', `Coletor ${S.params.coletor}${S.params.equipe ? ' · Equipe ' + EQ.rotulo(S.params.equipe) : ''}`);
  const comDados = S.parcelas.filter(p => covasDe(p.id).length);
  const naoEnv = aEnviar();
  const abertas = S.parcelas.filter(p => p.status !== 'F');
  app.innerHTML = `<div style="display:grid;gap:14px;margin-top:8px">
    ${cardMigra()}
    ${cardJorHome()}
    <button class="home pri" id="hColeta"><svg viewBox="0 0 24 24"><path d="M12 3l5 8h-3l4 6H6l4-6H7z"/><path d="M12 17v4"/></svg><span><b>Iniciar coleta</b><small>${S.params.equipe ? 'Última equipe: ' + esc(S.params.equipe) : 'Escolher equipe, fazenda e talhão'}</small></span></button>
    <button class="home" id="hCub">${ICUB}<span><b>Cubagem</b><small>${CUBP ? `${new Set(CUBP.itens.map(i => i.c)).size} talhões programados` : 'Cubagem rigorosa por seções'}${(S.cub || []).filter(a => a.st !== 'F' && a.cap).length ? ` · ${(S.cub || []).filter(a => a.st !== 'F' && a.cap).length} em andamento` : ''}</small></span></button>
    <button class="home" id="hEnviar"><svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-3-6z"/><path d="M11 14l9-10"/></svg><span><b>Enviar dados</b><small>${FB ? (pendNuvem().length ? `Envio automático: ${pendNuvem().length} parcela(s) aguardando internet` : comDados.length ? 'Envio automático ✓ tudo no banco de dados' : 'Envio automático ligado') + ' · Excel por e-mail como cópia' : naoEnv.length ? `${naoEnv.length} parcela(s) para enviar` : comDados.length ? 'Tudo enviado ✓' : 'Nenhuma coleta ainda'}</small></span>${!FB && naoEnv.length ? `<i class="badge">${naoEnv.length}</i>` : ''}</button>
    ${abertas.length ? `<div class="card" style="margin:0"><h2>Parcelas em andamento</h2><ul class="list">${abertas.slice(0, 8).map(p => `<li class="it" data-p="${esc(p.id)}"><div class="t"><b>${esc(p.tal.talhao || p.chave)} · Parcela ${esc(p.nm)}</b><span class="mut">${esc(nomeProj(p.projId))} · ${covasDe(p.id).length} fustes</span></div><span class="pill A">Continuar</span></li>`).join('')}</ul></div>` : ''}
    <button class="btn w" id="hCfg">Configurações</button><p class="mut" style="text-align:center;margin:0">Versão 40</p></div>`;
  $('#hColeta').onclick = () => ir('#equipe');
  $('#hEnviar').onclick = () => ir('#enviar');
  $('#hCub').onclick = () => ir('#cub');
  $('#hCfg').onclick = () => ir('#menu');
  const hj = $('#hJor'); if (hj) hj.onclick = () => ir('#jornada');
  app.onclick = e => { const li = e.target.closest('[data-p]'); if (li) ir('#p=' + li.dataset.p + '&aba=covas'); };
}
function vEquipe() {
  topo('Qual é a equipe?', 'Iniciar coleta', true);
  const lista = LS.equipes.length ? LS.equipes : [];
  app.innerHTML = `<label class="f" style="margin-bottom:12px">Buscar<input id="busca" type="search" placeholder="Código ou líder (ex.: INVACL01, Valdemar)" autocomplete="off"></label>
    <div class="card" style="padding:0"><ul class="list" id="le"></ul></div>
    ${lista.length ? '' : '<p class="mut">Lista de equipes ainda não baixada. Abra com internet ou digite abaixo.</p>'}
    <label class="f">Outro nome<input id="outro" autocomplete="off" style="text-transform:uppercase"></label>
    <button class="btn g w" id="ok" style="margin-top:10px">Usar este nome</button>`;
  const desenhar = q => {
    const nq = norm(q);
    $('#le').innerHTML = lista.filter(x => !nq || norm(x + ' ' + EQ.lider(x)).includes(nq)).map(x => `<li class="it" data-e="${esc(x)}"><div class="t"><b>${esc(x)}</b>${EQ.lider(x) ? `<small>Líder: ${esc(EQ.lider(x))}</small>` : ''}</div>${x === S.params.equipe ? '<span class="pill F">Última</span>' : ''}</li>`).join('') || '<li class="it mut">Nenhuma equipe encontrada.</li>';
  };
  desenhar('');
  const escolher = eq => { eq = EQ.canon(eq); S.params.equipe = eq; salvar(); toast('Equipe: ' + EQ.rotulo(eq)); location.replace(rota.next ? '#' + rota.next : '#coleta'); };
  $('#busca').oninput = e => desenhar(e.target.value);
  app.onclick = e => { const li = e.target.closest('[data-e]'); if (li) escolher(li.dataset.e); };
  $('#ok').onclick = () => { const v = $('#outro').value.trim().toUpperCase(); if (v) escolher(v); else toast('Digite o nome'); };
}
// ---------- controle de envio: cada parcela guarda a "assinatura" do que foi enviado ----------
const assinatura = p => hashTxt(JSON.stringify([p.nm, p.tipo, p.equipe, p.areaM2, p.larg, p.comp, p.decLar, p.lat, p.lon, p.dtIni, p.dtFim, p.status, covasDe(p.id).map(c => [c.fila, c.cova, c.fuste, c.cap, c.dap, c.altura, c.cod1, c.cod2, c.cod3, c.nota])]));
// novo = nunca enviada · alterado = mudou depois do último envio · enviado = nada novo
const estadoEnvio = p => !p.envSig ? 'novo' : p.envSig !== assinatura(p) ? 'alterado' : 'enviado';
const emailDestino = () => (S.params.email || (PROG && PROG.email) || '').trim();
const aEnviar = () => S.parcelas.filter(p => covasDe(p.id).length && estadoEnvio(p) !== 'enviado');
function vEnviar() {
  topo('Enviar dados', 'Somente o que ainda não foi enviado', true);
  S.envios = S.envios || [];
  const comDados = S.parcelas.filter(p => covasDe(p.id).length);
  if (!comDados.length) { app.innerHTML = '<div class="card empty"><h2>Nenhuma coleta para enviar</h2><p class="mut">As parcelas com covas lançadas aparecem aqui.</p></div>'; return; }
  const pend = new Set(aEnviar().map(p => p.id));
  const fazs = [...new Set(comDados.map(p => p.projId))];
  const sel = new Set(fazs.filter(id => comDados.some(p => p.projId === id && pend.has(p.id))));
  const rot = p => esc((p.tal.talhao || p.chave) + ' P' + p.nm);
  const desenhar = () => {
    const nSel = comDados.filter(p => sel.has(p.projId) && pend.has(p.id)).length;
    app.innerHTML = `<p class="mut" style="margin-top:0">Vão no envio só as parcelas <b>novas</b> ou <b>alteradas</b> desde o último envio. O que já foi enviado em dias anteriores não vai de novo.</p>
      ${fazs.map(id => {
        const ps = comDados.filter(p => p.projId === id), nv = ps.filter(p => estadoEnvio(p) === 'novo'), al = ps.filter(p => estadoEnvio(p) === 'alterado'), ok = ps.filter(p => estadoEnvio(p) === 'enviado');
        const ab = ps.filter(p => pend.has(p.id) && p.status !== 'F');
        const temPend = nv.length + al.length;
        return `<div class="card sel ${sel.has(id) ? 'on' : ''} ${temPend ? '' : 'ok'}" data-s="${temPend ? esc(id) : ''}"><div class="row" style="align-items:flex-start"><span class="ck">${sel.has(id) ? '✓' : ''}</span><div style="flex:1"><b>${esc(nomeProj(id))}</b>
          <div class="mut">${nv.length ? `<b style="color:var(--acc2)">${nv.length} nova(s)</b>: ${nv.map(rot).join(', ')}<br>` : ''}${al.length ? `<b style="color:var(--acc2)">${al.length} alterada(s) após envio</b>: ${al.map(rot).join(', ')}<br>` : ''}${ok.length ? `${ok.length} já enviada(s) · não vão de novo` : ''}</div>
          ${ab.length ? `<div class="alert">Ainda não finalizada(s): ${ab.map(rot).join(', ')}</div>` : ''}</div></div></div>`;
      }).join('')}
      ${nSel ? `<button class="btn pri w" id="email" style="min-height:64px;font-size:20px">Enviar ${nSel} parcela(s) por e-mail</button>
        <p class="mut" style="margin:6px 2px 0">Para: <b>${esc(emailDestino() || 'defina o e-mail em Configurações')}</b></p>
        <div class="grid2" style="margin-top:10px"><button class="btn" id="env">WhatsApp / outros</button><button class="btn" id="bx">Só baixar</button></div>` : '<div class="card" style="text-align:center"><b style="color:var(--ok)">✓ Tudo já foi enviado</b><p class="mut" style="margin:4px 0 0">Quando houver coleta nova ou alteração, ela aparece aqui.</p></div>'}
      ${S.envios.length ? `<div class="card" style="margin-top:14px;padding:0"><h2 style="padding:12px 14px 0">Envios anteriores</h2><ul class="list">${S.envios.slice().reverse().slice(0, 30).map(e => `<li class="it" style="cursor:default"><div class="t"><b>${esc(e.data.slice(8, 10) + '/' + e.data.slice(5, 7) + ' às ' + e.data.slice(11))}</b><span class="mut">${e.ps.length} parcela(s) · ${esc(e.fz.map(nomeProj).join(', '))}</span></div><button class="btn sm" data-re="${esc(e.id)}">Reenviar</button></li>`).join('')}</ul></div>` : ''}`;
  };
  desenhar();
  // monta um Excel por fazenda só com as parcelas pedidas
  const nomesUsados = new Set(S.envios.filter(e => e.data.slice(0, 10) === hoje()).flatMap(e => e.arq || []));
  const montar = ids => {
    const porFaz = {};
    ids.forEach(id => { const p = parcela(id); if (p && covasDe(p.id).length) (porFaz[p.projId] = porFaz[p.projId] || []).push(p.id); });
    return Object.entries(porFaz).map(([fz, pids]) => {
      const { aoa, ps } = linhasFazenda(fz, pids);
      let nome = nomeArquivo(fz, ps), k = 2;
      while (nomesUsados.has(nome)) nome = nomeArquivo(fz, ps).replace(/\.xlsx$/, `_${p2(k++)}.xlsx`);
      nomesUsados.add(nome);
      return { fz, ps, f: new File([planilha(aoa)], nome, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
    });
  };
  const registrar = (lst, reenvio) => {
    const t = agora();
    lst.forEach(x => x.ps.forEach(p => { p.enviado = t; p.envSig = assinatura(p); }));
    if (!reenvio) S.envios.push({ id: uid(), data: t, fz: lst.map(x => x.fz), ps: lst.flatMap(x => x.ps.map(p => p.id)), arq: lst.map(x => x.f.name) });
    if (S.envios.length > 60) S.envios = S.envios.slice(-60);
    salvar(); pend.clear(); aEnviar().forEach(p => pend.add(p.id));
  };
  // depois de baixar os arquivos, pergunta se o envio foi feito para só então marcar como enviado
  const confirmarEnvio = (lst, reenvio, comoEnviar) => {
    const d = $('#dlg');
    d.innerHTML = `<h2 style="margin-top:0">Arquivos salvos no celular</h2><p>${comoEnviar}</p>
      <ul style="padding-left:20px">${lst.map(x => `<li><b>${esc(x.f.name)}</b></li>`).join('')}</ul>
      <p class="mut">Eles ficam na pasta <b>Downloads</b> (Arquivos → Downloads).</p>
      <div style="display:grid;gap:8px"><button class="btn pri" data-r="1">Já enviei, marcar como enviado</button><button class="btn" data-r="0">Ainda não</button></div>`;
    d.onclick = e => { const r = e.target.closest('[data-r]'); if (!r) return; d.close(); if (r.dataset.r === '1') { registrar(lst, reenvio); toast(reenvio ? 'Reenvio registrado ✓' : 'Envio registrado ✓'); desenhar(); } };
    d.showModal();
  };
  const assunto = lst => `Inventário ${hoje().split('-').reverse().join('/')} – ${S.params.equipe || 'equipe'} – ${[...new Set(lst.map(x => nomeProj(x.fz)))].join(', ')}`;
  const enviarEmail = (lst, reenvio) => {
    if (!lst.length) return toast('Nada para enviar.');
    const para = emailDestino();
    lst.forEach(x => baixar(x.f, x.f.name));
    const corpo = `Segue a coleta de inventário.\n\nEquipe: ${S.params.equipe || ''}\nColetor: ${S.params.coletor}\n\n` + lst.map(x => `${x.f.name}: ${x.ps.length} parcela(s) – ${x.ps.map(p => (p.tal.talhao || p.chave) + ' P' + p.nm).join(', ')}`).join('\n') + '\n\n(Arquivos anexados.)';
    const a = document.createElement('a');
    a.href = `mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(assunto(lst))}&body=${encodeURIComponent(corpo)}`;
    document.body.appendChild(a); setTimeout(() => { a.click(); a.remove(); }, 400);
    setTimeout(() => confirmarEnvio(lst, reenvio, `O e-mail ${para ? 'para <b>' + esc(para) + '</b> ' : ''}já está pronto com assunto e texto. Toque no clipe (anexar), escolha <b>Downloads</b> e anexe:`), 900);
  };
  const compartilharArquivos = async (lst, reenvio) => {
    if (!lst.length) return toast('Nada para enviar.');
    const files = lst.map(x => x.f);
    try {
      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({ files, title: assunto(lst) });
        registrar(lst, reenvio); toast(reenvio ? 'Reenviado ✓' : 'Dados enviados ✓'); desenhar(); return;
      }
    } catch (err) { if (err && err.name === 'AbortError') return; }
    // o Chrome no Android não compartilha planilhas .xlsx direto: salva e orienta
    files.forEach(f => baixar(f, f.name));
    confirmarEnvio(lst, reenvio, 'Este celular não deixa compartilhar planilhas direto. Abra o WhatsApp (ou outro app), toque no clipe → <b>Documento</b> e escolha:');
  };
  app.onclick = e => {
    const c = e.target.closest('[data-s]'), re = e.target.closest('[data-re]');
    if (re) { const ev = S.envios.find(x => x.id === re.dataset.re); if (ev) enviarEmail(montar(ev.ps), true); return; }
    if (c && c.dataset.s) { const id = c.dataset.s; sel.has(id) ? sel.delete(id) : sel.add(id); desenhar(); return; }
    const ids = () => comDados.filter(p => sel.has(p.projId) && pend.has(p.id)).map(p => p.id);
    if (e.target.closest('#email')) { if (!emailDestino()) { toast('Defina o e-mail de destino em Configurações'); return ir('#menu'); } enviarEmail(montar(ids()), false); }
    if (e.target.closest('#env')) compartilharArquivos(montar(ids()), false);
    if (e.target.closest('#bx')) { montar(ids()).forEach(x => baixar(x.f, x.f.name)); toast('Arquivos baixados na pasta Downloads (não conta como enviado)'); }
  };
}

// ---------- programação (enviada pela administração) ----------
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const nomeMes = m => { const [a, mm] = String(m).split('-'); return `${MESES[+mm - 1] || m}/${a}`; };
const dBr = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '–';
const parcelaLocal = it => S.parcelas.find(p => p.chave === it.c && +p.nm === +it.n && p.tipo === it.t);
let RCACHE = null, RHASH = null;
const recebida = it => { if (!PROG) return null; if (RHASH !== PROG.hash) { RCACHE = new Map((PROG.recebidas || []).map(r => [r.c + '|' + r.n + '|' + r.t, r])); RHASH = PROG.hash; } return RCACHE.get(it.c + '|' + it.n + '|' + it.t) || null; };
// F = concluída neste celular · A = em coleta neste celular · R = já recebida no escritório (medida por alguma equipe)
const statusIt = it => { const p = parcelaLocal(it); if (p && p.status !== 'P') return p.status; return recebida(it) ? 'R' : (p ? p.status : ''); };
const feita = it => { const s = statusIt(it); return s === 'F' || s === 'R'; };
function vColeta() {
  if (!S.params.equipe) return location.replace('#equipe');
  topo('Programação', `Equipe ${S.params.equipe}`, true);
  const itens = PROG ? PROG.itens : [];
  const meses = {};
  // um cartão por mês e tipo (IPC e IFC ficam separados)
  itens.forEach(it => { const k = it.m + '~' + it.t; (meses[k] = meses[k] || []).push(it); });
  const ks = Object.keys(meses).sort();
  const mh = minhasHoje(), mf = mh.filter(feita).length;
  app.innerHTML = `${mh.length ? `<button class="home pri" id="hHoje" style="margin-bottom:12px"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span><b>Minhas parcelas de hoje</b><small>${mf} de ${mh.length} medidas · ${[...new Set(mh.map(i => i.f))].length} fazenda(s)</small></span></button><p class="mut" style="margin:0 0 8px">Programação completa:</p>` : ''}${ks.length ? ks.map(k => {
      const [m, t] = k.split('~'), l = meses[k], f = l.filter(feita).length, fz = new Set(l.map(it => it.p)).size;
      const ult = ((PROG && PROG.lotes) || []).filter(x => x.m === m && x.t === t).sort((a, b) => a.data.localeCompare(b.data)).pop();
      const novas = ult ? l.filter(it => it.l === ult.id).length : 0;
      return `<button class="home ${ks.length === 1 ? 'pri' : ''}" data-m="${esc(k)}" style="margin-bottom:12px"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg><span><b>${esc(t)} · ${esc(nomeMes(m))}</b><small>${fz} fazendas · ${l.length} parcelas · ${f} medidas${ult && ult.modo === 'somar' && novas ? ` · +${novas} em ${dBr(ult.data.slice(0, 10))}` : ''}</small></span></button>`;
    }).join('') : `<div class="card empty"><h2>Nenhuma programação recebida</h2><p class="mut">Quando a administração publicar a programação, ela aparece aqui (abra o app com internet).</p><button class="btn pri w" id="sync">Verificar agora</button></div>`}
    <button class="btn w" id="livre">Outra área (sem programação)</button>
    ${PROG && PROG.atualizado ? `<p class="mut">Programação publicada em ${esc(PROG.atualizado.slice(0, 10).split('-').reverse().join('/') + ' ' + PROG.atualizado.slice(11))}.</p>` : ''}`;
  app.onclick = e => { const b = e.target.closest('[data-m]'); if (b) ir('#mes=' + b.dataset.m); };
  $('#livre').onclick = () => ir('#livre');
  const hh = $('#hHoje'); if (hh) hh.onclick = () => ir('#hoje');
  const sy = $('#sync'); if (sy) sy.onclick = () => sincronizar(true);
}
function vProgMes(mt) {
  const [m, t] = mt.split('~');
  const l = (PROG ? PROG.itens : []).filter(it => it.m === m && (!t || it.t === t));
  topo(`${t ? t + ' · ' : ''}${nomeMes(m)}`, `Programação · Equipe ${S.params.equipe}`, true);
  const fz = {};
  l.forEach(it => { (fz[it.p] = fz[it.p] || []).push(it); });
  const hj = hoje();
  app.innerHTML = `<label class="f" style="margin-bottom:12px">Fazenda<input id="busca" type="search" placeholder="Nome ou código" autocomplete="off"></label><div class="card" style="padding:0"><ul class="list" id="lf"></ul></div>`;
  const desenhar = q => {
    const nq = norm(q);
    $('#lf').innerHTML = Object.entries(fz).sort((a, b) => a[1][0].f.localeCompare(b[1][0].f)).filter(([id, its]) => !nq || norm(its[0].f).includes(nq) || id.includes(nq)).map(([id, its]) => {
      const f = its.filter(feita).length, a = its.filter(it => statusIt(it) === 'A').length;
      const tal = new Set(its.map(it => it.c)).size, dx = its.map(it => it.dx).filter(Boolean).sort()[0];
      const atras = dx && dx < hj && f < its.length;
      return `<li class="it" data-p="${esc(id)}"><div class="t"><b>${esc(its[0].f)}</b><span class="mut">${esc(id)} · ${tal} talhões · ${its.length} parcelas${dx ? ` · até ${dBr(dx)}` : ''}</span>${atras ? '<span class="alert" style="display:inline-block;margin-top:4px;padding:2px 8px">Prazo vencido</span>' : ''}</div><span class="pill ${f === its.length ? 'F' : f || a ? 'A' : ''}">${f}/${its.length}</span></li>`;
    }).join('') || '<li class="it mut">Nada encontrado.</li>';
  };
  desenhar('');
  $('#busca').oninput = e => desenhar(e.target.value);
  app.onclick = e => { const li = e.target.closest('[data-p]'); if (li) ir('#pf=' + m + '~' + li.dataset.p + (t ? '~' + t : '')); };
}
function criarParcela(o) {
  const t = talhaoCad(o.chave) || {};
  const p = { id: uid(), projId: o.projId, chave: o.chave, tal: { projNome: nomeProj(o.projId) || o.projNome, talhao: t.talhao || o.chave.split('-').slice(-1)[0], ciclo: t.ciclo, rot: t.rot, matgen: t.matgen, especie: t.especie, plantio: t.plantio, area: t.area, espac: t.espac },
    nm: o.nm, tipo: o.tipo || S.params.tipo, forma: 'C', areaM2: S.params.areaPadrao, larg: null, comp: null, decLar: S.params.decLar, equipe: S.params.equipe, dtIni: agora(), status: 'P',
    latAlvo: o.latAlvo ?? null, lonAlvo: o.lonAlvo ?? null, prog: o.prog || null };
  S.parcelas.push(p); salvar(); return p;
}
function vProgFazenda(chaveRota) {
  const [m, pid, t] = chaveRota.split('~');
  const l = (PROG ? PROG.itens : []).filter(it => it.m === m && it.p === pid && (!t || it.t === t)).sort((a, b) => a.c.localeCompare(b.c) || a.n - b.n);
  if (!l.length) return ir('#coleta');
  topo(l[0].f, `${t ? t + " · " : ""}${nomeMes(m)} · ${l.length} parcelas`, true);
  const tal = {};
  l.forEach(it => { (tal[it.c] = tal[it.c] || []).push(it); });
  const hj = hoje();
  app.innerHTML = `<div id="map" class="map" style="height:34vh;min-height:220px;margin-bottom:12px"></div>
    <p class="mut" style="margin-top:0">Toque no número da parcela para abrir. Contorno laranja = da sua equipe hoje · contorno azul = de outra equipe hoje. Branco = pendente · laranja = em coleta · verde = concluída neste celular · cinza = já medida (recebida no escritório).</p>
    ${Object.entries(tal).map(([c, its]) => {
      const t = talhaoCad(c) || {}, it0 = its[0], venc = it0.dx && it0.dx < hj;
      return `<div class="card"><div class="row" style="align-items:flex-start"><div style="flex:1"><h2 style="margin:0">Talhão ${esc(t.talhao || c)} <span class="mut">· ${esc(it0.t)}</span></h2>
        <span class="mut">${esc(c)} · ${fmt(t.area, 2)} ha · ${esc(t.matgen || '')}</span>${it0.di || it0.dx ? `<br><span class="mut">Medir entre ${dBr(it0.di)} e ${dBr(it0.dx)}${it0.dm ? ` (ideal ${dBr(it0.dm)})` : ''}</span>` : ''}${venc ? '<div class="alert">Prazo vencido</div>' : ''}</div></div>
        <div class="codes" style="margin-top:10px">${its.map(it => { const st = statusIt(it); const dn = donoHoje(it); return `<button class="chip pp ${st} ${ehMinha(it) ? 'minha' : ''} ${dn ? 'outra' : ''}" ${dn ? `title="Equipe ${esc(dn)} hoje"` : ''} data-c="${esc(it.c)}" data-n="${esc(it.n)}" data-t="${esc(it.t)}">${esc(it.n)}</button>`; }).join('')}</div></div>`;
    }).join('')}`;
  const abrir = abrirItem;
  app.onclick = e => { const b = e.target.closest('[data-n]'); if (b) abrir(l.find(it => it.c === b.dataset.c && String(it.n) === b.dataset.n && it.t === b.dataset.t)); };
  mapa = criarMapa($('#map'));
  const pts = [];
  l.forEach(it => {
    if (it.la == null) return; pts.push([it.la, it.lo]);
    const dn = donoHoje(it);
    L.circleMarker([it.la, it.lo], { radius: 10, color: dn ? '#1a73e8' : '#123d2a', weight: dn ? 3 : 2, dashArray: dn ? '4 3' : null, fillColor: corStatus(statusIt(it)), fillOpacity: 1 }).addTo(mapa)
      .bindTooltip(String(it.n), { permanent: true, direction: 'center', className: dn ? 'lbl lblo' : 'lbl' }).on('click', () => abrir(it));
  });
  if (pts.length) mapa.fitBounds(pts, { padding: [30, 30], maxZoom: 16 });
}

function abrirItem(it, jaConfirmou) {
  const p = parcelaLocal(it), r = recebida(it), dono = !p && !r && !jaConfirmou ? donoHoje(it) : '';
  if (dono) {
    confirmar(`Esta parcela é da equipe ${dono} hoje (parcela ${it.n} do talhão ${it.c}). Gostaria de realizá-la mesmo assim? Ela vai contar para a sua equipe.`, 'Realizar mesmo assim').then(ok => { if (ok) abrirItem(it, true); });
    return;
  }
  if (!p && r) {
    confirmar(`A parcela ${it.n} do talhão ${it.c} já foi medida${r.e ? ' pela equipe ' + r.e : ''}${r.d ? ' em ' + dBr(r.d) : ''} e recebida no escritório. Abrir para medir de novo?`, 'Abrir mesmo assim').then(ok => { if (ok) abrirNovaItem(it); });
    return;
  }
  if (!p) return abrirNovaItem(it);
  ir('#p=' + p.id + (p.status === 'P' ? '&aba=nav' : '&aba=covas'));
}
function abrirNovaItem(it) {
  if (it.t !== 'Auditoria' && S.parcelas.some(q => q.chave === it.c && +q.nm === +it.n && q.tipo !== 'Auditoria')) return toast('Já existe essa parcela com outro tipo neste celular.');
  const p = criarParcela({ projId: it.p, projNome: it.f, chave: it.c, nm: +it.n, tipo: it.t, latAlvo: it.la, lonAlvo: it.lo, prog: { m: it.m, di: it.di, dm: it.dm, dx: it.dx, orig: it.orig || null } });
  toast(`Parcela ${it.n} criada · equipe ${S.params.equipe}`);
  ir('#p=' + p.id + '&aba=nav');
}
// parcelas distribuídas para a minha equipe hoje (montadas pelo escritório)
let MH = { chave: '', l: [] };
// coleta + auditoria (a auditoria vira uma parcela do tipo 'Auditoria', com o tipo original guardado)
const daEquipe = m => Object.entries(m || {}).filter(([e]) => EQ.canon(e) === S.params.equipe).flatMap(([, l]) => l || []);
const minhasHoje = () => {
  const d = PROG && PROG.dist; if (!d || d.data !== hoje() || !S.params.equipe) return [];
  const ch = PROG.hash + '|' + S.params.equipe + '|' + hoje(); if (MH.chave === ch) return MH.l;
  const achar = k => { const [c, n, t] = k.split('|'); return PROG.itens.find(i => i.c === c && String(i.n) === n && i.t === t) || (d.ext && d.ext[k]) || null; };   // ext: parcela de equipe externa (só para auditoria)
  const col = daEquipe(d.equipes).map(achar).filter(Boolean);
  const aud = daEquipe(d.auditoria).map(achar).filter(Boolean).map(it => Object.assign({}, it, { t: 'Auditoria', orig: it.t, aud: true }));
  MH = { chave: ch, l: col.concat(aud) }; return MH.l;
};
const ehMinha = it => minhasHoje().some(x => x === it);
// equipe a quem a parcela foi distribuída hoje (coleta), quando não é a minha
function donoHoje(it) {
  const d = PROG && PROG.dist; if (!d || d.data !== hoje() || !it || it.aud) return '';
  const k = it.c + '|' + it.n + '|' + it.t;
  if (daEquipe(d.equipes).includes(k)) return '';
  const e = Object.keys(d.equipes || {}).find(e => (d.equipes[e] || []).includes(k)); return e ? EQ.rotulo(e) : '';
}
// parcelas de outras equipes hoje, nas fazendas em que a minha equipe também tem parcelas
function outrasHoje() {
  const d = PROG && PROG.dist; if (!d || d.data !== hoje() || !S.params.equipe) return [];
  const fz = new Set(minhasHoje().map(i => i.p)), meus = new Set(minhasHoje()), l = [];
  Object.entries(d.equipes || {}).forEach(([e, ks]) => { if (e === S.params.equipe) return;
    (ks || []).forEach(k => { const [c, n, t] = k.split('|'), it = PROG.itens.find(i => i.c === c && String(i.n) === n && i.t === t); if (it && fz.has(it.p) && !meus.has(it)) l.push(Object.assign({}, it, { dono: e, base: it })); }); });
  return l;
}
function vHoje() {
  const l = minhasHoje().slice().sort((a, b) => String(a.f).localeCompare(b.f) || a.c.localeCompare(b.c) || a.n - b.n);
  topo('Minhas parcelas de hoje', `Equipe ${S.params.equipe} · ${hoje().split('-').reverse().join('/')}`, true);
  if (!l.length) { app.innerHTML = '<div class="card empty"><h2>Nenhuma parcela distribuída para hoje</h2><p class="mut">Use a programação completa para escolher outras parcelas.</p></div>'; return; }
  const feitas = l.filter(feita).length, porT = {};
  l.forEach(it => { const k = it.f + '|' + it.c + '|' + it.t; (porT[k] = porT[k] || []).push(it); });
  app.innerHTML = `<div class="card"><span class="mut">Progresso do dia</span><div class="big">${feitas} / ${l.length} parcelas</div><div class="bar"><i style="width:${feitas / l.length * 100}%"></i></div></div>
    <div id="map" class="map" style="height:34vh;min-height:220px;margin-bottom:12px"></div>
    ${Object.entries(porT).map(([k, its]) => { const t = talhaoCad(its[0].c) || {}; return `<div class="card"><h2 style="margin:0">${esc(its[0].f)}</h2>${its[0].aud ? '<span class="pill" style="background:#8e24aa;color:#fff;margin:4px 0;display:inline-block">AUDITORIA</span><br>' : ''}<span class="mut">Talhão ${esc(t.talhao || its[0].c)} · ${esc(its[0].c)} · ${esc(its[0].aud ? 'auditoria de ' + its[0].orig : its[0].t)}</span>
      <div class="codes" style="margin-top:10px">${its.map(it => `<button class="chip pp ${statusIt(it)}" data-c="${esc(it.c)}" data-n="${esc(it.n)}" data-t="${esc(it.t)}">${esc(it.n)}</button>`).join('')}</div></div>`; }).join('')}
    ${(() => { const o = outrasHoje(); if (!o.length) return ''; const porE = {}; o.forEach(it => { const k = it.dono + '|' + it.c; (porE[k] = porE[k] || []).push(it); });
      return `<h2 style="margin:16px 4px 4px;font-size:17px">Parcelas de outras equipes nas mesmas fazendas</h2><p class="mut" style="margin:0 4px 8px">Em azul. Se estiver mais perto, sua equipe pode fazer: o app pede confirmação.</p>` +
        Object.entries(porE).map(([k, its]) => { const t = talhaoCad(its[0].c) || {}; return `<div class="card outra"><span class="pill eqo">${esc(its[0].dono)}</span> <b>${esc(its[0].f)}</b><br><span class="mut">Talhão ${esc(t.talhao || its[0].c)} · ${esc(its[0].c)} · ${esc(its[0].t)}</span>
          <div class="codes" style="margin-top:10px">${its.map(it => `<button class="chip pp outra ${statusIt(it.base)}" data-oc="${esc(it.c)}" data-n="${esc(it.n)}" data-t="${esc(it.t)}">${esc(it.n)}</button>`).join('')}</div></div>`; }).join(''); })()}
    <p class="mut">Você também pode medir qualquer outra parcela da programação completa.</p>`;
  const outras = outrasHoje();
  app.onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; if (b.dataset.oc) { const o = outras.find(it => it.c === b.dataset.oc && String(it.n) === b.dataset.n && it.t === b.dataset.t); if (o) abrirItem(o.base); return; } abrirItem(l.find(it => it.c === b.dataset.c && String(it.n) === b.dataset.n && it.t === b.dataset.t)); };
  mapa = criarMapa($('#map'));
  const pts = [];
  outras.forEach(o => { if (o.la == null) return; pts.push([o.la, o.lo]); L.circleMarker([o.la, o.lo], { radius: 8, color: '#1a73e8', weight: 3, dashArray: '4 3', fillColor: !statusIt(o.base) ? '#d6e6fb' : corStatus(statusIt(o.base)), fillOpacity: 1 }).addTo(mapa).bindTooltip(String(o.n), { permanent: true, direction: 'center', className: 'lbl lblo' }).on('click', () => abrirItem(o.base)); });
  l.forEach(it => { if (it.la == null) return; pts.push([it.la, it.lo]); L.circleMarker([it.la, it.lo], { radius: 10, color: '#123d2a', weight: 2, fillColor: corStatus(statusIt(it)), fillOpacity: 1 }).addTo(mapa).bindTooltip(String(it.n), { permanent: true, direction: 'center', className: 'lbl' }).on('click', () => abrirItem(it)); });
  if (pts.length) mapa.fitBounds(pts, { padding: [30, 30], maxZoom: 16 });
}

// ---------- coleta livre: escolher fazenda ----------
const progresso = ps => ({ n: ps.length, f: ps.filter(p => p.status === 'F').length });
function vInicio() {
  if (!S.params.equipe) return location.replace('#equipe');
  topo('Outra área (sem programação)', `Equipe ${S.params.equipe}${CAD ? ` · cadastro de ${CAD.data.slice(8, 10)}/${CAD.data.slice(5, 7)}` : ''}`, true);
  const emColeta = {};
  S.parcelas.forEach(p => { (emColeta[p.projId] = emColeta[p.projId] || []).push(p); });
  const blocoColeta = Object.keys(emColeta).length ? `<div class="card" style="padding:0"><h2 style="padding:12px 14px 0">Fazendas em coleta</h2><ul class="list">${Object.entries(emColeta).map(([id, ps]) => {
    const pr = progresso(ps);
    return `<li class="it" data-f="${esc(id)}"><div class="t"><b>${esc(nomeProj(id))}</b><span class="mut">${esc(id)} · ${pr.n} parcelas · ${pr.f} concluídas</span></div><span class="pill ${pr.f === pr.n ? 'F' : 'A'}">${pr.f}/${pr.n}</span></li>`;
  }).join('')}</ul></div>` : '';
  if (!CAD) {
    app.innerHTML = blocoColeta + `<div class="card empty"><h2>Carregando cadastro…</h2><p class="mut">Na primeira vez o app precisa de internet para baixar o cadastro de talhões. Depois funciona offline.</p>
      <button class="btn pri w" id="sync">Baixar cadastro agora</button><p><button class="btn w" id="imp">Importar arquivo de cadastro</button></p></div>`;
    $('#sync').onclick = () => sincronizar(true);
    $('#imp').onclick = () => escolherArquivo('cadastro');
    app.onclick = e => { const li = e.target.closest('[data-f]'); if (li) ir('#f=' + li.dataset.f); };
    return;
  }
  app.innerHTML = blocoColeta + `<label class="f" style="margin-bottom:12px">Fazenda ou talhão<input id="busca" type="search" placeholder="Nome, código da fazenda ou chave do talhão" autocomplete="off"></label><div id="lista"></div>`;
  const projs = Object.entries(CAD.projetos).sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  const nTal = {}; CAD.talhoes.forEach(t => nTal[t.projId] = (nTal[t.projId] || 0) + 1);
  const desenhar = q => {
    const nq = norm(q);
    let html = '';
    if (nq.length >= 4 && /\d/.test(nq)) {
      const ts = CAD.talhoes.filter(t => norm(t.chave).includes(nq)).slice(0, 30);
      if (ts.length) html += `<div class="card" style="padding:0"><h2 style="padding:12px 14px 0">Talhões</h2><ul class="list">${ts.map(t => `<li class="it" data-t="${esc(t.chave)}"><div class="t"><b>${esc(t.chave)}</b><span class="mut">${esc(nomeProj(t.projId))} · ${fmt(t.area, 2)} ha</span></div></li>`).join('')}</ul></div>`;
    }
    const fs = projs.filter(([id, p]) => !nq || norm(p.nome).includes(nq) || id.includes(nq));
    html += `<div class="card" style="padding:0"><h2 style="padding:12px 14px 0">Fazendas (${fs.length})</h2><ul class="list">${fs.slice(0, 150).map(([id, p]) => `<li class="it" data-f="${esc(id)}"><div class="t"><b>${esc(p.nome)}</b><span class="mut">${esc(id)} · ${esc(p.local)} · ${nTal[id] || 0} talhões</span></div></li>`).join('') || '<li class="it mut">Nada encontrado.</li>'}</ul></div>`;
    $('#lista').innerHTML = html;
  };
  desenhar('');
  $('#busca').oninput = e => desenhar(e.target.value.trim());
  app.onclick = e => { const f = e.target.closest('[data-f]'), t = e.target.closest('[data-t]'); if (f) ir('#f=' + f.dataset.f); else if (t) ir('#t=' + encodeURIComponent(t.dataset.t)); };
}

// ---------- fazenda: escolher talhão ----------
function vFazenda(id) {
  const nome = nomeProj(id);
  topo(nome, `Fazenda ${id}`, true);
  const ts = CAD ? CAD.talhoes.filter(t => t.projId === id) : [];
  const psF = S.parcelas.filter(p => p.projId === id);
  // talhões com parcelas mas fora do cadastro atual continuam visíveis
  psF.forEach(p => { if (!ts.some(t => t.chave === p.chave)) ts.push(Object.assign({ chave: p.chave, projId: id }, p.tal)); });
  app.innerHTML = `${psF.length ? `<div class="card"><div class="row"><div style="flex:1"><span class="mut">Coleta nesta fazenda</span><div class="big">${progresso(psF).f} / ${psF.length} parcelas</div></div><button class="btn g sm" id="exp">Exportar Excel</button></div></div>` : ''}
    <label class="f" style="margin-bottom:12px">Talhão<input id="busca" type="search" inputmode="search" placeholder="Ex.: 005" autocomplete="off"></label>
    <div class="card" style="padding:0"><ul class="list" id="lt"></ul></div>`;
  const desenhar = q => {
    const nq = norm(q);
    $('#lt').innerHTML = ts.filter(t => !nq || norm(t.talhao + t.chave).includes(nq)).map(t => {
      const ps = psF.filter(p => p.chave === t.chave), pr = progresso(ps);
      const idade = t.plantio ? (Date.now() - new Date(t.plantio + 'T12:00')) / 31557600000 : null;
      return `<li class="it" data-t="${esc(t.chave)}"><div class="t"><b>Talhão ${esc(t.talhao || t.chave)}</b><span class="mut">${esc(t.chave)} · ${fmt(t.area, 2)} ha · ${esc(t.matgen || '—')} · ${fmt(idade, 1)} anos</span></div>${pr.n ? `<span class="pill ${pr.f === pr.n ? 'F' : 'A'}">${pr.f}/${pr.n}</span>` : ''}</li>`;
    }).join('') || '<li class="it mut">Nenhum talhão de plantio encontrado.</li>';
  };
  desenhar('');
  $('#busca').oninput = e => desenhar(e.target.value.trim());
  app.onclick = e => { const li = e.target.closest('[data-t]'); if (li) ir('#t=' + encodeURIComponent(li.dataset.t)); };
  const ex = $('#exp'); if (ex) ex.onclick = () => exportarFazenda(id);
}

// ---------- mapa ----------
const CAMADAS = {
  sat: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Imagens © Esri'],
  osm: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© OpenStreetMap']
};
function criarMapa(el) {
  const m = L.map(el, { zoomControl: true, attributionControl: true }).setView([-20.6, -52.9], 12);
  const base = {};
  for (const [k, [u, a]] of Object.entries(CAMADAS)) base[k === 'sat' ? 'Satélite' : 'Ruas'] = L.tileLayer(u, { maxZoom: 19, maxNativeZoom: k === 'sat' ? 18 : 19, attribution: a });
  (S.params.mapa === 'osm' ? base['Ruas'] : base['Satélite']).addTo(m);
  L.control.layers(base, null, { position: 'topright' }).addTo(m);
  m.on('baselayerchange', e => { S.params.mapa = e.name === 'Ruas' ? 'osm' : 'sat'; salvar(); });
  return m;
}
const corStatus = s => s === 'F' ? '#1f7a3f' : s === 'A' ? '#ff6b00' : s === 'R' ? '#9aa59d' : '#ffffff';
function baixarMapaOffline(pontos) {
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return toast('Abra o app pelo endereço publicado para usar mapa offline.');
  const baixar = pts => {
    const lat = pts.map(p => p[0]), lon = pts.map(p => p[1]), pad = 0.015;
    const b = [Math.min(...lat) - pad, Math.min(...lon) - pad, Math.max(...lat) + pad, Math.max(...lon) + pad];
    const t = (la, lo, z) => { const n = 2 ** z, x = Math.floor((lo + 180) / 360 * n), r = la * Math.PI / 180; return [x, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; };
    const urls = [], tpl = CAMADAS[S.params.mapa === 'osm' ? 'osm' : 'sat'][0];
    for (let z = 12; z <= 17; z++) {
      const [x0, y0] = t(b[2], b[1], z), [x1, y1] = t(b[0], b[3], z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    }
    if (urls.length > 3000) return toast(`Área grande demais (${urls.length} blocos).`);
    navigator.serviceWorker.controller.postMessage({ tipo: 'baixarTiles', urls });
    toast(`Baixando ${urls.length} blocos de mapa…`);
  };
  if (pontos.length) return baixar(pontos);
  if (!navigator.geolocation) return toast('Sem coordenadas para baixar.');
  toast('Obtendo sua posição para baixar o mapa ao redor…');
  navigator.geolocation.getCurrentPosition(p => baixar([[p.coords.latitude, p.coords.longitude]]), () => toast('GPS indisponível'), { enableHighAccuracy: true, timeout: 20000 });
}
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data && e.data.tipo === 'progressoTiles') toast(e.data.n >= e.data.total ? 'Mapa offline pronto ✓' : `Mapa offline: ${e.data.n}/${e.data.total}`);
});

// ---------- talhão: parcelas ----------
function vTalhao(chave) {
  const t = talhaoCad(chave) || (S.parcelas.find(p => p.chave === chave) || {}).tal;
  if (!t) return ir('#');
  const projId = t.projId || (S.parcelas.find(p => p.chave === chave) || {}).projId;
  const ps = S.parcelas.filter(p => p.chave === chave).sort((a, b) => a.nm - b.nm);
  topo('Talhão ' + (t.talhao || chave), `${nomeProj(projId)} · ${chave}`, true);
  const idade = t.plantio ? (Date.now() - new Date(t.plantio + 'T12:00')) / 31557600000 : null;
  app.innerHTML = `<div class="card"><div class="grid3">
      <div><span class="mut">Área</span><div class="big">${fmt(t.area, 2)}</div><span class="mut">ha</span></div>
      <div><span class="mut">Idade</span><div class="big">${fmt(idade, 1)}</div><span class="mut">anos</span></div>
      <div><span class="mut">Parcelas</span><div class="big">${ps.length}</div><span class="mut">${ps.filter(p => p.status === 'F').length} feitas</span></div></div>
      <p class="mut" style="margin-bottom:0">${esc(t.matgen || 'Material —')} · ${esc(t.especie || '')} · Espaç. ${esc(t.espac || '—')} · Ciclo ${esc(t.ciclo ?? '—')} / Rot. ${esc(t.rot ?? '—')} · Plantio ${esc(t.plantio ? t.plantio.split('-').reverse().join('/') : '—')}</p></div>
    <button class="btn pri w" id="nova" style="margin-bottom:12px">+ Nova parcela</button>
    <div class="card" style="padding:0"><ul class="list" id="lp">${ps.map(p => `<li class="it" data-p="${esc(p.id)}"><div class="t"><b>Parcela ${esc(p.nm)}</b>
      <span class="mut">${esc(p.equipe || 'sem equipe')} · ${fmt(areaParcela(p), 0)} m² · ${covasDe(p.id).length} fustes${p.lat == null ? ' · sem GPS' : ''}</span></div>
      <span class="pill ${esc(p.status)}">${p.status === 'F' ? 'Concluída' : p.status === 'A' ? 'Em coleta' : 'Pendente'}</span></li>`).join('') || '<li class="it mut">Nenhuma parcela ainda. Toque em "+ Nova parcela".</li>'}</ul></div>
    <div id="map" class="map" style="margin-top:12px"></div>
    <button class="btn sm" id="off" style="margin-top:10px">Baixar mapa offline desta área</button>`;
  $('#lp').onclick = e => { const li = e.target.closest('[data-p]'); if (li) ir('#p=' + li.dataset.p); };
  $('#nova').onclick = () => {
    const prox = Math.max(0, ...S.parcelas.filter(p => p.projId === projId).map(p => +p.nm || 0)) + 1;
    const d = $('#dlg');
    d.innerHTML = `<h2 style="margin-top:0">Nova parcela · talhão ${esc(t.talhao || chave)}</h2>
      <div style="display:grid;gap:10px"><label class="f">Número da parcela<input id="nNm" inputmode="numeric" value="${prox}"></label>
      <p style="margin:0">Equipe: <b>${esc(S.params.equipe || '—')}</b></p>
      <label class="f">Tipo<select id="nTp">${TIPOS.map(x => `<option ${S.params.tipo === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-r="0">Cancelar</button><button class="btn pri" data-r="1">Criar</button></div>`;
    d.onclick = e => {
      const r = e.target.closest('[data-r]'); if (!r) return;
      if (r.dataset.r === '0') return d.close();
      const nm = num($('#nNm').value), eq = S.params.equipe;
      if (!nm) return toast('Informe o número da parcela');
      if (!eq) { d.close(); return ir('#equipe'); }
      if (ps.some(p => +p.nm === nm)) return toast('Já existe essa parcela neste talhão');
      S.params.tipo = $('#nTp').value;
      const p = { id: uid(), projId, chave, tal: { projNome: nomeProj(projId), talhao: t.talhao, ciclo: t.ciclo, rot: t.rot, matgen: t.matgen, especie: t.especie, plantio: t.plantio, area: t.area, espac: t.espac },
        nm, tipo: S.params.tipo, forma: 'C', areaM2: S.params.areaPadrao, larg: null, comp: null, decLar: S.params.decLar, equipe: eq, dtIni: agora(), status: 'P' };
      S.parcelas.push(p); salvar(); d.close(); ir('#p=' + p.id);
    };
    d.showModal();
  };
  mapa = criarMapa($('#map'));
  const pts = [];
  ps.forEach(p => {
    const la = p.lat ?? p.latAlvo, lo = p.lon ?? p.lonAlvo; if (la == null) return; pts.push([la, lo]);
    L.circleMarker([la, lo], { radius: 11, color: '#123d2a', weight: 3, fillColor: corStatus(p.status), fillOpacity: 1 }).addTo(mapa)
      .bindTooltip(String(p.nm), { permanent: true, direction: 'center', className: 'lbl' }).on('click', () => ir('#p=' + p.id));
  });
  if (pts.length) mapa.fitBounds(pts, { padding: [40, 40], maxZoom: 17 });
  $('#off').onclick = () => baixarMapaOffline(pts);
}

// ---------- parcela ----------
function abas(pid, aba) {
  const tabs = $('#tabs'); tabs.hidden = false;
  tabs.innerHTML = [['dados', 'Dados'], ['nav', 'Mapa'], ['covas', 'Covas'], ['resumo', 'Resumo']]
    .map(([k, n]) => `<button class="${k === aba ? 'on' : ''}" data-a="${k}">${ICON[k]}${n}</button>`).join('');
  tabs.onclick = e => { const b = e.target.closest('[data-a]'); if (b) location.replace('#p=' + pid + '&aba=' + b.dataset.a); };
}
function vParcela(pid, aba) {
  const p = parcela(pid); if (!p) return ir('#');
  topo(`Parcela ${p.nm} · ${p.tal.talhao || p.chave}`, `${p.tal.projNome || p.projId} · ${p.equipe || 'sem equipe'}`, true);
  abas(pid, aba);
  if (p.status !== 'F') jorAbriuParcela(p);
  ({ dados: aDados, nav: aNav, covas: aCovas, resumo: aResumo }[aba] || aDados)(p);
}

function aDados(p) {
  const dtl = (p.dtIni || agora()).replace(' ', 'T');
  app.innerHTML = `<div class="card"><h2>Identificação</h2><div class="grid2">
      <label class="f">Nº parcela<input id="nm" inputmode="numeric" value="${esc(p.nm)}"></label>
      <label class="f">Equipe<select id="equipe">${optsEquipe(p.equipe)}</select></label>
      <label class="f">Tipo<select id="tipo">${TIPOS.map(x => `<option ${p.tipo === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Início<input id="dtIni" type="datetime-local" value="${esc(dtl)}"></label></div></div>
    <div class="card"><h2>Dimensões</h2><div class="grid2">
      <label class="f">Forma<select id="forma"><option value="C" ${p.forma !== 'R' ? 'selected' : ''}>Circular</option><option value="R" ${p.forma === 'R' ? 'selected' : ''}>Retangular</option></select></label>
      <label class="f">Dec. largura<input id="decLar" inputmode="decimal" value="${esc(p.decLar ?? '')}" placeholder="0"></label></div>
      <div class="grid2" id="dim" style="margin-top:10px"></div><p class="mut" id="area"></p></div>
    <div class="card"><h2>Coordenada</h2>
      <p class="mut" style="margin-top:0">${p.latAlvo != null ? `Programada: ${fmt(p.latAlvo, 6)}, ${fmt(p.lonAlvo, 6)}${p.prog ? ` · medir até ${dBr(p.prog.dx)}` : ''}<br>` : ''}Coletada: <b id="gpsTxt">${p.lat != null ? `${fmt(p.lat, 6)}, ${fmt(p.lon, 6)} · alt. ${fmt(p.alt, 0)} m (±${fmt(p.prec, 0)} m)` : '—'}</b></p>
      <button class="btn g w" id="gps">Gravar posição GPS aqui</button></div>
    <button class="btn pri w" id="ir">Ir para coleta de covas</button>`;
  const txtArea = () => { const a = areaParcela(p); $('#area').textContent = p.forma === 'R' ? `Área: ${fmt(a, 1)} m²` : `Raio: ${fmt(Math.sqrt(a / Math.PI), 2)} m`; };
  const dim = () => {
    $('#dim').innerHTML = p.forma === 'R'
      ? `<label class="f">Largura (m)<input id="larg" inputmode="decimal" value="${esc(p.larg ?? '')}"></label><label class="f">Comprimento (m)<input id="comp" inputmode="decimal" value="${esc(p.comp ?? '')}"></label>`
      : `<label class="f">Área (m²)<input id="areaM2" inputmode="decimal" value="${esc(p.areaM2 ?? S.params.areaPadrao)}"></label>`;
    txtArea();
  };
  dim();
  app.oninput = app.onchange = e => {
    const id = e.target.id, v = e.target.value;
    if (['larg', 'comp', 'areaM2'].includes(id)) { p[id] = num(v); txtArea(); }
    else if (id === 'decLar') { p.decLar = num(v); S.params.decLar = p.decLar; }
    else if (id === 'nm') { const n = num(v); if (n) p.nm = n; }
    else if (id === 'dtIni') p.dtIni = v.replace('T', ' ');
    else if (['tipo', 'equipe'].includes(id)) { p[id] = v; if (id === 'equipe') S.params.equipe = v; }
    else if (id === 'forma') { p.forma = v; dim(); }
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
    const c = melhor.coords; p.lat = c.latitude; p.lon = c.longitude; p.alt = c.altitude; p.prec = c.accuracy;
    if (p.status === 'P') p.status = 'A';
    salvar(); const el = $('#gpsTxt'); if (el) el.textContent = `${fmt(p.lat, 6)}, ${fmt(p.lon, 6)} · alt. ${fmt(p.alt, 0)} m (±${fmt(p.prec, 0)} m)`;
    toast(`Posição gravada (±${fmt(c.accuracy, 0)} m)`);
  }
}

// --- mapa / navegação ---
let heading = null, navAlvo = null, navPos = null;
function onOri(e) {
  let h = null;
  if (e.webkitCompassHeading != null) h = e.webkitCompassHeading;
  else if (e.absolute && e.alpha != null) h = 360 - e.alpha;
  if (h != null) { heading = h; atualizarSeta(); }
}
function distRumo(a, b) {
  const R = 6371000, r = Math.PI / 180, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r;
  const h = Math.sin(dla / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlo / 2) ** 2;
  const y = Math.sin(dlo) * Math.cos(b[0] * r), x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos(dlo);
  return [2 * R * Math.asin(Math.sqrt(h)), (Math.atan2(y, x) / r + 360) % 360];
}
const card8 = g => ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(g / 45) % 8];
function atualizarSeta() {
  if (!navAlvo || !navPos) return;
  const [d, rumo] = distRumo(navPos, navAlvo), s = $('#seta'); if (!s) return;
  s.style.transform = `rotate(${heading != null ? rumo - heading : rumo}deg)`;
  $('#dist').textContent = d >= 1000 ? fmt(d / 1000, 2) + ' km' : fmt(d, 0) + ' m';
  $('#rumo').textContent = `Rumo ${fmt(rumo, 0)}° ${card8(rumo)}${heading != null ? ' · seta segue a bússola' : ' · seta em relação ao Norte'}${d < 10 ? ' — você chegou!' : ''}`;
}
function aNav(p) {
  navAlvo = p.latAlvo != null ? [p.latAlvo, p.lonAlvo] : p.lat != null ? [p.lat, p.lon] : null; navPos = null; heading = null;
  app.innerHTML = `<div class="card">${navAlvo ? `<div class="nav-big"><div class="arrow"><svg id="seta" viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z" fill="#ff6b00" stroke="#fff" stroke-width="1.2"/></svg></div>
      <div><div class="dist" id="dist">…</div><div class="mut" id="rumo">Aguardando GPS</div><div class="mut" id="prec"></div></div></div>`
      : '<p style="margin:0">Parcela sem ponto programado. Ao chegar no centro, toque em <b>Gravar posição</b>.</p><p class="mut" id="prec"></p>'}</div>
    <div id="map" class="map"></div>
    <div class="grid2" style="margin-top:10px"><button class="btn g" id="gps">Gravar posição</button>
      ${navAlvo ? `<a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${navAlvo[0]},${navAlvo[1]}">Rota no Google Maps</a>` : '<span></span>'}</div>`;
  mapa = criarMapa($('#map'));
  S.parcelas.filter(q => q.chave === p.chave && (q.lat ?? q.latAlvo) != null).forEach(q => {
    L.circleMarker([q.lat ?? q.latAlvo, q.lon ?? q.lonAlvo], { radius: q.id === p.id ? 14 : 9, color: q.id === p.id ? '#ff6b00' : '#123d2a', weight: 3, fillColor: corStatus(q.status), fillOpacity: 1 }).addTo(mapa).bindTooltip(String(q.nm), { permanent: true, direction: 'center', className: 'lbl' });
  });
  if (navAlvo) { mapa.setView(navAlvo, 17); L.circle(navAlvo, { radius: Math.sqrt(areaParcela(p) / Math.PI), color: '#ff6b00', weight: 2, fill: false, dashArray: '6 6' }).addTo(mapa); }
  let eu = null, circ = null, linha = null, primeira = true;
  if (navigator.geolocation) watchId = navigator.geolocation.watchPosition(pos => {
    const c = pos.coords; navPos = [c.latitude, c.longitude];
    if (!eu) { eu = L.circleMarker(navPos, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(mapa); circ = L.circle(navPos, { radius: c.accuracy, color: '#1a73e8', weight: 1, fillOpacity: .12 }).addTo(mapa); }
    else { eu.setLatLng(navPos); circ.setLatLng(navPos).setRadius(c.accuracy); }
    if (navAlvo) { if (linha) linha.setLatLngs([navPos, navAlvo]); else linha = L.polyline([navPos, navAlvo], { color: '#ff6b00', weight: 3 }).addTo(mapa); }
    if (primeira) { primeira = false; mapa.fitBounds(navAlvo ? [navPos, navAlvo] : [navPos], { padding: [50, 50], maxZoom: 18 }); }
    const pr = $('#prec'); if (pr) pr.textContent = `Precisão GPS ±${fmt(c.accuracy, 0)} m`;
    atualizarSeta();
  }, err => { const r = $('#prec'); if (r) r.textContent = 'GPS: ' + (err.code === 1 ? 'permissão negada' : 'sem sinal'); }, { enableHighAccuracy: true, maximumAge: 2000 });
  window.addEventListener('deviceorientationabsolute', onOri); window.addEventListener('deviceorientation', onOri);
  $('#gps').onclick = () => gravarGPS(p);
}

// --- coleta de covas ---
const codsDe = c => [c.cod1, c.cod2, c.cod3].filter(Boolean);
const rotulo = c => `${c.fila}/${c.cova}/${c.fuste}`;
const ordem = (a, b) => a.fila - b.fila || a.cova - b.cova || a.fuste - b.fuste;
function contAlturas(lista) {
  const normais = lista.filter(c => c.dap > 0 && codsDe(c).every(x => x === 'N'));
  const dom = lista.filter(c => codsDe(c).includes('D')), queb = lista.filter(c => codsDe(c).includes('Q'));
  const semH = l => l.filter(c => !(c.altura > 0));
  return { norm: normais.filter(c => c.altura > 0).length, dom: dom.length, domH: dom.length - semH(dom).length, queb: queb.length, quebH: queb.length - semH(queb).length, domSem: semH(dom), quebSem: semH(queb) };
}
// fustes que ainda precisam de altura (dominantes e quebradas), em ordem de fila/cova/fuste
const pendentesAltura = lista => lista.filter(c => !(c.altura > 0) && codsDe(c).some(x => x === 'D' || x === 'Q')).sort(ordem);
function pendencias(p) {
  const l = covasDe(p.id), a = contAlturas(l), P = S.params, out = [];
  if (!l.length) out.push('Nenhuma cova registrada');
  if (!p.equipe) out.push('Equipe não informada');
  if (p.lat == null) out.push('Posição GPS não gravada');
  if (a.norm < P.alturasMedir) out.push(`Alturas normais (sem código): ${a.norm} de ${P.alturasMedir}`);
  if (a.dom < P.dominantes) out.push(`Dominantes identificados: ${a.dom} de ${P.dominantes}`);
  if (a.domSem.length) out.push(`Dominantes sem altura: ${a.domSem.map(rotulo).join(', ')}`);
  const domErr = l.filter(c => codsDe(c).includes('D') && codsDe(c).some(x => x !== 'D' && x !== 'N'));
  if (domErr.length) out.push(`Dominante com outro código (só árvore normal pode ser dominante): ${domErr.map(rotulo).join(', ')}`);
  if (a.quebSem.length) out.push(`Quebradas sem altura: ${a.quebSem.map(rotulo).join(', ')}`);
  return out;
}
const proximaPos = lista => { if (!lista.length) return { fila: 1, cova: 1, fuste: 1 }; const u = lista[lista.length - 1]; return { fila: u.fila, cova: u.cova + 1, fuste: 1 }; };
let edita = null;
function aCovas(p) {
  const lista = covasDe(p.id); lista.sort(ordem);
  const ehCap = S.params.capdap === 'C';
  let pos = proximaPos(lista), cods = ['N'];
  if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(w => { wake = w; w.addEventListener('release', () => wake = null); }).catch(() => {});
  app.innerHTML = `<div class="pos">${['fila', 'cova', 'fuste'].map(k => `<div class="step"><span>${k[0].toUpperCase() + k.slice(1)}</span><div class="v"><button data-m="${k}" aria-label="menos">−</button><b id="v_${k}"></b><button data-p="${k}" aria-label="mais">+</button></div></div>`).join('')}</div>
    <div class="card"><p class="mut" id="modo" style="margin:0 0 8px;font-weight:700"></p><div class="grid2">
      <label class="f num">${ehCap ? 'CAP (cm)' : 'DAP (cm)'}<input id="med" inputmode="${S.params.autoDec !== false ? 'numeric' : 'decimal'}" autocomplete="off" enterkeyhint="next"></label>
      <label class="f num"><span>Altura (m) <span id="altCod" class="codAt"></span></span><input id="alt" inputmode="${S.params.autoDec !== false ? 'numeric' : 'decimal'}" autocomplete="off" enterkeyhint="done"></label></div>
      <p class="mut" id="conv" style="margin:6px 0 0"></p><div id="avisos"></div>
      <button class="btn pri w" id="salvar" style="min-height:64px;font-size:20px;margin-top:10px">Salvar e próxima cova</button>
      <div class="grid3" style="margin-top:8px"><button class="btn sm" id="fuste">+ Fuste</button><button class="btn sm" id="fila">Nova fila</button><button class="btn sm" id="sair" hidden>Sair da edição</button><button class="btn sm dan" id="cancel" hidden>Excluir</button></div>
      <div class="grid2" id="insBox" style="margin-top:8px" hidden><button class="btn sm" id="insCova">Inserir cova antes desta</button><button class="btn sm" id="insFuste">Inserir fuste nesta cova</button></div>
      <h2 style="margin-top:14px">Códigos <span class="mut">(até 3)</span></h2>
      <div class="codes" id="chips">${LS.codigos.map(c => `<button class="chip" data-c="${esc(c.cd)}" title="${esc(c.dc)}" aria-label="${esc(c.cd + ' ' + c.dc)}">${esc(c.cd)}</button>`).join('')}</div>
      <p class="mut" id="legenda" style="margin:6px 0 0"></p>
      <label class="f" style="margin-top:10px">Nota<input id="nota" autocomplete="off"></label>
      <div class="counter" id="cont"></div></div>
    <div class="card" id="pend" hidden></div>
    <button class="btn g w" id="idDom" style="margin-bottom:12px">Finalizar CAPs e identificar dominantes</button>
    <div class="card" style="padding:8px"><div class="scroll"><table class="tb"><thead><tr><th>F/C/Fu</th><th>${ehCap ? 'CAP' : 'DAP'}</th><th>DAP</th><th>Alt</th><th>Cód</th></tr></thead><tbody id="tb"></tbody></table></div>
      <p class="mut" style="margin:6px">Toque numa linha para corrigir.</p></div>
    ${p.status === 'F' ? `<div class="card"><b>Parcela finalizada</b> em ${esc(p.dtFim || '')}.</div>` : '<button class="btn pri w" id="finalizar" style="min-height:64px;font-size:20px">Finalizar parcela</button>'}`;
  const med = $('#med'), alt = $('#alt');
  const pintaPos = () => { for (const k of ['fila', 'cova', 'fuste']) $('#v_' + k).textContent = pos[k]; };
  const exigeDap = () => cods.every(c => (codigo(c) || { exigeDap: true }).exigeDap);
  const pintaChips = () => {
    document.querySelectorAll('#chips .chip').forEach(b => b.classList.toggle('on', cods.includes(b.dataset.c)));
    const ex = exigeDap(); med.disabled = !ex; if (!ex) med.value = '';
    $('#legenda').textContent = cods.map(c => `${c} = ${(codigo(c) || { dc: '?' }).dc}`).join(' · ');
    // código da árvore ao lado da altura, para não precisar rolar até os códigos
    const cs = cods.filter(c => c !== 'N');
    $('#altCod').innerHTML = cs.length ? cs.map(c => `<b class="${c === 'D' ? 'd' : c === 'Q' ? 'q' : ''}" title="${esc((codigo(c) || { dc: '' }).dc)}">${esc(c)} <small>${esc((codigo(c) || { dc: '' }).dc)}</small></b>`).join('') : '<b class="n">Normal</b>';
    validar();
  };
  const pintaCont = () => {
    const a = contAlturas(lista), m = S.params.alturasMedir, d = S.params.dominantes;
    $('#cont').innerHTML = `<span class="pill ${a.norm >= m ? 'F' : 'A'}">Alt. normais ${a.norm}/${m}</span><span class="pill ${a.dom >= d && a.domH >= a.dom ? 'F' : 'A'}">Dominantes ${a.domH}/${d}</span>${a.queb ? `<span class="pill ${a.quebH >= a.queb ? 'F' : 'A'}">Quebradas ${a.quebH}/${a.queb}</span>` : ''}<span class="pill">${lista.length} fustes</span>`;
    const pend = pendentesAltura(lista), el = $('#pend'); el.hidden = !pend.length;
    el.innerHTML = pend.length ? `<h2>Alturas pendentes (${pend.length})</h2><p class="mut" style="margin-top:0">Toque em qualquer uma para medir a altura, na ordem que preferir.</p><div class="chips">${pend.map(c => `<button class="chip" data-h="${esc(c.id)}">${rotulo(c)} <small>${codsDe(c).filter(x => x === 'D' || x === 'Q').join('')} · ${ehCap ? 'CAP' : 'DAP'} ${fmt(ehCap ? c.cap : c.dap, 1)}</small></button>`).join('')}</div>` : '';
  };
  const pintaTabela = () => {
    $('#tb').innerHTML = lista.slice().reverse().slice(0, 80).map(c => `<tr data-id="${esc(c.id)}" class="${c.id === edita ? 'sel' : ''}"><td>${rotulo(c)}</td><td>${fmt(ehCap ? c.cap : c.dap, 1)}</td><td>${fmt(c.dap, 1)}</td><td>${fmt(c.altura, 1)}</td><td>${esc(codsDe(c).join(' '))}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhuma cova ainda.</td></tr>';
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
  // inserir: { tipo: 'cova' | 'fuste' } — cova esquecida no meio da parcela
  let inserir = null;
  const modoEdicao = on => {
    $('#salvar').textContent = inserir ? (inserir.tipo === 'cova' ? 'Salvar cova inserida' : 'Salvar fuste inserido') : on ? 'Salvar e próxima' : 'Salvar e próxima cova';
    $('#fuste').hidden = $('#fila').hidden = on || !!inserir; $('#sair').hidden = !(on || inserir); $('#cancel').hidden = !on;
    $('#insBox').hidden = !on;
    $('#modo').textContent = inserir ? (inserir.tipo === 'cova' ? `Inserindo nova cova ${pos.fila}/${pos.cova} · as covas seguintes passam a ser ${pos.cova + 1}, ${pos.cova + 2}…` : `Inserindo fuste ${pos.fila}/${pos.cova}/${pos.fuste}`) : on ? `Editando ${pos.fila}/${pos.cova}/${pos.fuste}` : '';
  };
  function carregarEdicao(c, focoAlt) {
    edita = c.id; pos = { fila: c.fila, cova: c.cova, fuste: c.fuste };
    const f1 = v => v == null ? '' : (S.params.autoDec !== false ? Number(v).toFixed(1) : String(v));
    med.value = f1(ehCap ? c.cap : c.dap); alt.value = f1(c.altura); $('#nota').value = c.nota || '';
    cods = codsDe(c); if (!cods.length) cods = ['N'];
    modoEdicao(true); pintaPos(); pintaChips(); pintaTabela();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (focoAlt) setTimeout(() => { alt.focus(); alt.select(); }, 250);
  }
  function limpar(novaPos) {
    edita = null; inserir = null; med.value = ''; alt.value = ''; $('#nota').value = ''; cods = ['N'];
    pos = novaPos || proximaPos(lista); modoEdicao(false); pintaPos(); pintaChips(); pintaTabela(); pintaCont();
  }
  function salvarCova() {
    const ex = exigeDap(), v = num(med.value);
    if (ex && v == null) { toast(`Informe o ${ehCap ? 'CAP' : 'DAP'} ou marque um código sem CAP (ex.: F)`); med.focus(); return; }
    if (!(inserir && inserir.tipo === 'cova') && lista.some(c => c.id !== edita && c.fila === pos.fila && c.cova === pos.cova && c.fuste === pos.fuste)) { toast('Já existe essa fila/cova/fuste. Toque na linha para editar.'); return; }
    const dados = {
      fila: pos.fila, cova: pos.cova, fuste: pos.fuste,
      cap: ex && v != null ? (ehCap ? v : +(v * Math.PI).toFixed(1)) : null,
      dap: ex && v != null ? (ehCap ? v / Math.PI : v) : null,
      altura: num(alt.value), cod1: cods[0] || null, cod2: cods[1] || null, cod3: cods[2] || null,
      nota: $('#nota').value.trim(), ts: agora()
    };
    if (edita) {
      const atual = lista.find(c => c.id === edita); Object.assign(atual, dados); lista.sort(ordem); salvar();
      // segue para a próxima cova da sequência da fila (fila/cova/fuste)
      const prox = lista.find(c => ordem(c, atual) > 0);
      if (prox) { pintaCont(); carregarEdicao(prox, true); toast(`Salvo ${rotulo(atual)} → próxima: ${rotulo(prox)}`); }
      else { limpar(); toast('Fim da parcela: última cova atualizada'); }
      return;
    }
    if (inserir) {
      // cova inserida: todas as covas a partir desta (em qualquer fila) andam um número
      if (inserir.tipo === 'cova') lista.forEach(c => { if (c.cova >= pos.cova) c.cova++; });
      const ins = inserir; lista.push(Object.assign({ id: uid() }, dados)); lista.sort(ordem); salvar();
      toast(ins.tipo === 'cova' ? `Cova ${pos.fila}/${pos.cova} inserida · seguintes renumeradas` : `Fuste ${rotulo(dados)} inserido`);
      limpar(); return;
    }
    lista.push(Object.assign({ id: uid() }, dados)); lista.sort(ordem);
    if (p.status === 'P') p.status = 'A';
    salvar(); limpar({ fila: pos.fila, cova: pos.cova + 1, fuste: 1 }); med.focus();
  }
  app.onclick = e => {
    const m = e.target.closest('[data-m]'), pl = e.target.closest('[data-p]'), ch = e.target.closest('[data-c]'), tr = e.target.closest('tr[data-id]'), h = e.target.closest('[data-h]');
    if (m) { pos[m.dataset.m] = Math.max(1, pos[m.dataset.m] - 1); pintaPos(); }
    else if (pl) { pos[pl.dataset.p]++; pintaPos(); }
    else if (ch) {
      const c = ch.dataset.c;
      if (cods.includes(c)) cods = cods.filter(x => x !== c);
      else if (c === 'D' && cods.some(x => x !== 'N')) toast('Dominante só pode ser árvore normal (sem outro código).');
      else if (c !== 'N' && cods.includes('D')) toast('Árvore dominante não pode ter outro código. Tire o D primeiro.');
      else { if (c === 'N') cods = []; else cods = cods.filter(x => x !== 'N'); if (cods.length < 3) cods.push(c); else toast('Máximo de 3 códigos'); }
      pintaChips();
    } else if (tr) { const c = lista.find(x => x.id === tr.dataset.id); if (c) carregarEdicao(c); }
    else if (h) { const c = lista.find(x => x.id === h.dataset.h); if (c) carregarEdicao(c, true); }
  };
  $('#salvar').onclick = salvarCova;
  const fz = $('#finalizar'); if (fz) fz.onclick = () => finalizarParcela(p);
  $('#fuste').onclick = () => {
    if (!lista.length) return;
    const u = lista[lista.length - 1];
    pos = { fila: u.fila, cova: u.cova, fuste: Math.max(...lista.filter(c => c.fila === u.fila && c.cova === u.cova).map(c => c.fuste)) + 1 };
    pintaPos(); med.focus();
  };
  // nova fila: a numeração das covas continua (não volta para 1)
  $('#fila').onclick = () => { pos = { fila: pos.fila + 1, cova: pos.cova, fuste: 1 }; pintaPos(); med.focus(); };
  $('#sair').onclick = () => limpar();
  const comecarInsercao = tipo => {
    const c = lista.find(x => x.id === edita); if (!c) return;
    edita = null; inserir = { tipo };
    pos = tipo === 'cova' ? { fila: c.fila, cova: c.cova, fuste: 1 } : { fila: c.fila, cova: c.cova, fuste: Math.max(...lista.filter(x => x.fila === c.fila && x.cova === c.cova).map(x => x.fuste)) + 1 };
    med.value = ''; alt.value = ''; $('#nota').value = ''; cods = ['N'];
    modoEdicao(false); pintaPos(); pintaChips(); pintaTabela(); setTimeout(() => med.focus(), 100);
  };
  $('#insCova').onclick = () => comecarInsercao('cova');
  $('#insFuste').onclick = () => comecarInsercao('fuste');
  $('#cancel').onclick = () => {
    const i = lista.findIndex(c => c.id === edita); if (i < 0) return;
    const copia = lista.map(c => Object.assign({}, c));          // para desfazer
    const [rem] = lista.splice(i, 1);
    // renumera: fustes da mesma cova; se a cova sumiu, as covas seguintes; se a fila ficou vazia, as filas seguintes
    const mesmaCova = lista.filter(c => c.fila === rem.fila && c.cova === rem.cova);
    if (mesmaCova.length) mesmaCova.forEach(c => { if (c.fuste > rem.fuste) c.fuste--; });
    else {
      lista.forEach(c => { if (c.cova > rem.cova) c.cova--; });
      if (!lista.some(c => c.fila === rem.fila)) lista.forEach(c => { if (c.fila > rem.fila) c.fila--; });
    }
    lista.sort(ordem); salvar(); limpar();
    toast(`${rotulo(rem)} excluída · numeração atualizada`, () => { lista.splice(0, lista.length, ...copia); salvar(); limpar(); });
  };
  $('#idDom').onclick = async () => {
    const n = S.params.dominantes;
    const eleg = lista.filter(c => c.dap > 0 && (ehNormal(c) || codsDe(c).every(x => x === 'D' || x === 'N'))).sort((a, b) => b.dap - a.dap);
    if (!eleg.length) return toast('Nenhuma árvore apta a dominante.');
    const sel = eleg.slice(0, n);
    if (lista.some(c => codsDe(c).includes('D')) && !(await confirmar(`Remarcar os ${n} dominantes pelos maiores ${ehCap ? 'CAPs' : 'DAPs'}? As marcações D atuais serão substituídas.`, 'Remarcar'))) return;
    const setC = (c, l) => { l = l.slice(0, 3); c.cod1 = l[0] || null; c.cod2 = l[1] || null; c.cod3 = l[2] || null; };
    lista.forEach(c => { if (codsDe(c).includes('D') && !sel.includes(c)) { const l = codsDe(c).filter(x => x !== 'D'); setC(c, l.length ? l : ['N']); } });
    sel.forEach(c => { if (!codsDe(c).includes('D')) setC(c, ['D'].concat(codsDe(c).filter(x => x !== 'N'))); });
    salvar();
    toast(`${sel.length} dominantes: ${sel.map(rotulo).join(', ')}${sel.length < n ? ' (faltam árvores aptas)' : ''}`);
    limpar();
    const el = $('#pend'); if (!el.hidden) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  // ponto automático: o usuário digita só números e o app coloca uma casa decimal (455 → 45.5)
  const autoPonto = el => {
    if (S.params.autoDec === false) return;
    const d = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    el.value = !d ? '' : d.length === 1 ? '0.' + d : d.slice(0, -1) + '.' + d.slice(-1);
  };
  // ao tocar no campo, seleciona tudo: o número digitado substitui o anterior
  med.onfocus = alt.onfocus = e => setTimeout(() => { try { e.target.select(); } catch (er) {} }, 0);
  med.oninput = () => { autoPonto(med); validar(); };
  alt.oninput = () => { autoPonto(alt); validar(); };
  med.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (edita) salvarCova(); else alt.focus(); } };
  alt.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); salvarCova(); } };
  edita = null; limpar(pos);
}

// --- resumo da parcela ---
function estat(p) {
  const l = covasDe(p.id), a = areaParcela(p), tem = (c, x) => codsDe(c).includes(x);
  const vivos = l.filter(c => c.dap > 0 && !tem(c, 'M')), ds = vivos.map(c => c.dap), hs = l.map(c => c.altura).filter(x => x > 0);
  const media = v => v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  const h = contAlturas(l);
  return { reg: l.length, filas: new Set(l.map(c => c.fila)).size, covas: new Set(l.map(c => c.fila + '/' + c.cova)).size, fustes: vivos.length,
    falhas: l.filter(c => tem(c, 'F')).length, mortas: l.filter(c => tem(c, 'M')).length,
    dap: media(ds), h: media(hs), nh: hs.length, hNorm: h.norm, hDom: h.domH,
    nha: a ? vivos.length / a * 10000 : null, area: a };
}
async function finalizarParcela(p) {
  const pend = pendencias(p);
  if (pend.length && !(await confirmar('As informações desta parcela estão incompletas:', 'Finalizar mesmo assim', true, pend, 'Deseja finalizar a parcela mesmo assim?'))) return;
  p.status = 'F'; p.dtFim = agora(); salvar(); toast(`Parcela ${p.nm} finalizada ✓`); jorFinalizouParcela(p);
  if (p.prog) ir('#pf=' + p.prog.m + '~' + p.projId + '~' + p.tipo); else ir('#t=' + encodeURIComponent(p.chave));
}
function aResumo(p) {
  const e = estat(p), pend = pendencias(p);
  app.innerHTML = `<div class="kpis">
      ${[['Filas', e.filas, 0], ['Covas', e.covas, 0], ['Fustes', e.reg, 0, 'total'], ['Fustes vivos', e.fustes, 0], ['Falhas', e.falhas, 0, 'indivíduos'], ['Mortas', e.mortas, 0, 'indivíduos'],
        ['Alturas coletadas', e.nh, 0, 'total'], ['Alturas normais', null, 0, 'sem código', `${e.hNorm}/${S.params.alturasMedir}`], ['Alturas dominantes', null, 0, 'código D', `${e.hDom}/${S.params.dominantes}`], ['Altura média', e.h, 1, 'm'],
        ['DAP médio', e.dap, 1, 'cm'], ['Fustes por ha', e.nha, 0]]
        .map(([n, v, d, u, txt]) => `<div class="kpi"><span>${n}</span><div class="big">${txt || fmt(v, d)}</div><span>${u || '&nbsp;'}</span></div>`).join('')}</div>
    <div class="card" style="margin-top:12px"><h2>Checagem antes de concluir</h2>
      ${pend.length ? `<ul style="margin:0;padding-left:20px;color:var(--warn);font-weight:600">${pend.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p style="margin:0;color:var(--ok);font-weight:700">✓ Tudo completo: GPS, equipe, alturas normais, dominantes e quebradas.</p>'}</div>
    ${p.status === 'F'
      ? `<div class="card"><b>Parcela concluída</b> em ${esc(p.dtFim || '')}.</div><button class="btn w" id="reabrir">Reabrir parcela</button>`
      : '<button class="btn pri w" id="concluir" style="min-height:64px">Finalizar parcela</button>'}`;
  const c = $('#concluir'), r = $('#reabrir');
  if (c) c.onclick = () => finalizarParcela(p);
  if (r) r.onclick = () => { p.status = 'A'; salvar(); render(); };
}

// ---------- importação manual (reserva, quando não há internet) ----------
let modoArq = 'cadastro';
function escolherArquivo(modo) { modoArq = modo; const a = $('#arq'); a.value = ''; a.click(); }
$('#arq').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    if (modoArq === 'backup' || f.name.toLowerCase().endsWith('.json')) {
      const d = JSON.parse(await f.text());
      if (!d.parcelas) throw new Error('Arquivo de backup inválido');
      if (!(await confirmar(`Restaurar backup com ${d.parcelas.length} parcelas? Os dados atuais serão substituídos.`, 'Restaurar', true))) return;
      S = Object.assign(NOVO(), d); S.params = Object.assign(NOVO().params, d.params || {}); if (!d.v || d.v < 3) migrarV3(d);
      salvar(); toast('Backup restaurado'); ir('#'); return;
    }
    let linhas;
    if (/\.(txt|tsv|csv)$/i.test(f.name)) { const t = await f.text(); linhas = t.includes('\t') ? tsvLinhas(t) : t.split(/\r?\n/).filter(Boolean).map(l => l.split(';')); }
    else { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', raw: false }); linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }); }
    CAD = Object.assign({ hash: 'manual', data: agora() }, parseCadastro(linhas)); dbPut('cadastro', CAD);
    toast(`Cadastro importado: ${CAD.talhoes.length} talhões`); ir('#');
  } catch (err) { toast('Erro: ' + err.message); }
};

// ---------- exportação no modelo da planilha de inventário ----------
const COLS = ['CD_FAZENDA', 'CD_PROJETO', 'CD_TALHAO', 'NM_PARCELA', 'DC_TIPO_PARCELA', 'DC_FORMA_PARCELA', 'NM_AREA_PARCELA', 'NM_LARG_PARCELA', 'NM_COMP_PARCELA', 'NM_DEC_LAR_PARCELA', 'NM_DEC_COM_PARCELA', 'DT_INICIAL', 'DT_FINAL', 'CD_EQUIPE', 'NM_LATITUDE', 'NM_LONGITUDE', 'NM_ALTITUDE', 'DC_MATERIAL', 'TX_OBSERVACAO', 'NM_FILA', 'NM_COVA', 'NM_FUSTE', 'NM_DAP_ANT', 'NM_ALTURA_ANT', 'NM_CAP_DAP1', 'NM_DAP2', 'NM_DAP', 'NM_ALTURA', 'CD_01', 'CD_02', 'CD_03', 'NM_NOTA', 'DC_MAT_GEN'];
const LARG = [12.75, 12.25, 11.63, 13.25, 17.75, 20.25, 19.13, 18, 20, 22.25, 23.38, 14, 14, 18, 14, 14, 13, 13, 15, 9, 9, 9, 12, 14, 14, 10, 12, 12, 8, 8, 8, 10, 12];
function serialExcel(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/); if (!m) return null;
  return (Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) - Date.UTC(1899, 11, 30)) / 86400000;
}
const cel = v => v == null || v === '' ? null : typeof v === 'number' ? { t: 'n', v } : { t: 's', v: String(v) };
function linhasFazenda(projId, soIds) {
  const ps = S.parcelas.filter(p => p.projId === projId && covasDe(p.id).length && (!soIds || soIds.includes(p.id))).sort((a, b) => a.chave.localeCompare(b.chave) || a.nm - b.nm);
  const aoa = [COLS.map(c => ({ t: 's', v: c }))];
  const pid = /^\d+$/.test(projId) ? +projId : projId;
  for (const p of ps) {
    const tc = talhaoCad(p.chave), matgen = (tc && tc.matgen) || (p.tal && p.tal.matgen) || null;
    const di = serialExcel(p.dtIni), df = serialExcel(p.dtFim || p.dtIni);
    const area = areaParcela(p);
    const cab = [cel(pid), cel(pid), cel(p.chave), cel(+p.nm), cel(p.tipo || 'IPC'), cel(p.forma === 'R' ? 'Retangular' : 'Circular'),
      cel(Math.round(area * 100) / 100), cel(p.forma === 'R' ? num(p.larg) || 0 : 0), cel(p.forma === 'R' ? num(p.comp) || 0 : 0), cel(num(p.decLar) ?? 0), cel(0),
      di == null ? null : { t: 'n', v: di, z: 'dd/mm/yyyy' }, df == null ? null : { t: 'n', v: df, z: 'dd/mm/yyyy' }, cel(p.equipe || ''),
      { t: 'n', v: p.lat != null ? Math.round(p.lat * 1e6) : 0, z: '#,##0' }, { t: 'n', v: p.lon != null ? Math.round(p.lon * 1e6) : 0, z: '#,##0' }, cel(p.alt != null ? Math.round(p.alt) : 0),
      null, cel(p.obs || null)];
    for (const c of covasDe(p.id).slice().sort(ordem)) {
      const cs = codsDe(c), medido = S.params.capdap === 'C' ? c.cap : c.dap;
      aoa.push(cab.concat([cel(c.fila), cel(c.cova), cel(c.fuste), cel(0), cel(0), cel(medido ?? 0), null,
        c.dap != null ? { t: 'n', v: c.dap, z: '#,##0.00' } : cel(0), cel(c.altura ?? 0), cel(cs[0] || null), cel(cs[1] || null), cel(cs[2] || null), cel(c.nota || null), cel(matgen)]));
    }
  }
  return { aoa, ps };
}
function nomeArquivo(projId, ps) {
  const tps = [...new Set((ps || []).map(p => p.tipo))];
  const n = semAcento(nomeProj(projId)).replace(/\s+-\s+[A-Z]{2,4}$/i, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase();
  return `${hoje().replace(/-/g, '')}_UA_${tps.length === 1 ? tps[0] : (S.params.inventario || 'IPC')}_${n || projId}.xlsx`;
}
function planilha(aoa) {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = LARG.map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Planilha1');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}
async function exportarFazenda(projId) {
  const { aoa, ps } = linhasFazenda(projId);
  if (!ps.length) return toast('Nenhuma parcela com covas nesta fazenda.');
  const abertas = ps.filter(p => p.status !== 'F');
  if (abertas.length && !(await confirmar(`${abertas.length} parcela(s) ainda não concluída(s): ${abertas.map(p => p.chave + ' P' + p.nm).join(', ')}.`, 'Exportar assim mesmo'))) return;
  baixar(planilha(aoa), nomeArquivo(projId, ps));
  toast(`Exportado: ${ps.length} parcelas, ${aoa.length - 1} fustes`);
}
let ultimoArquivo = null;
function baixar(dados, nome, tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const blob = dados instanceof Blob ? dados : new Blob([dados], { type: tipo });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
  ultimoArquivo = new File([blob], nome, { type: blob.type });
}
async function compartilhar() {
  if (!ultimoArquivo) return toast('Exporte uma fazenda primeiro.');
  try {
    if (navigator.canShare && navigator.canShare({ files: [ultimoArquivo] })) await navigator.share({ files: [ultimoArquivo], title: ultimoArquivo.name });
    else toast('Compartilhamento indisponível; use o arquivo baixado.');
  } catch (e) {}
}

// ---------- menu / parâmetros ----------
function vMenu() {
  const P = S.params;
  topo('Configurações', '', true);
  const fazs = [...new Set(S.parcelas.filter(p => covasDe(p.id).length).map(p => p.projId))];
  app.innerHTML = `<div class="card"><label class="f">E-mail para enviar os dados<input id="email" type="email" inputmode="email" value="${esc(P.email || '')}" placeholder="${esc((PROG && PROG.email) || 'nome@empresa.com.br')}"></label>
      ${!P.email && PROG && PROG.email ? `<p class="mut" style="margin:6px 0 0">Em branco, usa o e-mail definido pelo escritório: ${esc(PROG.email)}</p>` : ''}</div>
    <div class="card"><div class="grid2"><button class="btn g" id="bk2">Fazer backup</button><button class="btn" id="rs">Restaurar backup</button></div>
      <button class="btn dan w" id="lp" style="margin-top:8px">Limpar dados…</button>
      <p class="mut" id="arm" style="margin-bottom:0">Os dados da coleta ficam só neste aparelho.</p></div>
    <div id="avanc" hidden><p class="mut">Opções avançadas</p>
    <div class="card"><h2>Exportar Excel (modelo da planilha de inventário)</h2>
      ${fazs.length ? `<div style="display:grid;gap:8px">${fazs.map(id => `<button class="btn g" data-x="${esc(id)}">${esc(nomeProj(id))}</button>`).join('')}</div>` : '<p class="mut" style="margin:0">Nenhuma coleta ainda.</p>'}
      <div class="grid2" style="margin-top:8px"><button class="btn" id="sh">Compartilhar último arquivo</button><button class="btn" id="bk">Backup (.json)</button></div></div>
    <div class="card"><h2>Cadastro, equipes e códigos</h2>
      <p class="mut" style="margin-top:0">Atualizados automaticamente sempre que o app abre com internet: o cadastro vem do banco de dados (atualizado pela administração), equipes e códigos dos arquivos do sistema.</p>
      <p style="margin:0 0 4px">Cadastro: <b>${CAD ? `${CAD.talhoes.length} talhões · ${Object.keys(CAD.projetos).length} fazendas` : 'não carregado'}</b> <span class="mut">${CAD ? '· ' + esc(CAD.data) : ''}</span></p>
      <p style="margin:0 0 4px">Equipes: <b>${LS.equipes.length}</b> <span class="mut">${esc(LS.dEq || '')}</span></p>
      <p style="margin:0 0 10px">Códigos: <b>${LS.codigos.map(c => c.cd).join(' ')}</b></p>
      <div class="grid2"><button class="btn pri" id="sync">Atualizar agora</button><button class="btn" id="imp">Importar arquivo</button></div></div>
    <div class="card"><h2>Coleta</h2><div class="grid2">
      <label class="f">Nº do coletor<input id="coletor" value="${esc(P.coletor)}"></label>
      <label class="f">Medida no campo<select id="capdap"><option value="C" ${P.capdap === 'C' ? 'selected' : ''}>CAP (cm)</option><option value="D" ${P.capdap === 'D' ? 'selected' : ''}>DAP (cm)</option></select></label>
      <label class="f">Alturas normais<input id="alturasMedir" inputmode="numeric" value="${esc(P.alturasMedir)}"></label>
      <label class="f">Dominantes<input id="dominantes" inputmode="numeric" value="${esc(P.dominantes)}"></label>
      <label class="f">Área padrão (m²)<input id="areaPadrao" inputmode="decimal" value="${esc(P.areaPadrao)}"></label>
      <label class="f">Inventário (nome do arquivo)<input id="inventario" value="${esc(P.inventario)}"></label>
      <label class="f">DAP mínimo (cm)<input id="dapMin" inputmode="decimal" value="${esc(P.dapMin)}"></label>
      <label class="f">Ponto automático no CAP e altura<select id="autoDec"><option value="1" ${P.autoDec !== false ? 'selected' : ''}>Ligado (455 → 45.5)</option><option value="0" ${P.autoDec === false ? 'selected' : ''}>Desligado (digitar o ponto)</option></select></label></div></div>
    </div>`;
  // opções avançadas escondidas: tocar 5 vezes no título "Configurações"
  let toques = 0, tT = null;
  $('#titulo').onclick = () => { toques++; clearTimeout(tT); tT = setTimeout(() => toques = 0, 1500); if (toques >= 5) { toques = 0; const a = $('#avanc'); a.hidden = !a.hidden; toast(a.hidden ? 'Opções avançadas ocultas' : 'Opções avançadas'); } };
  app.onchange = e => {
    const id = e.target.id, v = e.target.value;
    if (['coletor', 'capdap', 'inventario'].includes(id)) P[id] = v.trim() || P[id];
    else if (id === 'email') P.email = v.trim();
    else if (id === 'autoDec') P.autoDec = v === '1';
    else if (['dapMin', 'alturasMedir', 'dominantes', 'areaPadrao'].includes(id)) P[id] = num(v) ?? P[id];
    else return;
    salvar(); toast('Parâmetros salvos');
  };
  app.onclick = e => { const x = e.target.closest('[data-x]'); if (x) exportarFazenda(x.dataset.x); };
  $('#sh').onclick = compartilhar;
  $('#bk').onclick = $('#bk2').onclick = () => { baixar(JSON.stringify(S), `backup_inventario_${hoje()}.json`, 'application/json'); toast('Backup salvo na pasta Downloads'); };
  $('#sync').onclick = () => sincronizar(true);
  $('#imp').onclick = () => escolherArquivo('cadastro');
  $('#rs').onclick = () => escolherArquivo('backup');
  $('#lp').onclick = () => {
    const d = $('#dlg');
    d.innerHTML = `<h2 style="margin-top:0">Limpar dados</h2><p class="mut">Exporte antes. Esta ação não pode ser desfeita.</p>
      <div style="display:grid;gap:8px"><button class="btn" data-l="fin">Apagar parcelas concluídas</button><button class="btn dan" data-l="tudo">Apagar todas as coletas</button><button class="btn" data-l="">Cancelar</button></div>`;
    d.onclick = async e => {
      const b = e.target.closest('[data-l]'); if (!b) return; d.close();
      if (b.dataset.l === 'fin') { S.parcelas.filter(p => p.status === 'F').forEach(p => delete S.covas[p.id]); S.parcelas = S.parcelas.filter(p => p.status !== 'F'); salvar(); toast('Parcelas concluídas apagadas'); render(); }
      if (b.dataset.l === 'tudo' && await confirmar('Apagar TODAS as coletas deste aparelho?', 'Apagar tudo', true)) { const pr = S.params; S = NOVO(); S.params = pr; salvar(); toast('Coletas apagadas'); ir('#'); }
    };
    d.showModal();
  };
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { const el = $('#arm'); if (el) el.textContent += ` Uso: ${fmt(e.usage / 1048576, 1)} MB · ${S.parcelas.length} parcelas · ${Object.values(S.covas).reduce((s, l) => s + l.length, 0)} fustes.`; });
}

// ==================== JORNADA DA EQUIPE ====================
/* Registro do dia da equipe: deslocamento, em parcela e paradas (com motivo). Funciona sem internet e sobe para g_jornada. */
let JORCFG = null;   // { motivos } vindo do painel (g_config/jornada)
const apoiosJor = () => (JORCFG && JORCFG.apoio && JORCFG.apoio.length ? JORCFG.apoio : JOR.APOIO);
const motivosJor = () => (JORCFG && JORCFG.motivos && JORCFG.motivos.length ? JORCFG.motivos : JOR.MOTIVOS);
const chaveJor = (d, e) => `${d}|${e}`;
// a jornada do dia aberta com o nome antigo da equipe continua valendo depois da troca para o código
const jorHoje = () => { if (!S.params.equipe) return null; const J = S.jor || {}, d = hoje(); return J[chaveJor(d, S.params.equipe)] || Object.values(J).find(j => j.d === d && EQ.canon(j.e) === S.params.equipe) || null; };
const jorAtiva = () => { const j = jorHoje(); return j && j.ev.length && j.ev[j.ev.length - 1].k !== 'fim' ? j : null; };
const estadoJor = j => j && j.ev.length ? j.ev[j.ev.length - 1] : null;
function eventoJor(k, extra) {
  if (!S.params.equipe) return;
  S.jor = S.jor || {};
  const ch = chaveJor(hoje(), S.params.equipe), j = jorHoje() || (S.jor[ch] = { d: hoje(), e: S.params.equipe, ev: [] });
  const ev = Object.assign({ k, t: Date.now() }, extra || {});
  j.ev.push(ev); salvar(); agendarNuvem(1500);
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => { ev.la = +p.coords.latitude.toFixed(6); ev.lo = +p.coords.longitude.toFixed(6); salvar(); }, () => {}, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
  return j;
}
// automático: abrir uma parcela durante o deslocamento → "Em parcela"; finalizar → "Deslocamento"
function jorAbriuParcela(p) { const j = jorAtiva(), u = estadoJor(j); if (j && (u.k === 'desl' || u.k === 'apo')) { eventoJor('parc', { ref: `${p.chave} p${p.nm}` }); toast('Jornada: em parcela'); } }
function jorFinalizouParcela(p) { const j = jorAtiva(), u = estadoJor(j); if (j && u.k === 'parc') { eventoJor('desl'); toast('Jornada: deslocamento'); } }
// horários reais das parcelas da equipe no dia (início e fim de coleta)
const parcJor = (d, e) => S.parcelas.filter(p => EQ.canon(p.equipe) === EQ.canon(e) && p.status === 'F' && (p.dtIni || '').slice(0, 10) === d && p.dtFim).map(p => ({ di: p.dtIni, df: p.dtFim, ref: `${p.chave} p${p.nm}` }));
const sigJor = j => hashTxt(JSON.stringify([j.ev, j.placa || '', j.kmIni ?? null, j.kmFim ?? null]));
const jorPend = () => Object.values(S.jor || {}).filter(j => j.ev.length && j.nuvemSig !== sigJor(j)).length;
function enviarJor() {
  if (!FB || !FB.uid || !navigator.onLine) return;
  Object.values(S.jor || {}).filter(j => j.ev.length && j.nuvemSig !== sigJor(j)).forEach(j => {
    const sig = sigJor(j), id = `${j.d}_${String(j.e).replace(/[^\w-]+/g, '_')}_${FB.uid}`;
    subir('jor:' + id, () => FB.db.collection('jornada').doc(id).set({ uid: FB.uid, d: j.d, e: j.e, coletor: S.params.coletor || '', ev: j.ev.map(e => limpo(Object.assign({}, e))), placa: j.placa || '', kmIni: j.kmIni ?? null, kmFim: j.kmFim ?? null, ts: firebase.firestore.FieldValue.serverTimestamp() }), () => { if (sigJor(j) === sig) { j.nuvemSig = sig; dbPut('estado', S); } });
  });
}
async function lerJorCfg() {
  if (!FB || !FB.uid) return;
  try { const d = await FB.db.collection('config').doc('jornada').get(); if (d.exists) { JORCFG = d.data(); dbPut('jorcfg', JORCFG); } } catch (e) { console.warn('jorcfg', e); }
}
function cardJorHome() {
  const j = jorHoje(), u = estadoJor(j);
  if (!S.params.equipe) return '';
  if (!j || !j.ev.length) return `<button class="home" id="hJor" style="border-color:#8e24aa"><svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg><span><b>Iniciar jornada</b><small>Equipe ${esc(S.params.equipe)} · registrar deslocamentos e paradas do dia</small></span></button>`;
  if (u.k === 'fim') { const r = JOR.resumo(j.ev, null, parcJor(j.d, j.e)); return `<button class="home" id="hJor"><svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg><span><b>Jornada encerrada</b><small>${JOR.hm(r.ini)}–${JOR.hm(r.fim)} · em parcela ${JOR.dur(r.parc)} · paradas ${JOR.dur(r.par)}</small></span></button>`; }
  const es = JOR.ESTADOS[u.k];
  return `<button class="home" id="hJor" style="border-left:8px solid ${es.cor}"><svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg><span><b>Agora: ${esc(es.nome)}${u.m ? ' · ' + esc(u.m) : ''}</b><small>desde ${JOR.hm(u.t)} (${JOR.dur(Date.now() - u.t)}) · tocar para mudar</small></span></button>`;
}
// veículo da jornada: placa e KM inicial (ao iniciar) e KM final (ao encerrar)
const placaFmt = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
function dlgVeiculo({ titulo, placa, km, rotKm, minKm, botao, soKm }) {
  return new Promise(res => {
    const d = $('#dlg');
    d.innerHTML = `<h2 style="margin-top:0">${esc(titulo)}</h2>
      ${soKm ? '' : `<label class="f">Placa do veículo<input id="vPlaca" autocomplete="off" autocapitalize="characters" placeholder="ABC1D23" value="${esc(placa || '')}" style="text-transform:uppercase;font-size:22px;font-weight:800;letter-spacing:.04em"></label>`}
      <label class="f">${esc(rotKm)}<input id="vKm" inputmode="numeric" autocomplete="off" placeholder="ex.: 125430" value="${km ?? ''}" style="font-size:24px;font-weight:800"></label>
      ${minKm != null ? `<p class="mut" style="margin:0">KM inicial: ${minKm.toLocaleString('pt-BR')}</p>` : ''}<div id="vErr"></div>
      <div class="row" style="justify-content:flex-end;margin-top:12px;gap:8px"><button class="btn" data-r="0">Cancelar</button><button class="btn pri" data-r="1">${esc(botao)}</button></div>`;
    const fim = v => { d.close(); res(v); };
    d.onclick = e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      if (b.dataset.r === '0') return fim(null);
      const p = soKm ? placa : placaFmt($('#vPlaca').value), k = parseInt(String($('#vKm').value).replace(/\D/g, ''), 10);
      const err = !soKm && p.length < 7 ? 'Digite a placa completa (7 caracteres).' : !isFinite(k) ? 'Digite o KM do painel do veículo.' : minKm != null && k < minKm ? `O KM final não pode ser menor que o inicial (${minKm.toLocaleString('pt-BR')}).` : '';
      if (err) { $('#vErr').innerHTML = `<div class="alert">${esc(err)}</div>`; return; }
      fim({ placa: p, km: k });
    };
    d.oncancel = e => { e.preventDefault(); fim(null); };
    d.showModal(); setTimeout(() => { const el = soKm || placa ? $('#vKm') : $('#vPlaca'); if (el) el.focus(); }, 80);
  });
}
const cardVeiculo = j => `<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><span class="mut">Veículo</span><b style="display:block;font-size:20px;letter-spacing:.04em">${esc(j.placa || 'sem placa')}</b>
  <span class="mut">KM inicial ${j.kmIni != null ? j.kmIni.toLocaleString('pt-BR') : '–'}${j.kmFim != null ? ` · final ${j.kmFim.toLocaleString('pt-BR')} · <b>${(j.kmFim - j.kmIni).toLocaleString('pt-BR')} km rodados</b>` : ''}</span></div><button class="btn sm" id="jVeic">Corrigir</button></div>`;
// escolha com botões grandes: opções [k, motivo, título, explicação] → { k, m } ou null
function escolherJor(titulo, ops) {
  return new Promise(res => {
    const d = $('#dlg');
    d.innerHTML = `<h2 style="margin-top:0">${esc(titulo)}</h2><div style="display:grid;gap:8px">${ops.map((o, i) => `<button class="jb" data-i="${i}" style="--c:${o[0] === 'fim' ? '#5f6b66' : JOR.ESTADOS[o[0]].cor};min-height:72px"><b>${esc(o[2])}</b><small>${esc(o[3])}</small></button>`).join('')}</div>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-c="1">Cancelar</button></div>`;
    const fim = v => { d.close(); res(v); };
    d.onclick = e => { if (e.target.closest('[data-c]')) return fim(null); const b = e.target.closest('[data-i]'); if (b) { const o = ops[+b.dataset.i]; fim({ k: o[0], m: o[1] }); } };
    d.oncancel = e => { e.preventDefault(); fim(null); };
    d.showModal();
  });
}
// ---------- resumo do fechamento diário (texto para o WhatsApp; *negrito*) ----------
const hM = ms => { const m = Math.round((ms || 0) / 60000); return Math.floor(m / 60) + 'h' + p2(m % 60); };
function textoResumoDia(d, e, obs) {
  const j = S.jor && S.jor[chaveJor(d, e)], dataBr = d.split('-').reverse().join('/'), L = [];
  const r = j && j.ev.length ? JOR.resumo(j.ev, estadoJor(j).k === 'fim' ? null : Date.now(), parcJor(d, e)) : null;
  L.push('*FECHAMENTO DIÁRIO DE EQUIPE*', `Data: ${dataBr}`, `Equipe: ${EQ.canon(e)}`);
  const lid = EQ.lider(e) || S.params.coletor; if (lid) L.push(`Líder: ${lid}`);
  if (S.params.coletor && EQ.lider(e) && EQP.norm(S.params.coletor) !== EQP.norm(EQ.lider(e))) L.push(`Coletor: ${S.params.coletor}`);
  if (j && j.placa) L.push(`Veículo: ${j.placa}`);
  if (j && j.kmIni != null) L.push(`Odômetro inicial: ${j.kmIni.toLocaleString('pt-BR')}` + (j.kmFim != null ? ` · final: ${j.kmFim.toLocaleString('pt-BR')} · *${(j.kmFim - j.kmIni).toLocaleString('pt-BR')} km rodados*` : ''));
  if (r && r.ini) L.push(`Jornada: ${JOR.hm(r.ini)} às ${r.encerrada ? JOR.hm(r.fim) : '(em andamento)'} (${hM(r.total)})`, `Em parcela ${hM(r.parc)} · Deslocamento ${hM(r.desl)} · Apoio ${hM(r.apo)} · Paradas ${hM(r.par)}`);
  // produção: parcelas finalizadas no dia, por fazenda e talhão
  const ps = S.parcelas.filter(p => EQ.canon(p.equipe) === EQ.canon(e) && p.status === 'F' && (p.dtFim || p.dtIni || '').slice(0, 10) === d).sort((a, b) => (a.dtIni || '').localeCompare(b.dtIni || ''));
  const cub = (S.cub || []).filter(a => EQ.canon(a.e) === EQ.canon(e) && a.dt === d && a.st === 'F');
  const faz = new Map(), tot = { p: 0, t: new Set() };
  ps.forEach(p => {
    const fn = String((p.tal && p.tal.projNome) || nomeProj(p.projId) || p.projId).toUpperCase(), op = p.tipo === 'Auditoria' ? 'Auditoria ' + ((p.prog && p.prog.orig) || '') : p.tipo, k = p.chave + '|' + op;
    const fz = faz.get(fn) || new Map(); faz.set(fn, fz); const t = fz.get(k) || { c: p.chave, op, tipo: p.tipo === 'Auditoria' ? (p.prog && p.prog.orig) : p.tipo, aud: p.tipo === 'Auditoria', ns: [] }; fz.set(k, t);
    if (!t.ns.includes(+p.nm)) { t.ns.push(+p.nm); tot.p++; } tot.t.add(p.chave);
  });
  cub.forEach(a => { const fn = String(a.fn || nomeProj(a.f) || a.f).toUpperCase(), fz = faz.get(fn) || new Map(); faz.set(fn, fz); const k = a.c + '|Cubagem', t = fz.get(k) || { c: a.c, op: 'Cubagem', cub: 0 }; t.cub++; fz.set(k, t); });
  L.push('', '*PRODUÇÃO*');
  if (!faz.size) L.push('Nenhuma parcela finalizada no dia.');
  [...faz].forEach(([fn, fz], i) => {
    if (i) L.push('');
    L.push(`*${fn}*`);
    fz.forEach(t => {
      let sit = '';
      if (!t.cub && PROG && !t.aud) { const prog = PROG.itens.filter(it => it.c === t.c && it.t === t.tipo); if (prog.length) { const f = prog.filter(feita).length; sit = f >= prog.length ? ' Finalizado' : ` Em aberto (${f}/${prog.length})`; } }
      L.push(`Talhão: *${t.c}${sit}* (${t.op.trim()})`);
      if (t.cub) L.push(`Quantidade: ${t.cub} árvore(s)`); else t.ns.forEach(n => L.push(`${n} OK`));
    });
  });
  if (tot.p || cub.length) L.push(`Total: ${tot.p} parcela(s) em ${tot.t.size} talhão(ões)${cub.length ? ` · ${cub.length} árvore(s) cubada(s)` : ''}`);
  if (r) {
    const seg = r.seg.filter(x => x.k === 'apo' || x.k === 'par'), lin = x => `- ${x.x || x.m || JOR.ESTADOS[x.k].nome}: ${JOR.hm(x.ini)} às ${JOR.hm(x.fim)} (${hM(x.ms)})`;
    const apo = seg.filter(x => x.k === 'apo'), par = seg.filter(x => x.k === 'par');
    if (apo.length) L.push('', '*APOIO*', ...apo.map(lin));
    if (par.length) { const np = par.filter(x => !/refei|almo/i.test(x.m)).reduce((a, x) => a + x.ms, 0); L.push('', '*OCORRÊNCIAS*', ...par.map(lin), `Total horas não produtivas: ${hM(np)}`); }
  }
  if (obs) L.push('', `Observações: ${obs}`);
  return L.join('\n');
}
function dlgResumoDia(d, e) {
  const d0 = $('#dlg'); let obs = '';
  d0.innerHTML = `<h2 style="margin-top:0">Resumo do dia</h2>
    <label class="f">Observações do dia<input id="rObs" autocomplete="off" placeholder="opcional"></label>
    <label class="f">Texto (pode editar antes de enviar)<textarea id="rTxt" rows="14" style="width:100%;font:inherit;font-size:14px;border:1px solid var(--line);border-radius:10px;padding:8px"></textarea></label>
    <div style="display:grid;gap:8px"><a class="btn pri w" id="rWa" target="_blank" rel="noopener" style="text-align:center;text-decoration:none;min-height:52px;display:flex;align-items:center;justify-content:center;background:#1f7a3f">Enviar pelo WhatsApp</a>
      <div class="row" style="gap:8px"><button class="btn" id="rCop" style="flex:1">Copiar texto</button>${navigator.share ? '<button class="btn" id="rSh" style="flex:1">Compartilhar…</button>' : ''}<button class="btn" id="rFec" style="flex:1">Fechar</button></div></div>`;
  const tx = $('#rTxt'), wa = () => { $('#rWa').href = 'https://wa.me/?text=' + encodeURIComponent(tx.value); };
  tx.value = textoResumoDia(d, e, ''); wa();
  $('#rObs').oninput = ev => { obs = ev.target.value.trim(); tx.value = textoResumoDia(d, e, obs); wa(); };
  tx.oninput = wa;
  $('#rCop').onclick = async () => { try { await navigator.clipboard.writeText(tx.value); toast('Texto copiado'); } catch (er) { tx.select(); document.execCommand('copy'); toast('Texto copiado'); } };
  const sh = $('#rSh'); if (sh) sh.onclick = () => navigator.share({ text: tx.value }).catch(() => {});
  $('#rFec').onclick = () => d0.close(); d0.onclick = null; d0.oncancel = ev => { ev.preventDefault(); d0.close(); };
  d0.showModal();
}
function vJornada() {
  if (!S.params.equipe) return location.replace('#equipe&next=jornada');
  topo('Jornada da equipe', `Equipe ${S.params.equipe} · ${new Date().toLocaleDateString('pt-BR')}`, true);
  const j = jorHoje(), u = estadoJor(j), ativa = j && u && u.k !== 'fim';
  const r = j ? JOR.resumo(j.ev, ativa ? Date.now() : null, parcJor(j.d, j.e)) : null;
  const bot = (k, txt, sub) => `<button class="jb" data-k="${k}" style="--c:${JOR.ESTADOS[k].cor}" ${u && u.k === k && k !== 'par' && k !== 'apo' ? 'disabled' : ''}><b>${txt}</b><small>${sub}</small></button>`;
  app.innerHTML = !j || !j.ev.length ? `<div class="card" style="text-align:center;padding:24px 16px"><p style="font-size:18px;margin-top:0">Registre o dia da equipe: deslocamentos, trabalho nas parcelas e paradas (abastecimento, chuva, veículo…).</p>
      <button class="btn pri w" id="jIni" style="min-height:70px;font-size:21px">Iniciar jornada</button><p class="mut">Depois da placa e do KM, escolha como a equipe começa o dia (deslocamento, DDS ou aferição). Ao abrir uma parcela, o app muda sozinho para <b>Em parcela</b>; ao finalizar, volta para <b>Deslocamento</b>.</p></div>`
    : `${ativa ? `<div class="card jst" style="border-left:10px solid ${JOR.ESTADOS[u.k].cor}"><span class="mut">Agora</span><b style="font-size:24px;display:block">${esc(JOR.ESTADOS[u.k].nome)}${u.m ? ' · ' + esc(u.m) : ''}</b><span class="mut">desde ${JOR.hm(u.t)} · <span id="jTempo">${JOR.dur(Date.now() - u.t)}</span>${u.ref ? ' · ' + esc(u.ref) : ''}</span></div>
      <div class="jgrid">${bot('desl', 'Deslocamento', 'indo para parcela / base')}${bot('parc', 'Em parcela', 'medindo')}${bot('apo', 'Apoio', 'DDS, aferição…')}${bot('par', 'Parada', 'escolher o motivo')}</div>
      <div id="jApo" hidden class="card"><h2>Atividade de apoio</h2><div class="jmot">${apoiosJor().map(m => `<button class="btn" data-a="${esc(m)}">${esc(m)}</button>`).join('')}</div></div>
      <div id="jMot" hidden class="card"><h2>Motivo da parada</h2><div class="jmot">${motivosJor().map(m => `<button class="btn" data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div></div>` : `<div class="card"><b style="font-size:20px">Jornada encerrada às ${JOR.hm(r.fim)}</b></div>`}
      ${cardVeiculo(j)}
      <div class="card"><h2>Resumo do dia</h2><div class="jres">
        <div><b>${JOR.dur(r.total)}</b><span>jornada</span></div><div style="--c:#1f7a3f"><b>${JOR.dur(r.parc)}</b><span>em parcela</span></div><div style="--c:#1a73e8"><b>${JOR.dur(r.desl)}</b><span>deslocamento</span></div><div style="--c:#00897b"><b>${JOR.dur(r.apo)}</b><span>apoio</span></div><div style="--c:#ff6b00"><b>${JOR.dur(r.par)}</b><span>paradas</span></div></div>
        <div class="jbar">${r.seg.map(s => `<i style="flex:${Math.max(s.ms, 1)};background:${JOR.ESTADOS[s.k].cor}"></i>`).join('')}</div>
        ${Object.keys(r.apoios).length ? `<p class="mut" style="margin:8px 0 0">Apoio: ${Object.entries(r.apoios).sort((a, b) => b[1] - a[1]).map(([m, ms]) => `${esc(m)} ${JOR.dur(ms)}`).join(' · ')}</p>` : ''}
        ${Object.keys(r.motivos).length ? `<p class="mut" style="margin:8px 0 0">Paradas: ${Object.entries(r.motivos).sort((a, b) => b[1] - a[1]).map(([m, ms]) => `${esc(m)} ${JOR.dur(ms)}`).join(' · ')}</p>` : ''}</div>
      <div class="card" style="padding:0"><h2 style="padding:12px 12px 0">Linha do tempo</h2><ul class="list">${r.seg.slice().reverse().map(s => `<li class="it"><div class="t"><b><span class="dot" style="background:${JOR.ESTADOS[s.k].cor}"></span>${JOR.hm(s.ini)} · ${esc(JOR.ESTADOS[s.k].nome)}${s.m ? ' · ' + esc(s.m) : ''}</b><span class="mut">${JOR.dur(s.ms)}${s.x ? ' · ' + esc(s.x) : ''}${s.ref ? ' · ' + esc(s.ref) : ''}</span></div></li>`).join('')}</ul></div>
      <button class="btn w" id="jRes" style="min-height:54px;font-size:17px;margin-bottom:10px;border-color:#1f7a3f;color:#1f7a3f">Resumo do dia para o WhatsApp</button>
      ${ativa ? '<button class="btn dan w" id="jFim" style="min-height:58px;font-size:18px;margin-bottom:10px">Encerrar jornada</button><button class="btn w" id="jDesf">Desfazer último registro</button>' : '<button class="btn w" id="jReab">Reabrir jornada (encerrei por engano)</button>'}`;
  const re = () => vJornada();
  const ini = $('#jIni'); if (ini) ini.onclick = async () => {
    const v = await dlgVeiculo({ titulo: 'Iniciar jornada', placa: S.params.placa || '', rotKm: 'KM inicial', botao: 'Iniciar jornada' }); if (!v) return;
    const ini0 = await escolherJor('Como a equipe começa o dia?', [['desl', '', 'Deslocamento', 'saindo para a fazenda'], ['apo', 'DDS', 'DDS no escritório', 'diálogo de segurança antes de sair'], ['apo', 'Aferição de equipamentos', 'Aferição de equipamentos', 'antes de sair']]); if (!ini0) return;
    S.params.placa = v.placa; const jj = eventoJor(ini0.k, ini0.m ? { m: ini0.m } : null); jj.placa = v.placa; jj.kmIni = v.km; salvar(); toast('Jornada iniciada: ' + (ini0.m || 'Deslocamento')); re(); };
  app.onclick = async e => {
    const b = e.target.closest('.jb'); if (b && !b.disabled) { const pn = { par: '#jMot', apo: '#jApo' }[b.dataset.k]; if (pn) { $('#jMot').hidden = pn !== '#jMot'; $('#jApo').hidden = pn !== '#jApo'; $(pn).scrollIntoView({ block: 'center', behavior: 'smooth' }); return; } eventoJor(b.dataset.k); return re(); }
    const a = e.target.closest('[data-a]');
    if (a) { let x = ''; if (a.dataset.a === 'Outro') { x = (prompt('Qual a atividade de apoio?') || '').trim(); if (!x) return; } eventoJor('apo', { m: a.dataset.a, x }); toast('Apoio: ' + (x || a.dataset.a)); return re(); }
    const m = e.target.closest('[data-m]');
    if (m) { let x = ''; if (m.dataset.m === 'Outro') { x = (prompt('Qual o motivo da parada?') || '').trim(); if (!x) return; } eventoJor('par', { m: m.dataset.m, x }); toast('Parada: ' + (x || m.dataset.m)); return re(); }
  };
  const fim = $('#jFim'); if (fim) fim.onclick = async () => {
    // aferição no fim do dia: pergunta antes do KM final (se a equipe já não estiver aferindo)
    if (!(u.k === 'apo' && /aferi/i.test(u.m || ''))) {
      const q = await escolherJor('Antes de encerrar', [['apo', 'Aferição de equipamentos', 'Vou fazer a aferição agora', 'o app marca "Apoio · Aferição"; encerre quando terminar'], ['fim', '', 'Encerrar a jornada', 'sem aferição agora']]); if (!q) return;
      if (q.k === 'apo') { eventoJor('apo', { m: q.m }); toast('Apoio: aferição de equipamentos'); return re(); }
    }
    const v = await dlgVeiculo({ titulo: 'Encerrar jornada', placa: j.placa, km: j.kmFim, rotKm: 'KM final', minKm: j.kmIni ?? null, botao: 'Encerrar jornada', soKm: !!j.placa });
    if (!v) return; if (!j.placa) j.placa = v.placa; j.kmFim = v.km; eventoJor('fim'); re(); dlgResumoDia(j.d, j.e); };
  const jr = $('#jRes'); if (jr) jr.onclick = () => dlgResumoDia(j.d, j.e);
  const jv = $('#jVeic'); if (jv) jv.onclick = async () => {
    const v = await dlgVeiculo({ titulo: 'Corrigir veículo', placa: j.placa, km: j.kmIni, rotKm: 'KM inicial', botao: 'Salvar' }); if (!v) return;
    j.placa = v.placa; j.kmIni = v.km; S.params.placa = v.placa;
    if (j.kmFim != null) { const f = await dlgVeiculo({ titulo: 'Corrigir KM final', placa: j.placa, km: j.kmFim, rotKm: 'KM final', minKm: j.kmIni, botao: 'Salvar', soKm: true }); if (f) j.kmFim = f.km; }
    salvar(); agendarNuvem(1500); re(); };
  const desf = $('#jDesf'); if (desf) desf.onclick = async () => { if (j.ev.length > 1 && await confirmar(`Desfazer "${JOR.ESTADOS[u.k].nome}${u.m ? ' · ' + u.m : ''}" das ${JOR.hm(u.t)}?`, 'Desfazer', true)) { j.ev.pop(); salvar(); agendarNuvem(1500); re(); } else if (j.ev.length <= 1) toast('É o início da jornada'); };
  const reab = $('#jReab'); if (reab) reab.onclick = async () => { if (await confirmar('Reabrir a jornada de hoje?', 'Reabrir')) { j.ev.pop(); j.kmFim = null; salvar(); agendarNuvem(1500); re(); } };
  clearInterval(vJornada.tm); if (ativa) vJornada.tm = setInterval(() => { const el = $('#jTempo'); if (!el) return clearInterval(vJornada.tm); el.textContent = JOR.dur(Date.now() - u.t); }, 30000);
}

// ==================== CUBAGEM ====================
/* Módulo de cubagem do app de campo.
   Telas: #cub (talhões programados) → #ct=<talhão> (grade de classes em CAP × HT e árvores) → #ca=<árvore> (CAP, HT, seções d1/d2/casca e perfil). */
let CUBP = null;                 // programação de cubagem (config/cubagem no banco): { itens, coords, eq, atualizado }
let CUBR = { ts: 0, arv: {} };   // árvores cubadas pelas outras equipes (resumo), para contar as classes
const ICUB = '<svg viewBox="0 0 24 24"><path d="M9 21l1-18h4l1 18z"/><path d="M9.6 9h4.8M9.3 15h5.4"/><path d="M4 21h16"/></svg>';

async function carregarCub() { CUBP = await dbGet('cubprog'); CUBR = (await dbGet('cubrec')) || { ts: 0, arv: {} }; if (!Array.isArray(S.cub)) S.cub = []; if (!Array.isArray(S.cubDel)) S.cubDel = []; }

// ---------- banco de dados ----------
const sigCub = a => hashTxt(JSON.stringify([a.n, a.e, a.dt, a.cap, a.ht, a.clone, a.x, a.y, a.s0, a.st, a.s]));
const cubPend = () => (S.cub || []).filter(a => a.cap && (a.s || []).length && a.nuvemSig !== sigCub(a)).length + (S.cubDel || []).length;
function docCub(a) {
  return limpo({ uid: FB.uid, id: a.id, f: a.f, fn: a.fn || '', c: a.c, tal: a.tal || '', n: a.n, e: a.e || '', dt: a.dt, cr: a.cr, cap: a.cap ?? null, ht: a.ht ?? null, clone: a.clone || '', x: a.x ?? null, y: a.y ?? null, prec: a.prec ?? null,
    s0: !!a.s0, st: a.st, del: false, s: (a.s || []).map(s => ({ h: s.h, a: s.a ?? null, b: s.b ?? null, c: s.c ?? null })) });
}
function enviarCub() {
  if (!FB || !FB.uid || !navigator.onLine) return;
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  (S.cubDel || []).slice().forEach(id => {
    subir('cubdel:' + id, () => FB.db.collection('cubagem').doc(id).set({ uid: FB.uid, id, del: true, ts }, { merge: true }), () => { S.cubDel = S.cubDel.filter(x => x !== id); dbPut('estado', S); });
  });
  (S.cub || []).filter(a => a.cap && (a.s || []).length && a.nuvemSig !== sigCub(a)).forEach(a => {
    const sig = sigCub(a);
    subir('cub:' + a.id, () => FB.db.collection('cubagem').doc(a.id).set(Object.assign(docCub(a), { ts })), () => { if (sigCub(a) === sig) { a.nuvemSig = sig; dbPut('estado', S); } });
  });
}
// programação e árvores das outras equipes (só o que mudou desde a última leitura)
async function lerCub() { 
  if (!FB || !FB.uid) return '';
  let msg = '';
  try {
    const d = await FB.db.collection('config').doc('cubagem').get();
    if (d.exists) { const x = d.data(); if (!CUBP || CUBP.atualizado !== x.atualizado) { const novo = !CUBP; CUBP = { itens: x.itens || [], coords: x.coords || {}, eq: x.eq || {}, atualizado: x.atualizado || '' }; dbPut('cubprog', CUBP); msg = `cubagem (${new Set(CUBP.itens.map(i => i.c)).size} talhões)`; if (!novo) msg = 'programação de cubagem'; } }
  } catch (e) { console.warn('cubprog', e); }
  try {
    const q = await FB.db.collection('cubagem').where('ts', '>', firebase.firestore.Timestamp.fromMillis(CUBR.ts || 0)).orderBy('ts').get();
    if (!q.empty) {
      q.forEach(d => { const x = d.data(), t = x.ts && x.ts.toMillis ? x.ts.toMillis() : 0; if (t > CUBR.ts) CUBR.ts = t; if (x.del) delete CUBR.arv[d.id]; else CUBR.arv[d.id] = { c: x.c, n: x.n, cap: x.cap, ht: x.ht, clone: x.clone, e: x.e }; });
      dbPut('cubrec', CUBR);
    }
  } catch (e) { console.warn('cubrec', e); }
  return msg;
}

// ---------- apoio ----------
const cubTal = chave => (CUBP ? CUBP.itens.filter(i => i.c === chave) : []);
const arvsTal = chave => (S.cub || []).filter(a => a.c === chave);
// todas as árvores do talhão (deste celular + outras equipes) com CAP e HT
function todasTal(chave, exceto) {
  const loc = arvsTal(chave), ids = new Set(loc.map(a => a.id));
  return loc.filter(a => a.id !== exceto && a.cap && a.ht && (a.s || []).length).map(a => ({ cap: a.cap, ht: a.ht, clone: a.clone, n: a.n }))
    .concat(Object.entries(CUBR.arv).filter(([id, x]) => x.c === chave && !ids.has(id) && id !== exceto && x.cap && x.ht).map(([, x]) => x));
}
// contagem por linha da programação: { item → feitas }, mais as fora da programação
function contagem(chave, exceto) {
  const its = cubTal(chave), cont = new Map(its.map(i => [i, 0])); let fora = 0;
  todasTal(chave, exceto).forEach(a => { const i = CUB.classeDe(its, a.cap / Math.PI, a.ht, a.clone); if (i) cont.set(i, cont.get(i) + 1); else fora++; });
  return { its, cont, fora };
}
const nomeFzCub = f => (CAD && CAD.projetos[f] && CAD.projetos[f].nome) || ((S.cub || []).find(a => a.f === f && a.fn && a.fn !== f) || {}).fn || f;
const talLabel = chave => { const t = talhaoCad(chave); return t ? t.talhao : chave; };
function autoPontoEl(el) {
  if (S.params.autoDec === false) return;
  const d = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  el.value = !d ? '' : d.length === 1 ? '0.' + d : d.slice(0, -1) + '.' + d.slice(-1);
}
const imCub = () => S.params.autoDec !== false ? 'numeric' : 'decimal';
const f1 = v => v == null ? '' : (S.params.autoDec !== false ? Number(v).toFixed(1) : String(v));

// ---------- lista de talhões ----------
function vCub() {
  if (!S.params.equipe) return location.replace('#equipe&next=cub');
  topo('Cubagem', 'Equipe ' + S.params.equipe, true);
  const its = CUBP ? CUBP.itens : [], eq = S.params.equipe;
  const tals = [...new Set(its.map(i => i.c))];
  const minhas = tals.filter(c => (CUBP.eq && CUBP.eq[c] || []).includes(eq));
  const linhaTal = c => {
    const { its: l, cont } = contagem(c), meta = l.reduce((s, i) => s + i.m, 0), feitas = l.reduce((s, i) => s + Math.min(cont.get(i), i.m), 0);
    const loc = arvsTal(c).filter(a => a.st !== 'F' && a.cap).length;
    return `<li class="it" data-ct="${esc(c)}"><div class="t"><b>Talhão ${esc(talLabel(c))}</b><span class="mut">${esc([...new Set(l.map(i => i.e))].join(', '))}${l[0] && l[0].i ? ' · ' + esc(l[0].i) + ' anos' : ''}${loc ? ` · <b style="display:inline;font-size:14px;color:#c24f00">${loc} em andamento</b>` : ''}</span>
      <div class="bar"><i style="width:${meta ? feitas / meta * 100 : 0}%"></i></div></div><span class="pill ${feitas >= meta ? 'F' : 'A'}">${feitas}/${meta}</span></li>`;
  };
  const grupo = (titulo, cs) => {
    if (!cs.length) return '';
    const porFz = {}; cs.forEach(c => { const f = (its.find(i => i.c === c) || {}).f; (porFz[f] = porFz[f] || []).push(c); });
    return `<h2 style="margin:14px 4px 8px;font-size:17px">${titulo}</h2>` + Object.entries(porFz).map(([f, l]) => `<div class="card" style="padding:0"><p style="margin:0;padding:10px 12px 0;font-weight:800">${esc(nomeFzCub(f))}</p><ul class="list">${l.sort().map(linhaTal).join('')}</ul></div>`).join('');
  };
  const fzLoc = [...new Set((S.cub || []).filter(a => a.cap).map(a => a.f))];
  const avulsos = [...new Set((S.cub || []).map(a => a.c))].filter(c => !tals.includes(c));
  app.innerHTML = `${!CUBP ? `<div class="card empty">${ICUB}<p><b>Nenhuma programação de cubagem recebida.</b></p><p class="mut">Abra o app com internet para receber. Você ainda pode cubar um talhão fora da programação.</p></div>` : ''}
    ${grupo('Meus talhões', minhas)}${grupo(minhas.length ? 'Outros talhões programados' : 'Talhões programados', tals.filter(c => !minhas.includes(c)))}
    ${avulsos.length ? `<h2 style="margin:14px 4px 8px;font-size:17px">Fora da programação</h2><div class="card" style="padding:0"><ul class="list">${avulsos.map(c => `<li class="it" data-ct="${esc(c)}"><div class="t"><b>Talhão ${esc(talLabel(c))}</b><span class="mut">${esc(nomeFzCub(c.slice(0, 4)))} · ${arvsTal(c).length} árvore(s)</span></div></li>`).join('')}</ul></div>` : ''}
    <button class="btn w" id="avulso" style="margin:4px 0 12px">Cubar talhão fora da programação</button>
    ${fzLoc.length ? `<div class="card"><h2>Exportar Excel</h2><p class="mut" style="margin-top:0">Árvores cubadas neste celular, no modelo "dados". As cubagens também sobem sozinhas para o banco de dados.</p><div style="display:grid;gap:8px">${fzLoc.map(f => `<button class="btn g" data-xf="${esc(f)}">${esc(nomeFzCub(f))} · ${(S.cub || []).filter(a => a.f === f && a.cap).length} árvores</button>`).join('')}</div></div>` : ''}`;
  app.onclick = e => {
    const t = e.target.closest('[data-ct]'); if (t) return ir('#ct=' + encodeURIComponent(t.dataset.ct));
    const x = e.target.closest('[data-xf]'); if (x) return exportarCub(x.dataset.xf);
  };
  $('#avulso').onclick = escolherAvulso;
}
function escolherAvulso() {
  const d = $('#dlg'), ops = CAD ? CAD.talhoes.map(t => `<option value="${esc(t.chave)}">${esc(nomeProj(t.projId))} ${esc(t.talhao)}</option>`).join('') : '';
  d.innerHTML = `<h2 style="margin-top:0">Talhão fora da programação</h2><label class="f">Chave do talhão (ex.: 6163077-01)<input id="avC" list="avL" autocomplete="off"></label><datalist id="avL">${ops}</datalist>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-r="0">Cancelar</button><button class="btn g" data-r="1">Abrir</button></div>`;
  d.onclick = e => { const r = e.target.closest('[data-r]'); if (!r) return; const v = $('#avC').value.trim(); if (r.dataset.r === '1' && !v) return toast('Digite a chave do talhão'); d.close(); if (r.dataset.r === '1') ir('#ct=' + encodeURIComponent(v)); };
  d.showModal(); setTimeout(() => $('#avC').focus(), 50);
}

// ---------- talhão: grade de classes e árvores ----------
function gradeHtml(chave, destaque) {
  const { its, cont, fora } = contagem(chave);
  if (!its.length) return '<p class="mut">Talhão sem programação: qualquer árvore pode ser cubada.</p>';
  const porE = {}; its.forEach(i => (porE[i.e] = porE[i.e] || []).push(i));
  return Object.entries(porE).map(([e, l]) => {
    const ds = [...new Map(l.map(i => [i.d.join(), i.d])).values()].sort((a, b) => a[0] - b[0]);
    const hs = [...new Map(l.map(i => [i.h.join(), i.h])).values()].sort((a, b) => a[0] - b[0]);
    return `<p style="margin:8px 0 4px;font-weight:800">${esc(e || 'Clone não informado')}</p><div class="scroll"><table class="tb cg"><thead><tr><th>CAP <small>HT (m) →</small></th>${hs.map(h => `<th>${h[0]}–${h[1]}</th>`).join('')}</tr></thead><tbody>${ds.map(d => `<tr><th>${CUB.capFaixa(d).replace(' – ', '–')}<small>DAP ${d[0]}–${d[1]}</small></th>${hs.map(h => {
      const it = l.find(i => i.d.join() === d.join() && i.h.join() === h.join()); if (!it) return '<td></td>';
      const f = cont.get(it), ok = f >= it.m;
      return `<td class="${ok ? 'ok' : f ? 'meio' : 'falta'}${it === destaque ? ' alvo' : ''}">${f}/${it.m}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  }).join('') + (fora ? `<p class="mut" style="margin:6px 0 0">${fora} árvore(s) fora das classes programadas.</p>` : '');
}
function vCubTal(chave) {
  const its = cubTal(chave), t = talhaoCad(chave), f = (its[0] && its[0].f) || (t && t.projId) || chave.slice(0, 4);
  topo('Talhão ' + talLabel(chave), nomeFzCub(f) + ' · Cubagem', true);
  const { its: l, cont } = contagem(chave), meta = l.reduce((s, i) => s + i.m, 0), feitas = l.reduce((s, i) => s + Math.min(cont.get(i), i.m), 0);
  const co = CUBP && CUBP.coords && CUBP.coords[chave];
  const arvs = arvsTal(chave).slice().sort((a, b) => b.n - a.n);
  const eqs = CUBP && CUBP.eq && CUBP.eq[chave] || [];
  app.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Classes a cubar</h2>${meta ? `<span class="pill ${feitas >= meta ? 'F' : 'A'}">${feitas} de ${meta}</span>` : ''}</div>
      <p class="mut" style="margin:4px 0 8px">Procure a árvore pelo CAP. Verde = classe completa; laranja = faltam árvores.${eqs.length ? ' Equipes: ' + esc(eqs.join(', ')) + '.' : ''}</p>${gradeHtml(chave)}</div>
    <button class="btn pri w" id="nova" style="min-height:64px;font-size:20px;margin-bottom:12px">+ Nova árvore</button>
    ${co ? `<div class="card" style="padding:0;overflow:hidden"><div id="cMap" style="height:220px"></div><p class="mut" id="cDist" style="margin:0;padding:8px 12px">Ponto do talhão: UTM ${fmt(co[0], 0)} / ${fmt(co[1], 0)}</p></div>` : ''}
    <div class="card" style="padding:0"><h2 style="padding:12px 12px 0">Árvores deste celular (${arvs.length})</h2><ul class="list">${arvs.map(a => {
      const v = CUB.verificar(a), ok = a.st === 'F';
      return `<li class="it" data-ca="${esc(a.id)}"><div class="t"><b>Árvore ${a.n}${a.clone ? ' · ' + esc(a.clone) : ''}</b><span class="mut">CAP ${fmt(a.cap, 1)} · HT ${fmt(a.ht, 1)} · ${(a.s || []).filter(s => s.a != null && s.b != null).length}/${(a.s || []).length} seções${v.total ? ` · <b style="display:inline;font-size:14px;color:var(--warn)">${v.total} aviso(s)</b>` : ''}</span></div><span class="pill ${ok ? 'F' : 'A'}">${ok ? 'Concluída' : 'Medindo'}</span></li>`;
    }).join('') || '<li class="it mut">Nenhuma árvore ainda.</li>'}</ul></div>`;
  $('#nova').onclick = () => {
    const n = Math.max(0, ...todasTal(chave).map(a => +a.n || 0), ...arvsTal(chave).map(a => +a.n || 0)) + 1;
    const clones = [...new Set(its.map(i => i.e).filter(Boolean))];
    const a = { id: uid(), f: String(f), fn: nomeFzCub(f), c: chave, tal: talLabel(chave), n, e: S.params.equipe, dt: hoje(), cr: agora(), cap: null, ht: null,
      clone: clones.length === 1 ? clones[0] : (clones.length ? '' : (t && t.matgen) || ''), x: null, y: null, s0: false, s: [], st: 'A' };
    S.cub.push(a); salvar(); ir('#ca=' + a.id);
  };
  app.onclick = e => { const li = e.target.closest('[data-ca]'); if (li) ir('#ca=' + li.dataset.ca); };
  if (co && window.L) {
    try {
      const [la, lo] = utm2llCub(co[0], co[1]);
      mapa = criarMapa($('#cMap')); mapa.setView([la, lo], 15);
      L.circleMarker([la, lo], { radius: 9, color: '#fff', weight: 3, fillColor: '#ff6b00', fillOpacity: 1 }).addTo(mapa).bindTooltip('Talhão ' + talLabel(chave), { permanent: true, direction: 'right', className: 'lbl' });
      let eu = null;
      if (navigator.geolocation) watchId = navigator.geolocation.watchPosition(p => {
        const ll = [p.coords.latitude, p.coords.longitude];
        if (!eu) eu = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(mapa); else eu.setLatLng(ll);
        const dm = mapa.distance(ll, [la, lo]), el = $('#cDist'); if (el) el.textContent = `Você está a ${dm >= 1000 ? fmt(dm / 1000, 1) + ' km' : fmt(dm, 0) + ' m'} do ponto do talhão`;
      }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
    } catch (er) { console.warn(er); }
  }
}
function utm2llCub(E, N, zona = 22) {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), k0 = 0.9996, ep2 = e2 / (1 - e2);
  const x = E - 500000, M = (N - 10000000) / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256)), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2, N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5, D = x / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24);
  const lon = (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / Math.cos(p1);
  return [lat * 180 / Math.PI, (zona * 6 - 183) + lon * 180 / Math.PI];
}

// ---------- árvore: CAP, HT, seções e perfil ----------
function gpsArv(a) {
  if (!navigator.geolocation) return toast('GPS indisponível neste aparelho');
  const el = $('#gTxt'); if (el) el.textContent = 'Obtendo posição…';
  let melhor = null, k = 0;
  const w = navigator.geolocation.watchPosition(p => { k++; if (!melhor || p.coords.accuracy < melhor.coords.accuracy) melhor = p; if (melhor.coords.accuracy <= 5 || k >= 8) fim(); },
    er => { navigator.geolocation.clearWatch(w); clearTimeout(tm); const e2 = $('#gTxt'); if (e2) e2.textContent = 'GPS: ' + (er.code === 1 ? 'permissão negada' : 'sem sinal'); }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
  const tm = setTimeout(fim, 20000);
  function fim() {
    navigator.geolocation.clearWatch(w); clearTimeout(tm); if (!melhor) return;
    const [x, y] = CUB.ll2utm(melhor.coords.latitude, melhor.coords.longitude, 22);
    a.x = x; a.y = y; a.prec = Math.round(melhor.coords.accuracy); salvar();
    const e2 = $('#gTxt'); if (e2) e2.innerHTML = txtGps(a);
  }
}
const txtGps = a => a.x != null ? `UTM 22S · X <b>${Math.round(a.x)}</b> · Y <b>${Math.round(a.y)}</b> <span class="mut">(±${a.prec ?? '?'} m)</span>` : 'Sem coordenada';
function textoClasse(a) {
  if (!a.cap || !a.ht) return '';
  const its = cubTal(a.c), dap = a.cap / Math.PI, it = CUB.classeDe(its, dap, a.ht, a.clone);
  const refD = its[0] && its[0].d, refH = its[0] && its[0].h, cd = it ? it.d : CUB.classePadrao(dap, refD), ch = it ? it.h : CUB.classePadrao(a.ht, refH);
  let st = '';
  if (its.length) {
    if (!it) st = `<div class="alert">Fora da programação: nenhuma árvore a cubar nesta classe${a.clone ? ' para ' + esc(a.clone) : ''}.</div>`;
    else { const f = contagem(a.c, a.id).cont.get(it); st = f >= it.m ? `<div class="alert">Classe já completa (${f} de ${it.m}).</div>` : `<p class="ok-t">✓ Classe programada: faltam ${it.m - f} de ${it.m}</p>`; }
  }
  return `<p class="mut" style="margin:6px 0 0">DAP ${fmt(dap, 1)} cm · classe CAP <b>${CUB.capFaixa(cd)}</b> · HT <b>${ch[0]}–${ch[1]}</b></p>${st}`;
}
// árvore fora da classe ou com classe já completa → pede confirmação
async function confirmaClasse(a) {
  const its = cubTal(a.c); if (!its.length) return true;
  const it = CUB.classeDe(its, a.cap / Math.PI, a.ht, a.clone);
  if (!it) return confirmar(`Esta árvore (CAP ${fmt(a.cap, 1)}, HT ${fmt(a.ht, 1)}) está fora das classes programadas para o talhão. Medir mesmo assim?`, 'Medir mesmo assim');
  const f = contagem(a.c, a.id).cont.get(it);
  if (f >= it.m) return confirmar(`A classe CAP ${CUB.capFaixa(it.d)} × HT ${it.h[0]}–${it.h[1]} já está completa (${f} de ${it.m}). Medir mesmo assim?`, 'Medir mesmo assim');
  return true;
}
function refazerSecoes(a) {
  const ant = new Map((a.s || []).map(s => [s.h, s]));
  const hs = new Set(CUB.secoes(a.ht, a.s0));
  (a.s || []).forEach(s => { if ((s.a != null || s.b != null || s.c != null) && (s.h !== 0 || a.s0)) hs.add(s.h); });   // nunca perde o que já foi digitado
  a.s = [...hs].sort((x, y) => x - y).map(h => ant.get(h) || { h, a: null, b: null, c: null });
}
function perfilSvg(a, v) {
  const l = (a.s || []).map(s => ({ h: s.h, d: CUB.dSec(s), av: v.porSec.has(s.h) })).filter(s => s.d != null);
  if (l.length < 2) return '<p class="mut" style="margin:0">O perfil aparece quando houver duas seções medidas.</p>';
  const W = 320, H = 260, ml = 34, mb = 22, mt = 8, mr = 10, hx = Math.max(a.ht || 0, ...l.map(s => s.h)), dx = Math.max(...l.map(s => s.d)) / 2 * 1.1;
  const X = r => ml + (W - ml - mr) / 2 + r / dx * (W - ml - mr) / 2, Y = h => H - mb - h / hx * (H - mb - mt);
  const dir = l.map(s => `${X(s.d / 2).toFixed(1)},${Y(s.h).toFixed(1)}`), esq = l.map(s => `${X(-s.d / 2).toFixed(1)},${Y(s.h).toFixed(1)}`).reverse();
  const topo = a.ht ? `${X(0).toFixed(1)},${Y(a.ht).toFixed(1)}` : '';
  const grade = [0, 5, 10, 15, 20, 25, 30, 35, 40].filter(h => h <= hx).map(h => `<line x1="${ml}" x2="${W - mr}" y1="${Y(h)}" y2="${Y(h)}" stroke="#e3e8e1"/><text x="${ml - 4}" y="${Y(h) + 4}" text-anchor="end" font-size="10" fill="#55635a">${h}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:420px;display:block;margin:auto" role="img" aria-label="Perfil do fuste">${grade}
    <polygon points="${dir.concat(topo ? [topo] : [], esq).join(' ')}" fill="#cfe6d6" stroke="#1f6b45" stroke-width="1.5"/>
    ${l.map(s => `<circle cx="${X(s.d / 2)}" cy="${Y(s.h)}" r="${s.av ? 5 : 2.5}" fill="${s.av ? '#b42318' : '#1f6b45'}"/>`).join('')}
    <text x="${W - mr}" y="${H - 6}" text-anchor="end" font-size="10" fill="#55635a">diâmetro máx. ${fmt(dx * 2 / 1.1, 1)} cm</text><text x="4" y="${mt + 4}" font-size="10" fill="#55635a">m</text></svg>`;
}
function vCubArv(id) {
  const a = (S.cub || []).find(x => x.id === id); if (!a) return ir('#cub');
  topo(`Árvore ${a.n} · Talhão ${a.tal || a.c}`, `${a.fn || a.f} · ${a.e || ''}`, true);
  if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(w => { wake = w; w.addEventListener('release', () => wake = null); }).catch(() => {});
  const clones = [...new Set(cubTal(a.c).map(i => i.e).filter(Boolean))], t = talhaoCad(a.c);
  if (t && t.matgen && !clones.includes(t.matgen)) clones.push(t.matgen);
  if (a.clone && !clones.includes(a.clone)) clones.push(a.clone);
  app.innerHTML = `<div class="card"><div class="grid2">
      <label class="f num">CAP (cm)<input id="cap" inputmode="${imCub()}" autocomplete="off" enterkeyhint="next" value="${esc(f1(a.cap))}"></label>
      <label class="f num">Altura total (m)<input id="ht" inputmode="${imCub()}" autocomplete="off" enterkeyhint="done" value="${esc(f1(a.ht))}"></label></div>
      <div id="cls"></div>
      <div class="grid2" style="margin-top:10px"><label class="f">Clone<select id="clone"><option value="">—</option>${clones.map(c => `<option ${c === a.clone ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label class="f">Data<input id="dt" type="date" value="${esc(a.dt)}"></label></div>
      <label style="display:flex;gap:10px;align-items:center;margin-top:10px;font-weight:650"><input type="checkbox" id="s0" ${a.s0 ? 'checked' : ''} style="width:24px;height:24px"> Medir seção 0 (base, opcional)</label>
      <p style="margin:10px 0 0" id="gTxt">${txtGps(a)}</p><button class="btn sm" id="gps" style="margin-top:6px">${a.x != null ? 'Regravar GPS' : 'Gravar GPS da árvore'}</button></div>
    <button class="btn pri w" id="medir" style="min-height:60px;font-size:19px;margin-bottom:12px" ${a.s.length ? 'hidden' : ''}>Medir seções</button>
    <div id="secCard" ${a.s.length ? '' : 'hidden'}>
      <div class="card" style="padding:10px"><h2>Seções <span class="mut">(d1 e d2 em cm, casca em mm)</span></h2>
        <div class="sec sh"><span>Altura</span><span>d1</span><span>d2</span><span>Casca</span></div><div id="secs"></div>
        <div class="grid2" style="margin-top:8px"><button class="btn sm" id="maisSec">+ Seção acima</button><button class="btn sm" id="menosSec">− Remover última</button></div></div>
      <div class="card"><h2>Perfil do fuste</h2><div id="perfil"></div><div id="avG"></div></div>
      ${a.st === 'F' ? '<div class="card"><b>Árvore concluída.</b> Pode corrigir os valores; as mudanças sobem sozinhas.</div><button class="btn g w" id="outra" style="min-height:60px;font-size:19px;margin-bottom:12px">+ Próxima árvore</button>' : '<button class="btn pri w" id="fim" style="min-height:64px;font-size:20px;margin-bottom:12px">Finalizar árvore</button>'}
    </div>
    <button class="btn dan w" id="del">Excluir árvore</button>`;
  const cls = () => { $('#cls').innerHTML = textoClasse(a); };
  const atualizar = () => {
    const v = CUB.verificar(a);
    (a.s || []).forEach((s, i) => { const r = document.getElementById('av' + i); if (r) r.textContent = (v.porSec.get(s.h) || []).join(' · '); const row = document.getElementById('sr' + i); if (row) row.classList.toggle('erro', v.porSec.has(s.h)); });
    $('#perfil').innerHTML = perfilSvg(a, v);
    $('#avG').innerHTML = v.gerais.map(g => `<div class="alert">${esc(g)}</div>`).join('');
  };
  const campos = () => [...document.querySelectorAll('#secs input')];
  const desenharSecs = () => {
    $('#secs').innerHTML = a.s.map((s, i) => `<div class="sec" id="sr${i}"><b>${String(s.h).replace('.', ',')} m</b>${['a', 'b', 'c'].map(k => `<input data-i="${i}" data-k="${k}" inputmode="${imCub()}" autocomplete="off" enterkeyhint="next" value="${esc(f1(s[k]))}" aria-label="${k === 'a' ? 'd1' : k === 'b' ? 'd2' : 'casca'} a ${s.h} m">`).join('')}<small id="av${i}"></small></div>`).join('');
    atualizar();
  };
  cls(); if (a.s.length) desenharSecs();
  if (a.x == null) gpsArv(a);
  const cap = $('#cap'), ht = $('#ht');
  cap.onfocus = ht.onfocus = e => setTimeout(() => { try { e.target.select(); } catch (er) {} }, 0);
  cap.oninput = () => { autoPontoEl(cap); a.cap = num(cap.value); salvar(); cls(); if (a.s.length) atualizar(); };
  ht.oninput = () => { autoPontoEl(ht); a.ht = num(ht.value); salvar(); cls(); };
  ht.onchange = () => { if (a.s.length && a.ht) { refazerSecoes(a); salvar(); desenharSecs(); } };
  cap.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ht.focus(); } };
  ht.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ht.blur(); if (!a.s.length) $('#medir').click(); else { const c = campos().find(x => !x.value); if (c) c.focus(); } } };
  $('#clone').onchange = e => { a.clone = e.target.value; salvar(); cls(); };
  $('#dt').onchange = e => { if (e.target.value) { a.dt = e.target.value; salvar(); } };
  $('#s0').onchange = e => { a.s0 = e.target.checked; if (a.s.length) { if (a.s0 && !a.s.some(s => s.h === 0)) a.s.unshift({ h: 0, a: null, b: null, c: null }); if (!a.s0) a.s = a.s.filter(s => s.h !== 0); desenharSecs(); } salvar(); };
  $('#gps').onclick = () => gpsArv(a);
  $('#medir').onclick = async () => {
    if (!a.cap || !a.ht) { toast('Digite o CAP e a altura total'); (a.cap ? ht : cap).focus(); return; }
    if (!(await confirmaClasse(a))) return;
    refazerSecoes(a); salvar(); $('#medir').hidden = true; $('#secCard').hidden = false; desenharSecs();
    const c = campos()[0]; if (c) { c.focus(); c.scrollIntoView({ block: 'center' }); }
  };
  const secs = $('#secs');
  secs.onfocusin = e => { if (e.target.matches('input')) setTimeout(() => { try { e.target.select(); } catch (er) {} }, 0); };
  secs.oninput = e => { const el = e.target; if (!el.dataset.k) return; autoPontoEl(el); a.s[+el.dataset.i][el.dataset.k] = num(el.value); salvar(); atualizar(); };
  secs.onkeydown = e => { if (e.key !== 'Enter' || !e.target.dataset.k) return; e.preventDefault(); const l = campos(), i = l.indexOf(e.target); if (l[i + 1]) { l[i + 1].focus(); l[i + 1].scrollIntoView({ block: 'center', behavior: 'smooth' }); } else { e.target.blur(); const b = $('#fim'); if (b) b.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  $('#maisSec').onclick = () => { const u = a.s.length ? a.s[a.s.length - 1].h : 0; a.s.push({ h: u < 2 ? 2 : Math.floor(u) + 1, a: null, b: null, c: null }); salvar(); desenharSecs(); const l = campos(); l[l.length - 3].focus(); };
  $('#menosSec').onclick = async () => {
    const u = a.s[a.s.length - 1]; if (!u) return;
    if ((u.a != null || u.b != null) && !(await confirmar(`Remover a seção de ${u.h} m (já tem valores)?`, 'Remover', true))) return;
    a.s.pop(); salvar(); desenharSecs();
  };
  const fim = $('#fim');
  if (fim) fim.onclick = async () => {
    const v = CUB.verificar(a), itens = v.gerais.slice();
    v.porSec.forEach((l, h) => l.forEach(t => itens.push(`${String(h).replace('.', ',')} m: ${t}`)));
    if (a.x == null) itens.push('sem coordenada GPS');
    const its = cubTal(a.c);
    if (its.length && a.cap && a.ht && !CUB.classeDe(its, a.cap / Math.PI, a.ht, a.clone)) itens.push('árvore fora das classes programadas');
    if (itens.length && !(await confirmar('Há pontos para conferir:', 'Finalizar mesmo assim', false, itens.slice(0, 12).concat(itens.length > 12 ? [`… e mais ${itens.length - 12}`] : []), 'Deseja finalizar a árvore mesmo assim?'))) return;
    a.st = 'F'; salvar(); toast(`Árvore ${a.n} concluída`); location.replace('#ct=' + encodeURIComponent(a.c));
  };
  const outra = $('#outra'); if (outra) outra.onclick = () => location.replace('#ct=' + encodeURIComponent(a.c));
  $('#del').onclick = async () => {
    if (!(await confirmar(`Excluir a árvore ${a.n} e todas as seções?`, 'Excluir', true))) return;
    S.cub = S.cub.filter(x => x !== a); if (a.nuvemSig) S.cubDel.push(a.id); salvar(); toast('Árvore excluída'); location.replace('#ct=' + encodeURIComponent(a.c));
  };
  if (!a.cap) setTimeout(() => cap.focus(), 100);
}

// ---------- Excel ----------
function exportarCub(f) {
  const l = (S.cub || []).filter(a => a.f === f && a.cap);
  const abertas = l.filter(a => a.st !== 'F');
  const go = () => {
    const { aoa, n } = CUB.linhas(l, x => nomeFzCub(x), false);
    if (!n) return toast('Nenhuma árvore com seções medidas.');
    baixar(CUB.planilha(aoa, XLSX), CUB.nomeArquivo(nomeFzCub(f)));
    toast(`Exportado: ${n} árvores, ${aoa.length - 1} seções`);
  };
  if (abertas.length) confirmar(`${abertas.length} árvore(s) ainda não finalizada(s): ${abertas.map(a => a.tal + ' nº ' + a.n).join(', ')}.`, 'Exportar assim mesmo').then(ok => ok && go());
  else go();
}

// ---------- início ----------
try { if (localStorage.getItem('sol')) document.body.classList.add('sol'); } catch (e) {}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && rota.aba === 'covas' && navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(w => wake = w).catch(() => {}); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
carregar().then(async () => { render(); await iniciarFirebase(); pintarNuvem(); sincronizar(false); });
}
