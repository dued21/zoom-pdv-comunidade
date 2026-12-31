'use strict';
/* Zoom PDV Comunidade — sistema de ponto de venda local.
   Tudo roda no navegador; os dados ficam no próprio PC (IndexedDB),
   com cópia opcional num arquivo .json escolhido pelo usuário. */

// ===================== utilidades =====================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = c => ((c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlShort = c => { const v = (c || 0) / 100; return v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }); };
const sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
const uid = () => Math.random().toString(36).slice(2, 10);
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clone = o => JSON.parse(JSON.stringify(o));
const nowISO = () => new Date().toISOString();
const pad = (n, l = 2) => String(n).padStart(l, '0');
const digits = s => String(s ?? '').replace(/\D/g, '');
const pct = (a, b) => b ? a / b * 100 : 0;
const fmtPct = v => (isFinite(v) ? v : 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
function parseMoney(v) {
  if (typeof v === 'number') return Math.round(v * 100);
  v = String(v ?? '').trim().replace(/[R$\s]/g, '');
  if (!v) return 0;
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(v);
  return isNaN(n) ? 0 : Math.round(n * 100);
}
const moneyIn = c => ((c || 0) / 100).toFixed(2).replace('.', ',');
function dayKey(d = new Date()) { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function keyDate(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
const addDays = (k, n) => { const d = keyDate(k); d.setDate(d.getDate() + n); return dayKey(d); };
const fmtD = iso => iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
const fmtDT = iso => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const fmtH = iso => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmtKey = k => k ? k.split('-').reverse().join('/') : '';
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// ===================== constantes =====================
const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', crediario: 'Crediário' };
const OS_STATUS = ['Aberta', 'Em análise', 'Aguardando aprovação', 'Aprovada', 'Aguardando peça', 'Em reparo', 'Em teste', 'Pronta', 'Entregue', 'Cancelada'];
const OS_COR = { 'Aberta': 'blue', 'Em análise': 'purple', 'Aguardando aprovação': 'orange', 'Aprovada': 'blue', 'Aguardando peça': 'orange', 'Em reparo': 'purple', 'Em teste': 'purple', 'Pronta': 'green', 'Entregue': 'gray', 'Cancelada': 'red' };
const CHECKLIST = ['Liga', 'Tela / display', 'Touch', 'Câmera traseira', 'Câmera frontal', 'Alto-falante', 'Microfone', 'Wi-Fi', 'Bluetooth', 'Carregamento', 'Biometria / Face ID', 'Botões', 'Sinal / chip', 'Vibração'];
const MOV_TIPO = { entrada: 'Entrada', saida: 'Saída', perda: 'Perda ou avaria', ajuste: 'Ajuste', venda: 'Venda',
  cancelamento: 'Venda cancelada', devolucao: 'Devolução de cliente', devFornecedor: 'Devolução a fornecedor' };
const DESP_CAT = ['Fornecedores', 'Aluguel', 'Energia', 'Internet / telefone', 'Salários', 'Marketing / Instagram', 'Impostos', 'Manutenção', 'Taxas de cartão', 'Outros'];

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  cart: '<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 8H6"/><circle cx="10" cy="20.5" r="1"/><circle cx="17" cy="20.5" r="1"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.3l1.4-2h5.6l1.4 2h1.3A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.5"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/><path d="M6 6l9-3 2 3"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  box: '<path d="M21 8 12 3 3 8l9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  receipt: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4"/>',
  money: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  chart: '<path d="M3 3v18h18M7 15v3M12 10v8M17 6v12"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  doc: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  lua: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  chat: '<path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
};
ICONS.microscope = '<path d="M6 21h14M9 21v-4m-4 0h9m0 4a6 6 0 0 0 1-11M8 12l-2 2m1-4 6-7 4 3-6 7z"/>';
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------- tema claro / escuro (escolha de cada aparelho) ---------- */
const TEMA_KEY = 'zoom-pdv-tema';
const temaMq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function temaPref() { try { const t = localStorage.getItem(TEMA_KEY); return t === 'claro' || t === 'escuro' ? t : 'auto'; } catch { return 'auto'; } }
function temaAtual() { const p = temaPref(); return p === 'auto' ? (temaMq && temaMq.matches ? 'escuro' : 'claro') : p; }
function aplicarTema() {
  const t = temaAtual(); document.documentElement.dataset.tema = t;
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === 'escuro' ? '#111113' : '#f5f5f7';
}
function definirTema(p) {
  try { if (p === 'auto') localStorage.removeItem(TEMA_KEY); else localStorage.setItem(TEMA_KEY, p); } catch {}
  aplicarTema(); render();
}
const temaBtn = (cls = '') => { const esc_ = temaAtual() === 'escuro'; return `<button class="icon-btn tema-ico ${cls}" data-act="temaTrocar" title="${esc_ ? 'Mudar para o modo claro' : 'Mudar para o modo escuro'}">${icon(esc_ ? 'sol' : 'lua')}</button>`; };
aplicarTema();
if (temaMq) { const f = () => { if (temaPref() === 'auto') { aplicarTema(); if (typeof render === 'function' && document.querySelector('#app .side, #app .login')) render(); } }; temaMq.addEventListener ? temaMq.addEventListener('change', f) : temaMq.addListener(f); }
const logoMark = () => `<span class="logo-mark"><svg viewBox="0 0 32 32"><path d="M9 9h14L9 23h14" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;

// ===================== dados =====================
let state = null;
let user = null;
let view = 'dashboard';
const nomePerfil = papel => traduzirTexto(({ admin: 'Administrador', vendedor: 'Vendedor', tecnico: 'Técnico', estoque: 'Estoque' })[papel] || 'Operador');

function seedEmpty() {
  return {
    version: 1, criado: nowISO(), salvoEm: '', seq: {},
    config: {
      loja: { nome: 'Minha Loja', cnpj: '', endereco: '', cidade: '', telefone: '', instagram: '' },
      cupomMsg: 'Obrigado pela preferência!',
      garantiaVenda: 90, garantiaOS: 90, permitirSemEstoque: false, imprimirAuto: false,
      osTermos: 'O aparelho não retirado em até 90 dias após a conclusão do serviço poderá ser vendido para cobrir os custos (Art. 1.275 do Código Civil). A garantia cobre apenas o serviço executado e as peças trocadas, não cobrindo quedas, umidade ou mau uso. A loja não se responsabiliza por dados do aparelho; faça backup antes de deixar o aparelho.',
      validadeOrc: 7,
      orcTexto: 'Orçamento sujeito à disponibilidade de estoque. Valores válidos até a data indicada.',
      garantiaTermos: 'A garantia cobre defeitos de fabricação a partir da data da compra, mediante apresentação deste certificado. Não cobre quedas, trincas, contato com líquidos, oxidação, mau uso, aparelho aberto por terceiros ou desgaste natural. Produtos com selo de garantia violado perdem a garantia. Garantia legal conforme o Código de Defesa do Consumidor (Art. 26).',
      reparoTermos: 'A garantia cobre somente o serviço executado e as peças substituídas descritas nesta nota. Não cobre quedas, umidade, mau uso, aparelho aberto por terceiros ou defeitos diferentes do reparado. Apresente esta nota para usar a garantia.',
      ultimoBackup: '', primeiroAcesso: true, exemplo: false,
      pix: { tipo: 'cpf', chave: '', nome: '', cidade: '' },
      // taxa da maquininha em % (texto, ex.: '4,99'), por número de parcelas; o cliente paga os juros
      credito: { taxa1: '', taxa2: '', taxa3: '' },
    },
    users: [],
    categorias: ['Smartphones', 'Capinhas', 'Películas', 'Carregadores', 'Fones', 'Acessórios', 'Peças'],
    produtos: [], clientes: [], vendas: [], mov: [], caixas: [], os: [], fiado: [], despesas: [], orcamentos: [], diagnosticos: [],
    devolucoes: [], auditoria: [], portaisOS: [], inventarios: [], fornecedores: [], pedidosCompra: [],
    carrinhos: [], reservasEstoque: [], unidadesSeriais: [], comprovantesPix: [],
  };
}
function nextId(col, s = state) { s.seq[col] = (s.seq[col] || 0) + 1; return s.seq[col]; }
function seed() { return migrate(seedEmpty()); }
function migrate(s) {
  const d = seedEmpty();
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  s.config = Object.assign({}, d.config, s.config);
  s.config.loja = Object.assign({}, d.config.loja, s.config.loja);
  if (!s.users.length) { s.users.push({ id: nextId('users', s), nome: 'Administrador', pin: '1234', papel: 'admin', ativo: true }); s.config.primeiroAcesso = true; }
  return s;
}

// ---------- armazenamento ----------
let _db;
function idb() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const r = indexedDB.open('zoom-pdv', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { _db = r.result; res(_db); };
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function idbSet(k, v) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
async function idbDel(k) { const db = await idb(); return new Promise(res => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = () => res(); }); }

let saveTimer = null, saveStatus = 'salvo', fileHandle = null, filePerm = 'none';
function save(opt) {
  state.salvoEm = nowISO();
  let armazenamento;
  if (srv.on) {
    srv.operadorId = user?.id;
    srv.pendente = true; srv.edicao++;
    anotarSincronizacao(opt?.evento || rotuloSincronizacao(view));
    if (opt?.substituir) srv.forcar = srv.edicao;
    armazenamento = srvCache();
  }
  saveStatus = 'salvando'; updateSaveInd();
  clearTimeout(saveTimer); saveTimer = setTimeout(persist, 250);
  return armazenamento;
}
async function persist() {
  saveTimer = null;
  const json = JSON.stringify(state);
  if (srv.on) {
    srvPush();
    if (fileHandle) await writeFile(json);
    return;
  }
  try { await idbSet('state', json); } catch (e) { console.error(e); toast(traduzirTexto("Erro ao salvar no navegador!"), 'bad'); }
  try { localStorage.setItem('zoom-pdv-espelho', json); } catch (e) { /* sem espaço: ok, IndexedDB é o principal */ }
  if (fileHandle) await writeFile(json);
  saveStatus = 'salvo'; updateSaveInd();
}
async function writeFile(json) {
  try {
    filePerm = await fileHandle.queryPermission({ mode: 'readwrite' });
    if (filePerm !== 'granted') return;
    const w = await fileHandle.createWritable();
    await w.write(json || JSON.stringify(state)); await w.close();
  } catch (e) { console.error(e); filePerm = 'erro'; }
}
window.addEventListener('beforeunload', () => {
  if (saveTimer && !srv.on) { try { localStorage.setItem('zoom-pdv-espelho', JSON.stringify(state)); } catch (e) { } }
});
async function load() {
  let a = null, b = null;
  try { const s = await idbGet('state'); if (s) a = JSON.parse(s); } catch (e) { console.error(e); }
  try { const s = localStorage.getItem('zoom-pdv-espelho'); if (s) b = JSON.parse(s); } catch (e) { }
  let s = a;
  if (b && (!a || (b.salvoEm || '') > (a.salvoEm || ''))) s = b;
  state = migrate(s || seed());
  try {
    fileHandle = (await idbGet('fileHandle')) || null;
    if (fileHandle) filePerm = await fileHandle.queryPermission({ mode: 'readwrite' });
  } catch (e) { fileHandle = null; }
  if (!s) save();
}

// ---------- servidor (PC + celular) ----------
const SRV_PORTA = 5270;
const srv = { on: false, local: false, chave: '', bancoId: null, escopo: 'livre', operadorEscopo: null,
  rev: 0, base: null, enviando: false, consultando: false,
  pendente: false, forcar: 0, edicao: 0, envio: null, status: 'ok', renderPendente: false, retry: null, espera: 1000, cacheOk: true };
let filaSincronizacao = [];
let autorizacoesPendentes = [];
let sessaoOperador = '';
try { sessaoOperador = sessionStorage.getItem('zoom-pdv-sessao') || ''; } catch { }
const controleAtivo = () => state?.config?.controleOperadores?.ativo === true;
const regraOperador = () => state?.config?.controleOperadores?.regras?.[user?.papel] || {};
const tituloAcao = acao => ({ preco: 'Alteração de preço ou custo', estoque: 'Ajuste de estoque', desconto: 'Desconto em venda',
  devolucao: 'Devolução acima do limite', cancelamento: 'Cancelamento de venda', pisoVenda: 'Autorizar venda abaixo do limite' })[acao.tipo] || 'Autorização';
function guardarSessao(valor) {
  sessaoOperador = valor;
  try { if (valor) sessionStorage.setItem('zoom-pdv-sessao', valor); else sessionStorage.removeItem('zoom-pdv-sessao'); } catch { }
}
async function abrirSessaoOperador(id, pin) {
  const r = await api('/api/loja/sessao/iniciar', { method: 'POST',
    body: JSON.stringify({ bancoId: srv.bancoId, operadorId: id, pin }), signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.erro || 'Não foi possível entrar.');
  guardarSessao(j.sessao);
}
function acaoPermitidaLocal(acao) {
  if (!controleAtivo() || isAdmin()) return true;
  const r = regraOperador();
  if (acao.tipo === 'preco') return r.preco === true;
  if (acao.tipo === 'estoque') return r.estoque === true;
  if (acao.tipo === 'cancelamento') return r.cancelar === true;
  if (acao.tipo === 'pisoVenda') return false;
  return acao.valor <= (r[acao.tipo] || 0);
}
function pedirAutorizacao(acao) {
  return new Promise(resolve => {
    const admins = state.users.filter(u => u.ativo !== false && u.papel === 'admin');
    let resolvido = false;
    openModal({ title: tituloAcao(acao), size: 'sm', html: `<form data-form="aprovarOperacao"><div class="modal-b">
      <p>Um responsável precisa confirmar esta operação.${['desconto','devolucao','cancelamento'].includes(acao.tipo) ? ' Valor: ' + brl(acao.valor) + '.' : ''}</p>
      ${sel(traduzirTexto("Responsável"), 'responsavel', admins.map(u => [u.id, u.nome]), '', 'c12')}
      ${fld(traduzirTexto("PIN do responsável"), 'pin', '', 'c12', 'type="password" required inputmode="numeric" maxlength="8" autocomplete="off" autofocus')}
      </div>${foot(traduzirTexto("Autorizar"))}</form>`,
      onOpen: bg => {
        const form = $('form', bg);
        form.acao = acao;
        form.resolver = prova => { resolvido = true; resolve(prova); };
      },
      onClose: () => { if (!resolvido) resolve(null); },
    });
  });
}
async function prepararAutorizacao(acao) {
  if (acaoPermitidaLocal(acao)) return true;
  if (autorizacoesPendentes.some(p => jeq(p.acao, acao))) return true;
  const prova = await pedirAutorizacao(acao);
  if (!prova) return false;
  autorizacoesPendentes.push({ acao, id: prova });
  return true;
}
const rotuloSincronizacao = pagina => ({
  pdv: 'Movimentação no caixa', caixa: 'Caixa', os: 'Ordem de serviço', produtos: 'Cadastro de produto',
  estoque: 'Movimentação de estoque', vendas: 'Alteração em venda', clientes: 'Cadastro de cliente',
  financeiro: 'Alteração financeira', config: 'Configuração da loja', orcamentos: 'Orçamento',
})[pagina] || 'Alteração no PDV';
function anotarSincronizacao(rotulo, status = 'pendente', rev = null) {
  filaSincronizacao.push({ id: idOperacao(), edicao: srv.edicao, data: nowISO(), rotulo, status, rev });
  if (status === 'confirmada') limitarHistoricoSincronizacao();
}
function marcarSincronizacao(edicao, status, rev = null) {
  for (const item of filaSincronizacao) {
    if (item.edicao > edicao || ['confirmada', 'revisar-confirmada'].includes(item.status)) continue;
    if (status === 'confirmada' && item.conflito) item.status = 'revisar-confirmada';
    else item.status = status;
    item.rev = rev;
  }
  limitarHistoricoSincronizacao();
}
function limitarHistoricoSincronizacao() {
  const concluidas = filaSincronizacao.filter(i => i.status === 'confirmada');
  if (concluidas.length > 100) {
    const antigas = new Set(concluidas.slice(0, -100).map(i => i.id));
    filaSincronizacao = filaSincronizacao.filter(i => !antigas.has(i.id));
  }
}
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
const aparelhoId = lsGet('zoom-pdv-aparelho') || (() => { const id = uid() + uid(); lsSet('zoom-pdv-aparelho', id); return id; })();
const idOperacao = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
const srvCacheKey = (() => {
  try {
    const k = sessionStorage.getItem('zoom-pdv-aba') || idOperacao();
    sessionStorage.setItem('zoom-pdv-aba', k); return 'srvcache-' + k;
  } catch { return 'srvcache'; }
})();
function srvPegarChave() {
  const m = location.hash.match(/k=([a-f0-9]{16,64})/i);
  if (m) { lsSet('zoom-pdv-chave', m[1].toLowerCase()); history.replaceState(null, '', location.pathname + location.search); }
  srv.chave = lsGet('zoom-pdv-chave') || '';
}
function api(p, opt = {}) {
  const h = { 'x-chave': srv.chave, 'x-aparelho': aparelhoId, 'x-usuario': encodeURIComponent(user ? user.nome : ''),
    'x-zoom': '1', 'x-zoom-aba': srvCacheKey };
  if (opt.body) h['content-type'] = opt.tipo || 'application/json';
  if (sessaoOperador) h['x-zoom-sessao'] = sessaoOperador;
  return fetch(p, { cache: 'no-store', ...opt, headers: { ...h, ...opt.headers } });
}
const escopoSemCustos = escopo => escopo === 'atendimento' || escopo === 'estoque' || escopo === 'entrada';
const custosDoOperador = () => !controleAtivo() || isAdmin();
function dadosCacheServidor() {
  return { bancoId: srv.bancoId, local: srv.local, escopo: srv.escopo, operadorEscopo: srv.operadorEscopo, rev: srv.rev,
    state: escopoSemCustos(srv.escopo) ? custoEstoque.semCustos(state) : state };
}
function dadosFilaServidor() {
  return { ...dadosCacheServidor(), base: srv.base, pendente: true, edicao: srv.edicao, forcar: srv.forcar,
    envio: srv.envio, operadorId: srv.operadorId, autorizacoesPendentes };
}
async function srvCache() {
  try {
    const pendente = srv.pendente;
    const dados = dadosCacheServidor();
    const json = JSON.stringify(pendente ? dadosFilaServidor() : dados);
    const db = await idb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite'), kv = tx.objectStore('kv');
      kv.put(JSON.stringify(filaSincronizacao), 'fila-' + srvCacheKey);
      if (pendente) kv.put(json, srvCacheKey);
      else {
        kv.delete(srvCacheKey);
        const chaveConfirmado = dados.escopo === 'livre' ? 'srvcache-confirmado' : srvCacheKey + '-confirmado';
        if (dados.escopo !== 'livre') kv.delete('srvcache-confirmado');
        if (dados.escopo === 'entrada') kv.delete(chaveConfirmado);
        else {
          const leitura = kv.get(chaveConfirmado);
          leitura.onsuccess = () => {
            let anterior;
            try { anterior = JSON.parse(leitura.result); } catch {}
            if (anterior?.bancoId !== dados.bancoId || anterior?.operadorEscopo !== dados.operadorEscopo ||
                !(anterior?.rev > dados.rev)) kv.put(json, chaveConfirmado);
          };
        }
      }
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    srv.cacheOk = true;
  } catch (e) { srv.cacheOk = false; console.error(e); }
  updateSaveInd();
  return srv.cacheOk;
}
// junta as mudanças deste aparelho (m) com as de outro (t), a partir da última versão em comum (b)
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const jeq = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const REF_CAMPO = { vendas: 'vendaId', os: 'osId', orcamentos: 'orcId', clientes: 'clienteId', produtos: 'prodId', caixas: 'caixaId', users: 'userId', fiado: 'fiadoId', despesas: 'despesaId', diagnosticos: 'diagId' };
const OS_SENHA_CAMPOS = ['senhaEnvelope', 'senhaRemover', 'senhaGuardada'];
function merge3(b, m, t, ctx, col, campo) {
  if (jeq(m, b)) return t;
  if (jeq(t, b)) return m;
  if (col === 'os' && campo === 'icloud') {
    if (!jeq(m, t)) ctx.conflitos++;
    return m;
  }
  if (col === 'salvoEm' && !campo) return m > t ? m : t;
  if (col === 'produtos' && campo === 'estoque' && [b, m, t].every(Number.isFinite)) return t + (m - b);
  if (col === 'seq' && [m, t].every(Number.isSafeInteger)) return Math.max(m, t);
  if (Array.isArray(m) && Array.isArray(t)) {
    if (!campo || ['historico', 'entrada', 'saida'].includes(campo)) return mergeArr(Array.isArray(b) ? b : [], m, t, ctx, col);
    if (!jeq(m, t)) ctx.conflitos++;
    return m;
  }
  if (isObj(m) && isObj(t)) {
    const bb = isObj(b) ? b : {}; const out = Object.create(null), locais = new Set();
    ctx.camposLocais.set(out, locais);
    const aparelho = col === 'os' && campo === 'aparelho';
    if (aparelho) {
      const camposSenha = o => Object.fromEntries(OS_SENHA_CAMPOS.map(k => [k, o[k]]));
      const baseSenha = camposSenha(bb), minhaSenha = camposSenha(m), outraSenha = camposSenha(t);
      if (!jeq(minhaSenha, baseSenha) && !jeq(outraSenha, baseSenha) && !jeq(minhaSenha, outraSenha)) ctx.conflitos++;
      Object.assign(out, jeq(minhaSenha, baseSenha) ? outraSenha : minhaSenha);
    }
    for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) {
      if (aparelho && OS_SENHA_CAMPOS.includes(k)) continue;
      if (!(k in m) && k in bb) { if (!jeq(t[k], bb[k])) out[k] = t[k]; continue; }
      if (!(k in t) && k in bb) { if (!jeq(m[k], bb[k])) { out[k] = m[k]; locais.add(k); } continue; }
      out[k] = merge3(bb[k], m[k], t[k], ctx, col || k, col ? k : undefined);
      if (out[k] === m[k] && !jeq(m[k], bb[k])) locais.add(k);
    }
    return out;
  }
  if (!jeq(m, t)) ctx.conflitos++;
  return m;
}
function mergeArr(b, m, t, ctx, col) {
  const comId = a => a.every(x => isObj(x) && x.id != null);
  if (!comId(m) || !comId(t) || !comId(b)) {
    const bs = new Set(b.map(x => JSON.stringify(x))), ms = new Set(m.map(x => JSON.stringify(x))), ts = new Set(t.map(x => JSON.stringify(x)));
    const out = t.filter(x => { const s = JSON.stringify(x); return !(bs.has(s) && !ms.has(s)); });
    m.forEach(x => { const s = JSON.stringify(x); if (!bs.has(s) && !ts.has(s)) out.push(x); });
    return out;
  }
  const B = new Map(b.map(x => [x.id, x])), M = new Map(m.map(x => [x.id, x])), T = new Map(t.map(x => [x.id, x]));
  const out = [];
  for (const x of t) {
    if (M.has(x.id)) {
      if (B.has(x.id)) out.push(merge3(B.get(x.id), M.get(x.id), x, ctx, col));
      else out.push(x);
    } else if (!B.has(x.id) || !jeq(x, B.get(x.id))) out.push(x);
  }
  let ultimo = [...m, ...t].reduce((max, o) => Math.max(max, +o.id || 0), ctx.sequencias[col] || 0);
  for (const x of m) {
    const velho = x.id;
    if (col === 'mov' && !B.has(velho)) ctx.novosMovimentos.add(x);
    if (!B.has(velho) && T.has(velho)) {
      const novo = ++ultimo;
      x.id = novo; if (x.num === velho) x.num = novo;
      if (col === 'produtos' && x.codigo === pad(velho, 5)) x.codigo = pad(novo, 5);
      (ctx.remap[col] = ctx.remap[col] || {})[velho] = novo;
      out.push(x);
    } else if (!T.has(velho) && (!B.has(velho) || !jeq(x, B.get(velho)))) out.push(x);
  }
  return out;
}
function mergeEstado(base, mine, theirs, avisar = false) {
  mine = clone(mine);
  const meus = new WeakSet(); (function marcar(o) { if (o && typeof o === 'object') { meus.add(o); Object.values(o).forEach(marcar); } })(mine);
  const ctx = { remap: {}, camposLocais: new WeakMap(), novosMovimentos: new WeakSet(), conflitos: 0, sequencias: {} };
  for (const col of new Set([...Object.keys(mine.seq || {}), ...Object.keys(theirs.seq || {})])) {
    ctx.sequencias[col] = Math.max(mine.seq?.[col] || 0, theirs.seq?.[col] || 0);
  }
  const out = merge3(base, mine, theirs, ctx);
  if (Object.keys(ctx.remap).length) {
    out.seq = { ...out.seq };
    for (const [col, mp] of Object.entries(ctx.remap)) out.seq[col] = Math.max(ctx.sequencias[col] || 0, ...Object.values(mp));
    (function trocar(o) {
      if (!o || typeof o !== 'object') return;
      if (!Array.isArray(o)) for (const [col, mp] of Object.entries(ctx.remap)) {
        const campos = col === 'diagnosticos' ? ['diagId', 'laudoId'] : [REF_CAMPO[col]];
        for (const f of campos) {
          if (!f || (!meus.has(o) && !ctx.camposLocais.get(o)?.has(f)) || !Object.hasOwn(mp, o[f])) continue;
          const anterior = o[f];
          o[f] = mp[anterior];
          if (f === 'laudoId' && typeof o.evidencia === 'string' && o.evidencia.endsWith(' · Laudo Android nº ' + pad(anterior, 4))) {
            o.evidencia = o.evidencia.slice(0, -pad(anterior, 4).length) + pad(o[f], 4);
          }
        }
      }
      if (ctx.remap.vendas && meus.has(o)) for (const campo of ['ref', 'obs']) {
        const etiqueta = /^(Venda nº |Pago na venda nº |Estorno da venda nº )(\d+)$/i.exec(o[campo] || '');
        if (etiqueta && Object.hasOwn(ctx.remap.vendas, +etiqueta[2])) o[campo] = etiqueta[1] + pad(ctx.remap.vendas[+etiqueta[2]], 6);
      }
      Object.values(o).forEach(trocar);
    })(out);
  }
  // Os movimentos locais novos ficam depois dos já confirmados pelo servidor.
  const saldos = new Map((out.produtos || []).map(p => [p.id, p.estoque]));
  for (let i = (out.mov || []).length - 1; i >= 0; i--) {
    const m = out.mov[i];
    if (!ctx.novosMovimentos.has(m)) continue;
    const saldo = saldos.get(m.prodId);
    if (Number.isFinite(saldo) && Number.isFinite(m.qtd)) {
      m.saldo = saldo; saldos.set(m.prodId, saldo - m.qtd);
    }
  }
  const produtosBase = new Map((base?.produtos || []).map(p => [p.id, p]));
  const produtosRemotos = new Map((theirs.produtos || []).map(p => [p.id, p]));
  const novosPorProduto = new Map();
  for (const m of out.mov || []) {
    if (!ctx.novosMovimentos.has(m)) continue;
    const lista = novosPorProduto.get(m.prodId) || [];
    lista.push(m); novosPorProduto.set(m.prodId, lista);
  }
  for (const p of out.produtos || []) {
    const origem = produtosBase.get(p.id), remoto = produtosRemotos.get(p.id), movimentos = novosPorProduto.get(p.id);
    if (!origem || !remoto || !movimentos || jeq(origem, remoto)) continue;
    const ajuste = { ...remoto };
    if (ajuste.estoque + sum(movimentos, m => m.qtd) !== p.estoque) continue;
    for (const m of movimentos) custoEstoque.movimentar(ajuste, m.qtd, m.custoUnitarioEntrada, m.custoTotalEntrada);
    p.custo = ajuste.custo; p.custoInformado = ajuste.custoInformado;
    if (ajuste.valorEstoque) p.valorEstoque = ajuste.valorEstoque; else delete p.valorEstoque;
  }
  if (avisar && (ctx.conflitos || Object.keys(ctx.remap).length)) {
    for (const item of filaSincronizacao.filter(i => i.status === 'pendente' || i.status === 'revisar')) item.conflito = true;
  }
  if (avisar && ctx.conflitos) toast(traduzirTexto("Houve edições no mesmo campo em dois aparelhos. Confira o histórico de sincronização."), 'warn');
  if (avisar && Object.keys(ctx.remap).length) toast(traduzirTexto("A numeração de registros novos foi ajustada ao sincronizar. Confira o número antes de imprimir."), 'warn');
  return out;
}
function srvAplicar(j, juntar) {
  const restrito = escopoSemCustos(j.escopo);
  const remoto = restrito ? custoEstoque.semCustos(j.state) : j.state;
  if (remoto) {
    const anterior = juntar && srv.base ? JSON.parse(srv.base) : null;
    const local = restrito ? custoEstoque.semCustos(state) : state;
    state = migrate(anterior ? mergeEstado(restrito ? custoEstoque.semCustos(anterior) : anterior, local, remoto, true) : (juntar ? local : remoto));
  }
  srv.base = remoto ? JSON.stringify(remoto) : null;
  srv.rev = j.rev; srv.bancoId = j.bancoId || null;
  srv.escopo = j.escopo || 'livre'; srv.operadorEscopo = j.operadorId ?? null;
  if (user) user = state.users.find(u => u.id === user.id && u.ativo !== false) || null;
}
function srvLer(versao) {
  const etag = `"${srv.bancoId}:${srv.rev}:${srv.escopo}:${srv.operadorEscopo ?? ''}:2"`;
  const headers = versao && srv.bancoId ? { 'if-none-match': etag } : {};
  return api('/api/estado', { headers, signal: AbortSignal.timeout(15000) });
}
async function operarLoja(rota, dados = {}, atualizar = false) {
  if (!srv.on || !user) throw new Error('Entre no servidor da loja.');
  if (!['ajuda', 'autorizar', 'pix/listar', 'pix/status', 'preco-minimo'].includes(rota)) {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; await persist(); }
    for (let i = 0; i < 25 && (srv.pendente || srv.enviando); i++) {
      await new Promise(resolve => setTimeout(resolve, 120));
    }
    if (srv.pendente || srv.enviando) throw new Error('Aguarde o servidor salvar as alterações e tente novamente.');
  }
  const r = await api('/api/loja/' + rota, { method: 'POST', body: JSON.stringify({
    ...dados, bancoId: srv.bancoId, operadorId: user.id, pinOperador: controleAtivo() ? undefined : String(user.pin),
  }), signal: AbortSignal.timeout(rota==='ajuda' ? 97000 : rota.startsWith('peliculas/') ? 90000 : 15000) });
  const resposta = await r.json();
  if (!r.ok) {
    const erro = new Error(resposta.erro || 'Não foi possível concluir a operação.');
    erro.acao = resposta.acao;
    throw erro;
  }
  if (atualizar && Number.isSafeInteger(resposta.rev)) {
    const rotulo = ({ devolucao: 'Devolução ou troca', 'inventario/aplicar': 'Contagem de inventário',
      'compras/criar': 'Pedido de compra', 'compras/receber': 'Recebimento de compra', 'compras/cancelar': 'Cancelamento de pedido',
      fornecedor: 'Cadastro de fornecedor', 'os-link': 'Link da assistência', 'os-link/revogar': 'Revogação de link' })[rota];
    if (rotulo) anotarSincronizacao(rotulo, 'confirmada', resposta.rev);
    srvCache();
  }
  if (atualizar && !srv.pendente && !srv.enviando) {
    const edicao = srv.edicao;
    try {
      const nova = await srvLer(false);
      if (nova.ok) {
        const snapshot = await nova.json();
        if (snapshot.escopo !== 'entrada' && !srv.pendente && !srv.enviando && srv.edicao === edicao && snapshot.rev >= srv.rev) {
          srvAplicar(snapshot, false); srvCache(); srvRefresh();
        }
      }
    } catch { srv.renderPendente = true; }
  }
  return resposta;
}
function srvReagendar(atraso = srv.espera) {
  clearTimeout(srv.retry);
  srv.retry = setTimeout(() => { srv.retry = null; srvPush(); }, atraso);
}
async function srvPush() {
  if (srv.trocandoSessao || !srv.pendente || srv.enviando || saveTimer || ['negado', 'outroBanco', 'erro'].includes(srv.status)) return;
  if (controleAtivo() && (!sessaoOperador || srv.escopo === 'entrada' ||
      (srv.operadorId != null && srv.operadorId !== srv.operadorEscopo))) return;
  srv.enviando = true; clearTimeout(srv.retry); srv.retry = null;
  if (!srv.envio) srv.envio = {
    id: idOperacao(), json: JSON.stringify(escopoSemCustos(srv.escopo) ? custoEstoque.semCustos(state) : state), edicao: srv.edicao, forcar: srv.forcar,
    rev: srv.rev, bancoId: srv.bancoId, operadorId: srv.operadorId ?? user?.id,
    aprovacoes: autorizacoesPendentes.map(p => p.id),
  };
  const envio = srv.envio;
  await srvCache();
  try {
    const { id, json, rev, bancoId, forcar, operadorId, aprovacoes } = envio;
    const dados = JSON.stringify({ operacao: id, baseRev: rev, bancoId, forcar: !!forcar, operadorId, aprovacoes });
    const r = await api('/api/estado', { method: 'PUT', body: dados.slice(0, -1) + ',"state":' + json + '}', signal: AbortSignal.timeout(30000) });
    if (r.status === 409) {
      const j = await r.json();
      if (j.rev < rev || (!j.state && srv.base)) srv.status = 'outroBanco';
      else {
        srvAplicar(j, true);
        srv.envio = null; srv.status = 'ok'; srv.espera = 1000;
        srvRefresh();
        srvReagendar(400);
      }
    } else if (r.status === 401 || r.status === 403) srv.status = 'negado';
    else if (r.status === 412) srv.status = 'outroBanco';
    else if (r.status === 428) {
      srv.acaoPendente = (await r.json()).acao;
      srv.envio = null; srv.status = 'erro';
      autorizacoesPendentes = autorizacoesPendentes.filter(p => !jeq(p.acao, srv.acaoPendente));
    }
    else if ([400, 413, 422].includes(r.status)) {
      srv.status = 'erro'; srv.envio = null;
      srv.erroGravacao = (await r.json().catch(() => ({}))).erro || '';
    }
    else if (r.ok) {
      const j = await r.json();
      if (!Number.isSafeInteger(j.rev)) throw new Error('Revisão inválida');
      srv.rev = j.rev; srv.base = json; srv.status = 'ok'; srv.espera = 1000; srv.erroGravacao = '';
      if (j.estoqueConfirmado) {
        Object.assign(state, j.estoqueConfirmado);
        srv.base = JSON.stringify({ ...JSON.parse(json), ...j.estoqueConfirmado });
      }
      if (j.senhasConfirmadas) {
        const base = JSON.parse(srv.base);
        for (const { id, guardada } of j.senhasConfirmadas) {
          const antes = base.os?.find(o => o.id === id)?.aparelho;
          const agora = state.os?.find(o => o.id === id)?.aparelho;
          if (agora?.senhaEnvelope === antes?.senhaEnvelope && agora?.senhaRemover === antes?.senhaRemover) {
            if (agora) osLimparEnvioSenha(agora, guardada);
          }
          if (antes) osLimparEnvioSenha(antes, guardada);
        }
        srv.base = JSON.stringify(base);
      }
      srv.envio = null;
      if (srv.forcar === forcar) srv.forcar = 0;
      srv.pendente = srv.edicao !== envio.edicao;
      autorizacoesPendentes = autorizacoesPendentes.filter(p => !(aprovacoes || []).includes(p.id));
      srv.acaoPendente = null;
      marcarSincronizacao(envio.edicao, 'confirmada', j.rev);
      if (!srv.pendente) saveStatus = 'salvo';
      else if (!saveTimer) srvReagendar(0);
    } else throw new Error('HTTP ' + r.status);
  } catch (e) {
    srv.status = 'offline';
    srvReagendar(); srv.espera = Math.min(srv.espera * 2, 30000);
  }
  if (['negado', 'erro', 'outroBanco'].includes(srv.status)) marcarSincronizacao(envio.edicao, 'revisar');
  await srvCache();
  srv.enviando = false;
  if (srv.pendente && !saveTimer && !srv.retry && srv.status === 'ok') srvReagendar(0);
  updateSaveInd();
}
function podeRedesenhar() {
  if (modals.length) return false;
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !(ae.id === 'pdv-busca' && !ae.value)) return false;
  return true;
}
function srvRefresh() {
  if (!user || !podeRedesenhar()) { srv.renderPendente = true; if (!user && !modals.length) render(); return; }
  srv.renderPendente = false;
  const foco = document.activeElement && document.activeElement.id === 'pdv-busca';
  const c = $('#content'); const st = c ? c.scrollTop : 0;
  render();
  const c2 = $('#content'); if (c2) c2.scrollTop = st;
  if (foco && $('#pdv-busca')) $('#pdv-busca').focus();
}
let contatoWindows = null, consultaRemota = 0;
async function verificarComputadores() {
  if (!srv.local || !isAdmin() || document.hidden || Date.now() - consultaRemota < 10000) return;
  consultaRemota = Date.now();
  try {
    const r = await api('/api/info', { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const pcs = (await r.json()).aparelhos.filter(a => a.tipo === 'Windows' && a.via !== 'pc');
    contatoWindows = pcs.length ? Date.now() - Math.min(...pcs.map(a => a.haSeg)) * 1000 : 0;
  } catch { contatoWindows = null; }
  updateSaveInd();
}
function situacaoWindows() {
  if (contatoWindows === null) return traduzirTexto("Windows remoto sem confirmação");
  return traduzirTexto(contatoWindows && Date.now() - contatoWindows <= 30000 ? "Windows remoto ativo" : "Sem Windows remoto ativo");
}
async function srvPoll() {
  if (srv.trocandoSessao || !srv.on || srv.enviando || srv.consultando || saveTimer || ['negado', 'outroBanco', 'erro'].includes(srv.status)) return;
  if (srv.renderPendente && podeRedesenhar()) srvRefresh();
  if (srv.pendente) { if (!srv.retry) srvPush(); return; }
  if (modals.length) {
    payPixAtualizar();
  }
  const edicao = srv.edicao, rev = srv.rev;
  srv.consultando = true;
  try {
    const r = await srvLer(true);
    if (r.ok || r.status === 304) verificarComputadores();
    if (r.status === 401 || r.status === 403) { srv.status = 'negado'; return; }
    if (r.status !== 304 && !r.ok) throw new Error('HTTP ' + r.status);
    const j = r.status === 304 ? null : await r.json();
    if (srv.enviando || srv.pendente || edicao !== srv.edicao || rev !== srv.rev) return;
    srv.status = 'ok';
    if (j?.escopo === 'entrada' && (user || sessaoOperador)) {
      ACT.logout();
      srvAplicar(j, false); srvCache(); render();
      return;
    }
    if (j && !modals.length && (j.rev !== srv.rev || j.bancoId !== srv.bancoId || (j.escopo || 'livre') !== srv.escopo)) {
      srvAplicar(j, false); srvCache(); srvRefresh();
    }
  } catch (e) {
    if (!srv.enviando && edicao === srv.edicao && rev === srv.rev) srv.status = 'offline';
  } finally { srv.consultando = false; updateSaveInd(); }
}
async function srvLerCache() {
  try {
    const c = await idbGet(srvCacheKey);
    if (c) return JSON.parse(c);
    const confirmado = await idbGet(srvCacheKey + '-confirmado') || await idbGet('srvcache-confirmado');
    if (srvCacheKey === 'srvcache') return confirmado ? JSON.parse(confirmado) : null;
    // Migra uma única vez a fila criada por uma versão anterior.
    const db = await idb();
    const legado = await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite'), kv = tx.objectStore('kv');
      const q = kv.get('srvcache');
      let anterior = null;
      q.onsuccess = () => {
        if (!q.result) return;
        try { anterior = JSON.parse(q.result); } catch { return; }
        kv.put(q.result, srvCacheKey); kv.delete('srvcache');
      };
      tx.oncomplete = () => resolve(anterior);
      tx.onabort = () => reject(tx.error);
    });
    return legado || (confirmado ? JSON.parse(confirmado) : null);
  } catch (e) { console.error(e); return null; }
}
const chaveFilaOperador = (bancoId, operadorId) => srvCacheKey + '-operador-' + bancoId + '-' + operadorId;
function srvRestaurarFila(cache) {
  const restrito = escopoSemCustos(cache.escopo);
  state = migrate(restrito ? custoEstoque.semCustos(cache.state) : cache.state);
  srv.rev = cache.rev; srv.bancoId = cache.bancoId || null;
  srv.escopo = cache.escopo || 'livre'; srv.operadorEscopo = cache.operadorEscopo ?? null;
  srv.base = cache.base && restrito ? JSON.stringify(custoEstoque.semCustos(JSON.parse(cache.base))) :
    cache.base || (cache.pendente ? null : JSON.stringify(state));
  srv.pendente = !!cache.pendente; srv.envio = cache.envio || null; srv.operadorId = cache.operadorId;
  autorizacoesPendentes = Array.isArray(cache.autorizacoesPendentes) ? cache.autorizacoesPendentes : [];
  srv.edicao = cache.edicao || 0; srv.forcar = cache.forcar || 0;
}
async function srvCarregarOperador(operadorId) {
  const resposta = await srvLer(false);
  if (!resposta.ok) throw new Error('Não foi possível abrir os dados deste operador.');
  const j = await resposta.json();
  if (!j.state || j.operadorId !== operadorId || j.bancoId !== srv.bancoId) throw new Error('A sessão do operador não está disponível.');
  for (let n = 0; srv.enviando && n < 25; n++) await new Promise(resolve => setTimeout(resolve, 120));
  if (srv.enviando) throw new Error('Aguarde o salvamento em andamento antes de trocar de operador.');
  if (srv.pendente && (srv.operadorId !== operadorId || (srv.escopo !== 'livre' && srv.escopo !== j.escopo))) {
    const fila = { ...dadosFilaServidor(), historico: filaSincronizacao };
    await idbSet(chaveFilaOperador(fila.bancoId, fila.operadorId), JSON.stringify(fila));
    srv.pendente = false; srv.envio = null; srv.forcar = 0;
    autorizacoesPendentes = []; filaSincronizacao = [];
  }
  let chaveRecuperada;
  if (!srv.pendente) {
    const chave = chaveFilaOperador(j.bancoId, operadorId);
    const fila = JSON.parse(await idbGet(chave) || 'null');
    if (fila?.pendente && (!fila.escopo || fila.escopo === 'livre' || fila.escopo === j.escopo)) {
      srvRestaurarFila(fila);
      filaSincronizacao = Array.isArray(fila.historico) ? fila.historico : [];
      chaveRecuperada = chave;
    }
  }
  if (srv.pendente) {
    if (!srv.base && !srv.envio) throw new Error('Não há revisão de origem para sincronizar as alterações deste operador.');
    if (!srv.envio && !srv.forcar && j.rev !== srv.rev) srvAplicar(j, true);
    srv.escopo = j.escopo; srv.operadorEscopo = j.operadorId;
  } else srvAplicar(j, false);
  srv.status = 'ok';
  await srvCache();
  if (chaveRecuperada && srv.cacheOk) await idbDel(chaveRecuperada);
}
// O PC da loja é o servidor de todas as sessões conectadas pelo endereço dele.
async function srvConectar() {
  srvPegarChave();
  const cache = await srvLerCache();
  let sj;
  try {
    const r = await fetch('/api/ping', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json().catch(() => null);
    if (!j || j.app !== 'zoom-pdv') { await load(); return 'ok'; }
    srv.on = true; srv.local = !!j.local;
    if (!srv.local && !srv.chave) return 'negado';
    const rr = await srvLer(false);
    if (rr.status === 401 || rr.status === 403) return 'negado';
    if (!rr.ok) throw new Error('HTTP ' + rr.status);
    sj = await rr.json();
  } catch (e) {
    if (!cache?.state || (!cache.local && !srv.chave)) return 'offline';
    srv.on = true; srv.local = !!cache.local; srv.status = 'offline';
  }
  try { filaSincronizacao = JSON.parse(await idbGet('fila-' + srvCacheKey) || '[]'); } catch { filaSincronizacao = []; }
  const entrada = sj?.escopo === 'entrada';
  const mudouPerfil = sj && sj.escopo !== 'livre' && cache?.pendente &&
    (cache.operadorId !== sj.operadorId || (cache.escopo && cache.escopo !== 'livre' && cache.escopo !== sj.escopo));
  if (mudouPerfil) {
    await idbSet(chaveFilaOperador(cache.bancoId || sj.bancoId, cache.operadorId), JSON.stringify({ ...cache, historico: filaSincronizacao }));
    filaSincronizacao = [];
  }
  if (entrada) guardarSessao('');
  const recuperar = cache?.state && !mudouPerfil && (cache.pendente || !sj);
  if (recuperar) {
    srvRestaurarFila(cache);
    srv.bancoId ||= sj?.bancoId || null;
    srv.escopo = sj?.escopo || srv.escopo; srv.operadorEscopo = sj?.operadorId ?? srv.operadorEscopo;
    if (sj && ((cache.bancoId && cache.bancoId !== sj.bancoId) || srv.rev > sj.rev)) srv.status = 'outroBanco';
    else if (sj && !srv.envio && srv.rev !== sj.rev && !srv.forcar) {
      if (srv.base) srvAplicar(sj, true);
      else srv.status = 'outroBanco';
    }
    if (srv.pendente) saveStatus = 'salvando';
  } else {
    srvAplicar(sj, false);
    if (!sj.state) state = seed();
    if (srv.escopo === 'livre' && JSON.stringify(state) !== srv.base) save();
  }
  try { fileHandle = (await idbGet('fileHandle')) || null; if (fileHandle) filePerm = await fileHandle.queryPermission({ mode: 'readwrite' }); } catch (e) { fileHandle = null; }
  srvCache();
  setInterval(srvPoll, 2000);
  const reconectar = () => {
    if (srv.pendente && srv.status === 'offline') { clearTimeout(srv.retry); srv.retry = null; }
    srvPoll();
  };
  window.addEventListener('online', reconectar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reconectar(); });
  if (srv.pendente && !saveTimer) srvReagendar(0);
  return 'ok';
}
// página aberta direto do arquivo (jeito antigo): se o servidor estiver ligado, leva os dados para ele e muda de endereço
async function srvMigrarDoArquivo() {
  const base = `http://localhost:${SRV_PORTA}`;
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 1500);
  try {
    const j = await (await fetch(base + '/api/ping', { cache: 'no-store', signal: ctl.signal })).json();
    clearTimeout(tm);
    if (j.app !== 'zoom-pdv') throw new Error('outro');
    if (!j.temDados) {
      const r = await fetch(base + '/api/migrar', { method: 'POST', headers: { 'x-zoom': '1' }, body: JSON.stringify(state) });
      if (!r.ok) throw new Error('migrar ' + r.status);
    }
    lsSet('zoom-pdv-migrado', '1');
    location.replace(base + '/');
    return 'redirect';
  } catch (e) {
    clearTimeout(tm);
    return lsGet('zoom-pdv-migrado') ? 'bloqueado' : 'ok';
  }
}
function srvTela(tipo) {
  const T = {
    offline: ['Sem conexão com o computador da loja', 'Verifique se o PDV está aberto no computador e se o celular está no mesmo Wi-Fi (ou se o acesso pela internet está ligado).'],
    negado: ['Link de acesso inválido', ("Este aparelho não tem um link válido. No computador da loja, abra <b>" + traduzirTextoHtml("Celular e PCs") + "</b> e use o link ou QR code novo.")],
    bloqueado: ['Abra pelo atalho do PDV', ("Seus dados agora ficam no servidor do PDV. Feche esta janela e abra pelo atalho <b>" + traduzirTextoHtml("Abrir Zoom PDV") + "</b>, que liga o servidor automaticamente.")],
  }[tipo];
  return `<div class="login"><div class="login-card">${logoMark()}<h1>${T[0]}</h1><p class="muted" style="margin:12px 0 20px">${T[1]}</p><button class="btn primary lg" onclick="location.reload()">${traduzirTextoHtml("Tentar de novo")}</button></div></div>`;
}

// ---------- consultas ----------
const prodById = id => state.produtos.find(p => p.id === id);
const rotuloVariacao = p => [p.variacao?.cor, p.variacao?.tamanho, p.variacao?.capacidade].filter(Boolean).join(' · ');
const nomeProduto = p => [p.nome, rotuloVariacao(p)].filter(Boolean).join(' · ');
const cliById = id => state.clientes.find(c => c.id === id);
const userById = id => state.users.find(u => u.id === id);
const isAdmin = () => !!user && user.papel === 'admin';
let financeiroVisivel = false;
let financeiroTimer;
const verFinanceiro = () => isAdmin() && financeiroVisivel;
const financeiroOculto = () => verFinanceiro() ? '' : 'hidden';
const valorPrivado = valor => `<span data-finance-value ${financeiroOculto()}>${valor}</span><span class="muted" data-finance-mask ${verFinanceiro() ? 'hidden' : ''} aria-label="${traduzirTextoHtml("Valor oculto")}">••••</span>`;
const entradaPrivada = () => `data-finance-input type="${verFinanceiro() ? 'text' : 'password'}"`;
const textoFinanceiro = () => verFinanceiro() ? 'Ocultar custo e lucro' : 'Mostrar custo e lucro';
function definirFinanceiroVisivel(visivel) {
  clearTimeout(financeiroTimer);
  financeiroVisivel = Boolean(visivel && isAdmin());
  if (financeiroVisivel) financeiroTimer = setTimeout(() => definirFinanceiroVisivel(false), 60000);
  $$('[data-finance-value]').forEach(el => { el.hidden = !financeiroVisivel; });
  $$('[data-finance-mask]').forEach(el => { el.hidden = financeiroVisivel; });
  $$('[data-finance-input]').forEach(el => { el.type = financeiroVisivel ? 'text' : 'password'; });
  const botao = $('[data-act="toggleFinanceiro"]');
  if (botao) {
    botao.textContent = textoFinanceiro();
    botao.setAttribute('aria-pressed', String(financeiroVisivel));
  }
}
window.addEventListener('blur', () => definirFinanceiroVisivel(false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && financeiroVisivel) definirFinanceiroVisivel(false);
}, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) definirFinanceiroVisivel(false);
});
const caixaAberto = () => state.caixas.find(c => c.status === 'aberto');
const osAtiva = o => o.status !== 'Entregue' && o.status !== 'Cancelada';
const saldoFiado = id => sum(state.fiado.filter(f => f.clienteId === id), f => f.tipo === 'debito' ? f.valor : -f.valor);
const vendasNoPeriodo = (de, ate) => state.vendas.filter(v => { if (v.status !== 'ok') return false; const k = dayKey(v.data); return k >= de && k <= ate; });
const devolucoesNoPeriodo = (de, ate) => state.devolucoes.filter(d => { const k = dayKey(d.data); return k >= de && k <= ate; });
const faturamentoNoPeriodo = (de, ate) => sum(vendasNoPeriodo(de, ate), v => v.total) - sum(devolucoesNoPeriodo(de, ate), d => d.total);
const custoLinha = i => Number.isSafeInteger(i.custoTotal) ? i.custoTotal : (i.custo || 0) * i.qtd;
const custoDevolvido = d => sum(d.itens, i => i.repor ? custoLinha(i) : 0);
const temCustoRegistrado = i => Number.isSafeInteger(i.custo) &&
  (i.custo > 0 || (i.custo === 0 && i.custoInformado === true));
const custoVenda = v => sum(v.itens, custoLinha);
function metricas(vs, devolucoes = []) {
  const vendas = sum(vs, v => v.total), fat = vendas - sum(devolucoes, d => d.total);
  const custo = sum(vs, custoVenda) - sum(devolucoes, custoDevolvido), n = vs.length;
  return { fat, n, ticket: n ? vendas / n : 0, custo, lucro: fat - custo, margem: pct(fat - custo, fat) };
}
function addMov(p, tipo, delta, obs = '', ref = '', custoUnitarioEntrada = null, custoTotalEntrada = null) {
  custoEstoque.movimentar(p, delta, custoUnitarioEntrada, custoTotalEntrada);
  state.mov.push({ id: nextId('mov'), data: nowISO(), prodId: p.id, nome: p.nome, tipo, qtd: delta, saldo: p.estoque,
    obs, ref, userId: user ? user.id : null, custoUnitarioEntrada, custoTotalEntrada });
}
function catStyle(name) { let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `background:hsl(${h} 80% 95%);color:hsl(${h} 55% 32%)`; }
const badge = (t, cor = 'gray') => `<span class="badge b-${cor}">${esc(t)}</span>`;
const kpi = (l, v, s = '', cls = '') => `<div class="card kpi ${cls}"><div class="lbl">${l}</div><div class="val num">${v}</div>${s ? `<div class="sub">${s}</div>` : ''}</div>`;

// ===================== infraestrutura de UI =====================
const ACT = {}, IN = {}, CH = {}, FORMS = {}, VIEWS = {};

function toast(msg, type = '') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.className = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg; box.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 2800);
}

const modals = [];
function openModal({ title = '', html = '', size = '', onOpen, onClose }) {
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${size}" role="dialog"><div class="modal-h"><h2 tabindex="-1">${title}</h2><button type="button" class="x" data-act="closeModal" aria-label="${traduzirTextoHtml("Fechar")}">×</button></div><div class="modal-c">${html}</div></div>`;
  document.body.appendChild(bg);
  modals.push({ el: bg, onClose });
  if (onOpen) onOpen(bg);
  const f = bg.querySelector('[autofocus]') || bg.querySelector('.modal-c input:not([type=hidden]):not([type=checkbox]):not([readonly]), .modal-c textarea');
  const alvo = emToqueMovel() ? $('.modal-h h2', bg) : f;
  if (alvo) setTimeout(() => { if (modals.at(-1)?.el === bg) alvo.focus({ preventScroll: emToqueMovel() }); }, 30);
  return bg;
}
function closeModal() {
  const m = modals.pop(); if (!m) return;
  // sai com animação curta; tira os ids na hora para a próxima janela não confundir campos com os desta
  const el = m.el; el.classList.add('saindo'); el.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  if (el.contains(document.activeElement)) document.activeElement.blur();
  setTimeout(() => el.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170);
  if (m.onClose) m.onClose();
}
function closeAllModals() { while (modals.length) closeModal(); }
ACT.closeModal = closeModal;

let cfResolve = null;
function confirmDialog(msg, { ok = 'Confirmar', danger = false, title = 'Confirmar' } = {}) {
  return new Promise(res => {
    let done = false;
    cfResolve = v => { done = true; closeModal(); res(v); };
    openModal({ title, size: 'sm', html: `<div class="modal-b"><p>${msg}</p></div><div class="modal-f"><button class="btn" data-act="cfNo">${traduzirTextoHtml("Cancelar")}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="cfYes" autofocus>${ok}</button></div>`, onClose: () => { if (!done) res(false); } });
  });
}
ACT.cfYes = () => cfResolve && cfResolve(true);
ACT.cfNo = () => cfResolve && cfResolve(false);
let pdResolve = null;
function promptDialog(title, label, { value = '', ok = 'Confirmar', danger = false } = {}) {
  return new Promise(res => {
    let done = false;
    pdResolve = v => { done = true; closeModal(); res(v); };
    openModal({ title, size: 'sm', html: `<form data-form="prompt"><div class="modal-b"><div class="field"><label>${label}</label><input name="v" value="${esc(value)}" autofocus autocomplete="off"></div></div><div class="modal-f"><button type="button" class="btn" data-act="closeModal">${traduzirTextoHtml("Cancelar")}</button><button class="btn ${danger ? 'danger' : 'primary'}">${ok}</button></div></form>`, onClose: () => { if (!done) res(null); } });
  });
}
FORMS.prompt = f => pdResolve && pdResolve(f.v.value);

// formulários
const fld = (label, name, v, cls = 'c12', attrs = '') => `<div class="field ${cls}"><label>${label}</label><input name="${name}" value="${esc(v ?? '')}" ${attrs}></div>`;
const area = (label, name, v, cls = 'c12', attrs = '') => `<div class="field ${cls}"><label>${label}</label><textarea name="${name}" rows="3" ${attrs}>${esc(v ?? '')}</textarea></div>`;
const sel = (label, name, opts, v, cls = 'c12', attrs = '') => `<div class="field ${cls}"><label>${label}</label><select name="${name}" ${attrs}>${opts.map(o => { const [val, txt] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(['status', 'forma', 'papel', 'tipoSenha', 'resultado'].includes(name) ? traduzirTexto(txt) : txt)}</option>`; }).join('')}</select></div>`;
const chk = (label, name, v, cls = 'c12', attrs = '') => `<label class="chk ${cls}"><input type="checkbox" name="${name}" ${v ? 'checked' : ''} ${attrs}><span>${label}</span></label>`;
const moneyFld = (label, name, v, cls = 'c6', attrs = '') => fld(label, name, v ? moneyIn(v) : '', cls, `class="money" inputmode="decimal" placeholder="0,00" autocomplete="off" ${name === 'custo' ? entradaPrivada() : ''} ${attrs}`);
function formData(f) { const o = {}; for (const el of f.elements) { if (!el.name) continue; o[el.name] = el.type === 'checkbox' ? el.checked : el.value; } return o; }
const foot = (okLabel = 'Salvar', extra = '') => `<div class="modal-f">${extra}<div class="sp"></div><button type="button" class="btn" data-act="closeModal">${traduzirTextoHtml("Cancelar")}</button><button class="btn primary">${okLabel}</button></div>`;

IN.fone = el => { const d = digits(el.value).slice(0, 11); let r = d; if (d.length > 2) r = `(${d.slice(0, 2)}) ${d.slice(2)}`; if (d.length > 6) r = `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`; el.value = r; };
IN.cpf = el => { const d = digits(el.value).slice(0, 14); el.value = d.length <= 11 ? d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2') : d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2}).*/, '$1.$2.$3/$4-$5'); };

// impressão
function printHTML(inner, mode = 'cupom') {
  const css = mode === 'cupom'
    ? `@page{size:80mm auto;margin:3mm} body{font-family:'Courier New',monospace;font-size:12px;width:72mm;margin:0;color:#000} .c{text-align:center} .b{font-weight:bold} .big{font-size:15px;font-weight:bold} .sm{font-size:10px} .row{display:flex;justify-content:space-between;gap:6px} .hr{border-top:1px dashed #000;margin:6px 0} div{line-height:1.35}`
    : `@page{size:A4;margin:14mm} body{font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#111;margin:0} h1{font-size:19px;margin:0} h2{font-size:13px;margin:14px 0 6px;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid #bbb;padding-bottom:3px} table{width:100%;border-collapse:collapse} td,th{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top} th{background:#f2f2f2} .r{text-align:right} .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:10px} .box{border:1px solid #ccc;border-radius:6px;padding:8px 10px;margin-bottom:8px} .g2{display:grid;grid-template-columns:1fr 1fr;gap:8px} .g4{display:grid;grid-template-columns:repeat(4,1fr);gap:8px} .sign{display:flex;gap:40px;margin-top:46px} .sign div{flex:1;border-top:1px solid #111;text-align:center;padding-top:4px} .tot{font-size:16px;font-weight:bold;text-align:right;margin-top:8px} .muted{color:#666} .small{font-size:10.5px} .k{font-size:10.5px;color:#666;text-transform:uppercase} .v{font-size:15px;font-weight:bold}`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentDocument;
  d.open(); d.write(`<!doctype html><html><head><meta charset="utf-8"><title>${traduzirTextoHtml("Impressão")}</title><style>${css}</style></head><body>${inner}</body></html>`); d.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 250);
}
function lojaHeaderA4(titulo, sub = '') {
  const L = state.config.loja;
  return `<div class="head"><div><h1>${esc(L.nome)}</h1><div class="muted">${[L.cnpj && 'CNPJ ' + L.cnpj, L.endereco, L.cidade].filter(Boolean).map(esc).join(' · ')}</div><div class="muted">${[L.telefone, L.instagram].filter(Boolean).map(esc).join(' · ')}</div></div><div style="text-align:right"><h1>${titulo}</h1><div class="muted">${sub}</div></div></div>`;
}
function lojaHeaderCupom() {
  const L = state.config.loja;
  return `<div class="c big">${esc(L.nome)}</div>${[L.cnpj && 'CNPJ ' + L.cnpj, L.endereco, L.cidade, L.telefone, L.instagram].filter(Boolean).map(x => `<div class="c">${esc(x)}</div>`).join('')}<div class="hr"></div>`;
}

// CSV e arquivos
function toCSV(rows) { return '﻿' + rows.map(r => r.map(v => { v = String(v ?? ''); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n'); }
function download(name, content, type = 'text/csv;charset=utf-8') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split('\n')[0];
  const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
function readFileText(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(file, 'utf-8'); }); }

function whats(fone, msg) {
  let d = digits(fone);
  if (d.length < 10) return toast(traduzirTexto("Cliente sem telefone válido cadastrado"), 'warn');
  if (d.length <= 11) d = '55' + d;
  window.open(`https://wa.me/${d}?text=${encodeURIComponent(msg)}`, '_blank');
}

function barChart(data, opts = {}) {
  const max = Math.max(1, ...data.map(d => Math.abs(d.value)));
  return `<div class="bars" style="${opts.h ? 'height:' + opts.h + 'px' : ''}">${data.map(d => `<div class="bar ${d.hl ? 'today' : ''} ${d.value < 0 ? 'neg' : ''}" title="${esc(d.title || d.label)}: ${brl(d.value)}"><em>${d.value ? brlShort(d.value) : ''}</em><div class="track"><i style="height:${Math.max(1.5, Math.abs(d.value) / max * 100)}%${d.value < 0 ? ';background:#df5260' : ''}"></i></div><span>${esc(d.label)}</span></div>`).join('')}</div>`;
}
function hbars(rows) {
  const max = Math.max(1, ...rows.map(r => Math.abs(r.v)));
  return rows.map(r => `<div class="hbar"><span>${esc(r.l)}</span><div class="tr"><i style="width:${Math.abs(r.v) / max * 100}%${r.v < 0 ? ';background:#df5260' : ''}"></i></div><b class="right num">${brl(r.v)}</b></div>`).join('') || ("<div class=\"empty\">" + traduzirTextoHtml("Sem dados no período.") + "</div>");
}

// ===================== eventos globais =====================
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) {
    e.preventDefault();
    if (el.hasAttribute('data-menu-movel') && modals.at(-1)?.el.contains(el)) closeModal();
    fn(el, e);
  }
});
document.addEventListener('input', e => { const el = e.target.closest('[data-in]'); if (el && IN[el.dataset.in]) IN[el.dataset.in](el, e); });
document.addEventListener('change', e => { const el = e.target.closest('[data-ch]'); if (el && CH[el.dataset.ch]) CH[el.dataset.ch](el, e); });
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (f) { e.preventDefault(); FORMS[f.dataset.form](f); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modals.length) { e.preventDefault(); closeModal(); return; }
  if (!user) return;
  if (e.key === 'Enter' && e.target.id === 'pdv-busca') { e.preventDefault(); pdvEnter(e.target.value); return; }
  if (e.key === 'Enter' && e.target.id === 'pay-valor') { e.preventDefault(); ACT.payAdd(); return; }
  if (e.key === 'F1') { e.preventDefault(); ACT.ajuda(); return; }
  if (modals.length) return;
  if (e.key === 'F10') { e.preventDefault(); view = 'pdv'; render(); return; }
  if (view === 'pdv' && caixaAberto()) {
    const map = { F2: () => $('#pdv-busca') && $('#pdv-busca').focus(), F4: ACT.pdvDesconto, F6: ACT.pdvCliente, F8: ACT.itemAvulso, F9: ACT.finalizar };
    if (map[e.key]) { e.preventDefault(); map[e.key](); }
  }
});

// ===================== layout =====================
const telaMovel = matchMedia('(max-width: 700px), (max-width: 960px) and (max-height: 550px) and (pointer: coarse)');
const toque = matchMedia('(pointer: coarse)');
const emToqueMovel = () => telaMovel.matches && toque.matches;
if (window.visualViewport) {
  const ajustarJanelaMovel = () => {
    const viewport = window.visualViewport;
    const raiz = document.documentElement;
    if (emToqueMovel() && viewport.scale === 1 && window.innerHeight - viewport.height > 90) {
      raiz.style.setProperty('--altura-visual', viewport.height + 'px');
      raiz.style.setProperty('--topo-visual', viewport.offsetTop + 'px');
    } else {
      raiz.style.removeProperty('--altura-visual');
      raiz.style.removeProperty('--topo-visual');
    }
  };
  window.visualViewport.addEventListener('resize', ajustarJanelaMovel);
  window.visualViewport.addEventListener('scroll', ajustarJanelaMovel);
}
const NAV = [
  { id: 'dashboard', label: 'Início', icon: 'home' },
  { id: 'pdv', label: 'Vender', icon: 'cart' },
  { id: 'peliculas', label: 'Películas Compatíveis', icon: 'layers' },
  { id: 'capinhas', label: 'Capinhas Compatíveis', icon: 'phone' },
  { id: 'caixa', label: 'Caixa', icon: 'wallet' },
  { id: 'os', label: 'Assistência', icon: 'wrench' },
  { id: 'diagnostico', label: 'Diagnóstico', icon: 'pulse' },
  { id: 'microscopio', label: 'Microscópio', icon: 'microscope' },
  { id: 'reparos', label: 'Central de reparos', icon: 'doc' },
  { id: 'orcamentos', label: 'Orçamentos', icon: 'doc' },
  { id: 'garantias', label: 'Garantias', icon: 'shield' },
  { id: 'produtos', label: 'Produtos', icon: 'box' },
  { id: 'estoque', label: 'Estoque', icon: 'layers' },
  { id: 'compras', label: 'Compras', icon: 'box', admin: true },
  { id: 'clientes', label: 'Clientes', icon: 'users' },
  { id: 'vendas', label: 'Vendas', icon: 'receipt' },
  { id: 'financeiro', label: 'Financeiro', icon: 'money', admin: true },
  { id: 'relatorios', label: 'Relatórios', icon: 'chart', admin: true },

  { id: 'config', label: 'Configurações', icon: 'gear', admin: true },
];
let ultimaView = null;
const NAV_MOVEL = ['dashboard', 'pdv', 'os', 'estoque', 'produtos'];
function podeVerTela(id) {
  if (VIEWS[id]?.admin && !isAdmin()) return false;
  return srv.escopo !== 'estoque' || ['estoque', 'produtos', 'peliculas', 'capinhas'].includes(id);
}
function navItem(n, nOs, extra = '') {
  const atual = view === n.id;
  return `<button class="nav ${atual ? 'on' : ''}" data-act="nav" data-v="${n.id}" ${atual ? 'aria-current="page"' : ''} ${extra}>${icon(n.icon)}<span>${traduzirTextoHtml(n.label)}</span>
    ${n.id === 'os' && nOs ? `<em class="cnt">${nOs}</em>` : ''}</button>`;
}
function atalhosMoveis() {
  return NAV_MOVEL.filter(podeVerTela).slice(0, 4).map(id => NAV.find(n => n.id === id));
}
ACT.menuMovel = el => {
  const rapidos = new Set(atalhosMoveis().map(n => n.id));
  const outrasTelas = NAV.filter(n => !rapidos.has(n.id) && podeVerTela(n.id));
  const produtos = outrasTelas.findIndex(n => n.id === 'produtos');
  if (produtos > 0) outrasTelas.unshift(...outrasTelas.splice(produtos, 1));
  const botao = (acao, icone, texto, attrs = '') => `<button class="nav" data-act="${acao}" data-menu-movel ${attrs}>${icon(icone)}<span>${traduzirTextoHtml(texto)}</span></button>`;
  openModal({ title: traduzirTextoHtml('Mais opções'), size: 'menu-movel', html: `<div class="modal-b">
    ${outrasTelas.length ? `<nav class="menu-movel-grid" aria-label="${traduzirTextoHtml('Telas do sistema')}">${outrasTelas.map(n => navItem(n, 0, 'data-menu-movel')).join('')}</nav>` : ''}
    <div class="menu-movel-preferencias">
      ${srv.on ? botao('syncPainel', 'pulse', 'Sincronização') : ''}
      ${isAdmin() ? `<button class="nav" data-act="toggleFinanceiro" data-menu-movel aria-pressed="${verFinanceiro()}">${textoFinanceiro()}</button>` : ''}
      ${botao('temaTrocar', temaAtual() === 'escuro' ? 'sol' : 'lua', temaAtual() === 'escuro' ? 'Mudar para o modo claro' : 'Mudar para o modo escuro')}
      ${seletorIdiomaPdv()}
      ${srv.escopo !== 'estoque' ? botao('abrirWhatsIA', 'chat', 'WhatsApp IA') : ''}
      ${botao('logout', 'logout', 'Trocar operador')}
    </div>
  </div>`, onClose: () => {
    if (el.isConnected) { el.setAttribute('aria-expanded', 'false'); el.focus({ preventScroll: true }); }
  } });
  el.setAttribute('aria-expanded', 'true');
};
function render() {
  const app = $('#app');
  const scroll = telaMovel.matches && view === ultimaView ? $('#content')?.scrollTop : 0;
  if ((!user || view !== 'microscopio') && ultimaView === 'microscopio') microscopio.parar();
  if (!user) { ultimaView = null; app.innerHTML = loginView(); window.atualizarAvisosPDV?.(); if (!emToqueMovel()) setTimeout(() => $('#login-pin')?.focus(), 30); return; }
  let V = VIEWS[view];
  if (!V || !podeVerTela(view)) { view = srv.escopo === 'estoque' ? 'estoque' : 'dashboard'; V = VIEWS[view]; }
  const cx = caixaAberto();
  const nOs = state.os.filter(osAtiva).length;
  app.innerHTML = `<aside class="side">
    <div class="brand">${logoMark()}<div><b>${esc(state.config.loja.nome)}</b><small>${traduzirTextoHtml("Sistema PDV")}</small></div></div>
    ${NAV.filter(n => podeVerTela(n.id)).map(n => navItem(n, nOs)).join('')}
    <button class="nav" data-act="abrirWhatsIA" title="${traduzirTextoHtml("Abre o painel do atendimento com IA no WhatsApp")}">${icon('chat')}<span>${traduzirTextoHtml("WhatsApp IA")}</span></button>
    <div class="side-foot"><div class="me"><span class="avatar">${esc(initials(user.nome))}</span><div><b>${esc(user.nome)}</b><small>${nomePerfil(user.papel)}</small></div></div>
    <button class="nav" data-act="logout">${icon('logout')}<span>${traduzirTextoHtml("Trocar operador")}</span></button></div>
  </aside>
  <main class="main"><header class="top"><h1>${traduzirTextoHtml(V.title)}</h1><div class="sp"></div>
    ${typeof botaoVersaoPDV === 'function' ? botaoVersaoPDV() : ''}
    <button class="icon-btn sino-pdv" type="button" data-act="avisosLoja" title="${idiomaPdv==='en'?'Notifications':'Notificações'}" aria-label="${idiomaPdv==='en'?'Notifications':'Notificações'}">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 8H4c0-2 2-3 2-8M10 21h4"/></svg><b hidden></b></button>
    ${srv.on ? `<button class="sync-movel" data-act="syncPainel"><i></i><span></span></button>` : ''}
    <span id="save-ind"></span>${srv.on ? ("<button class=\"btn sm\" data-act=\"syncPainel\">" + traduzirTextoHtml("Sincronização") + "</button>") : ''}
    <button class="pill ${cx ? 'ok' : ''}" data-act="nav" data-v="caixa"><i class="dot"></i>${traduzirTextoHtml(cx ? 'Caixa aberto' : 'Caixa fechado')}</button>
    <span class="clock" id="clock"></span>
    ${isAdmin() ? `<button class="btn sm" data-act="toggleFinanceiro" aria-pressed="${verFinanceiro()}" title="${traduzirTextoHtml("A exibição dura até um minuto e é encerrada ao sair da janela")}">${textoFinanceiro()}</button>` : ''}
    ${seletorIdiomaPdv()}
    ${temaBtn()}
    <button class="icon-btn" data-act="ajuda" title="${traduzirTextoHtml("Atalhos de teclado (F1)")}">?</button>
  </header><section class="content ${V.cls || ''}${view !== ultimaView ? ' entra' : ''}" id="content">${V.render()}</section>
    ${view === 'pdv' && cx ? `<div class="carrinho-movel" id="carrinho-movel" aria-live="polite">${pdvResumoMovel()}</div>` : ''}
  </main><nav class="nav-movel" aria-label="${traduzirTextoHtml('Navegação principal')}">
    ${atalhosMoveis().map(n => navItem(n, nOs)).join('')}
    <button class="nav" data-act="menuMovel" aria-haspopup="dialog" aria-expanded="false">${icon('more')}<span>${traduzirTextoHtml('Mais')}</span></button>
  </nav>`;
  ultimaView = view; // a animação de entrada só roda ao trocar de tela, não quando os dados chegam de outro aparelho
  if (scroll) $('#content').scrollTop = scroll;
  updateSaveInd(); tick(); window.atualizarAvisosPDV?.();
  if (V.mount) V.mount();
  if (view==='produtos') pelCarregar();
}
VIEWS.microscopio = { title: 'Microscópio', render: microscopio.render, mount: microscopio.montar };
VIEWS.reparos = { title: 'Central de reparos', render: reparos.render, mount: reparos.montar };
VIEWS['reparos-iphone'] = { title: 'Acervo iPhone', render: reparosIphone.render, mount: reparosIphone.montar };
function updateSaveInd() {
  window.zoomAjuda?.();
  if (typeof atualizarPainelSincronizacao === 'function') atualizarPainelSincronizacao();
  const movel = $('.sync-movel');
  if (movel) {
    const problema = ['offline', 'negado', 'outroBanco', 'erro'].includes(srv.status) || (!srv.cacheOk && srv.pendente);
    const texto = srv.status === 'offline' ? 'Sem conexão' : problema ? 'Ver sincronização' : srv.pendente || srv.enviando ? 'Sincronizando…' : 'Sincronizado';
    movel.classList.toggle('warn', problema);
    $('span', movel).textContent = traduzirTexto(texto);
    movel.setAttribute('aria-label', traduzirTexto('Sincronização') + ' · ' + traduzirTexto(texto));
  }
  const el = $('#save-ind'); if (!el) return;
  if (srv.on) {
    if (srv.status === 'negado') { el.innerHTML = ("<span class=\"pill warn\">" + traduzirTextoHtml("Acesso negado. Use o link ou QR code novo.") + "</span>"); return; }
    if (srv.status === 'outroBanco') { el.innerHTML = ("<span class=\"pill warn\">" + traduzirTextoHtml("Banco diferente. Reconecte ao servidor original para enviar as alterações.") + "</span>"); return; }
    if (srv.status === 'erro') {
      el.innerHTML = `<span class="pill warn">${esc(srv.erroGravacao || 'O servidor recusou o envio. As alterações ainda estão pendentes.')}</span>`;
      return;
    }
    if (!srv.cacheOk && srv.pendente) { el.innerHTML = ("<span class=\"pill warn\">" + traduzirTextoHtml("Falha no armazenamento local. Mantenha esta tela aberta.") + "</span>"); return; }
    if (srv.status === 'offline') { el.innerHTML = `<span class="pill warn" title="${traduzirTextoHtml("O Zoom PDV tenta reconectar automaticamente.")}">${srv.local ? 'Servidor indisponível' : 'Sem conexão com o PC'}${srv.pendente ? ' · alterações guardadas neste navegador' : ''}</span>`; return; }
    el.innerHTML = `<span class="saved ${saveStatus}">${saveStatus === 'salvando' ? 'Salvando…' : srv.enviando || srv.pendente ? traduzirTexto("Sincronizando…") : srv.local ? isAdmin() ? '✓ PC · ' + situacaoWindows() : '✓ Salvo no PC' : '✓ Sincronizado'}</span>`; return;
  }
  if (fileHandle && filePerm !== 'granted') { el.innerHTML = `<button class="pill warn" data-act="reativarArquivo">${traduzirTextoHtml("Clique para reativar o arquivo de dados")}</button>`; return; }
  el.innerHTML = `<span class="saved ${saveStatus}">${saveStatus === 'salvando' ? 'Salvando…' : '✓ Salvo'}${fileHandle ? ' no PC + arquivo' : ''}</span>`;
}
function tick() { const c = $('#clock'); if (c) c.textContent = new Date().toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
ACT.nav = el => { view = el.dataset.v; render(); };
// Painel do atendimento com IA (pasta atende-ia), que roda no mesmo computador na porta 3000.
// Funciona no PC e no celular pelo Wi-Fi da loja; pelo acesso de fora (internet) não chega lá.
const WHATS_IA_PORTA = 3000;
ACT.abrirWhatsIA = () => {
  const h = location.hostname;
  const naLoja = location.protocol === 'file:' || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
  if (!naLoja) return toast(traduzirTexto("O WhatsApp IA só abre no computador da loja ou no Wi-Fi da loja"), 'warn');
  const url = `http://${location.protocol === 'file:' ? 'localhost' : h}:${WHATS_IA_PORTA}/`;
  // abre a janela já no clique (senão o navegador bloqueia) e só depois confere se o painel está ligado
  const janela = window.open('', '_blank');
  const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 2500);
  fetch(url + 'api/ping', { signal: ctrl.signal }).then(r => r.json()).then(j => {
    if (j.app !== 'atende-ia') throw new Error();
    if (janela) janela.location.href = url; else window.open(url, '_blank');
  }).catch(() => {
    if (janela) janela.close();
    toast(traduzirTexto("O WhatsApp IA está desligado. Feche e abra o Zoom PDV para ligar."), 'warn');
  });
};
ACT.toggleFinanceiro = () => definirFinanceiroVisivel(!verFinanceiro());
const INATIVIDADE_MS = 15 * 60 * 1000;
let atividadeOperador = Date.now();
function verificarInatividade() {
  if (!user || Date.now() - atividadeOperador < INATIVIDADE_MS) return false;
  loginSel = user.id;
  ACT.logout();
  toast(traduzirTexto("Caixa bloqueado por inatividade. Digite o PIN para continuar."));
  return true;
}
for (const evento of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(evento, e => {
  if (verificarInatividade()) {
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
  }
  atividadeOperador = Date.now();
}, { capture: true, passive: false });
document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarInatividade(); });
setInterval(verificarInatividade, 5000);
ACT.logout = () => {
  definirFinanceiroVisivel(false);
  if (srv.on && sessaoOperador) api('/api/loja/sessao/sair', { method: 'POST',
    body: JSON.stringify({ bancoId: srv.bancoId }) }).catch(() => {});
  if (typeof salvarRascunhoBalcao === 'function') salvarRascunhoBalcao();
  pdv = newCart();
  guardarSessao(''); user = null;
  try { sessionStorage.removeItem('zoom-pdv-user'); } catch (e) { }
  if (controleAtivo() && !srv.pendente && !srv.enviando) {
    state = migrate({ users: state.users, config: { loja: { nome: state.config.loja.nome },
      primeiroAcesso: state.config.primeiroAcesso, controleOperadores: { ativo: true } } });
    srv.base = null; srv.escopo = 'entrada'; srv.operadorEscopo = null;
    srvCache();
  }
  closeAllModals(); render();
};
ACT.ajuda = () => openModal({
  title: traduzirTexto("Atalhos de teclado"), size: 'sm', html: `<div class="modal-b kbd-list">
  <div><span>${traduzirTextoHtml("Ir para a tela de venda")}</span><kbd>F10</kbd></div>
  <div><span>${traduzirTextoHtml("Buscar produto")}</span><kbd>F2</kbd></div>
  <div><span>${traduzirTextoHtml("Desconto na venda")}</span><kbd>F4</kbd></div>
  <div><span>${traduzirTextoHtml("Escolher cliente")}</span><kbd>F6</kbd></div>
  <div><span>${traduzirTextoHtml("Item avulso")}</span><kbd>F8</kbd></div>
  <div><span>${traduzirTextoHtml("Finalizar venda")}</span><kbd>F9</kbd></div>
  <div><span>${traduzirTextoHtml("Fechar janela")}</span><kbd>Esc</kbd></div>
  <div><span>${traduzirTextoHtml("Quantidade rápida na busca")}</span><kbd>${traduzirTextoHtml("3*código")}</kbd></div>
  <p class="hint">${traduzirTextoHtml("Leitor de código de barras: deixe o cursor na busca e passe o produto. Ele entra direto no carrinho.")}</p></div>`
});

// ===================== login =====================
let loginSel = null;
function loginView() {
  const users = state.users.filter(u => u.ativo !== false);
  if (!users.some(u => u.id === loginSel)) loginSel = users[0] ? users[0].id : null;
  return `<div class="login"><div class="login-card">${logoMark()}<h1>${esc(state.config.loja.nome)}</h1><p class="muted">${traduzirTextoHtml("Selecione o operador e digite o PIN")}</p>
    <div class="login-users">${users.map(u => `<button type="button" class="login-user ${loginSel === u.id ? 'sel' : ''}" data-act="loginSel" data-id="${u.id}"><span class="avatar">${esc(initials(u.nome))}</span>${esc(u.nome)}<small>${nomePerfil(u.papel)}</small></button>`).join('')}</div>
    <form data-form="login"><input type="password" id="login-pin" inputmode="numeric" maxlength="8" placeholder="PIN" autocomplete="off"><button class="btn primary lg">${traduzirTextoHtml("Entrar")}</button></form>
    ${state.config.primeiroAcesso ? `<p class="hint">${traduzirTextoHtml("Primeiro acesso: o PIN do Administrador é")} <b>1234</b>${traduzirTextoHtml(". Troque em Configurações → Usuários.")}</p>` : ''}
    <div class="login-idioma">${seletorIdiomaPdv()}</div>
  </div>${temaBtn('login-tema')}</div>`;
}
CH.idiomaPdv = el => {
  if (!definirIdiomaPdv(el.value)) return;
  const menuMovel = el.closest('.menu-movel');
  if (menuMovel) closeModal();
  render();
  $(menuMovel ? '[data-act="menuMovel"]' : '[data-ch="idiomaPdv"]')?.focus();
};
ACT.temaTrocar = () => definirTema(temaAtual() === 'escuro' ? 'claro' : 'escuro');
ACT.temaSet = el => definirTema(el.dataset.t);
ACT.loginSel = el => { loginSel = +el.dataset.id; $$('.login-user').forEach(b => b.classList.toggle('sel', +b.dataset.id === loginSel)); $('#login-pin').focus(); };
FORMS.login = async () => {
  if (srv.trocandoSessao) return;
  const pin = $('#login-pin').value;
  const u = state.users.find(x => x.id === loginSel && x.ativo !== false);
  if (!u) return toast(traduzirTexto("Selecione o operador"), 'warn');
  if (controleAtivo()) {
    srv.trocandoSessao = true;
    try {
      await abrirSessaoOperador(u.id, pin);
      await srvCarregarOperador(u.id);
    } catch (e) {
      guardarSessao('');
      toast(e.message || 'Conecte ao servidor para entrar.', 'bad');
      return;
    } finally { srv.trocandoSessao = false; }
  } else if (u.pin !== pin) {
    toast(traduzirTexto("PIN incorreto"), 'bad'); $('#login-pin').value = '';
    const c = $('.login-card'); if (c) { c.classList.remove('erro'); void c.offsetWidth; c.classList.add('erro'); }
    return;
  }
  user = state.users.find(atual => atual.id === u.id && atual.ativo !== false) || null;
  if (!user) return toast(traduzirTexto("Esse operador não está mais ativo."), 'warn');
  atividadeOperador = Date.now();
  try { sessionStorage.setItem('zoom-pdv-user', String(u.id)); } catch (e) { }
  if (srv.status === 'negado') {
    srv.status = 'ok';
  }
  if (srv.pendente && (srv.operadorId == null || srv.operadorId === user.id)) srvReagendar(0);
  if (typeof restaurarRascunhoBalcao === 'function') restaurarRascunhoBalcao();
  view = caixaAberto() ? 'pdv' : 'dashboard'; render();
  if (state.config.primeiroAcesso && u.papel === 'admin') toast(traduzirTexto("Dica: troque o PIN padrão em Configurações → Usuários"));
};

// ===================== INÍCIO =====================
function saudacao() { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
VIEWS.dashboard = {
  title: 'Início', render() {
    const hoje = dayKey(), diaAnterior = addDays(hoje, -1);
    const m = metricas(vendasNoPeriodo(hoje, hoje), devolucoesNoPeriodo(hoje, hoje));
    const ontem = metricas(vendasNoPeriodo(diaAnterior, diaAnterior), devolucoesNoPeriodo(diaAnterior, diaAnterior));
    const cx = caixaAberto();
    const dias = []; for (let i = 6; i >= 0; i--) { const k = addDays(hoje, -i); dias.push({ label: i === 0 ? 'Hoje' : DIAS[keyDate(k).getDay()], value: faturamentoNoPeriodo(k, k), title: fmtKey(k), hl: i === 0 }); }
    const baixo = state.produtos.filter(p => p.ativo && !semContagemFisica(p) && p.estoque <= p.estoqueMin).sort((a, b) => a.estoque - b.estoque);
    const ultimas = state.vendas.slice(-6).reverse();
    const osAt = state.os.filter(osAtiva);
    const porStatus = OS_STATUS.filter(s => osAt.some(o => o.status === s)).map(s => [s, osAt.filter(o => o.status === s).length]);
    const mes = hoje.slice(5, 7);
    const aniv = state.clientes.filter(c => c.nascimento && c.nascimento.slice(5, 7) === mes).sort((a, b) => a.nascimento.slice(8).localeCompare(b.nascimento.slice(8)));
    const receber = sum(state.clientes, c => Math.max(0, saldoFiado(c.id)));
    const vencidas = state.despesas.filter(d => !d.pago && d.vencimento && d.vencimento < hoje);
    const backupAviso = isAdmin() && !fileHandle && (!state.config.ultimoBackup || Date.now() - new Date(state.config.ultimoBackup) > 7 * 864e5) && state.vendas.length > 0;
    const dif = ontem.fat ? pct(m.fat - ontem.fat, ontem.fat) : null;
    return `
    ${state.config.exemplo && isAdmin() ? `<div class="alert">${traduzirTextoHtml("Os produtos e o cliente atuais são exemplos para você testar. Quando quiser começar de verdade, remova-os.")}<button class="btn sm" data-act="limparExemplo">${traduzirTextoHtml("Remover exemplos")}</button></div>` : ''}
    ${backupAviso ? `<div class="alert warn">${traduzirTextoHtml("Faz mais de 7 dias sem backup. Guarde uma cópia dos dados num pendrive ou no Google Drive.")}<button class="btn sm" data-act="exportar">${traduzirTextoHtml("Fazer backup agora")}</button></div>` : ''}
    ${vencidas.length && isAdmin() ? `<div class="alert warn">${vencidas.length} conta(s) vencida(s) no financeiro, total de ${brl(sum(vencidas, d => d.valor))}.<button class="btn sm" data-act="nav" data-v="financeiro">${traduzirTextoHtml("Ver contas")}</button></div>` : ''}
    <div class="hello"><h2>${saudacao()}, ${esc(user.nome.split(' ')[0])}.</h2><p class="muted">${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
    <div class="grid g4">
      ${kpi(traduzirTexto("Faturamento hoje"), brl(m.fat), dif === null ? 'Ontem: ' + brl(ontem.fat) : `<span class="${dif >= 0 ? 'pos' : 'neg'}">${dif >= 0 ? '▲' : '▼'} ${fmtPct(Math.abs(dif))}</span> em relação a ontem`, 'dark')}
      ${kpi(traduzirTexto("Vendas hoje"), m.n, 'Ticket médio ' + brl(m.ticket))}
      ${isAdmin() ? kpi(traduzirTexto("Lucro bruto hoje"), valorPrivado(brl(m.lucro)), valorPrivado('Margem ' + fmtPct(m.margem))) : kpi(traduzirTexto("Caixa"), cx ? 'Aberto' : 'Fechado', cx ? 'desde ' + fmtH(cx.abertura) : '')}
      ${kpi(traduzirTexto("Assistência em andamento"), osAt.length, osAt.filter(o => o.status === 'Pronta').length + ' pronta(s) para retirada')}
    </div>
    ${painelPendenciasHoje(hoje, osAt)}
    <div class="grid g-dash mt">
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Vendas dos últimos 7 dias")}</h3></div>${barChart(dias)}</div>
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Ações rápidas")}</h3></div><div class="quick">
        <button data-act="nav" data-v="pdv">${icon('cart')}<b>${traduzirTextoHtml("Nova venda")}</b></button>
        <button data-act="novaOS">${icon('wrench')}<b>${traduzirTextoHtml("Nova OS")}</b></button>
        <button data-act="novoProduto">${icon('box')}<b>${traduzirTextoHtml("Novo produto")}</b></button>
        <button data-act="novoCliente">${icon('users')}<b>${traduzirTextoHtml("Novo cliente")}</b></button>
        ${cx ? `<button data-act="nav" data-v="caixa">${icon('wallet')}<b>${traduzirTextoHtml("Ver caixa")}</b></button>` : `<button data-act="abrirCaixaModal">${icon('wallet')}<b>${traduzirTextoHtml("Abrir caixa")}</b></button>`}
        <button data-act="entradaModal">${icon('layers')}<b>${traduzirTextoHtml("Entrada de mercadoria")}</b></button>
      </div></div>
    </div>
    <div class="grid g3 mt">
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Assistência técnica")}</h3><div class="sp"></div><button class="btn sm ghost" data-act="nav" data-v="os">${traduzirTextoHtml("Ver todas")}</button></div>
        ${porStatus.length ? porStatus.map(([s, n]) => `<div class="list-item click" data-act="osFiltro" data-s="${esc(s)}"><div class="grow">${badge(s, OS_COR[s])}</div><b>${n}</b></div>`).join('') : ("<div class=\"empty\">" + traduzirTextoHtml("Nenhuma OS em andamento.") + "</div>")}
        ${receber ? `<div class="list-item click" data-act="nav" data-v="clientes"><div class="grow">${traduzirTextoHtml("Crediário a receber")}<small>${traduzirTextoHtml("soma do fiado dos clientes")}</small></div><b>${brl(receber)}</b></div>` : ''}
      </div>
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Estoque baixo")}</h3><div class="sp"></div>${baixo.length ? `<span class="badge b-red">${baixo.length}</span>` : ''}</div>
        ${baixo.length ? baixo.slice(0, 7).map(p => `<div class="list-item click" data-act="estMov" data-id="${p.id}"><div class="grow">${esc(nomeProduto(p))}<small>mínimo ${p.estoqueMin}</small></div><b class="${p.estoque <= 0 ? 'neg' : ''}">${saldoExibido(p)}</b></div>`).join('') + (baixo.length > 7 ? `<button class="btn sm ghost" data-act="estoqueRepor">Ver os ${baixo.length}</button>` : '') : ("<div class=\"empty\">" + traduzirTextoHtml("Tudo certo com o estoque.") + "</div>")}
      </div>
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Últimas vendas")}</h3><div class="sp"></div><button class="btn sm ghost" data-act="nav" data-v="vendas">${traduzirTextoHtml("Ver todas")}</button></div>
        ${ultimas.length ? ultimas.map(v => `<div class="list-item click" data-act="vendaDet" data-id="${v.id}"><div class="grow">Nº ${pad(v.num, 6)} ${v.status === 'cancelada' ? badge('cancelada', 'red') : ''}<small>${fmtDT(v.data)} · ${esc(v.clienteId ? (cliById(v.clienteId) || {}).nome || '' : 'Consumidor final')}</small></div><b class="num">${brl(v.total)}</b></div>`).join('') : ("<div class=\"empty\">" + traduzirTextoHtml("Nenhuma venda ainda.") + "</div>")}
      </div>
    </div>
    ${aniv.length ? `<div class="card mt"><div class="card-h"><h3>${traduzirTextoHtml("Aniversariantes do mês")}</h3><span class="muted small">${traduzirTextoHtml("Boa hora para mandar um cupom pelo WhatsApp")}</span></div>${aniv.map(c => `<div class="list-item"><div class="grow">${esc(c.nome)}<small>${fmtKey(c.nascimento).slice(0, 5)}</small></div>${c.telefone ? `<button class="btn sm" data-act="whatsAniv" data-id="${c.id}">${traduzirTextoHtml("Parabenizar no WhatsApp")}</button>` : ''}</div>`).join('')}</div>` : ''}`;
  }
};
function painelPendenciasHoje(hoje, ordens) {
  const statusDesde = o => [...(o.historico || [])].reverse().find(h => h.status === o.status)?.data || o.data;
  const ordemLinha = o => ({ id: o.id, acao: 'osAbrir', titulo: `OS nº ${pad(o.num, 4)} · ${aparelhoTxt(o)}`,
    detalhe: statusDesde(o) ? 'Desde ' + fmtDT(statusDesde(o)) : '' });
  const filaOS = status => ordens.filter(o => o.status === status).sort((a, b) => String(statusDesde(a)).localeCompare(String(statusDesde(b)))).map(ordemLinha);
  const grupos = [
    ['Prontas para retirada', filaOS('Pronta')],
    ['Aguardando peça', filaOS('Aguardando peça')],
  ];
  if (isAdmin()) {
    const desde = addDays(hoje, -30);
    const seminovos = (state.unidadesSeriais || []).filter(u => u.fichaSeminovo && u.status === 'em estoque' && u.data && dayKey(u.data) <= desde)
      .sort((a, b) => a.data.localeCompare(b.data)).map(u => ({ numero: u.id, acao: 'serieVerRelatorio',
        titulo: prodById(u.prodId)?.nome || 'Aparelho seminovo', detalhe: 'Entrada ' + fmtDT(u.data) + ' · ' + u.id }));
    const pagamentos = state.caixas.flatMap(c => {
      const esperado = caixaResumo(c).esperado;
      const pendentes = ['pix', 'debito', 'credito'].filter(f => {
        const r = c.conciliacao?.[f];
        return r?.pendente > 0 || Boolean(r?.diferenca) || (!r && esperado[f] > 0);
      });
      return pendentes.length ? [{ id: c.id, acao: 'conciliarCaixa', titulo: `Caixa nº ${c.id}`, detalhe: pendentes.map(f => FORMAS[f]).join(' · ') }] : [];
    });
    grupos.push(['Seminovos há 30 dias no estoque', seminovos], ['Pagamentos a conferir', pagamentos]);
  }
  return `<section class="card mt"><div class="card-h"><h3>Pendências de hoje</h3></div>
    ${grupos.map(([titulo, itens]) => `<details ${itens.length ? 'open' : ''}><summary>${titulo} · ${itens.length}</summary>
      ${itens.length ? itens.map(i => `<button class="btn ghost" data-act="${i.acao}" data-id="${i.id ?? ''}" data-numero="${esc(i.numero || '')}">
        ${esc(i.titulo)}${i.detalhe ? ' · ' + esc(i.detalhe) : ''}</button>`).join('') : '<p class="muted small">Sem pendências.</p>'}</details>`).join('')}</section>`;
}
ACT.novaOS = () => osNovo();
ACT.novoProduto = () => prodModal(null);
ACT.novoCliente = () => clienteModal(null);
ACT.osFiltro = el => { osUI.orcamentos = false; osUI.tab = el.dataset.s; view = 'os'; render(); };
ACT.estoqueRepor = () => { estUI.tab = 'repor'; view = 'estoque'; render(); };
ACT.whatsAniv = el => { const c = cliById(+el.dataset.id); whats(c.telefone, `Feliz aniversário, ${c.nome.split(' ')[0]}! 🎉 A ${state.config.loja.nome} deseja um ótimo dia. Passe na loja este mês e ganhe um desconto especial no seu presente!`); };
ACT.limparExemplo = async () => {
  if (!(await confirmDialog(traduzirTexto("Remover os produtos e o cliente de exemplo? Vendas e OS que você já fez continuam salvas."), { ok: 'Remover', danger: true }))) return;
  // exemplos já usados em vendas/OS ficam inativos para não quebrar o histórico
  const usadoP = id => state.vendas.some(v => v.itens.some(i => i.prodId === id)) || state.os.some(o => o.pecas.some(x => x.prodId === id));
  const usadoC = id => state.vendas.some(v => v.clienteId === id) || state.os.some(o => o.clienteId === id) || state.fiado.some(f => f.clienteId === id);
  state.produtos = state.produtos.filter(p => { if (!p.exemplo) return true; if (usadoP(p.id)) { p.ativo = false; delete p.exemplo; return true; } return false; });
  state.clientes = state.clientes.filter(c => { if (!c.exemplo) return true; if (usadoC(c.id)) { delete c.exemplo; return true; } return false; });
  state.config.exemplo = false; save(); render(); toast(traduzirTexto("Exemplos removidos"), 'ok');
};

// ===================== PDV (VENDER) =====================
const newCart = () => ({ itens: [], clienteId: null, desconto: 0, osId: null, orcId: null, trocaId: null, checkoutId: idOperacao() });
let pdv = newCart();
function reservadoBalcao(prodId) {
  const data = nowISO();
  return sum(state.reservasEstoque.filter(r => r.status === 'reservada' && r.expira > data &&
    !(r.tipo === 'carrinho' && r.origemId === pdv.checkoutId) && !(r.tipo === 'os' && r.origemId === pdv.osId)),
  r => sum(r.itens.filter(i => i.prodId === prodId), i => i.qtd));
}
// O saldo contábil acompanha movimentos até a primeira contagem física.
const semContagemFisica = p => p?.estoqueIndeterminado === true && !p.imei;
const saldoExibido = p => semContagemFisica(p) ? (idiomaPdv === 'en' ? 'Not counted' : 'A conferir') : p.estoque;
function estoqueBalcao(p) { return p.estoque - reservadoBalcao(p.id); }
function podeVenderQuantidade(p, qtd) {
  const reservas = reservadoBalcao(p.id);
  return semContagemFisica(p) || qtd <= p.estoque - reservas || (!reservas && state.config.permitirSemEstoque);
}
const pdvUI = { busca: '', cat: 'Todas', carrinhoMovel: false, rolagemCatalogo: 0 };
const lineTotal = i => i.preco * i.qtd - (i.desc || 0);
const nomeItemVenda = i => [i.nome, i.modeloVendido].filter(Boolean).join(' · ') + (i.brinde ? ' ' + traduzirTexto('(brinde)') : '');
function cartTotals() {
  const subtotal = sum(pdv.itens, i => i.preco * i.qtd);
  const descItens = sum(pdv.itens, i => i.desc || 0);
  const desconto = Math.min(pdv.desconto || 0, Math.max(0, subtotal - descItens));
  return { subtotal, descItens, desconto, total: Math.max(0, subtotal - descItens - desconto), qtd: sum(pdv.itens, i => i.qtd) };
}
function filtrarProdutosPDV(q = pdvUI.busca) {
  const comp = pelNoCaixa(q);
  const outros = filtrarProdutosTexto(q);
  return comp ? [...comp.filter(r=>r.ok).map(r=>r.p), ...outros.filter(p=>!p.pelicula)] : outros;
}
function filtrarProdutosTexto(q) {
  const t = norm(q).split(/\s+/).filter(Boolean);
  return state.produtos.filter(p => p.ativo && (pdvUI.cat === 'Todas' || p.categoria === pdvUI.cat) &&
    t.every(w => norm(`${nomeProduto(p)} ${p.marca} ${p.modelo || ''} ${p.codigo} ${p.barras} ${p.categoria} ${p.variacao?.grupo || ''}`).includes(w)));
}
VIEWS.pdv = {
  title: 'Vender', cls: 'pdv-mode', render() {
    if (!pdv.itens.length) pdvUI.carrinhoMovel = false;
    if (!caixaAberto()) return `<div class="empty big">${icon('wallet').replace('class="i"', 'class="i" style="width:48px;height:48px;color:#c7c7cc"')}<h2>${traduzirTextoHtml("Caixa fechado")}</h2><p>${traduzirTextoHtml("Abra o caixa para começar a vender.")}</p><button class="btn primary lg" data-act="abrirCaixaModal">${traduzirTextoHtml("Abrir caixa")}</button></div>`;
    const cats = ['Todas', ...state.categorias];
    return `<div class="pdv${pdvUI.carrinhoMovel && pdv.itens.length ? ' com-carrinho-movel' : ''}"><div class="pdv-left">
      <div class="pdv-search"><input id="pdv-busca" data-in="pdvBusca" type="search" aria-label="${traduzirTextoHtml("Buscar produto")}" placeholder="${traduzirTextoHtml("Buscar produto ou código")}" value="${esc(pdvUI.busca)}" autocomplete="off" enterkeyhint="search"><button class="btn" data-act="itemAvulso">${traduzirTextoHtml("+ Item avulso")} <span class="kbd">F8</span></button>${srv.on ? ("<button class=\"btn\" data-act=\"carrinhosAbrir\">" + traduzirTextoHtml("Em espera") + "</button>") : ''}</div>
      <div class="chips">${cats.map(c => `<button class="chip ${pdvUI.cat === c ? 'on' : ''}" data-act="pdvCat" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="pdv-grid" id="pdv-grid">${pdvGrid()}</div>
    </div><div class="cart" id="pdv-cart">${pdvCart()}</div></div>`;
  },
  mount() { if (!emToqueMovel()) $('#pdv-busca')?.focus(); pelCarregar(); }
};
function pdvResumoMovel() {
  const t = cartTotals();
  const aberto = pdvUI.carrinhoMovel && pdv.itens.length > 0;
  const rotulo = aberto ? 'Voltar aos produtos' : 'Ver carrinho';
  return `<button class="btn ${!aberto && t.qtd ? 'primary' : ''}" data-act="pdvCarrinhoMovel" aria-controls="pdv-cart" aria-expanded="${aberto}" ${!t.qtd ? 'disabled' : ''}>
    ${icon('cart')} <span>${traduzirTextoHtml(rotulo)} <small>${t.qtd} ${traduzirTextoHtml(t.qtd === 1 ? 'item' : 'itens')}</small></span>
    <b class="num">${brl(t.total)}</b></button>`;
}
ACT.pdvCarrinhoMovel = () => {
  if (!pdv.itens.length) return;
  const content = $('#content');
  if (!pdvUI.carrinhoMovel) pdvUI.rolagemCatalogo = content.scrollTop;
  pdvUI.carrinhoMovel = !pdvUI.carrinhoMovel;
  $('.pdv').classList.toggle('com-carrinho-movel', pdvUI.carrinhoMovel);
  content.scrollTop = pdvUI.carrinhoMovel ? 0 : pdvUI.rolagemCatalogo;
  $('#carrinho-movel').innerHTML = pdvResumoMovel();
  $('[data-act="pdvCarrinhoMovel"]')?.focus({ preventScroll: true });
};
function pdvGrid() {
  const comp = pelNoCaixa(pdvUI.busca);
  const destaque = comp ? pelGradeCaixa(comp) : '';
  const list = filtrarProdutosTexto(pdvUI.busca).filter(p=>!comp || !p.pelicula).slice(0,90);
  if (!list.length && !comp) return `<div class="empty" style="grid-column:1/-1">${traduzirTextoHtml("Nenhum produto encontrado.")} <button class="btn sm ghost" data-act="novoProduto">${traduzirTextoHtml("Cadastrar produto")}</button></div>`;
  return destaque + list.map(p => `<button class="pcard ${!semContagemFisica(p) && p.estoque <= 0 ? 'zero' : ''}${fotoUrl(p.foto) ? ' com-foto' : ''}" data-act="addProd" data-id="${p.id}">
    ${fotoUrl(p.foto) ? `<span class="pfoto">${fotoTag(p.foto)}</span>` : ''}
    <span class="tag" style="${catStyle(p.categoria)}">${esc(p.categoria)}</span>
    <span class="pn">${esc(nomeProduto(p))}</span><span class="ps">${esc(p.marca || '')}${p.codigo ? ' · ' + esc(p.codigo) : ''}</span>
    <span class="pp num">${p.precoNaVenda ? traduzirTextoHtml("Digitar preço") : brl(p.preco)}</span><span class="ps ${!semContagemFisica(p) && estoqueBalcao(p) <= p.estoqueMin ? 'low' : ''}">${semContagemFisica(p) ? (idiomaPdv === 'en' ? 'Stock not counted' : 'Estoque indeterminado') : estoqueBalcao(p) <= 0 ? 'Sem saldo disponível' : (p.saldoProvisorio ? 'Saldo provisório: ' : 'Disponível: ') + estoqueBalcao(p)}</span></button>`).join('');
}
function pdvCart() {
  const t = cartTotals();
  const bump = cartUltTotal !== null && t.total !== cartUltTotal; cartUltTotal = t.total;
  const c = pdv.clienteId ? cliById(pdv.clienteId) : null;
  const os = pdv.osId ? state.os.find(o => o.id === pdv.osId) : null;
  return `<div class="cart-head"><div class="cart-client" data-act="pdvCliente"><span class="avatar">${c ? esc(initials(c.nome)) : icon('users').replace('class="i"', 'class="i" style="width:16px;height:16px"')}</span><div style="min-width:0"><b>${c ? esc(c.nome) : 'Consumidor final'}</b><small>${c ? (saldoFiado(c.id) > 0 ? 'Deve ' + brl(saldoFiado(c.id)) + ' no crediário' : esc(c.telefone || 'Cliente')) : 'Clique para escolher o cliente (F6)'}</small></div></div>${os ? `<span class="os-tag">OS nº ${pad(os.num, 4)}</span>` : ''}${pdv.orcId ? `<span class="os-tag">Orçamento nº ${pad(pdv.orcId, 4)}</span>` : ''}</div>
  ${pdv.trocaId ? `<div class="alert">Venda de substituição da troca nº ${pad(state.devolucoes.find(d => d.id === pdv.trocaId)?.vendaNum || 0, 6)}</div>` : ''}
  <div class="cart-lines">${pdv.itens.length ? pdv.itens.map(i => `<div class="cart-line${i.key === cartNovo ? ' novo' : ''}">
      <div class="cl-info">${i.prodId && prodById(i.prodId) ? fotoTag(prodById(i.prodId).foto, 'cart') : ''}<div><div class="cl-name" data-act="cartEdit" data-key="${i.key}" title="${traduzirTextoHtml("Editar item, desconto ou brinde")}">${esc(nomeItemVenda(i))}</div>
      ${permiteModelo(i) ? `<button type="button" class="btn sm" data-act="cartModelo" data-key="${i.key}">${traduzirTextoHtml(i.modeloVendido ? 'Alterar modelo' : modeloOpcional(i) ? 'Modelo (opcional)' : 'Escolher modelo para venda')}</button>` : ''}
      <div class="cl-sub">${brl(i.preco)}${i.qtd > 1 ? ' × ' + i.qtd : ''}${i.desc ? ` · <span class="pos">−${brl(i.desc)}</span>` : ''}</div>
      ${i.imeiReq ? `<input class="imei ${i.imei ? '' : 'need'}" data-in="cartImei" data-key="${i.key}" placeholder="${traduzirTextoHtml("IMEI / nº de série")}" value="${esc(i.imei)}">
        ${unidadesDisponiveis(i.prodId, i).length ? `<button class="btn sm" data-act="cartEscolherSerie" data-key="${i.key}">Selecionar aparelho</button>` : ''}` : ''}</div></div>
      ${i.imeiReq ? '<span></span>' : `<div class="qty"><button data-act="cartQty" data-key="${i.key}" data-d="-1">−</button><span>${i.qtd}</span><button data-act="cartQty" data-key="${i.key}" data-d="1">+</button></div>`}
      <div class="cl-total">${brl(lineTotal(i))}<br><button class="icon-btn" data-act="cartRemove" data-key="${i.key}" title="${traduzirTextoHtml("Remover")}">×</button></div>
    </div>`).join('') : `<div class="cart-empty">${icon('cart')}<div>${traduzirTextoHtml("Carrinho vazio")}</div><div class="small">${traduzirTextoHtml("Busque um produto ou passe o leitor de código de barras.")}</div></div>`}</div>
  <div class="cart-sum">
    <div class="kv"><span>${t.qtd} ${t.qtd === 1 ? 'item' : 'itens'} · Subtotal</span><span class="num">${brl(t.subtotal)}</span></div>
    ${t.descItens + t.desconto ? `<div class="kv"><span>${traduzirTextoHtml("Descontos")}</span><span class="num pos">−${brl(t.descItens + t.desconto)}</span></div>` : ''}
    <div class="tot"><span class="muted">Total</span><b class="${bump ? 'bump' : ''}">${brl(t.total)}</b></div>
    <div class="cart-btns"><button class="btn" data-act="pdvDesconto">${traduzirTextoHtml("Desconto")} <span class="kbd">F4</span></button><button class="btn" data-act="pdvCliente">${traduzirTextoHtml("Cliente")} <span class="kbd">F6</span></button><button class="btn" data-act="pdvLimpar">${traduzirTextoHtml("Cancelar")}</button></div>
    <button class="btn primary finalize" data-act="finalizar" ${pdv.itens.length ? '' : 'disabled'}>${traduzirTextoHtml("Finalizar venda")} <span class="kbd">F9</span></button>
    <button class="btn sm ghost" style="width:100%;margin-top:6px" data-act="pdvOrcamento" ${pdv.itens.length ? '' : 'disabled'}>${traduzirTextoHtml("Salvar como orçamento")}</button>
    ${srv.on && pdv.itens.length ? ("<button class=\"btn sm ghost\" data-act=\"carrinhoGuardar\">" + traduzirTextoHtml("Guardar carrinho") + "</button>") : ''}
  </div>`;
}
// animação: a linha recém-adicionada pisca e o total "pula" quando muda (só uma vez por mudança)
let cartNovo = null, cartUltTotal = null;
const renderCart = () => {
  if (!pdv.itens.length) pdv.desconto = 0;
  const c = $('#pdv-cart');
  if (c) {
    c.innerHTML = pdvCart();
    if (!modals.length && !emToqueMovel()) $('#pdv-busca')?.focus();
    if (!pdv.itens.length && pdvUI.carrinhoMovel) {
      pdvUI.carrinhoMovel = false;
      $('.pdv').classList.remove('com-carrinho-movel');
      if (telaMovel.matches) $('#content').scrollTop = pdvUI.rolagemCatalogo;
    }
  }
  const movel = $('#carrinho-movel');
  if (movel) movel.innerHTML = pdvResumoMovel();
  cartNovo = null;
  salvarRascunhoBalcao();
};
IN.pdvBusca = el => { pdvUI.busca = el.value; pelAgendar(el.value); $('#pdv-grid').innerHTML = pdvGrid(); };
ACT.pdvCat = el => { pdvUI.cat = el.dataset.cat; $$('.pdv-left .chip').forEach(c => c.classList.toggle('on', c.dataset.cat === pdvUI.cat)); $('#pdv-grid').innerHTML = pdvGrid(); if (!emToqueMovel()) $('#pdv-busca').focus(); };
function pdvEnter(raw) {
  let q = raw.trim(), qtd = 1;
  if (!q) { if (pdv.itens.length) ACT.finalizar(); return; }
  const m = q.match(/^(\d{1,3})\s*\*\s*(.+)$/);
  if (m) { qtd = parseInt(m[1], 10); q = m[2].trim(); }
  if (qtd < 1) return toast(traduzirTexto("Informe uma quantidade maior que zero."), 'warn');
  const nq = norm(q);
  const barras = state.produtos.filter(x => x.ativo && x.barras && norm(x.barras) === nq);
  const codigos = barras.length ? barras : state.produtos.filter(x => x.ativo && x.codigo && norm(x.codigo) === nq);
  const encontrados = codigos.length ? codigos : filtrarProdutosPDV(q);
  if (encontrados.length !== 1) {
    toast(encontrados.length ? 'Vários produtos encontrados: clique no produto desejado' : 'Produto não encontrado', 'warn');
    return;
  }
  const alvo = !codigos.length && encontrados[0].pelicula && pelNoCaixa(q) ? pelNome(q) : '';
  if (alvo) pelContar(alvo);
  if (addToCart(encontrados[0], qtd, null, alvo)) { pdvUI.busca = ''; const b = $('#pdv-busca'); if (b) b.value = ''; $('#pdv-grid').innerHTML = pdvGrid(); }
}
function custoNoCaixa(p) {
  if (!isAdmin() || !p) return '';
  const valor = temCustoRegistrado(p) ? brl(p.custo) : traduzirTextoHtml("Custo pendente");
  return `<div class="c12 muted" style="font-size:12px">
    <button type="button" data-act="custoNoCaixa" style="padding:6px 0;border:0;background:none;cursor:pointer">
      ${traduzirTextoHtml("Custo unitário")} · <span data-finance-value ${financeiroOculto()}>${valor}</span><span data-finance-mask ${verFinanceiro() ? 'hidden' : ''} style="text-decoration:underline">${traduzirTextoHtml("Ver custo")}</span>
    </button></div>`;
}
ACT.custoNoCaixa = el => {
  if (!isAdmin()) return;
  const valor = $('[data-finance-value]', el), mascara = $('[data-finance-mask]', el);
  clearTimeout(el.timerCusto);
  valor.hidden = !valor.hidden;
  mascara.hidden = !valor.hidden;
  if (!valor.hidden) el.timerCusto = setTimeout(() => {
    if (!verFinanceiro()) { valor.hidden = true; mascara.hidden = false; }
  }, 15000);
};
function precoBalcaoValido(texto) {
  const valor = parseMoney(texto);
  return /^(?:\d+(?:[,.]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})$/.test(texto.trim()) &&
    Number.isSafeInteger(valor) && valor > 0 && valor <= 100000000;
}
FORMS.precoBalcao = f => {
  const p = prodById(+f.dataset.id);
  if (!p?.ativo || !p.precoNaVenda) return toast(traduzirTexto("Confira o cadastro do produto."), 'warn');
  const campo = f.elements.unitario;
  if (!precoBalcaoValido(campo.value)) {
    campo.focus();
    return toast(traduzirTexto("Informe um preço unitário maior que zero."), 'warn');
  }
  if (addToCart(p, +f.dataset.qtd, parseMoney(campo.value), f.dataset.aparelho)) {
    closeModal();
    if (p.pelicula && $('#pdv-grid')) $('#pdv-grid').innerHTML = pdvGrid();
  }
};
function addToCart(p, qtd = 1, unitario = null, aparelho = '') {
  if (!p) return false;
  const noCart = sum(pdv.itens.filter(i => i.prodId === p.id), i => i.qtd);
  if (!podeVenderQuantidade(p, noCart + qtd)) { toast(`Estoque insuficiente de ${p.nome} (disponível: ${Math.max(0, estoqueBalcao(p) - noCart)})`, 'bad'); return false; }
  if (p.precoNaVenda && unitario === null) {
    openModal({ title: traduzirTexto("Preço na venda"), size: 'sm', html: `<form data-form="precoBalcao" data-aparelho="${esc(aparelho)}" data-id="${p.id}" data-qtd="${qtd}">
      <div class="modal-b"><p class="b">${esc(nomeProduto(p))} · ${qtd} un.</p>
      ${moneyFld(traduzirTexto("Preço unitário"), 'unitario', 0, 'c12', 'required autofocus')}
      ${custoNoCaixa(p)}
      <p class="hint">${traduzirTextoHtml("Este valor vale só para esta venda.")}</p></div>
      ${foot(traduzirTexto("Adicionar ao carrinho"))}</form>` });
    return true;
  }
  const preco = p.precoNaVenda ? unitario : p.preco;
  if (p.imei) {
    for (let k = 0; k < qtd; k++) {
      const disponiveis = unidadesDisponiveis(p.id);
      const imei = disponiveis.length === 1 && disponiveis[0].fichaSeminovo ? disponiveis[0].id : '';
      pdv.itens.push({ key: uid(), prodId: p.id, nome: nomeProduto(p), qtd: 1, preco, custo: p.custo,
        custoInformado: p.custoInformado === true, desc: 0, imei, imeiReq: true });
    }
    cartNovo = pdv.itens.at(-1).key;
  }
  else {
    const ex = !aparelho && !p.modeloNaVenda && !p.pelicula?.unitaria && pdv.itens.find(i => i.prodId === p.id && !i.imeiReq && !i.brinde && !i.modeloVendido && i.preco === preco && i.custo === p.custo && temCustoRegistrado(i) === temCustoRegistrado(p));
    if (ex) { ex.qtd += qtd; cartNovo = ex.key; } else { const it = { key: uid(), prodId: p.id, ...(aparelho && {modeloVendido: aparelho}), nome: nomeProduto(p), qtd, preco, custo: p.custo, custoInformado: p.custoInformado === true, desc: 0, imei: '' }; pdv.itens.push(it); cartNovo = it.key; }
  }
  renderCart(); return true;
}
ACT.addProd = el => { addToCart(prodById(+el.dataset.id)); };
const cartItem = key => pdv.itens.find(i => i.key === key);
const produtoExigeModelo = item => !!(item.prodId && prodById(item.prodId)?.modeloNaVenda);
const modeloOpcional = i => !!(i.prodId && prodById(i.prodId)?.pelicula?.unitaria && !produtoExigeModelo(i));
const permiteModelo = i => produtoExigeModelo(i) || modeloOpcional(i);
const linhaSemModelo = () => pdv.itens.find(i => {
  if (!produtoExigeModelo(i)) return false;
  const modelos = prodById(i.prodId).modelosVenda;
  return !i.modeloVendido?.trim() || (modelos?.length && !modelos.includes(i.modeloVendido));
});
function escolherModeloVenda(item, continuar) {
  const ativo = () => cartItem(item.key) === item && permiteModelo(item);
  const produto = prodById(item.prodId);
  const aplicar = modelo => {
    item.modeloVendido = modelo;
    renderCart();
    continuar?.();
  };
  if (modeloOpcional(item) && pelUI.base.nomes.size) {
    const modelos = [...pelUI.base.nomes.values()];
    return abrirSeletorAparelho('modelo', { marca: '' }, ativo, aplicar, undefined, modelos);
  }
  if (produto.modelosVenda?.length) {
    return abrirSeletorAparelho('modelo', { marca: '' }, ativo, aplicar, undefined, produto.modelosVenda);
  }
  const aparelho = { tipo: 'Celular', marca: '' };
  abrirSeletorAparelho('marca', aparelho, ativo, marca => {
    aparelho.marca = marca;
    abrirSeletorAparelho('modelo', aparelho, ativo, aplicar);
  });
}
ACT.cartModelo = el => {
  const item = cartItem(el.dataset.key);
  if (item && permiteModelo(item)) escolherModeloVenda(item);
};
function unidadesDisponiveis(prodId, linha) {
  const usados = new Set(pdv.itens.filter(i => i !== linha).map(i => (i.imei || '').trim().toUpperCase()));
  return (state.unidadesSeriais || []).filter(u => u.prodId === prodId && u.status === 'em estoque' &&
    ![u.id, u.relatorio3u?.imei, u.relatorio3u?.imei2, u.relatorio3u?.serial, u.fichaSeminovo?.imei, u.fichaSeminovo?.serial].some(n => usados.has(n)));
}
ACT.cartEscolherSerie = el => {
  const item = cartItem(el.dataset.key);
  if (!item) return;
  const unidades = unidadesDisponiveis(item.prodId, item);
  openModal({ title: 'Selecione o aparelho da venda', size: 'sm', html: `<div class="modal-b">${unidades.map(u => {
    const bateria = u.relatorio3u?.bateriaSaude ?? u.fichaSeminovo?.bateriaSaude;
    return `<div class="row-flex"><button class="btn" data-act="cartDefinirSerie" data-key="${item.key}" data-numero="${esc(u.id)}">${esc(u.id)}${bateria != null ? ` · bateria ${bateria}%` : ''}</button>
      ${u.fichaSeminovo || u.relatorio3u ? `<button class="btn sm ghost" data-act="serieVerRelatorio" data-numero="${esc(u.id)}">Ver ficha</button>` : ''}</div>`;
  }).join('')}</div>` });
};
ACT.cartDefinirSerie = el => {
  const linha = cartItem(el.dataset.key);
  if (!linha || !unidadesDisponiveis(linha.prodId, linha).some(u => u.id === el.dataset.numero)) return;
  linha.imei = el.dataset.numero;
  closeModal(); renderCart();
};
ACT.cartQty = el => {
  const i = cartItem(el.dataset.key); if (!i) return;
  const d = +el.dataset.d;
  if (d > 0 && i.prodId) { const p = prodById(i.prodId); const tot = sum(pdv.itens.filter(x => x.prodId === i.prodId), x => x.qtd); if (p && !podeVenderQuantidade(p, tot + 1)) return toast(traduzirTexto("Estoque insuficiente"), 'bad'); }
  i.qtd += d;
  if (i.qtd <= 0) pdv.itens = pdv.itens.filter(x => x !== i);
  else i.desc = i.brinde ? i.preco * i.qtd : Math.min(i.desc || 0, i.preco * i.qtd);
  renderCart();
};
ACT.cartRemove = el => { pdv.itens = pdv.itens.filter(x => x.key !== el.dataset.key); renderCart(); };
IN.cartImei = el => { const i = cartItem(el.dataset.key); if (i) { i.imei = el.value.trim(); el.classList.toggle('need', !i.imei); salvarRascunhoBalcao(); } };
ACT.cartEdit = el => {
  const i = cartItem(el.dataset.key); if (!i) return;
  openModal({ title: traduzirTexto("Editar item"), size: 'sm', html: `<form data-form="cartEdit" data-key="${i.key}"><div class="modal-b"><p class="b">${esc(i.nome)}</p><div class="form-grid">
    ${i.prodId ? '' : fld(traduzirTexto("Descrição"), 'nome', i.nome, 'c12')}
    ${fld(traduzirTexto("Quantidade"), 'qtd', i.qtd, 'c6', `type="number" min="1" step="1" ${i.imeiReq ? 'readonly' : ''}`)}
    ${moneyFld(traduzirTexto("Preço unitário"), 'preco', i.preco, 'c6')}
    ${custoNoCaixa(prodById(i.prodId))}
    ${moneyFld(traduzirTexto("Desconto (R$)"), 'desc', i.brinde ? 0 : i.desc, 'c6')}
    ${fld(traduzirTexto("ou desconto (%)"), 'descPct', '', 'c6', 'inputmode="decimal" placeholder="ex.: 10"')}
    ${i.prodId ? chk(traduzirTexto("Dar como brinde (R$ 0,00)"), 'brinde', i.brinde, 'c12') : ''}
    ${i.imeiReq ? fld(traduzirTexto("IMEI / nº de série"), 'imei', i.imei, 'c12') : ''}
  </div></div>${foot(traduzirTexto("Aplicar"))}</form>` });
};
FORMS.cartEdit = f => {
  const i = cartItem(f.dataset.key); if (!i) return closeModal();
  const d = formData(f);
  const qtd = Math.max(1, parseInt(d.qtd, 10) || 1);
  if (i.prodId && qtd > i.qtd) { const p = prodById(i.prodId); const outros = sum(pdv.itens.filter(x => x.prodId === i.prodId && x !== i), x => x.qtd); if (p && !podeVenderQuantidade(p, outros + qtd)) return toast(traduzirTexto("Estoque insuficiente"), 'bad'); }
  if (prodById(i.prodId)?.precoNaVenda && !precoBalcaoValido(d.preco)) return toast(traduzirTexto("Informe um preço unitário maior que zero."), 'warn');
  i.qtd = qtd; i.preco = parseMoney(d.preco);
  if (d.nome !== undefined && d.nome.trim()) i.nome = d.nome.trim();
  let desc = d.descPct && d.descPct.trim() ? Math.round(i.preco * i.qtd * (parseFloat(d.descPct.replace(',', '.')) || 0) / 100) : parseMoney(d.desc);
  i.brinde = Boolean(i.prodId && d.brinde);
  i.desc = i.brinde ? i.preco * i.qtd : Math.max(0, Math.min(desc, i.preco * i.qtd));
  if (d.imei !== undefined) i.imei = d.imei.trim();
  closeModal(); renderCart();
};
ACT.pdvDesconto = () => {
  if (!pdv.itens.length) return toast(traduzirTexto("Adicione itens primeiro"), 'warn');
  const t = cartTotals();
  openModal({ title: traduzirTexto("Desconto na venda"), size: 'sm', html: `<form data-form="pdvDesconto"><div class="modal-b"><p class="muted">${traduzirTextoHtml("Subtotal com descontos dos itens:")} <b>${brl(t.subtotal - t.descItens)}</b></p><div class="form-grid">
    ${moneyFld(traduzirTexto("Desconto em R$"), 'valor', pdv.desconto, 'c6', 'autofocus')}${fld(traduzirTexto("ou em %"), 'pct', '', 'c6', 'inputmode="decimal" placeholder="ex.: 5"')}
  </div></div>${foot(traduzirTexto("Aplicar"), pdv.desconto ? ("<button type=\"button\" class=\"btn link-danger\" data-act=\"pdvDescZero\">" + traduzirTextoHtml("Remover desconto") + "</button>") : '')}</form>` });
};
FORMS.pdvDesconto = f => {
  const t = cartTotals(); const base = t.subtotal - t.descItens; const d = formData(f);
  let v = d.pct && d.pct.trim() ? Math.round(base * (parseFloat(d.pct.replace(',', '.')) || 0) / 100) : parseMoney(d.valor);
  pdv.desconto = Math.max(0, Math.min(v, base)); closeModal(); renderCart();
};
ACT.pdvDescZero = () => { pdv.desconto = 0; closeModal(); renderCart(); };
ACT.pdvLimpar = async () => {
  if (!pdv.itens.length && !pdv.clienteId) return;
  if (pdv.guardado) return ACT.carrinhoDescartar({ dataset: { id: pdv.checkoutId } });
  if (await confirmDialog(traduzirTexto("Cancelar esta venda e limpar o carrinho?"), { ok: 'Limpar carrinho', danger: true })) { pdv = newCart(); renderCart(); }
};
ACT.pdvCliente = () => clienteSelectModal(id => { pdv.clienteId = id; renderCart(); });
ACT.itemAvulso = () => openModal({ title: traduzirTexto("Item avulso"), size: 'sm', html: `<form data-form="avulso"><div class="modal-b"><p class="muted small">${traduzirTextoHtml("Para vender algo sem cadastro, como um serviço rápido. Não mexe no estoque.")}</p><div class="form-grid">
  ${fld(traduzirTexto("Descrição *"), 'nome', '', 'c12', 'autofocus required')}${moneyFld(traduzirTexto("Valor unitário *"), 'preco', 0, 'c6')}${fld(traduzirTexto("Quantidade"), 'qtd', 1, 'c6', 'type="number" min="1"')}${moneyFld(traduzirTexto("Custo (para o lucro)"), 'custo', 0, 'c6')}
</div></div>${foot(traduzirTexto("Adicionar"))}</form>` });
FORMS.avulso = f => {
  const d = formData(f); const preco = parseMoney(d.preco);
  if (!d.nome.trim()) return toast(traduzirTexto("Informe a descrição"), 'warn');
  const custo = parseMoney(d.custo);
  if (!Number.isSafeInteger(preco) || preco < 0 || !Number.isSafeInteger(custo) || custo < 0) return toast(traduzirTexto("Confira o preço e o custo do item."), 'warn');
  pdv.itens.push({ key: uid(), prodId: null, nome: d.nome.trim(), qtd: Math.max(1, parseInt(d.qtd, 10) || 1), preco, custo,
    custoInformado: Boolean(d.custo.trim()), desc: 0, imei: '' });
  closeModal(); renderCart();
};

// ---------- seleção de cliente ----------
let csOnPick = null;
function csList(q) {
  const t = norm(q); const dq = digits(q);
  const list = state.clientes.filter(c => !t || norm(c.nome).includes(t) || (dq && (digits(c.telefone).includes(dq) || digits(c.cpf).includes(dq)))).slice(0, 40);
  return list.length ? list.map(c => `<button class="pick" data-act="csPick" data-id="${c.id}"><span class="avatar">${esc(initials(c.nome))}</span><div><b>${esc(c.nome)}</b><small>${esc([c.telefone, c.cpf].filter(Boolean).join(' · ') || 'sem contato')}${saldoFiado(c.id) > 0 ? ' · deve ' + brl(saldoFiado(c.id)) : ''}</small></div></button>`).join('') : ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum cliente encontrado.") + "</div>");
}
function clienteSelectModal(onPick) {
  csOnPick = onPick;
  openModal({ title: traduzirTexto("Selecionar cliente"), size: 'md', html: `<div class="modal-b"><div class="row-flex"><input id="cs-q" data-in="csBusca" placeholder="${traduzirTextoHtml("Buscar por nome, telefone ou CPF")}" autofocus autocomplete="off"><button class="btn primary" data-act="csNovo">${traduzirTextoHtml("+ Novo cliente")}</button></div><div id="cs-list" class="pick-list">${csList('')}</div></div><div class="modal-f"><button class="btn" data-act="csPick" data-id="0">${traduzirTextoHtml("Consumidor final (sem cliente)")}</button></div>` });
}
IN.csBusca = el => { $('#cs-list').innerHTML = csList(el.value); };
ACT.csPick = el => { const id = +el.dataset.id || null; const fn = csOnPick; closeModal(); if (fn) fn(id); };
ACT.csNovo = () => { const fn = csOnPick; const q = $('#cs-q') ? $('#cs-q').value : ''; clienteModal(null, id => { closeModal(); if (fn) fn(id); }, { nome: /\d/.test(q) ? '' : q, telefone: /\d/.test(q) ? q : '' }); };

// ---------- Pix: QR code "copia e cola" com o valor (padrão do Banco Central, sem precisar de internet) ----------
const PIX_TIPOS = [['cpf', 'CPF ou CNPJ'], ['tel', 'Celular'], ['email', 'E-mail'], ['aleatoria', 'Chave aleatória']];
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .-]/g, '').replace(/\s+/g, ' ').trim();
function pixChave(P) {
  const c = String((P && P.chave) || '').trim(); if (!c) return '';
  if (P.tipo === 'cpf') { const d = c.replace(/\D/g, ''); return d.length === 11 || d.length === 14 ? d : ''; }
  if (P.tipo === 'tel') { let d = c.replace(/\D/g, ''); if (d.length === 10 || d.length === 11) d = '55' + d; return d.length >= 12 && d.length <= 13 ? '+' + d : ''; }
  if (P.tipo === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? c.toLowerCase() : '';
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c) ? c.toLowerCase() : '';
}
function pixCrc(s) {
  let c = 0xFFFF;
  for (const b of new TextEncoder().encode(s)) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
function pixMontar({ chave, nome, cidade, valor, txid = '***' }) {
  const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
  const s = f('00', '01') + f('26', f('00', 'br.gov.bcb.pix') + f('01', chave)) + f('52', '0000') + f('53', '986')
    + (valor > 0 ? f('54', (valor / 100).toFixed(2)) : '') + f('58', 'BR') + f('59', nome) + f('60', cidade) + f('62', f('05', txid)) + '6304';
  return s + pixCrc(s);
}
function pixCodigo(valor, config = state.config) {
  const P = config.pix || {}; const chave = pixChave(P); if (!chave) return '';
  const L = config.loja;
  const nome = (semAcento(P.nome || L.nome).toUpperCase().slice(0, 25).trim()) || 'LOJA';
  const cidade = (semAcento(P.cidade || String(L.cidade || '').split(/[-/,]/)[0]).toUpperCase().slice(0, 15).trim()) || 'BRASIL';
  return pixMontar({ chave, nome, cidade, valor });
}
function pixBox(valor, config = state.config) {
  const cod = pixCodigo(valor, config);
  if (!cod) return `<div class="pix-box vazio"><p class="muted small">${traduzirTextoHtml("Cadastre a chave Pix da loja em")} <b>Configurações &gt; Pix</b> ${traduzirTextoHtml("no PC servidor. Se o cadastro já existe, confira se este caixa foi aberto pelo link de")} <b>${traduzirTextoHtml("Celular e PCs")}</b> ${traduzirTextoHtml("da loja.")}</p>${isAdmin() ? ("<button class=\"btn sm\" data-act=\"pixConfig\">" + traduzirTextoHtml("Cadastrar chave Pix") + "</button>") : ''}</div>`;
  return `<div class="pix-box">${qrSVG(cod, 190, 'QR Code Pix')}<div><b class="num">${brl(valor)}</b><p class="muted small">${traduzirTextoHtml("O cliente abre o app do banco, escolhe")} <b>Pix &gt; Ler QR code</b> ${traduzirTextoHtml("e aponta a câmera. O valor já vem preenchido.")}</p>
    <button class="btn sm" data-act="pixCopiar" data-c="${esc(cod)}">${traduzirTextoHtml("Copiar Pix copia e cola")}</button>
    <p class="hint">${traduzirTextoHtml("Confira no app do banco se o Pix caiu antes de concluir a venda.")}</p></div></div>`;
}
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { }
  const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { } a.remove(); return ok;
}
ACT.pixCopiar = async el => { const ok = await copiarTexto(el.dataset.c); toast(ok ? 'Código Pix copiado. Cole no WhatsApp do cliente.' : 'Não foi possível copiar', ok ? 'ok' : 'warn'); };
ACT.pixConfig = () => { closeAllModals(); view = 'config'; render(); setTimeout(() => { const c = $('#cfg-pix'); if (c) c.scrollIntoView({ block: 'center' }); }, 50); };
function payPixHTML(valor) {
  if (pay.pix.config?.integrado && pay.pix.modo !== 'manual') return pixIntegradoHTML(valor);
  if (!srv.on || pay.pix.config) return pixBox(valor, pay.pix.config || state.config);
  return `<div class="pix-box vazio muted small" role="status">${pay.pix.falhou
    ? 'Não foi possível confirmar o Pix com o PC servidor. O QR volta quando a conexão for restabelecida.'
    : 'Consultando a chave Pix no PC servidor…'}</div>`;
}
async function payPixAtualizar() {
  if (!srv.on || !$('#pix-box') || pay.pix.buscando) return;
  const atual = pay.pix;
  if (atual.cobranca && atual.modo !== 'manual' && !['cancelled', 'rejected', 'refunded'].includes(atual.cobranca.status)) {
    await atualizarPixIntegrado(atual);
    return;
  }
  atual.buscando = true;
  let config = null;
  try {
    const r = await api('/api/pix-config', { signal: AbortSignal.timeout(6000) });
    if (r.ok) config = await r.json();
  } catch {}
  atual.buscando = false;
  if (atual !== pay.pix || !$('#pix-box') || (jeq(atual.config, config) && atual.falhou === !config)) return;
  atual.config = config;
  atual.falhou = !config;
  const campo = $('#pay-valor');
  if (campo) IN.payPixValor(campo);
}
function desenharPix() {
  const b = $('#pix-box'), campo = $('#pay-valor');
  if (campo) campo.readOnly = Boolean(pay.pix.gerando || pay.pix.cobranca && pay.pix.modo !== 'manual');
  if (b && campo) b.innerHTML = payPixHTML(parseMoney(campo.value || '0'));
}
IN.payPixValor = () => desenharPix();

// ---------- cartão de crédito: no máximo 3x, juros por conta do cliente ----------
const MAX_PARC = 3;
function taxaParc(n) {
  const t = parseFloat(String(((state.config.credito || {})['taxa' + n]) || '').replace(',', '.'));
  return t > 0 && t < 50 ? t : 0;
}
// valor a passar na maquininha para a loja receber "v" limpo depois da taxa
const comJuros = (v, n) => { const t = taxaParc(n); return t ? Math.ceil(v / (1 - t / 100)) : v; };
const pctTxt = t => String(t).replace('.', ',') + '%';
function parcelasCartaoTxt(total, n) {
  const base = Math.floor(total / n);
  const sobra = total % n;
  return sobra ? `${sobra}x de ${brl(base + 1)} + ${n - sobra}x de ${brl(base)}` : `${n}x de ${brl(base)}`;
}
function parcOpcoes(v, sel) {
  return Array.from({ length: MAX_PARC }, (_, i) => {
    const n = i + 1, c = comJuros(v, n);
    return `<option value="${n}" ${sel === n ? 'selected' : ''}>${n}x · ${brl(c)}${c > v ? ' (com juros)' : n === 1 ? ' (à vista)' : ''}</option>`;
  }).join('');
}
function parcInfo(v, n) {
  const c = comJuros(v, n);
  if (c <= v) return n > 1 && !taxaParc(n) ? `<span class="neg">Taxa de ${n}x não cadastrada em Configurações &gt; Cartão de crédito.</span>` : '';
  return `Passe na maquininha: <b>${brl(c)}</b> em ${n}x. Divisão estimada: ${parcelasCartaoTxt(c, n)}. Juros do cliente: ${brl(c - v)} (taxa ${pctTxt(taxaParc(n))}).`;
}
function payCreditoAtualizar() {
  const s = $('#pay-parc'); if (!s) return;
  const v = parseMoney(($('#pay-valor') || {}).value || '0'); const n = +s.value || 1;
  s.innerHTML = parcOpcoes(v, n);
  const i = $('#parc-info'); if (i) i.innerHTML = parcInfo(v, n);
}
IN.payValor = el => { if (pay.forma === 'pix') IN.payPixValor(el); if (pay.forma === 'credito') payCreditoAtualizar(); };
CH.payParc = el => { pay.parc = +el.value || 1; payCreditoAtualizar(); void atualizarPisoVenda(); };
// texto do pagamento no cartão: "3x de R$ 70,00 (total R$ 210,00 com juros)"
function pagTxt(p) {
  if (!(p.parcelas > 1) && !(p.cobrado > p.valor)) return '';
  const c = p.cobrado || p.valor;
  return `${p.parcelas > 1 ? parcelasCartaoTxt(c, p.parcelas) : '1x'}${p.cobrado > p.valor ? ` (total ${brl(c)} com juros)` : ''}`;
}

// ---------- pagamento ----------
let pay = { lista: [], forma: 'dinheiro', txt: null, parc: 1, pix: {}, fiadoParcelas: 1, fiadoVencimento: '' };
const pagamentosOffline = new Set(['dinheiro', 'debito', 'credito']);
const vendaOffline = () => srv.on && srv.status === 'offline';
const sincronizacaoBloqueada = () => srv.on && ['negado', 'outroBanco', 'erro'].includes(srv.status);
async function autorizarCarrinho() {
  if (!controleAtivo() || isAdmin()) return true;
  const total = cartTotals();
  const desconto = total.desconto + total.descItens;
  const alterados = pdv.itens.filter(i => i.prodId && prodById(i.prodId) && i.preco !== prodById(i.prodId).preco);
  if (desconto && !await prepararAutorizacao({ tipo: 'desconto', ref: pdv.checkoutId, valor: desconto })) return false;
  if (alterados.length && !await prepararAutorizacao({ tipo: 'preco', ref: pdv.checkoutId,
    valor: sum(alterados, i => i.qtd * i.preco) })) return false;
  return true;
}
function erroCarrinhoIdentificado() {
  if (pdv.itens.some(i => prodById(i.prodId)?.precoNaVenda && (!Number.isSafeInteger(i.preco) || i.preco <= 0)))
    return traduzirTexto("Informe um preço unitário maior que zero.");
  if (pdv.itens.some(i => i.brinde) && !pdv.itens.some(i => !i.brinde && lineTotal(i) > 0)) {
    return 'Inclua um item pago para oferecer brindes na venda.';
  }
  const { osId, orcId } = pdv;
  if (osId || orcId) {
    const existente = state.vendas.find(v => v.status === 'ok' &&
      ((osId && v.osId === osId) || (orcId && v.orcId === orcId)));
    if (existente) return `Este atendimento já tem a venda nº ${pad(existente.num, 6)}.`;
  }
  const usados = new Set();
  for (const item of pdv.itens) {
    if (!item.imeiReq && !prodById(item.prodId)?.imei) continue;
    const numero = (item.imei || '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9./_-]{2,79}$/.test(numero) || item.qtd !== 1) {
      return `Informe um IMEI ou número de série válido para cada unidade de ${item.nome}.`;
    }
    const unidade = state.unidadesSeriais.find(u => [u.id, u.relatorio3u?.serial, u.relatorio3u?.imei, u.relatorio3u?.imei2,
      u.fichaSeminovo?.serial, u.fichaSeminovo?.imei].includes(numero));
    const chave = unidade?.id || numero;
    if (usados.has(chave)) return `O número ${numero} foi informado mais de uma vez no carrinho.`;
    if (unidade && (unidade.prodId !== item.prodId || unidade.status !== 'em estoque')) {
      return `A série ${numero} pertence a outro produto ou já foi baixada.`;
    }
    usados.add(chave);
  }
  return '';
}
ACT.finalizar = async () => {
  if (!pdv.itens.length) return toast(traduzirTexto("Carrinho vazio"), 'warn');
  if (sincronizacaoBloqueada()) return toast(traduzirTexto('Confira a pendência em Sincronização antes de registrar outra venda.'), 'warn');
  if (!caixaAberto()) return toast(traduzirTexto("Abra o caixa primeiro"), 'warn');
  if (vendaOffline() && (pdv.osId || pdv.orcId || pdv.trocaId)) {
    return toast(traduzirTexto('Conecte ao servidor para cobrar uma OS, um orçamento ou uma troca.'), 'warn');
  }
  if (vendaOffline() && !srv.cacheOk) return toast(traduzirTexto('O navegador está sem armazenamento para registrar a venda offline.'), 'bad');
  const erro = erroCarrinhoIdentificado(); if (erro) return toast(erro, 'warn');
  for (const id of new Set(pdv.itens.map(i => i.prodId).filter(Boolean))) {
    const p = prodById(id);
    const qtd = sum(pdv.itens.filter(i => i.prodId === id), i => i.qtd);
    if (!p || (vendaOffline() ? !semContagemFisica(p) && qtd > estoqueBalcao(p) : !podeVenderQuantidade(p, qtd))) {
      return toast('Confira o estoque disponível de ' + (p?.nome || 'um produto que foi removido') + '.', 'warn');
    }
  }
  const semModelo = linhaSemModelo();
  if (semModelo) return escolherModeloVenda(semModelo, ACT.finalizar);
  if (!await autorizarCarrinho()) return;
  pay = { lista: [], forma: 'dinheiro', txt: null, parc: 1, pix: {}, fiadoParcelas: 1, fiadoVencimento: addDays(dayKey(), 30) };
  openModal({ title: traduzirTexto("Pagamento"), size: 'md', html: `<div class="modal-b" id="pay-body"></div><div class="modal-f"><button class="btn" data-act="closeModal">${traduzirTextoHtml("Voltar")}</button><button class="btn primary lg" id="pay-ok" data-act="concluirVenda" disabled>${traduzirTextoHtml("Concluir venda")}</button></div>`, onOpen: renderPay });
};
function renderPay() {
  const t = cartTotals(); const pago = sum(pay.lista, p => p.valor);
  const rest = Math.max(0, t.total - pago); const troco = Math.max(0, pago - t.total);
  const cli = pdv.clienteId ? cliById(pdv.clienteId) : null;
  const notas = [500, 1000, 2000, 5000, 10000, 20000].filter(n => n > rest).slice(0, 4);
  $('#pay-body').innerHTML = `
  <div class="pay-total"><span>${traduzirTextoHtml("Total a pagar")}</span><b class="num">${brl(t.total)}</b></div>
  ${pisoAtivo() ? '<p class="hint" id="pay-piso" role="status">Consultando limite de desconto…</p>' : ''}
  ${vendaOffline() ? `<p class="alert warn">${traduzirTextoHtml('Sem conexão. Registre dinheiro ou cartão já aprovado na maquininha. A venda ficará pendente de envio.')}</p>` : ''}
  <div class="pay-forms">${Object.entries(FORMAS).map(([k, n]) => `<button class="pay-f ${pay.forma === k ? 'on' : ''}" data-act="payForma" data-f="${k}" ${vendaOffline() && !pagamentosOffline.has(k) ? 'disabled' : ''}>${traduzirTextoHtml(n)}</button>`).join('')}</div>
  ${rest > 0 ? `<div class="pay-add"><div class="field"><label>Valor em ${FORMAS[pay.forma]}</label><input id="pay-valor" class="money xl" inputmode="decimal" autocomplete="off" ${pay.forma === 'pix' || pay.forma === 'credito' ? 'data-in="payValor"' : ''} value="${esc(pay.txt ?? moneyIn(rest))}"></div>
    ${pay.forma === 'credito' ? `<div class="field parc"><label>Parcelas (máximo ${MAX_PARC}x)</label><select id="pay-parc" data-ch="payParc" style="height:50px">${parcOpcoes(parseMoney(pay.txt ?? moneyIn(rest)), Math.min(pay.parc, MAX_PARC))}</select></div>` : ''}
    <button class="btn primary" data-act="payAdd">${traduzirTextoHtml("Adicionar ↵")}</button></div>
    ${pay.forma === 'credito' ? `<p class="hint" id="parc-info">${parcInfo(parseMoney(pay.txt ?? moneyIn(rest)), Math.min(pay.parc, MAX_PARC))}</p>` : ''}
    ${pay.forma === 'pix' ? `<div id="pix-box">${payPixHTML(parseMoney(pay.txt ?? moneyIn(rest)))}</div>` : ''}
    ${pay.forma === 'dinheiro' ? `<div class="cash-quick"><span class="muted small" style="align-self:center">${traduzirTextoHtml("Cliente deu:")}</span>${notas.map(n => `<button class="btn sm" data-act="payCash" data-v="${n}">${brl(n)}</button>`).join('')}</div>` : ''}
    ${pay.forma === 'crediario' ? `<p class="hint">${cli ? `Cliente <b>${esc(cli.nome)}</b> · saldo ${brl(saldoFiado(cli.id))}
      ${cli.limiteCrediario == null ? '' : ' · limite ' + brl(cli.limiteCrediario)}` :
      `<span class="neg">${traduzirTextoHtml("Crediário precisa de um cliente.")}</span> <button class="btn sm" data-act="payCliente">${traduzirTextoHtml("Selecionar cliente")}</button>`}</p>
      <div class="form-grid">${fld(traduzirTexto("Parcelas no crediário"), 'fiadoParcelas', pay.fiadoParcelas, 'c6', 'type="number" min="1" max="24" step="1" data-in="fiadoPlano"')}
      ${fld(traduzirTexto("Primeiro vencimento"), 'fiadoVencimento', pay.fiadoVencimento, 'c6', 'type="date" data-in="fiadoPlano"')}</div>` : ''}` : ''}
  ${pay.lista.length ? `<div class="pay-list">${pay.lista.map((p, i) => `<div class="pay-item"><span>${traduzirTextoHtml(FORMAS[p.forma])}${pagTxt(p) ? ' · ' + pagTxt(p) : ''}</span><b class="num">${brl(p.valor)}</b><button class="icon-btn" data-act="payDel" data-i="${i}">×</button></div>`).join('')}</div>` : ''}
  <div class="pay-sum"><div><span>${traduzirTextoHtml("Pago")}</span><b>${brl(pago)}</b></div><div><span>${traduzirTextoHtml("Falta")}</span><b class="${rest ? 'neg' : ''}">${brl(rest)}</b></div><div><span>${traduzirTextoHtml("Troco")}</span><b class="${troco ? 'pos' : ''}">${brl(troco)}</b></div></div>`;
  const ok = $('#pay-ok'); ok.disabled = pago < t.total;
  const inp = $('#pay-valor');
  if (!emToqueMovel()) {
    if (inp) { inp.focus(); inp.select(); } else ok.focus();
  }
  payPixAtualizar();
  void atualizarPisoVenda();
}
const pisoAtivo = () => srv.on && controleAtivo() && state.config.precoMinimoBalcao === true;
function consultarPisoVenda(simularRestante) {
  const total = cartTotals().total;
  const pagamentos = pay.lista.map(p => ({ ...p }));
  const falta = total - sum(pagamentos, p => p.valor);
  if (simularRestante && falta > 0) {
    const parcelas = pay.forma === 'credito' ? pay.parc : 1;
    pagamentos.push({ forma: pay.forma, valor: falta, parcelas,
      cobrado: pay.forma === 'credito' ? comJuros(falta, parcelas) : undefined });
  }
  return operarLoja('preco-minimo', { checkoutId: pdv.checkoutId, total, pagamentos,
    itens: pdv.itens.map(i => ({ prodId: i.prodId, qtd: i.qtd, preco: i.preco, desc: i.desc, imei: i.imei, brinde: i.brinde === true })) });
}
let consultaPiso;
async function atualizarPisoVenda() {
  const alvo = $('#pay-piso');
  if (!alvo || !pisoAtivo()) return;
  const atual = consultaPiso = {};
  try {
    const r = await consultarPisoVenda(true);
    if (!alvo.isConnected || consultaPiso !== atual) return;
    alvo.textContent = r.precisaAutorizar ? 'Esta venda precisa de autorização para seguir.'
      : 'Desconto adicional disponível: ' + brl(r.descontoDisponivel) + '.';
    if (isAdmin() && verFinanceiro() && r.detalhes) {
      alvo.textContent += r.detalhes.incompleto ? ' Há itens sem custo confirmado.'
        : ` Mínimo ${brl(r.detalhes.totalMinimo)} · custo ${brl(r.detalhes.custoTotal)} · taxa da loja ${brl(r.detalhes.taxas)}.`;
    }
  } catch {
    if (alvo.isConnected && consultaPiso === atual) alvo.textContent = 'Limite indisponível. Confirme a conexão com o servidor.';
  }
}
ACT.payForma = el => { const inp = $('#pay-valor'); const cur = inp ? inp.value : null; const t = cartTotals(); const rest = t.total - sum(pay.lista, p => p.valor); pay.txt = cur && parseMoney(cur) !== rest ? cur : null; pay.forma = el.dataset.f; renderPay(); };
ACT.payAdd = () => {
  if (vendaOffline() && !pagamentosOffline.has(pay.forma)) return toast(traduzirTexto('Este pagamento precisa de conexão com o servidor.'), 'warn');
  const t = cartTotals(); const rest = t.total - sum(pay.lista, p => p.valor);
  if (rest <= 0) { const ok = $('#pay-ok'); if (ok && !ok.disabled) concluirVenda(); return; }
  let v = parseMoney(($('#pay-valor') || {}).value || '0');
  if (v <= 0) return toast(traduzirTexto("Informe o valor"), 'warn');
  if (pay.forma === 'crediario' && !pdv.clienteId) return toast(traduzirTexto("Selecione um cliente para vender no crediário"), 'warn');
  if (pay.forma !== 'dinheiro' && v > rest) v = rest;
  if (pay.forma === 'crediario') {
    const cliente = cliById(pdv.clienteId);
    const totalFiado = v + sum(pay.lista.filter(p => p.forma === 'crediario'), p => p.valor);
    if (cliente?.limiteCrediario != null && saldoFiado(cliente.id) + totalFiado > cliente.limiteCrediario) {
      return toast(traduzirTexto("O valor ultrapassa o limite de crediário do cliente."), 'warn');
    }
    try { crediarioLoja.parcelas(totalFiado, pay.fiadoParcelas, pay.fiadoVencimento); }
    catch (e) { return toast(e.message, 'warn'); }
  }
  const parc = pay.forma === 'credito' ? Math.min(MAX_PARC, Math.max(1, +(($('#pay-parc') || {}).value || 1))) : 1;
  if (pay.forma === 'credito' && parc > 1 && !taxaParc(parc)) return toast(`Cadastre a taxa de ${parc}x em Configurações > Cartão de crédito`, 'warn');
  const it = { forma: pay.forma, valor: v, parcelas: parc };
  if (pay.forma === 'pix' && pay.pix.config?.integrado && pay.pix.modo !== 'manual') {
    const c = pay.pix.cobranca;
    if (!c || c.status !== 'approved' || c.vendaId) return toast(traduzirTexto("Aguarde a confirmação do Mercado Pago ou use o Pix manual."), 'warn');
    if (c.valor !== v || v > rest || pay.lista.some(p => p.pixIntegrado === c.id)) return toast(traduzirTexto("Cobrança Pix já usada ou valor diferente do saldo."), 'warn');
    it.pixIntegrado = c.id;
    it.provedor = 'Mercado Pago';
    it.provedorId = c.provedorId;
    pay.pix = { config: pay.pix.config };
  }
  if (pay.forma === 'credito') { const c = comJuros(v, parc); if (c > v) it.cobrado = c; }
  pay.lista.push(it);
  pay.txt = null; pay.parc = 1; renderPay();
};
IN.fiadoPlano = el => { pay[el.name] = el.name === 'fiadoParcelas' ? Number(el.value) : el.value; };
ACT.payCash = el => { pay.lista.push({ forma: 'dinheiro', valor: +el.dataset.v, parcelas: 1 }); pay.txt = null; renderPay(); };
ACT.payDel = el => { pay.lista.splice(+el.dataset.i, 1); renderPay(); };
ACT.payCliente = () => clienteSelectModal(id => { pdv.clienteId = id; renderCart(); renderPay(); });
CH.noop = () => { };
ACT.concluirVenda = () => concluirVenda();
async function concluirVenda() {
  if (linhaSemModelo()) return toast(traduzirTexto('Escolha o modelo antes de concluir a venda.'), 'warn');
  const t = cartTotals(); const pago = sum(pay.lista, p => p.valor);
  if (pago < t.total) return;
  if (sincronizacaoBloqueada()) return toast(traduzirTexto('Confira a pendência em Sincronização antes de registrar outra venda.'), 'warn');
  const cx = caixaAberto(); if (!cx) return toast(traduzirTexto("Caixa fechado"), 'bad');
  const offline = vendaOffline();
  if (offline && (!srv.cacheOk || pdv.osId || pdv.orcId || pdv.trocaId || pay.lista.some(p => !pagamentosOffline.has(p.forma)))) {
    return toast(traduzirTexto('Confira os dados da venda e a conexão antes de concluir.'), 'warn');
  }
  const erro = erroCarrinhoIdentificado(); if (erro) return toast(erro, 'warn');
  if (pisoAtivo()) {
    if (pay.verificandoPiso) return;
    if (offline) return toast('Conecte ao servidor para conferir o preço mínimo antes de concluir.', 'warn');
    const pagamento = pay, carrinho = pdv;
    pagamento.verificandoPiso = true;
    try {
      const piso = await consultarPisoVenda(false);
      if (piso.acao && !await prepararAutorizacao(piso.acao)) return;
      if (pagamento !== pay || carrinho !== pdv || !$('#pay-ok')) return;
    } catch (e) { return toast(e.message, 'warn'); }
    finally { pagamento.verificandoPiso = false; }
  }
  const cred = sum(pay.lista.filter(p => p.forma === 'crediario'), p => p.valor);
  let cronograma = null;
  if (cred) {
    const c = cliById(pdv.clienteId);
    if (!c) return toast(traduzirTexto("Selecione o cliente do crediário."), 'warn');
    if (c.limiteCrediario != null && saldoFiado(c.id) + cred > c.limiteCrediario) return toast(traduzirTexto("Limite de crediário excedido."), 'warn');
    try { cronograma = crediarioLoja.parcelas(cred, pay.fiadoParcelas, pay.fiadoVencimento); }
    catch (e) { return toast(e.message, 'warn'); }
  }
  const ok = $('#pay-ok'); if (ok) ok.disabled = true;
  const os = pdv.osId ? state.os.find(o => o.id === pdv.osId) : null;
  const id = nextId('vendas');
  const saldoPorProduto = new Map();
  const v = {
    id, num: id, data: nowISO(),
    itens: pdv.itens.map(i => {
      const p = i.prodId ? prodById(i.prodId) : null;
      const garantiaDias = os ? os.garantiaDias : p ? (p.garantiaDias != null ? p.garantiaDias : state.config.garantiaVenda) : 0;
      const provisao = p && (saldoPorProduto.get(p.id) || { ...p });
      const custoTotal = provisao ? custoEstoque.custoSaida(provisao, i.qtd) : custoLinha(i);
      if (provisao) { custoEstoque.movimentar(provisao, -i.qtd); saldoPorProduto.set(p.id, provisao); }
      return { prodId: i.prodId, nome: i.nome, qtd: i.qtd, preco: i.preco,
        custo: provisao ? (custoTotal === null ? 0 : Math.round(custoTotal / i.qtd)) : i.custo || 0,
        custoInformado: provisao ? custoTotal !== null : i.custoInformado === true,
        custoTotal, desc: i.desc || 0, imei: i.imei || '', garantiaDias,
        ...(i.modeloVendido && { modeloVendido: i.modeloVendido }), ...(i.brinde && { brinde: true }) };
    }),
    subtotal: t.subtotal, descItens: t.descItens, desconto: t.desconto, total: t.total,
    pagamentos: pay.lista.map(p => ({ ...p })), troco: pago - t.total,
    clienteId: pdv.clienteId, userId: user.id, caixaId: cx.id, status: 'ok', osId: pdv.osId, orcId: pdv.orcId, trocaId: pdv.trocaId,
    checkoutId: pdv.checkoutId,
    ...(offline ? { registradaOffline: true } : {}),
    garantiaDias: os ? os.garantiaDias : state.config.garantiaVenda,
    ...(os && Number.isSafeInteger(os.custoTrabalho) ? { custoTrabalhoOS: os.custoTrabalho } : {}),
  };
  v.itens.forEach(i => { if (i.prodId) { const p = prodById(i.prodId); if (p) addMov(p, 'venda', -i.qtd, i.imei ? 'IMEI ' + i.imei : '', 'Venda nº ' + pad(v.num, 6)); } });
  if (cred) state.fiado.push({ id: nextId('fiado'), clienteId: v.clienteId, data: v.data, tipo: 'debito', valor: cred,
    parcelas: cronograma, vendaId: v.id, obs: 'Venda nº ' + pad(v.num, 6), userId: user.id });
  if (os) { os.status = 'Entregue'; os.entregueEm = v.data; os.vendaId = v.id; os.historico.push({ data: v.data, status: 'Entregue', userId: user.id, obs: 'Pago na venda nº ' + pad(v.num, 6) }); }
  if (pdv.orcId) { const oc = state.orcamentos.find(x => x.id === pdv.orcId); if (oc) { oc.status = 'Convertido'; oc.vendaId = v.id; } }
  state.vendas.push(v);
  const gravacao = save({ evento: offline ? 'Venda offline nº ' + pad(v.num, 6) : 'Venda nº ' + pad(v.num, 6) });
  pdv = newCart(); closeModal(); renderCart();
  const g = $('#pdv-grid'); if (g) g.innerHTML = pdvGrid();
  const gravada = offline ? await gravacao : true;
  vendaOkModal(v, gravada);
  if (!offline && state.config.imprimirAuto) printHTML(cupomHTML(v));
}
function vendaOkModal(v, gravada = true) {
  const c = v.clienteId ? cliById(v.clienteId) : null;
  if (v.registradaOffline) {
    const titulo = gravada ? 'Venda guardada no dispositivo' : 'Armazenamento não confirmado';
    const nota = gravada ? 'A venda está pendente. O envio acontece quando a conexão com o servidor voltar.'
      : 'Mantenha esta aba aberta até a conexão voltar para enviar a venda que está nesta tela.';
    openModal({ title: traduzirTextoHtml(titulo), size: 'sm', html: `<div class="modal-b"><p>${traduzirTextoHtml(nota)}</p><div class="total-big num">${brl(v.total)}</div>
      ${v.troco ? `<div class="troco">${traduzirTextoHtml('Troco:')} <b>${brl(v.troco)}</b></div>` : ''}</div>
      <div class="modal-f"><button class="btn primary" data-act="novaVenda">${traduzirTextoHtml('Nova venda')}</button></div>` });
    return;
  }
  openModal({ title: '', size: 'sm', html: `<div class="modal-b center"><div class="ok-ico">✓</div><h2>Venda nº ${pad(v.num, 6)} concluída</h2><div class="total-big num">${brl(v.total)}</div>${v.troco ? `<div class="troco">${traduzirTextoHtml("Troco:")} <b>${brl(v.troco)}</b></div>` : ''}</div>
  <div class="modal-f col"><button class="btn primary lg" data-act="novaVenda" autofocus>${traduzirTextoHtml("Nova venda")}</button><div class="row-flex"><button class="btn" data-act="printVenda" data-id="${v.id}">${traduzirTextoHtml("Imprimir comprovante")}</button>${garBtn(v)}${c && c.telefone ? `<button class="btn" data-act="whatsVenda" data-id="${v.id}">${traduzirTextoHtml("Enviar no WhatsApp")}</button>` : ''}</div></div>` });
}
ACT.novaVenda = () => {
  closeModal();
  if (emToqueMovel()) $('#content').scrollTop = 0;
  else $('#pdv-busca')?.focus();
};
function cupomHTML(v) {
  const c = v.clienteId ? cliById(v.clienteId) : null; const u = userById(v.userId);
  return `${lojaHeaderCupom()}<div class="c b">${traduzirTextoHtml("COMPROVANTE DE VENDA")}</div><div class="c">Nº ${pad(v.num, 6)} · ${fmtDT(v.data)}</div>
  ${v.status === 'cancelada' ? ("<div class=\"c b\">" + traduzirTextoHtml("*** VENDA CANCELADA ***") + "</div>") : ''}<div class="hr"></div>
  ${v.itens.map(i => `<div>${esc(nomeItemVenda(i))}</div><div class="row"><span>${i.brinde ? i.qtd + ' un. grátis' : `${i.qtd} x ${brl(i.preco)}${i.desc ? ` (-${brl(i.desc)})` : ''}`}</span><span>${brl(lineTotal(i))}</span></div>${i.imei ? `<div class="sm">IMEI/Série: ${esc(i.imei)}</div>` : ''}${itemGar(v, i) > 0 ? `<div class="sm">Garantia ${itemGar(v, i)} dias, até ${fmtKey(addDays(dayKey(v.data), itemGar(v, i)))}</div>` : ''}`).join('')}
  <div class="hr"></div><div class="row"><span>Subtotal</span><span>${brl(v.subtotal)}</span></div>
  ${v.descItens + v.desconto ? `<div class="row"><span>${traduzirTextoHtml("Descontos")}</span><span>-${brl(v.descItens + v.desconto)}</span></div>` : ''}
  <div class="row big"><span>TOTAL</span><span>${brl(v.total)}</span></div>
  ${v.pagamentos.map(p => `<div class="row"><span>${FORMAS[p.forma]}${p.parcelas > 1 ? ` ${p.parcelas}x` : ''}</span><span>${brl(p.valor)}</span></div>${p.cobrado > p.valor ? `<div class="sm">No cartão: ${pagTxt(p)}</div>` : ''}`).join('')}
  ${v.troco ? `<div class="row"><span>${traduzirTextoHtml("Troco")}</span><span>${brl(v.troco)}</span></div>` : ''}
  <div class="hr"></div>${c ? `<div>Cliente: ${esc(c.nome)}</div>${c.cpf ? `<div>CPF: ${esc(c.cpf)}</div>` : ''}` : ''}<div>Atendente: ${esc(u ? u.nome : '-')}</div>
  <div class="hr"></div><div class="c">${esc(state.config.cupomMsg)}</div><div class="c sm">${traduzirTextoHtml("NÃO É DOCUMENTO FISCAL")}</div>`;
}
function vendaMsg(v) {
  const c = cliById(v.clienteId);
  return `Olá, ${c ? c.nome.split(' ')[0] : ''}! Obrigado pela compra na ${state.config.loja.nome}.\n\nComprovante nº ${pad(v.num, 6)} (${fmtDT(v.data)})\n${v.itens.map(i => `• ${i.qtd}x ${nomeItemVenda(i)}: ${brl(lineTotal(i))}`).join('\n')}\n\nTotal: ${brl(v.total)}\nPagamento: ${v.pagamentos.map(p => FORMAS[p.forma] + (pagTxt(p) ? ' ' + pagTxt(p) : '')).join(' + ')}${v.garantiaDias ? `\nGarantia: ${v.garantiaDias} dias` : ''}\n\n${state.config.cupomMsg}`;
}
ACT.printVenda = el => printHTML(cupomHTML(state.vendas.find(v => v.id === +el.dataset.id)));
ACT.whatsVenda = el => { const v = state.vendas.find(x => x.id === +el.dataset.id); const c = cliById(v.clienteId); if (c) whats(c.telefone, vendaMsg(v)); };

// ===================== CAIXA =====================
function caixaResumo(c) {
  const vendas = state.vendas.filter(v => v.caixaId === c.id && v.status === 'ok');
  const f = { dinheiro: 0, pix: 0, debito: 0, credito: 0, crediario: 0 };
  const antecipado = { debito: 0, credito: 0 };
  vendas.forEach(v => { v.pagamentos.forEach(p => {
    f[p.forma] += p.valor;
    if (p.forma === 'credito') antecipado.credito += Math.max(0, (p.cobrado || p.valor) - p.valor);
  }); f.dinheiro -= v.troco || 0; });
  let sup = 0, sang = 0, est = 0; const rec = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
  c.movs.forEach(m => { if (m.tipo === 'suprimento') sup += m.valor; else if (m.tipo === 'sangria') sang += m.valor; else if (m.tipo === 'estorno') est += m.valor; else if (m.tipo === 'recebimento') rec[m.forma] += m.valor; });
  const devolucoes = state.devolucoes.filter(d => d.caixaId === c.id);
  const devolvido = Object.fromEntries(Object.keys(f).map(forma => [
    forma, sum(devolucoes, d => sum(d.pagamentos.filter(p => p.forma === forma), p => p.valor)),
  ]));
  const esperado = { dinheiro: c.fundo + f.dinheiro + rec.dinheiro + sup - sang - est - devolvido.dinheiro,
    pix: f.pix + rec.pix - devolvido.pix, debito: f.debito + rec.debito - devolvido.debito,
    credito: f.credito + rec.credito + antecipado.credito - devolvido.credito };
  return { vendas, nVendas: vendas.length, totalVendas: sum(vendas, v => v.total) - sum(devolucoes, d => d.total), vendasForma: f, rec, recTotal: sum(Object.values(rec)), sup, sang, est, esperado };
}
const MOVCX = { suprimento: ['Suprimento', 'blue'], sangria: ['Sangria', 'orange'], estorno: ['Estorno', 'red'], recebimento: ['Receb. crediário', 'green'] };
function caixaMovsTable(c) {
  const rows = [{ data: c.abertura, html: `<td>${fmtH(c.abertura)}</td><td>${badge('Abertura', 'gray')}</td><td>${traduzirTextoHtml("Fundo de troco")}</td><td>${traduzirTextoHtml("Dinheiro")}</td><td class="right num">${brl(c.fundo)}</td>` }];
  state.vendas.filter(v => v.caixaId === c.id).forEach(v => rows.push({ data: v.data, act: `data-act="vendaDet" data-id="${v.id}"`, html: `<td>${fmtH(v.data)}</td><td>${v.status === 'ok' ? badge('Venda', 'gray') : badge('Cancelada', 'red')}</td><td>Nº ${pad(v.num, 6)}${v.clienteId ? ' · ' + esc((cliById(v.clienteId) || {}).nome || '') : ''}</td><td>${v.pagamentos.map(p => FORMAS[p.forma]).join(' + ')}</td><td class="right num">${brl(v.total)}</td>` }));
  c.movs.forEach(m => rows.push({ data: m.data, html: `<td>${fmtH(m.data)}</td><td>${badge(...MOVCX[m.tipo])}</td><td>${esc(m.obs || '')}</td><td>${FORMAS[m.forma || 'dinheiro']}</td><td class="right num ${m.tipo === 'sangria' || m.tipo === 'estorno' ? 'neg' : ''}">${m.tipo === 'sangria' || m.tipo === 'estorno' ? '−' : ''}${brl(m.valor)}</td>` }));
  state.devolucoes.filter(d => d.caixaId === c.id).forEach(d => rows.push({ data: d.data,
    act: `data-act="vendaDet" data-id="${d.vendaId}"`,
    html: `<td>${fmtH(d.data)}</td><td>${badge('Devolução', 'red')}</td><td>Venda nº ${pad(d.vendaNum, 6)}</td><td>${d.pagamentos.map(p => FORMAS[p.forma]).join(' + ')}</td><td class="right num neg">−${brl(d.total)}</td>` }));
  rows.sort((a, b) => b.data.localeCompare(a.data));
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Hora")}</th><th>${traduzirTextoHtml("Tipo")}</th><th>${traduzirTextoHtml("Descrição")}</th><th>${traduzirTextoHtml("Forma")}</th><th class="right">${traduzirTextoHtml("Valor")}</th></tr></thead><tbody>${rows.map(r => `<tr ${r.act ? 'class="click" ' + r.act : ''}>${r.html}</tr>`).join('')}</tbody></table></div>`;
}
VIEWS.caixa = {
  title: 'Caixa', render() {
    const c = caixaAberto();
    const hist = state.caixas.filter(x => x.status === 'fechado').slice(-20).reverse();
    let top;
    if (!c) top = `<div class="card empty big">${icon('wallet').replace('class="i"', 'class="i" style="width:48px;height:48px;color:#c7c7cc"')}<h2>${traduzirTextoHtml("Caixa fechado")}</h2><p>${traduzirTextoHtml("Informe quanto tem de troco na gaveta para abrir o caixa.")}</p><button class="btn primary lg" data-act="abrirCaixaModal">${traduzirTextoHtml("Abrir caixa")}</button></div>`;
    else {
      const r = caixaResumo(c);
      top = `<div class="toolbar"><div><b>Caixa nº ${c.id}</b> <span class="muted">· aberto em ${fmtDT(c.abertura)} por ${esc((userById(c.userId) || {}).nome || '-')}</span></div><div class="sp"></div>
        <button class="btn" data-act="caixaMov" data-tipo="suprimento">${traduzirTextoHtml("+ Suprimento")}</button><button class="btn" data-act="caixaMov" data-tipo="sangria">${traduzirTextoHtml("− Sangria")}</button>
        ${isAdmin() ? `<button class="btn" data-act="conciliarCaixa" data-id="${c.id}">${traduzirTextoHtml("Conciliar Pix e cartões")}</button>` : ''}<button class="btn" data-act="printCaixa" data-id="${c.id}">${traduzirTextoHtml("Imprimir parcial")}</button><button class="btn dark" data-act="fecharCaixaModal">${traduzirTextoHtml("Fechar caixa")}</button></div>
      <div class="grid g4">${kpi(traduzirTexto("Dinheiro na gaveta"), brl(r.esperado.dinheiro), 'Fundo de troco ' + brl(c.fundo), 'dark')}${kpi('Pix', brl(r.esperado.pix))}${kpi(traduzirTexto("Cartão de débito"), brl(r.esperado.debito))}${kpi(traduzirTexto("Cartão de crédito"), brl(r.esperado.credito))}</div>
      <div class="grid g4 mt">${kpi(traduzirTexto("Vendas neste caixa"), r.nVendas, 'Total ' + brl(r.totalVendas))}${kpi(traduzirTexto("Vendido no crediário"), brl(r.vendasForma.crediario), 'Não entra na gaveta')}${kpi(traduzirTexto("Recebido de crediário"), brl(r.recTotal))}${kpi(traduzirTexto("Sangrias / suprimentos"), brl(r.sang + r.est), 'Suprimentos ' + brl(r.sup))}</div>
      <div class="card mt"><div class="card-h"><h3>${traduzirTextoHtml("Movimentações deste caixa")}</h3></div>${caixaMovsTable(c)}</div>`;
    }
    return top + `<div class="card mt"><div class="card-h"><h3>${traduzirTextoHtml("Caixas anteriores")}</h3></div>${hist.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Nº")}</th><th>${traduzirTextoHtml("Abertura")}</th><th>${traduzirTextoHtml("Fechamento")}</th><th>${traduzirTextoHtml("Operador")}</th><th class="right">${traduzirTextoHtml("Vendas")}</th><th class="right">${traduzirTextoHtml("Dinheiro esperado")}</th><th class="right">${traduzirTextoHtml("Contado")}</th><th class="right">${traduzirTextoHtml("Diferença")}</th><th></th></tr></thead><tbody>
      ${hist.map(x => { const d = (x.contado ? x.contado.dinheiro : 0) - (x.esperado ? x.esperado.dinheiro : 0); return `<tr><td>${x.id}</td><td>${fmtDT(x.abertura)}</td><td>${fmtDT(x.fechamento)}</td><td>${esc((userById(x.userId) || {}).nome || '-')}</td><td class="right num">${brl(caixaResumo(x).totalVendas)}</td><td class="right num">${brl(x.esperado ? x.esperado.dinheiro : 0)}</td><td class="right num">${brl(x.contado ? x.contado.dinheiro : 0)}</td><td class="right num ${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${brl(d)}</td><td class="right">${isAdmin() ? `<button class="btn sm" data-act="conciliarCaixa" data-id="${x.id}">${traduzirTextoHtml("Conciliar")}</button>` : ''}<button class="btn sm" data-act="printCaixa" data-id="${x.id}">${traduzirTextoHtml("Imprimir")}</button></td></tr>`; }).join('')}
    </tbody></table></div>` : ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum caixa fechado ainda.") + "</div>")}</div>`;
  }
};
ACT.abrirCaixaModal = () => {
  if (caixaAberto()) return toast(traduzirTexto("O caixa já está aberto"));
  const ult = state.caixas.filter(x => x.status === 'fechado').slice(-1)[0];
  openModal({ title: traduzirTexto("Abrir caixa"), size: 'sm', html: `<form data-form="abrirCaixa"><div class="modal-b"><p class="muted">${traduzirTextoHtml("Conte o dinheiro que está na gaveta para troco.")}</p><div class="form-grid">${moneyFld(traduzirTexto("Fundo de troco (R$)"), 'fundo', 0, 'c12', 'autofocus')}</div>${ult ? `<p class="hint">Último caixa fechado em ${fmtDT(ult.fechamento)} com ${brl(ult.contado ? ult.contado.dinheiro : 0)} em dinheiro.</p>` : ''}</div>${foot(traduzirTexto("Abrir caixa"))}</form>` });
};
FORMS.abrirCaixa = f => {
  if (caixaAberto()) return closeModal();
  state.caixas.push({ id: nextId('caixas'), abertura: nowISO(), userId: user.id, fundo: parseMoney(f.fundo.value), movs: [], status: 'aberto' });
  save(); closeModal(); toast(traduzirTexto("Caixa aberto. Boas vendas!"), 'ok'); if (view === 'dashboard') view = 'pdv'; render();
};
ACT.caixaMov = el => {
  const tipo = el.dataset.tipo;
  openModal({ title: tipo === 'sangria' ? 'Sangria (retirar dinheiro)' : 'Suprimento (colocar dinheiro)', size: 'sm', html: `<form data-form="caixaMov" data-tipo="${tipo}"><div class="modal-b"><div class="form-grid">${moneyFld(traduzirTexto("Valor *"), 'valor', 0, 'c12', 'autofocus')}${fld(traduzirTexto("Motivo"), 'obs', '', 'c12', `placeholder="${tipo === 'sangria' ? 'Ex.: depósito no banco, pagamento de fornecedor' : 'Ex.: reforço de troco'}"`)}</div></div>${foot(traduzirTexto("Confirmar"))}</form>` });
};
FORMS.caixaMov = f => {
  const c = caixaAberto(); const tipo = f.dataset.tipo; const v = parseMoney(f.valor.value);
  if (v <= 0) return toast(traduzirTexto("Informe o valor"), 'warn');
  if (tipo === 'sangria' && v > caixaResumo(c).esperado.dinheiro) return toast(traduzirTexto("Valor maior que o dinheiro na gaveta"), 'bad');
  c.movs.push({ tipo, valor: v, forma: 'dinheiro', obs: f.obs.value.trim() || (tipo === 'sangria' ? 'Sangria' : 'Suprimento'), data: nowISO(), userId: user.id });
  save(); closeModal(); toast(tipo === 'sangria' ? 'Sangria registrada' : 'Suprimento registrado', 'ok'); render();
};
const MEIOS_CONCILIACAO = ['pix', 'debito', 'credito'];
function conciliacaoCampos(c, esperado) {
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Forma")}</th><th>${traduzirTextoHtml("Esperado")}</th><th>${traduzirTextoHtml("Recebido líquido")}</th><th>${traduzirTextoHtml("Taxas")}</th><th>${traduzirTextoHtml("Pendente")}</th><th>${traduzirTextoHtml("Situação")}</th></tr></thead><tbody>
  ${MEIOS_CONCILIACAO.map(forma => {
    const registro = c.conciliacao?.[forma];
    return `<tr data-conciliacao="${forma}" data-esperado="${esperado[forma]}"><td>${FORMAS[forma]}</td><td>${brl(esperado[forma])}</td>
    ${[['recebido', 'Recebido líquido'], ['taxas', 'Taxas'], ['pendente', 'Pendente']].map(([campo, label]) =>
      `<td><input aria-label="${label} ${FORMAS[forma]}" name="${forma}_${campo}" inputmode="decimal" data-in="conciliacao" value="${registro ? moneyIn(registro[campo]) : ''}" placeholder="—"></td>`).join('')}
    <td data-conciliacao-estado>${traduzirTextoHtml("Não conferido")}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function lerConciliacaoLinha(row) {
  const campos = $$('input', row).map(el => el.value.trim());
  if (campos.every(v => !v)) return null;
  if (campos.some(v => v && !/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$|^-?\d+\.\d{1,2}$/.test(v))) return false;
  const [recebido, taxas, pendente] = campos.map(parseMoney);
  if (![recebido, taxas, pendente].every(Number.isSafeInteger) || taxas < 0 || pendente < 0) return false;
  const esperado = +row.dataset.esperado;
  return { recebido, taxas, pendente, esperado, diferenca: recebido + taxas + pendente - esperado };
}
function conciliacaoTexto(r) {
  if (r === false) return 'Valor inválido';
  if (!r) return 'Não conferido';
  if (r.diferenca) return 'Diferença ' + brl(r.diferenca) + (r.pendente ? ' · Pendente' : '');
  return r.pendente ? 'Recebimento pendente' : 'Conferido';
}
function parcelaConciliacaoHTML(parcela = {}) {
  return `<div class="row-flex mb" data-parcela-cartao>
    <input type="date" aria-label="${traduzirTextoHtml("Data de repasse")}" data-data-cartao value="${esc(parcela.data || '')}">
    <input inputmode="decimal" aria-label="${traduzirTextoHtml("Valor de repasse")}" data-valor-cartao placeholder="0,00" value="${esc(parcela.valor ? moneyIn(parcela.valor) : '')}">
    <button type="button" class="btn sm" data-act="removerRepasseCartao">${traduzirTextoHtml("Remover")}</button>
  </div>`;
}
ACT.adicionarRepasseCartao = el => {
  const lista = $('[data-parcelas-cartao]', el.closest('details'));
  if (lista.childElementCount >= 36) return toast(traduzirTexto("O limite é de 36 repasses por meio de pagamento."), 'warn');
  lista.insertAdjacentHTML('beforeend', parcelaConciliacaoHTML());
  $('[data-data-cartao]', lista.lastElementChild).focus();
};
ACT.removerRepasseCartao = el => el.closest('[data-parcela-cartao]').remove();
function agendasCartaoHTML(c) {
  return ['debito', 'credito'].map(forma => {
    const agenda = c.conciliacao?.[forma]?.agenda || [];
    return `<details class="sect" data-agenda-cartao="${forma}" ${agenda.length ? 'open' : ''}>
      <summary>Datas de repasse · ${FORMAS[forma]}</summary>
      <div class="mt" data-parcelas-cartao>${agenda.map(parcelaConciliacaoHTML).join('')}</div>
      <button type="button" class="btn sm" data-act="adicionarRepasseCartao">${traduzirTextoHtml("+ Repasse")}</button>
    </details>`;
  }).join('');
}
IN.conciliacao = el => {
  const row = el.closest('[data-conciliacao]');
  $('[data-conciliacao-estado]', row).textContent = conciliacaoTexto(lerConciliacaoLinha(row));
};
function lerConciliacao(f) {
  const linhas = $$('[data-conciliacao]', f).map(row => [row.dataset.conciliacao, lerConciliacaoLinha(row)]);
  if (linhas.some(([, r]) => r === false)) return null;
  for (const [forma, registro] of linhas) {
    if (forma === 'pix') continue;
    const agenda = $$('[data-agenda-cartao="' + forma + '"] [data-parcela-cartao]', f).map(linha => ({
      data: $('[data-data-cartao]', linha).value, valor: $('[data-valor-cartao]', linha).value.trim(),
    })).filter(p => p.data || p.valor).map(p => {
      const valor = /^\d+(?:[,.]\d{1,2})?$|^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(p.valor) ? parseMoney(p.valor) : null;
      return { data: p.data, valor };
    });
    if (!agenda.length) continue;
    try { resultadoLoja.validarAgendaCartao(registro?.pendente, agenda); }
    catch (e) { toast(e.message, 'warn'); return null; }
    registro.agenda = agenda;
  }
  return Object.fromEntries(linhas);
}
function conciliacaoAbrir(c, fechar) {
  const esperado = c.status === 'fechado' ? c.esperado || caixaResumo(c).esperado : caixaResumo(c).esperado;
  openModal({ title: fechar ? 'Fechar caixa' : 'Conciliação de Pix e cartões', size: 'lg',
    html: `<form data-form="${fechar ? 'fecharCaixa' : 'conciliacaoCaixa'}" data-id="${c.id}"><div class="modal-b">
      <p class="muted">${traduzirTextoHtml("Use o extrato e o relatório da maquininha. Deixe a linha em branco se ainda não conferiu. Registre o valor líquido recebido, taxas descontadas e a parcela prevista que ainda falta receber.")}</p>
      ${fechar ? `<div class="form-grid">${moneyFld(traduzirTexto("Dinheiro contado *"), 'dinheiro', 0, 'c6', 'required autofocus')}<p class="muted c6">Esperado na gaveta ${brl(esperado.dinheiro)}</p></div>` : ''}
      ${conciliacaoCampos(c, esperado)}
      <p class="muted small mt">${traduzirTextoHtml("Use as datas e os valores de repasse do extrato da maquininha. O saldo sem data aparece separado na projeção.")}</p>
      ${agendasCartaoHTML(c)}
      ${fechar ? `<div class="form-grid mt">${fld(traduzirTexto("Observações do fechamento"), 'obs', '', 'c12')}</div>` : ''}
    </div>${foot(fechar ? 'Fechar caixa' : 'Salvar conciliação')}</form>`,
    onOpen: bg => $$('[data-conciliacao]', bg).forEach(row => IN.conciliacao($('input', row))),
  });
}
ACT.fecharCaixaModal = () => { const c = caixaAberto(); if (c) conciliacaoAbrir(c, true); };
ACT.conciliarCaixa = el => {
  const caixa = state.caixas.find(c => c.id === +el.dataset.id);
  if (caixa && isAdmin()) conciliacaoAbrir(caixa, false);
};
FORMS.conciliacaoCaixa = f => {
  const c = state.caixas.find(c => c.id === +f.dataset.id);
  const conciliacao = lerConciliacao(f);
  if (!c || !isAdmin()) return;
  if (!conciliacao) return toast(traduzirTexto("Confira os valores da conciliação."), 'warn');
  Object.assign(c, { conciliacao, conciliadoEm: nowISO(), conciliadoPor: user.id });
  save(); closeModal(); render(); toast(traduzirTexto("Conciliação registrada."), 'ok');
};
FORMS.fecharCaixa = f => {
  const c = caixaAberto(); const d = formData(f);
  if (!c || c.id !== +f.dataset.id) return toast(traduzirTexto("Este caixa não está mais aberto."), 'warn');
  const r = caixaResumo(c);
  if (!/^\d+(?:[,.]\d{1,2})?$/.test(d.dinheiro.trim())) return toast(traduzirTexto("Informe o dinheiro contado na gaveta"), 'warn');
  const conciliacao = lerConciliacao(f);
  if (!conciliacao) return toast(traduzirTexto("Confira os valores da conciliação."), 'warn');
  if (MEIOS_CONCILIACAO.some(k => conciliacao[k] && conciliacao[k].esperado !== r.esperado[k])) {
    return toast(traduzirTexto("Os totais do caixa mudaram. Reabra o fechamento para conferir."), 'warn');
  }
  const contado = { dinheiro: parseMoney(d.dinheiro), ...Object.fromEntries(MEIOS_CONCILIACAO.map(k => [k, conciliacao[k]?.recebido ?? null])) };
  Object.assign(c, { contado, esperado: r.esperado, conciliacao, conciliadoEm: nowISO(), conciliadoPor: user.id,
    fechamento: nowISO(), fechadoPor: user.id, obsFech: d.obs, status: 'fechado' });
  save(); closeModal(); render();
  openModal({ title: traduzirTexto("Caixa fechado"), size: 'sm', html: `<div class="modal-b center"><div class="ok-ico">✓</div><h2>Caixa nº ${c.id} fechado</h2><p class="muted">Vendas: ${brl(r.totalVendas)} · Dinheiro conferido: ${brl(contado.dinheiro)}</p></div><div class="modal-f col"><button class="btn primary" data-act="printCaixa" data-id="${c.id}">${traduzirTextoHtml("Imprimir relatório de fechamento")}</button><button class="btn" data-act="closeModal">OK</button></div>` });
};
function caixaRelHTML(c) {
  const r = caixaResumo(c); const fs = ['dinheiro', 'pix', 'debito', 'credito'];
  const prods = {}; r.vendas.forEach(v => v.itens.forEach(i => { prods[i.nome] = (prods[i.nome] || 0) + i.qtd; }));
  return `${lojaHeaderCupom()}<div class="c b">${c.status === 'aberto' ? 'RELATÓRIO PARCIAL DE CAIXA' : 'FECHAMENTO DE CAIXA'} Nº ${c.id}</div>
  <div>Abertura: ${fmtDT(c.abertura)}</div>${c.fechamento ? `<div>Fechamento: ${fmtDT(c.fechamento)}</div>` : `<div>Emitido: ${fmtDT(nowISO())}</div>`}<div>Operador: ${esc((userById(c.userId) || {}).nome || '-')}</div><div class="hr"></div>
  <div class="row"><span>Vendas (${r.nVendas})</span><span>${brl(r.totalVendas)}</span></div>
  ${Object.keys(FORMAS).map(k => `<div class="row"><span>&nbsp; ${FORMAS[k]}</span><span>${brl(k === 'dinheiro' ? r.vendasForma.dinheiro : r.vendasForma[k])}</span></div>`).join('')}
  <div class="row"><span>${traduzirTextoHtml("Receb. crediário")}</span><span>${brl(r.recTotal)}</span></div><div class="row"><span>${traduzirTextoHtml("Fundo de troco")}</span><span>${brl(c.fundo)}</span></div>
  <div class="row"><span>${traduzirTextoHtml("Suprimentos")}</span><span>${brl(r.sup)}</span></div><div class="row"><span>${traduzirTextoHtml("Sangrias/estornos")}</span><span>-${brl(r.sang + r.est)}</span></div><div class="hr"></div>
  <div class="b">${traduzirTextoHtml("CONFERÊNCIA")}</div>${fs.map(k => {
    const conf = c.conciliacao?.[k]; const esp = c.esperado?.[k] ?? r.esperado[k];
    const detalhes = conf ? `${conciliacaoTexto(conf)} · líquido ${brl(conf.recebido)} · taxas ${brl(conf.taxas)} · pendente ${brl(conf.pendente)}` :
      k === 'dinheiro' && c.contado ? 'Contado ' + brl(c.contado.dinheiro) : 'Não conferido';
    return `<div class="row"><span>${FORMAS[k]}</span><span>esp. ${brl(esp)}</span></div><div>${detalhes}</div>`;
  }).join('')}
  ${c.contado ? `<div class="row b"><span>${traduzirTextoHtml("Diferença dinheiro")}</span><span>${brl(c.contado.dinheiro - r.esperado.dinheiro)}</span></div>` : ''}
  ${c.obsFech ? `<div>Obs: ${esc(c.obsFech)}</div>` : ''}<div class="hr"></div><div class="b">${traduzirTextoHtml("ITENS VENDIDOS")}</div>
  ${Object.entries(prods).map(([n, q]) => `<div class="row"><span>${esc(n)}</span><span>${q}</span></div>`).join('') || ("<div>" + traduzirTextoHtml("Nenhum") + "</div>")}
  <div class="hr"></div><br><div class="c">_____________________________</div><div class="c">${traduzirTextoHtml("Assinatura do operador")}</div>`;
}
ACT.printCaixa = el => printHTML(caixaRelHTML(state.caixas.find(c => c.id === +el.dataset.id)));

// ===================== PRODUTOS =====================
const prodUI = { busca: '', cat: 'Todas', filtro: 'ativos' };
function prodFiltrados() {
  const t = norm(prodUI.busca).split(/\s+/).filter(Boolean);
  return state.produtos.filter(p => {
    if (prodUI.filtro === 'ativos' && !p.ativo) return false;
    if (prodUI.filtro === 'inativos' && p.ativo) return false;
    if (prodUI.filtro === 'baixo' && !(p.ativo && !semContagemFisica(p) && p.estoque <= p.estoqueMin)) return false;
    if (prodUI.filtro === 'zerado' && !(p.ativo && !semContagemFisica(p) && p.estoque <= 0)) return false;
    if (prodUI.cat !== 'Todas' && p.categoria !== prodUI.cat) return false;
    return t.every(w => norm(`${nomeProduto(p)} ${p.marca} ${p.modelo || ''} ${p.codigo} ${p.barras} ${p.variacao?.grupo || ''}`).includes(w));
  }).sort((a, b) => a.nome.localeCompare(b.nome));
}
function prodTable() {
  const list = prodFiltrados();
  if (!list.length) return ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum produto encontrado.") + "</div>");
  return `<div class="tbl-wrap"><table class="t lista-movel produtos-movel"><thead><tr><th>${traduzirTextoHtml("Código")}</th><th>${traduzirTextoHtml("Produto")}</th><th>${traduzirTextoHtml("Categoria")}</th><th class="right">${traduzirTextoHtml("Custo")}</th><th class="right">${traduzirTextoHtml("Preço")}</th><th class="right">${traduzirTextoHtml("Margem")}</th><th class="right">${traduzirTextoHtml("Estoque")}</th><th></th></tr></thead><tbody>
  ${list.map(p => `<tr class="click ${p.ativo ? '' : 'off'}" data-act="prodEdit" data-id="${p.id}"><td class="num" data-rotulo="${traduzirTextoHtml('Código')}">${esc(p.codigo)}</td><td><div class="prod-nome">${fotoTag(p.foto, 'mini') || `<span class="foto mini vazia">${icon('camera')}</span>`}<div><b>${esc(nomeProduto(p))}</b><small>${esc([p.marca, p.barras].filter(Boolean).join(' · '))}${p.imei ? ' · controla IMEI' : ''}</small></div></div></td><td><span class="tag" style="${catStyle(p.categoria)}">${esc(p.categoria)}</span></td>
    <td class="right num" data-rotulo="${traduzirTextoHtml('Custo')}">${valorPrivado(temCustoRegistrado(p) ? brl(p.custo) : traduzirTexto("A confirmar"))}</td><td class="right num b" data-rotulo="${traduzirTextoHtml('Preço')}">${p.precoNaVenda ? traduzirTextoHtml("Preço na venda") : brl(p.preco)}</td><td class="right num" data-rotulo="${traduzirTextoHtml('Margem')}">${valorPrivado(p.precoNaVenda || !temCustoRegistrado(p) ? "—" : fmtPct(pct(p.preco - p.custo, p.preco)))}</td>
    <td class="right" data-rotulo="${traduzirTextoHtml('Estoque')}">${semContagemFisica(p) ? badge(saldoExibido(p), 'blue') : p.estoque <= 0 ? badge(p.estoque, 'red') : p.estoque <= p.estoqueMin ? badge(p.estoque, 'orange') : `<b>${saldoExibido(p)}</b>`}</td>
    <td><div class="acts"><button class="btn sm" data-act="estMov" data-id="${p.id}">${traduzirTextoHtml("Estoque")}</button><button class="btn sm" data-act="prodHist" data-id="${p.id}">${traduzirTextoHtml("Histórico")}</button></div></td></tr>`).join('')}
  </tbody><tfoot><tr><td colspan="3">${list.length} produto(s)</td><td colspan="5" class="right muted">Em estoque: ${sum(list, p => semContagemFisica(p) ? 0 : Math.max(0, p.estoque))} un. · custo registrado ${valorPrivado(brl(sum(list, p => semContagemFisica(p) ? 0 : custoEstoque.saldo(p).total ?? 0)))}</td></tr></tfoot></table></div>`;
}
VIEWS.produtos = {
  title: 'Produtos', render() {
    const f = [['ativos', 'Ativos'], ['baixo', 'Estoque baixo'], ['zerado', 'Sem estoque'], ['inativos', 'Inativos'], ['todos', 'Todos']];
    return `<div class="toolbar"><input class="search" data-in="prodBusca" placeholder="${traduzirTextoHtml("Buscar produto, código ou código de barras")}" value="${esc(prodUI.busca)}" autocomplete="off">
      <select data-ch="prodCat">${['Todas', ...state.categorias].map(c => `<option ${prodUI.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <div class="tabs">${f.map(([k, l]) => `<button class="tab ${prodUI.filtro === k ? 'on' : ''}" data-act="prodFiltro" data-f="${k}">${l}</button>`).join('')}</div><div class="sp"></div>
      <button class="btn" data-act="pickCSV">${traduzirTextoHtml("Importar planilha")}</button><button class="btn" data-act="exportProd">${traduzirTextoHtml("Exportar")}</button><button class="btn" data-act="entradaModal">${traduzirTextoHtml("Entrada de mercadoria")}</button>
      ${srv.on && isAdmin() ? `<button class="btn" data-act="novoSeminovo">${traduzirTextoHtml('Cadastrar seminovo')}</button>` : ''}
      <button class="btn primary" data-act="novoProduto">${traduzirTextoHtml("+ Novo produto")}</button>
      <input type="file" id="csv-in" accept=".csv,text/csv" hidden data-ch="importCSV"></div>
    <div class="card" id="prod-table">${prodTable()}</div>`;
  }
};
IN.prodBusca = el => { prodUI.busca = el.value; $('#prod-table').innerHTML = prodTable(); };
CH.prodCat = el => { prodUI.cat = el.value; $('#prod-table').innerHTML = prodTable(); };
ACT.prodFiltro = el => { prodUI.filtro = el.dataset.f; render(); };
ACT.prodEdit = el => prodModal(+el.dataset.id);
ACT.novoSeminovo = () => prodModal(null, null, true);
ACT.prodVariacao = el => {
  const origem = prodById(+el.dataset.id);
  if (origem) {
    closeModal();
    prodModal(null, { ...origem, codigo: '', barras: '', estoque: 0, variacao: { grupo: origem.variacao?.grupo || origem.nome } });
  }
};
function prodModal(id, modelo, seminovo = false) {
  const p = id ? prodById(id) : modelo || { categoria: seminovo && state.categorias.includes('Smartphones') ? 'Smartphones' : state.categorias[0], ativo: true, estoqueMin: 1, custo: 0, preco: 0 };
  const mk = p.custo && !p.precoNaVenda ? ((p.preco / p.custo - 1) * 100).toFixed(0) : '';
  openModal({ title: traduzirTextoHtml(id ? 'Editar produto' : seminovo ? 'Cadastrar seminovo' : 'Novo produto'), size: 'lg', html: `<form data-form="produto" data-id="${id || ''}"><div class="modal-b">
    <div class="foto-campo"><div class="foto-prev" id="prod-foto-prev">${fotoTag(p.foto, 'grande') || icon('camera')}</div>
      <div><b>${traduzirTextoHtml("Foto do produto")}</b><p class="muted small">${traduzirTextoHtml("Aparece na tela de venda e na lista de produtos. No celular, dá para tirar a foto na hora.")}</p>
        <input type="hidden" name="foto" value="${esc(p.foto || '')}"><input type="file" id="prod-foto-in" accept="image/*" hidden data-ch="prodFoto">
        <div class="row-flex"><button type="button" class="btn sm" data-act="prodFotoEscolher">${icon('camera')}<span id="prod-foto-txt">${p.foto ? 'Trocar foto' : 'Tirar ou escolher foto'}</span></button>
        <button type="button" class="btn sm link-danger" data-act="prodFotoTirar" id="prod-foto-del" ${p.foto ? '' : 'hidden'}>${traduzirTextoHtml("Remover")}</button></div></div></div>
    <div class="form-grid">
    ${fld(traduzirTexto("Nome do produto *"), 'nome', p.nome, 'c8', 'required autofocus placeholder="Ex.: Samsung Galaxy A15 128GB Azul"')}${sel(traduzirTexto("Categoria"), 'categoria', p.pelicula ? [...new Set([...(state.categorias || []), 'Películas'])] : state.categorias, p.categoria, 'c4')}
    ${seminovo ? '' : pelCampos(p)}
    ${['marca', 'modelo'].map(campo => {
      const rotulo = campo === 'marca' ? 'Marca' : 'Modelo';
      const acao = campo === 'marca' ? 'prodSelecionarMarca' : 'prodSelecionarModelo';
      return `<div class="field c6"><label for="prod-ap-${campo}">${traduzirTextoHtml(rotulo)}</label><div class="os-catalogo-campo">
        <input id="prod-ap-${campo}" name="${campo}" value="${esc(p[campo])}" maxlength="100" autocomplete="off" data-ch="prodIdentificarModelo">
        <button type="button" class="btn sm os-catalogo-abrir" data-act="${acao}" aria-label="${traduzirTextoHtml(campo === 'marca' ? 'Escolher marca' : 'Escolher modelo')}" aria-haspopup="dialog"><span aria-hidden="true">▾</span></button></div></div>`;
    }).join('')}
    ${!id && srv.on && isAdmin() ? `<div class="c12">
      ${estoqueBotaoRelatorio3u('produtoRelatorio3u')}
      <button class="btn sm ghost" type="button" data-act="prodLimparRelatorio3u" hidden>${traduzirTextoHtml('Remover relatório')}</button>
      <p class="hint" data-resumo-relatorio hidden></p>
      <div data-prod-pecas-3u hidden></div>
    </div>` : ''}
    ${seminovo ? `<fieldset class="sect c12"><legend>${traduzirTextoHtml('Ficha do seminovo')}</legend><div class="form-grid">
      ${fld('IMEI', 'seminovoImei', '', 'c6', 'inputmode="numeric" maxlength="15"')}
      ${fld(traduzirTextoHtml('Número de série'), 'seminovoSerial', '', 'c6', 'maxlength="20"')}
      ${sel(traduzirTextoHtml('Condição física'), 'seminovoCondicao', [['', traduzirTexto('Selecione…')], ['excelente', traduzirTexto('Excelente')], ['bom', traduzirTexto('Bom')], ['regular', traduzirTexto('Regular')], ['avaria', traduzirTexto('Com avaria')]], '', 'c6')}
      ${fld(traduzirTextoHtml('Saúde da bateria (%)'), 'seminovoBateria', '', 'c6', 'type="number" min="0" max="100" step="1"')}
      ${area(traduzirTextoHtml('Avarias e acessórios inclusos'), 'seminovoObs', '', 'c12', 'rows="2" maxlength="500"')}
      ${sel('Fornecedor do aparelho', 'seminovoFornecedor', [['', 'Sem fornecedor vinculado'],
        ...(state.fornecedores || []).filter(f => f.ativo !== false).map(f => [f.id, f.nome])], '', 'c12')}
      ${area('Testes feitos na loja', 'seminovoTestes', '', 'c12', 'rows="3" maxlength="1200" placeholder="Por exemplo, Face ID, carregamento e câmeras"')}
      <div class="field c12"><label for="seminovo-fotos">Fotos extras da unidade</label>
        <input type="file" id="seminovo-fotos" accept="image/*" multiple data-ch="seminovoFotos">
        <small data-seminovo-fotos role="status"></small></div>
    </div></fieldset>` : ''}
    ${fld(traduzirTexto("Código interno"), 'codigo', p.codigo, 'c6', 'placeholder="automático"')}${fld(traduzirTexto("Código de barras (EAN)"), 'barras', p.barras, 'c6', 'placeholder="passe o leitor aqui"')}
    ${fld(traduzirTexto("Grupo de variações"), 'grupoVariacao', p.variacao?.grupo, 'c3', 'maxlength="80"')}
    ${fld(traduzirTexto("Cor"), 'corVariacao', p.variacao?.cor, 'c3', 'maxlength="40"')}
    ${fld(traduzirTexto("Tamanho"), 'tamanhoVariacao', p.variacao?.tamanho, 'c3', 'maxlength="40"')}
    ${fld(traduzirTexto("Capacidade"), 'capacidadeVariacao', p.variacao?.capacidade, 'c3', 'maxlength="40"')}
    ${seminovo ? '' : chk(traduzirTexto('Escolher modelo na venda (estoque compartilhado)'), 'modeloNaVenda', p.modeloNaVenda, 'c12') +
      area(traduzirTextoHtml('Modelos para venda (um por linha)'), 'modelosVenda', p.modelosVenda?.join('\n'), 'c12',
        `maxlength="20200" placeholder="${traduzirTextoHtml('Deixe em branco para usar o catálogo geral.')}"`)}
    ${custosDoOperador() ? `${moneyFld(traduzirTexto("Custo unitário (R$) *"), 'custo', temCustoRegistrado(p) ? String(p.custo) : '', 'c3', 'required data-in="prodCalc"')}${fld('Markup %', 'markup', mk, 'c3', `inputmode="decimal" data-in="prodCalc" placeholder="${traduzirTextoHtml("ex.: 60")}" autocomplete="off" ${p.precoNaVenda ? "disabled" : ""} ${entradaPrivada()}`)}` : ''}${moneyFld(traduzirTexto("Preço de venda"), 'preco', p.preco, 'c3', (custosDoOperador() ? 'data-in="prodCalc"' : '') + (p.precoNaVenda ? ' disabled' : ''))}
    ${custosDoOperador() ? `
    <div class="field c3"><label>${traduzirTextoHtml("Margem de lucro")}</label><div id="prod-margem" style="padding:9px 0;font-weight:600">${valorPrivado(p.preco ? fmtPct(pct(p.preco - p.custo, p.preco)) + ' · ' + brl(p.preco - p.custo) : '—')}</div></div>
    <p class="hint c12">${traduzirTextoHtml("Informe quanto você pagou por uma unidade. Digite 0,00 se o produto realmente teve custo zero.")}</p>` : ''}
    ${id ? `<div class="field c3"><label>${traduzirTextoHtml("Estoque atual")}</label><div style="padding:9px 0"><b>${saldoExibido(p)}</b> <button type="button" class="btn sm ghost" data-act="estMov" data-id="${id}">${traduzirTextoHtml("ajustar")}</button></div></div>` : fld(traduzirTexto("Estoque inicial"), 'estoque', seminovo ? 1 : 0, 'c3', seminovo ? 'type="number" readonly' : 'type="number" step="1" min="0"')}
    ${fld(traduzirTexto("Estoque mínimo"), 'estoqueMin', p.estoqueMin, 'c3', 'type="number" step="1" min="0"')}
    <div class="c6" style="display:flex;flex-direction:column;justify-content:flex-end">${chk(traduzirTexto("Controlar IMEI / nº de série na venda (celulares)"), 'imei', seminovo || p.imei, '', seminovo ? 'disabled' : '')}${chk(traduzirTexto("Produto ativo (aparece na venda)"), 'ativo', p.ativo !== false, '')}</div>
    ${seminovo ? '' : chk(traduzirTexto("Digitar preço no caixa a cada venda"), 'precoNaVenda', p.precoNaVenda, 'c12', 'data-ch="precoNaVenda"')}
    ${fld(traduzirTexto("Garantia (dias)"), 'garantiaDias', p.garantiaDias ?? '', 'c3', `type="number" min="0" placeholder="padrão: ${state.config.garantiaVenda}"`)}
    <div class="field c9"><label>&nbsp;</label><div class="hint" style="margin:0;padding-top:9px">${traduzirTextoHtml("Deixe a garantia vazia para usar o padrão da loja, ou coloque 0 para produto sem garantia.")}</div></div>
    ${area(traduzirTexto("Observações"), 'obs', p.obs, 'c12', 'rows="2"')}
  </div></div>${foot(traduzirTexto("Salvar"), id ? `<button type="button" class="btn" data-act="prodVariacao" data-id="${id}">${traduzirTextoHtml("Nova variação")}</button>
    ${p.imei && srv.on && isAdmin() ? `<button type="button" class="btn" data-act="seriesAbrir" data-id="${id}">${traduzirTextoHtml("Séries do estoque")}</button>` : ''}
    <button type="button" class="btn link-danger" data-act="prodDel" data-id="${id}">${traduzirTextoHtml("Excluir")}</button>` : '')}</form>` });
}
// ---------- fotos dos produtos ----------
// a foto fica no PC da loja (pasta dados\fotos); o produto guarda só o nome do arquivo
const fotoUrl = nome => nome && srv.on && /^[a-f0-9]{24}\.(webp|jpg|png)$/.test(nome) ? '/fotos/' + nome : '';
const fotoTag = (nome, cls = '') => { const u = fotoUrl(nome); return u ? `<img class="foto ${cls}" src="${u}" alt="" loading="lazy" decoding="async">` : ''; };
let fotoEnviando = false;
async function fotoReduzir(arq, max = 900) {
  const url = URL.createObjectURL(arq);
  try {
    const img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    let b = await new Promise(ok => c.toBlob(ok, 'image/webp', .82));
    if (!b || b.type !== 'image/webp') b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85));
    return b;
  } finally { URL.revokeObjectURL(url); }
}
ACT.prodFotoEscolher = () => {
  if (!srv.on) return toast(traduzirTexto("As fotos precisam do PDV aberto pelo atalho \"Zoom PDV\" (com o servidor ligado)"), 'warn');
  const i = $('#prod-foto-in'); if (i) i.click();
};
CH.prodFoto = async el => {
  const arq = el.files && el.files[0]; el.value = ''; if (!arq) return;
  if (!/^image\//.test(arq.type)) return toast(traduzirTexto("Escolha uma imagem"), 'warn');
  const f = el.form; const prev = $('#prod-foto-prev');
  fotoEnviando = true; if (prev) prev.classList.add('enviando');
  try {
    const blob = await fotoReduzir(arq);
    const r = await api('/api/foto', { method: 'POST', body: blob, tipo: blob.type });
    const j = await r.json(); if (!r.ok) throw new Error(j.erro || 'erro');
    f.foto.value = j.nome;
    if (prev) prev.innerHTML = fotoTag(j.nome, 'grande');
    const t = $('#prod-foto-txt'); if (t) t.textContent = 'Trocar foto';
    const d = $('#prod-foto-del'); if (d) d.hidden = false;
  } catch (e) { toast(e.message && e.message !== 'erro' ? e.message : 'Não foi possível enviar a foto', 'bad'); }
  fotoEnviando = false; const pv = $('#prod-foto-prev'); if (pv) pv.classList.remove('enviando');
};
ACT.prodFotoTirar = el => {
  const f = el.form; f.foto.value = '';
  const prev = $('#prod-foto-prev'); if (prev) prev.innerHTML = icon('camera');
  const t = $('#prod-foto-txt'); if (t) t.textContent = 'Tirar ou escolher foto';
  el.hidden = true;
};
CH.precoNaVenda = el => {
  const f = el.form;
  f.elements.preco.disabled = el.checked;
  if (f.elements.markup) {
    f.elements.markup.disabled = el.checked;
    IN.prodCalc(f.elements.preco);
  }
  if (!el.checked) f.elements.preco.focus();
};
IN.prodCalc = el => {
  const f = el.form; const custo = parseMoney(f.custo.value);
  if (el.name === 'markup') { const m = parseFloat(String(el.value).replace(',', '.')); if (!isNaN(m) && custo) f.preco.value = moneyIn(Math.round(custo * (1 + m / 100))); }
  const preco = f.preco.disabled ? 0 : parseMoney(f.preco.value);
  if (el.name !== 'markup') f.markup.value = custo && !f.preco.disabled ? ((preco / custo - 1) * 100).toFixed(0) : '';
  $('#prod-margem [data-finance-value]').textContent = preco ? fmtPct(pct(preco - custo, preco)) + ' · ' + brl(preco - custo) : '—';
};
FORMS.produto = async f => {
  if (f.dataset.salvando) return;
  const d = formData(f); const id = +f.dataset.id || null;
  if (!d.nome.trim()) return toast(traduzirTexto("Informe o nome"), 'warn');
  const preco = d.precoNaVenda ? 0 : parseMoney(d.preco);
  if (!d.precoNaVenda && preco <= 0) return toast(traduzirTexto("Informe o preço de venda"), 'warn');
  const custoVisivel = custosDoOperador();
  const custo = custoVisivel ? parseMoney(d.custo) : undefined;
  if (custoVisivel && (!/^\d+(?:[,.]\d{1,2})?$|^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(d.custo.trim()) ||
      !Number.isSafeInteger(custo))) return toast(traduzirTexto("Informe um custo unitário válido"), 'warn');
  const codigo = d.codigo.trim(), barras = d.barras.trim();
  if (codigo && state.produtos.some(p => p.id !== id && norm(p.codigo) === norm(codigo))) return toast(traduzirTexto("Já existe produto com esse código"), 'bad');
  if (barras && state.produtos.some(p => p.id !== id && p.barras === barras)) return toast(traduzirTexto("Já existe produto com esse código de barras"), 'bad');
  if (fotoEnviando || f.dataset.enviandoFotos) return toast(traduzirTexto("Espere a foto terminar de enviar"), 'warn');
  const relatorio = estoqueRelatorios3u.get(f);
  let ficha;
  if (f.seminovoCondicao) {
    const imei = d.seminovoImei.trim(), serial = d.seminovoSerial.trim().toUpperCase();
    if (!d.marca.trim() || !d.modelo.trim()) return toast(traduzirTexto('Informe a marca e o modelo do seminovo.'), 'warn');
    if ((!relatorio && !imei && !serial) || (imei && !dgImeiValido(imei)) || (serial && !/^[A-Z0-9]{6,20}$/.test(serial))) {
      return toast(traduzirTexto('Informe um IMEI válido ou o número de série do aparelho.'), 'warn');
    }
    ficha = { imei, serial, condicao: d.seminovoCondicao, obs: d.seminovoObs.trim(),
      fornecedorId: Number(d.seminovoFornecedor) || null, testes: d.seminovoTestes.trim(), fotos: JSON.parse(f.dataset.fotosUnidade || '[]'),
      bateriaSaude: relatorio?.bateriaSaude == null && d.seminovoBateria !== '' ? Number(d.seminovoBateria) : undefined };
  }
  const pAtual = id && prodById(id);
  const idProposto = id || (state.seq.produtos || 0) + 1;
  if (!relatorio && !ficha && (!pAtual || pAtual.preco !== preco || (custoVisivel && pAtual.custo !== custo)) &&
      !await prepararAutorizacao({ tipo: 'preco', ref: idProposto + '/' + preco, valor: preco })) return;
  const estoqueInicial = parseInt(d.estoque, 10) || 0;
  if (!id && !relatorio && !ficha && estoqueInicial && !await prepararAutorizacao({ tipo: 'estoque', ref: idProposto + '/' + estoqueInicial, valor: estoqueInicial })) return;
  const data = { foto: d.foto || '', nome: d.nome.trim(), categoria: d.categoria, marca: d.marca.trim(), barras, custo, custoInformado: true, preco, estoqueMin: parseInt(d.estoqueMin, 10) || 0, imei: d.imei, ativo: d.ativo, obs: d.obs, garantiaDias: String(d.garantiaDias).trim() === '' ? null : Math.max(0, parseInt(d.garantiaDias, 10) || 0) };
  data.modelo = d.modelo.trim().slice(0, 100);
  if (!pelDados(data,d,pAtual)) return;
  data.precoNaVenda = d.precoNaVenda === true;
  data.modeloNaVenda = d.modeloNaVenda === true;
  if (pAtual?.pelicula?.unitaria) data.saldoProvisorio = d.saldoProvisorio === true;
  data.modelosVenda = [...new Set((d.modelosVenda || '').split(/\r?\n/).map(m => m.trim()).filter(Boolean))];
  if (data.modelosVenda.length > 200 || data.modelosVenda.some(m => m.length > 100)) {
    return toast(traduzirTexto('Use até 200 modelos de até 100 caracteres cada.'), 'warn');
  }
  data.variacao = { grupo: d.grupoVariacao.trim().slice(0, 80), cor: d.corVariacao.trim().slice(0, 40),
    tamanho: d.tamanhoVariacao.trim().slice(0, 40), capacidade: d.capacidadeVariacao.trim().slice(0, 40) };
  if (relatorio || ficha) {
    if (relatorio && (norm(data.marca) !== 'apple' || norm(data.modelo) !== norm(relatorio.modelo))) {
      return toast(traduzirTexto('A marca e o modelo precisam corresponder ao relatório importado.'), 'warn');
    }
    f.dataset.salvando = '1';
    try {
      await operarLoja(ficha ? 'series/cadastrar-seminovo' : 'series/importar-3utools', { produto: { ...data, codigo }, relatorio, ficha }, true);
      if (f.isConnected && !f.closest('.saindo')) closeModal();
      render();
      toast(traduzirTexto('Produto e unidade cadastrados no estoque.'), 'ok');
    } catch (e) { toast(e.message, 'warn'); }
    finally { delete f.dataset.salvando; }
    return;
  }
  if (id) { const p = prodById(id); Object.assign(p, data, { codigo: codigo || p.codigo }); delete p.exemplo; }
  else {
    const nid = nextId('produtos');
    const p = { id: nid, codigo: codigo || pad(nid, 5), estoque: 0, criado: nowISO(), ...data };
    state.produtos.push(p);
    const ini = parseInt(d.estoque, 10) || 0;
    if (ini) addMov(p, 'entrada', ini, 'Estoque inicial');
  }
  if (data.pelicula) pelRegistrar(id || state.seq.produtos, id ? 'Cadastro atualizado' : 'Cadastro criado');
  save(); closeModal(); toast(traduzirTexto("Produto salvo"), 'ok'); render();
};
CH.seminovoFotos = async el => {
  const f = el.form, arquivos = Array.from(el.files || []);
  if (f.dataset.enviandoFotos) return;
  if (arquivos.length > 5) { el.value = ''; return toast('Escolha até cinco fotos extras.', 'warn'); }
  const fotos = [];
  f.dataset.enviandoFotos = '1';
  el.disabled = true;
  try {
    for (const arquivo of arquivos) {
      if (arquivo.size > 24 * 1024 * 1024) throw new Error('Cada foto pode ter até 24 MB antes da compactação.');
      const blob = await fotoReduzir(arquivo, 1600);
      if (!blob) throw new Error('Foto da unidade inválida.');
      const r = await api('/api/foto', { method: 'POST', body: blob, tipo: blob.type, signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      if (!r.ok || !OS_FOTO_NOME.test(j.nome)) throw new Error(j.erro || 'Não foi possível guardar a foto.');
      fotos.push(j.nome);
    }
    f.dataset.fotosUnidade = JSON.stringify(fotos);
    f.querySelector('[data-seminovo-fotos]').textContent = `${fotos.length} fotos extras.`;
  } catch (e) {
    el.value = '';
    toast(e.message, 'warn');
  } finally { delete f.dataset.enviandoFotos; el.disabled = false; }
};
ACT.prodDel = async el => {
  const id = +el.dataset.id; const p = prodById(id);
  const usado = state.vendas.some(v => v.itens.some(i => i.prodId === id)) || state.os.some(o => o.pecas.some(x => x.prodId === id));
  if (usado) { if (await confirmDialog(("Este produto já tem vendas ou OS. Para manter o histórico, ele será <b>" + traduzirTextoHtml("desativado") + "</b> (some da tela de venda)."), { ok: 'Desativar' })) { p.ativo = false; save(); closeAllModals(); render(); } return; }
  if (await confirmDialog(`Excluir <b>${esc(p.nome)}</b>?`, { ok: 'Excluir', danger: true })) { state.produtos = state.produtos.filter(x => x.id !== id); save(); closeAllModals(); render(); toast(traduzirTexto("Produto excluído")); }
};
ACT.prodHist = el => {
  const p = prodById(+el.dataset.id); const movs = state.mov.filter(m => m.prodId === p.id).slice(-200).reverse();
  openModal({ title: traduzirTexto("Histórico de estoque"), size: 'lg', html: `<div class="modal-b"><p><b>${esc(p.nome)}</b> ${traduzirTextoHtml("· estoque atual")} <b>${saldoExibido(p)}</b></p>${movTable(movs, false)}</div>` });
};
ACT.estMov = el => estMovModal(+el.dataset.id);
function estMovModal(id) {
  const p = prodById(id);
  openModal({ title: traduzirTexto("Movimentar estoque"), size: 'sm', html: `<form data-form="estMov" data-id="${id}"><div class="modal-b"><p><b>${esc(p.nome)}</b><br><span class="muted">Estoque atual: ${saldoExibido(p)}</span></p><div class="form-grid">
    ${sel(traduzirTexto("Tipo"), 'tipo', [['entrada', 'Entrada (+) chegou mercadoria'], ['saida', 'Saída (−) consumo interno'],
      ['perda', 'Perda ou avaria (−)'], ['ajuste', 'Ajuste: definir quantidade exata']], 'entrada', 'c12')}
    ${fld(traduzirTexto("Quantidade"), 'qtd', '', 'c6', 'type="number" min="0" step="1" required autofocus')}${custosDoOperador() ? moneyFld(traduzirTexto("Custo unit. (opcional)"), 'custo', 0, 'c6') : ''}${fld(traduzirTexto("Motivo / observação"), 'obs', '', 'c12')}
    ${p.imei && srv.on && isAdmin() ? `<div class="c12"><button type="button" class="btn sm" data-act="seriesAbrir" data-id="${id}">${traduzirTextoHtml('Importar TXT do 3uTools')}</button></div>` : ''}
  </div></div>${foot(traduzirTexto("Confirmar"))}</form>` });
}
FORMS.estMov = async f => {
  const p = prodById(+f.dataset.id); const d = formData(f); const q = parseInt(d.qtd, 10);
  if (isNaN(q) || q < 0 || (q === 0 && d.tipo !== 'ajuste')) return toast(traduzirTexto("Quantidade inválida"), 'warn');
  const delta = d.tipo === 'entrada' ? q : ['saida', 'perda'].includes(d.tipo) ? -q : q - p.estoque;
  if (delta === 0 && !(semContagemFisica(p) && d.tipo === 'ajuste')) return toast(traduzirTexto("O estoque já está nessa quantidade"), 'warn');
  if (d.tipo === 'perda' && !d.obs.trim()) return toast(traduzirTexto("Informe o motivo da perda ou avaria."), 'warn');
  if (d.tipo === 'perda' && p.estoque + delta < 0) return toast(traduzirTexto("A perda é maior que o estoque registrado."), 'warn');
  const custo = custosDoOperador() && d.tipo === 'entrada' && d.custo?.trim() ? parseMoney(d.custo) : null;
  if (custo !== null && (!Number.isSafeInteger(custo) || custo < 0)) return toast(traduzirTexto("Informe um custo válido."), 'warn');
  if (!await prepararAutorizacao({ tipo: 'estoque', ref: p.id + '/' + (p.estoque + delta), valor: Math.abs(delta) })) return;
  if (d.tipo === 'ajuste' && semContagemFisica(p)) { delete p.estoqueIndeterminado; delete p.saldoProvisorio; }
  addMov(p, d.tipo, delta, d.obs.trim(), '', custo); save(); closeAllModals(); toast(traduzirTexto("Estoque atualizado"), 'ok'); render();
};
// entrada de mercadoria (várias linhas)
let entDraft = null;
ACT.entradaModal = () => {
  if (!state.produtos.some(p => p.ativo)) return toast(traduzirTexto("Cadastre produtos primeiro"), 'warn');
  entDraft = { fornecedor: '', nota: '', rows: [{ prodId: '', qtd: '1', custo: '' }] };
  openModal({ title: traduzirTexto("Entrada de mercadoria"), size: 'lg', html: `<div class="modal-b" id="ent-body">${entBody()}</div><div class="modal-f"><button class="btn" data-act="closeModal">${traduzirTextoHtml("Cancelar")}</button><button class="btn primary" data-act="entSalvar">${traduzirTextoHtml("Lançar entrada")}</button></div>` });
};
function entBody() {
  const prods = state.produtos.filter(p => p.ativo).sort((a, b) => a.nome.localeCompare(b.nome));
  const financeiro = custosDoOperador();
  const tot = sum(entDraft.rows, r => (parseInt(r.qtd, 10) || 0) * parseMoney(r.custo));
  return `<div class="form-grid">${fld(traduzirTexto("Fornecedor"), 'fornecedor', entDraft.fornecedor, 'c8')}${fld(traduzirTexto("Nº da nota / pedido"), 'nota', entDraft.nota, 'c4')}</div>
  <table class="t mt"><thead><tr><th>${traduzirTextoHtml("Produto")}</th><th style="width:90px">${traduzirTextoHtml("Qtd")}</th>${financeiro ? `<th style="width:130px">${traduzirTextoHtml("Custo unit.")}</th><th class="right" style="width:110px">Subtotal</th>` : ''}<th style="width:36px"></th></tr></thead><tbody>
  ${entDraft.rows.map((r, i) => `<tr class="ent-row"><td><select name="prod" data-ch="entProd" data-i="${i}"><option value="">${traduzirTextoHtml("Selecione…")}</option>${prods.map(p => `<option value="${p.id}" ${String(p.id) === String(r.prodId) ? 'selected' : ''}>${esc(p.nome)} (est. ${saldoExibido(p)})</option>`).join('')}</select></td>
    <td><input name="qtd" type="number" min="1" value="${esc(r.qtd)}" data-in="entCalc"></td>${financeiro ? `<td><input name="custo" class="money" inputmode="decimal" autocomplete="off" ${entradaPrivada()} value="${esc(r.custo)}" placeholder="0,00" data-in="entCalc"></td>
    <td class="right num">${valorPrivado(brl((parseInt(r.qtd, 10) || 0) * parseMoney(r.custo)))}</td>` : ''}<td><button class="icon-btn" data-act="entDel" data-i="${i}">×</button></td></tr>`).join('')}
  </tbody></table><button class="btn sm ghost mt" data-act="entAdd">${traduzirTextoHtml("+ Adicionar produto")}</button>
  ${financeiro ? `<div class="os-tot"><span class="muted">${traduzirTextoHtml("Total da entrada")}</span><b id="ent-tot">${valorPrivado(brl(tot))}</b></div><p class="hint">${traduzirTextoHtml("O custo informado atualiza o preço de custo do produto.")}</p>` : ''}`;
}
function entSync() {
  const b = $('#ent-body'); if (!b) return;
  entDraft.fornecedor = b.querySelector('[name=fornecedor]').value; entDraft.nota = b.querySelector('[name=nota]').value;
  entDraft.rows = $$('.ent-row', b).map(r => ({ prodId: r.querySelector('[name=prod]').value, qtd: r.querySelector('[name=qtd]').value, custo: r.querySelector('[name=custo]')?.value || '' }));
}
const entRerender = () => { $('#ent-body').innerHTML = entBody(); };
CH.entProd = el => { entSync(); const r = entDraft.rows[+el.dataset.i]; const p = prodById(+el.value); if (p && !r.custo && temCustoRegistrado(p)) r.custo = moneyIn(p.custo); entRerender(); };
IN.entCalc = () => {
  entSync();
  const total = $('#ent-tot [data-finance-value]');
  if (total) total.textContent = brl(sum(entDraft.rows, r => (parseInt(r.qtd, 10) || 0) * parseMoney(r.custo)));
};
ACT.entAdd = () => { entSync(); entDraft.rows.push({ prodId: '', qtd: '1', custo: '' }); entRerender(); };
ACT.entDel = el => { entSync(); entDraft.rows.splice(+el.dataset.i, 1); if (!entDraft.rows.length) entDraft.rows.push({ prodId: '', qtd: '1', custo: '' }); entRerender(); };
ACT.entSalvar = () => {
  entSync();
  const rows = entDraft.rows.filter(r => r.prodId && parseInt(r.qtd, 10) > 0);
  if (!rows.length) return toast(traduzirTexto("Adicione pelo menos um produto com quantidade"), 'warn');
  const obs = ['Entrada', entDraft.fornecedor && 'de ' + entDraft.fornecedor, entDraft.nota && 'NF ' + entDraft.nota].filter(Boolean).join(' ');
  const entradas = rows.map(r => ({ p: prodById(+r.prodId), qtd: Number(r.qtd), custo: r.custo.trim() ? parseMoney(r.custo) : null }));
  if (entradas.some(r => !r.p || !Number.isSafeInteger(r.qtd) || (r.custo !== null && (!Number.isSafeInteger(r.custo) || r.custo < 0)))) {
    return toast(traduzirTexto("Confira produtos, quantidades inteiras e custos da entrada."), 'warn');
  }
  entradas.forEach(r => addMov(r.p, 'entrada', r.qtd, obs, '', r.custo));
  save(); closeModal(); toast(`Entrada lançada: ${rows.length} produto(s)`, 'ok'); render();
};
// importar / exportar
const CSV_HEAD = ['codigo', 'nome', 'categoria', 'marca', 'barras', 'custo', 'preco', 'estoque', 'estoque_minimo'];
ACT.exportProd = () => {
  const rows = [CSV_HEAD, ...state.produtos.map(p => [p.codigo, p.nome, p.categoria, p.marca, p.barras, temCustoRegistrado(p) ? moneyIn(p.custo) : '', moneyIn(p.preco), p.estoque, p.estoqueMin])];
  if (!verFinanceiro()) {
    const colunaCusto = CSV_HEAD.indexOf('custo');
    rows[0] = CSV_HEAD.filter((_, index) => index !== colunaCusto);
    rows.slice(1).forEach(row => row.splice(colunaCusto, 1));
  }
  download(`produtos-${dayKey()}.csv`, toCSV(rows));
};
ACT.pickCSV = async () => {
  if (await confirmDialog(`Importe uma planilha salva como <b>CSV</b> ${traduzirTextoHtml("com as colunas:")}<br><code>${CSV_HEAD.join(';')}</code><br><br>Produtos com o mesmo código são atualizados; os demais são criados. Dica: clique em "Exportar" para baixar um modelo.`, { ok: 'Escolher arquivo', title: 'Importar planilha' })) $('#csv-in').click();
};
CH.importCSV = async el => {
  const file = el.files[0]; el.value = ''; if (!file) return;
  try {
    const rows = parseCSV(await readFileText(file)); if (rows.length < 2) return toast(traduzirTexto("Planilha vazia"), 'warn');
    const head = rows[0].map(h => norm(h).replace(/[^a-z]/g, ''));
    const col = (...names) => head.findIndex(h => names.includes(h));
    const ix = { codigo: col('codigo', 'cod', 'sku'), nome: col('nome', 'produto', 'descricao'), categoria: col('categoria'), marca: col('marca'), barras: col('barras', 'codigodebarras', 'ean', 'gtin'), custo: col('custo', 'precodecusto'), preco: col('preco', 'precodevenda', 'venda', 'valor'), estoque: col('estoque', 'quantidade', 'qtd'), min: col('estoqueminimo', 'minimo') };
    if (ix.nome < 0 || ix.preco < 0) return toast(traduzirTexto("A planilha precisa ter pelo menos as colunas \"nome\" e \"preco\""), 'bad');
    let novos = 0, atual = 0;
    rows.slice(1).forEach(r => {
      const g = k => ix[k] >= 0 ? (r[ix[k]] || '').trim() : '';
      if (!g('nome')) return;
      const cat = g('categoria') || 'Acessórios';
      if (!state.categorias.includes(cat)) state.categorias.push(cat);
      let p = g('codigo') ? state.produtos.find(x => norm(x.codigo) === norm(g('codigo'))) : null;
      const data = { nome: g('nome'), categoria: cat, marca: g('marca'), barras: g('barras'), custo: g('custo') ? parseMoney(g('custo')) : (p?.custo || 0), custoInformado: g('custo') ? true : p?.custoInformado === true, preco: parseMoney(g('preco')), estoqueMin: parseInt(g('min'), 10) || 0 };
      if (p) { Object.assign(p, data); const e = parseInt(g('estoque'), 10); if (!isNaN(e) && e !== p.estoque) addMov(p, 'ajuste', e - p.estoque, 'Importação de planilha'); atual++; }
      else { const id = nextId('produtos'); p = { id, codigo: g('codigo') || pad(id, 5), estoque: 0, imei: cat === 'Smartphones', ativo: true, obs: '', criado: nowISO(), ...data }; state.produtos.push(p); const e = parseInt(g('estoque'), 10) || 0; if (e) addMov(p, 'entrada', e, 'Importação de planilha'); novos++; }
    });
    save(); render(); toast(`Importação concluída: ${novos} novo(s), ${atual} atualizado(s)`, 'ok');
  } catch (e) { console.error(e); toast(traduzirTexto("Não foi possível ler a planilha"), 'bad'); }
};

// ===================== ESTOQUE =====================
function movimentosModelos() {
  const totais = new Map(), vendas = new Map();
  function somar(i, qtd) {
    if (!i?.modeloVendido) return;
    const chave = JSON.stringify([i.prodId, i.modeloVendido]);
    totais.set(chave, (totais.get(chave) || 0) + qtd);
  }
  for (const v of state.vendas) {
    if (v.status !== 'ok') continue;
    vendas.set(v.id, v);
    for (const i of v.itens) somar(i, i.qtd);
  }
  for (const d of state.devolucoes) {
    const v = vendas.get(d.vendaId);
    if (v) for (const i of d.itens) if (i.repor) somar(v.itens[i.indice], -i.qtd);
  }
  return (p, modelo) => totais.get(JSON.stringify([p.id, modelo])) || 0;
}
function saldosModelos(p, movimentos) {
  return p.modelosVenda.map((modelo, indice) => {
    const registro = p.contagensModelo?.find(r => r.modelo === modelo);
    const saidas = movimentos(p, modelo);
    const saldo = registro ? registro.quantidade + registro.saidas - saidas : null;
    return { modelo, indice, saidas, saldo, minimo: registro?.minimo ?? 1 };
  });
}
function painelModelos(movimentos) {
  const grupos = state.produtos.filter(p => p.ativo && p.modeloNaVenda && p.modelosVenda?.length).map(p => {
    const linhas = saldosModelos(p, movimentos);
    const alertas = linhas.filter(l => l.saldo !== null && l.saldo <= l.minimo);
    const semContagem = linhas.filter(l => l.saldo === null).length;
    const divergente = !semContagemFisica(p) && sum(linhas, l => Math.max(0, l.saldo)) > p.estoque || linhas.some(l => l.saldo < 0);
    return `<details class="card mt" ${alertas.length ? 'open' : ''}><summary class="click"><b>${esc(nomeProduto(p))}</b> · ${semContagemFisica(p) ? saldoExibido(p) : p.estoque+' un.'} · ${traduzirTextoHtml("Repor")} (${alertas.length}) · ${traduzirTextoHtml("Sem contagem")} (${semContagem})</summary>
      ${divergente ? `<p class="neg">${traduzirTextoHtml("Confira os saldos por modelo e o estoque geral.")}</p>` : ''}
      <div class="tbl-wrap"><table class="t"><thead><tr>${['Modelo','Saídas','Saldo estimado','Mínimo','Situação',''].map(t => `<th>${t ? traduzirTextoHtml(t) : ''}</th>`).join('')}</tr></thead><tbody>
      ${[...alertas,...linhas.filter(l => !alertas.includes(l))].map(l => `<tr><td>${esc(l.modelo)}</td><td>${l.saidas}</td><td>${l.saldo ?? '—'}</td><td>${l.saldo === null ? '—' : l.minimo}</td>
      <td>${l.saldo === null ? traduzirTextoHtml("Sem contagem") : l.saldo <= l.minimo ? `<span class="pill warn">${traduzirTextoHtml("Repor")}</span>` : 'OK'}</td>
      <td>${isAdmin() ? `<button class="btn sm" data-act="contarModelo" data-id="${p.id}" data-indice="${l.indice}">${traduzirTextoHtml("Contar")}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></details>`;
  });
  return `<p class="muted">${traduzirTextoHtml("Conte um modelo por vez. Vendas e devoluções com reposição atualizam a estimativa. Após entradas ou ajustes, reconte os modelos afetados. A contagem não altera o estoque geral.")}</p>` + (grupos.join('') || traduzirTextoHtml("Nenhum produto com lista de modelos."));
}
ACT.contarModelo = el => {
  const p = prodById(+el.dataset.id);
  if (!isAdmin() || !p?.modelosVenda) return;
  const l = saldosModelos(p, movimentosModelos())[+el.dataset.indice];
  if (!l) return;
  openModal({ title: traduzirTexto("Contar"), size: 'sm', html: `<form data-form="contagemModelo" data-id="${p.id}" data-indice="${l.indice}" data-modelo="${esc(l.modelo)}"><div class="modal-b">
    <p>${esc(nomeProduto(p))} · ${esc(l.modelo)}</p>
    ${fld(traduzirTexto("Quantidade contada"),'quantidade','','c12','required type="number" min="0" step="1"')}
    ${fld(traduzirTexto("Mínimo"),'minimo',l.minimo,'c12','required type="number" min="0" step="1"')}
    </div>${foot(traduzirTexto("Salvar"))}</form>` });
};
FORMS.contagemModelo = f => {
  const p = prodById(+f.dataset.id), modelo = f.dataset.modelo;
  if (!isAdmin() || !modelo || p?.modelosVenda?.[+f.dataset.indice] !== modelo) return;
  const quantidade = f.elements.quantidade.valueAsNumber, minimo = f.elements.minimo.valueAsNumber;
  const movimentos = movimentosModelos();
  const outras = sum(saldosModelos(p, movimentos), l => l.modelo === modelo ? 0 : Math.max(0, l.saldo));
  if (![quantidade,minimo].every(n => Number.isSafeInteger(n) && n >= 0) || (quantidade && quantidade + outras > p.estoque))
    return toast(traduzirTexto("Confira os saldos por modelo e o estoque geral."), 'warn');
  p.contagensModelo = [...(p.contagensModelo || []).filter(r => r.modelo !== modelo), { modelo, quantidade, minimo, saidas: movimentos(p, modelo) }];
  save({ evento: 'Contagem por modelo' }); closeModal(); render();
};
const estUI = { tab: 'mov', busca: '', tipo: 'todos' };
function movTable(movs, showProd = true) {
  if (!movs.length) return ("<div class=\"empty\">" + traduzirTextoHtml("Nenhuma movimentação.") + "</div>");
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Data")}</th>${showProd ? ("<th>" + traduzirTextoHtml("Produto") + "</th>") : ''}<th>${traduzirTextoHtml("Tipo")}</th><th class="right">${traduzirTextoHtml("Qtd")}</th><th class="right">${traduzirTextoHtml("Saldo")}</th><th>${traduzirTextoHtml("Observação")}</th><th>${traduzirTextoHtml("Usuário")}</th></tr></thead><tbody>
  ${movs.map(m => `<tr><td>${fmtDT(m.data)}</td>${showProd ? `<td>${esc(m.nome)}</td>` : ''}<td>${badge(MOV_TIPO[m.tipo] || m.tipo, m.qtd > 0 ? 'green' : 'orange')}</td><td class="right num ${m.qtd > 0 ? 'pos' : 'neg'}">${m.qtd > 0 ? '+' : ''}${m.qtd}</td><td class="right num">${m.saldo}</td><td>${esc([m.ref, m.obs].filter(Boolean).join(' · '))}</td><td>${esc((userById(m.userId) || {}).nome || '')}</td></tr>`).join('')}</tbody></table></div>`;
}
function estMovFiltrados() {
  const t = norm(estUI.busca);
  return state.mov.filter(m => (estUI.tipo === 'todos' || m.tipo === estUI.tipo) && (!t || norm(m.nome).includes(t))).slice(-400).reverse();
}
VIEWS.estoque = {
  title: 'Estoque', render() {
    const movimentos = estUI.tab === 'modelos' || state.produtos.some(p => p.contagensModelo?.length) ? movimentosModelos() : null;
    const alertas = movimentos ? sum(state.produtos.filter(p => p.ativo && p.modeloNaVenda && p.modelosVenda?.length && p.contagensModelo?.length),
      p => saldosModelos(p, movimentos).filter(l => l.saldo !== null && l.saldo <= l.minimo).length) : 0;
    const tabs = [['mov', 'Movimentações'], ['repor', 'Reposição'], ['modelos', traduzirTexto('Por modelo') + (alertas ? ' (' + alertas + ')' : '')], ['valor', 'Valor em estoque']];
    let body = '';
    if (estUI.tab === 'modelos') body = painelModelos(movimentos);
    else if (estUI.tab === 'mov') {
      body = `<div class="toolbar"><input class="search" data-in="estBusca" placeholder="${traduzirTextoHtml("Filtrar por produto")}" value="${esc(estUI.busca)}"><select data-ch="estTipo"><option value="todos">${traduzirTextoHtml("Todos os tipos")}</option>${Object.entries(MOV_TIPO).map(([k, v]) => `<option value="${k}" ${estUI.tipo === k ? 'selected' : ''}>${v}</option>`).join('')}</select><div class="sp"></div><button class="btn primary" data-act="entradaModal">${traduzirTextoHtml("Entrada de mercadoria")}</button></div><div class="card" id="est-mov">${movTable(estMovFiltrados())}</div>`;
    } else if (estUI.tab === 'repor') {
      const list = state.produtos.filter(p => p.ativo && !semContagemFisica(p) && p.estoque <= p.estoqueMin).sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome));
      const sug = p => Math.max(p.estoqueMin * 2 - p.estoque, 1);
      body = `<div class="toolbar"><span class="muted">${traduzirTextoHtml("Produtos no estoque mínimo ou abaixo. A sugestão de compra leva o estoque ao dobro do mínimo.")}</span><div class="sp"></div>${list.length ? ("<button class=\"btn\" data-act=\"copiarRepor\">" + traduzirTextoHtml("Copiar lista para o fornecedor") + "</button><button class=\"btn primary\" data-act=\"entradaModal\">" + traduzirTextoHtml("Lançar entrada") + "</button>") : ''}</div>
      <div class="card">${list.length ? `<table class="t"><thead><tr><th>${traduzirTextoHtml("Produto")}</th><th>${traduzirTextoHtml("Categoria")}</th><th class="right">${traduzirTextoHtml("Estoque")}</th><th class="right">${traduzirTextoHtml("Mínimo")}</th><th class="right">${traduzirTextoHtml("Comprar")}</th><th class="right">${traduzirTextoHtml("Custo estimado")}</th></tr></thead><tbody>${list.map(p => `<tr class="click" data-act="estMov" data-id="${p.id}"><td><b>${esc(nomeProduto(p))}</b></td><td>${esc(p.categoria)}</td><td class="right ${p.estoque <= 0 ? 'neg b' : ''}">${saldoExibido(p)}</td><td class="right">${p.estoqueMin}</td><td class="right b">${sug(p)}</td><td class="right num">${valorPrivado(brl(sug(p) * p.custo))}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="5">${traduzirTextoHtml("Total estimado da compra")}</td><td class="right num">${valorPrivado(brl(sum(list, p => sug(p) * p.custo)))}</td></tr></tfoot></table>` : ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum produto precisa de reposição.") + "</div>")}</div>`;
    } else {
      const ps = state.produtos.filter(p => p.ativo && !semContagemFisica(p) && p.estoque > 0);
      const cats = {};
      for (const p of ps) {
        const c = cats[p.categoria] ||= { q: 0, custo: 0, venda: 0, incompleto: false };
        const custo = custoEstoque.saldo(p).total;
        c.q += p.estoque; c.custo += custo ?? 0; c.venda += p.estoque * p.preco;
        c.incompleto ||= custo === null;
        c.variavel ||= p.precoNaVenda;
      }
      const categorias = Object.values(cats);
      const tc = sum(categorias, c => c.custo), tv = sum(categorias, c => c.venda);
      const incompleto = categorias.some(c => c.incompleto);
      const variavel = categorias.some(c => c.variavel);
      body = `<div class="grid g4">${kpi(traduzirTexto("Unidades em estoque"), sum(ps, p => p.estoque))}${kpi(traduzirTexto("Valor de custo"), valorPrivado(brl(tc)), incompleto ? 'Custo registrado parcial' : '', 'dark')}${kpi(traduzirTexto("Valor de venda"), brl(tv), variavel ? traduzirTexto("Só preços fixos") : "")}${kpi(traduzirTexto("Lucro potencial"), incompleto || variavel ? 'A confirmar' : valorPrivado(brl(tv - tc)), incompleto || variavel ? '' : valorPrivado('Margem ' + fmtPct(pct(tv - tc, tv))))}</div>
      <div class="card mt"><table class="t"><thead><tr><th>${traduzirTextoHtml("Categoria")}</th><th class="right">${traduzirTextoHtml("Unidades")}</th><th class="right">${traduzirTextoHtml("Custo")}</th><th class="right">${traduzirTextoHtml("Venda")}</th><th class="right">${traduzirTextoHtml("Lucro potencial")}</th></tr></thead><tbody>${Object.entries(cats).sort((a, b) => b[1].custo - a[1].custo).map(([k, c]) => `<tr><td>${esc(k)}</td><td class="right">${c.q}</td><td class="right num">${valorPrivado(brl(c.custo))}${c.incompleto ? ' · parcial' : ''}</td><td class="right num">${c.variavel ? traduzirTextoHtml("A confirmar") : brl(c.venda)}</td><td class="right num pos">${c.incompleto || c.variavel ? 'A confirmar' : valorPrivado(brl(c.venda - c.custo))}</td></tr>`).join('')}</tbody></table></div>`;
    }
    return `<div class="toolbar"><div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${estUI.tab === k ? 'on' : ''}" data-act="estTab" data-t="${k}">${l}</button>`).join('')}</div>
      <div class="sp"></div>${srv.on && isAdmin() ? ("<button class=\"btn\" data-act=\"inventarioAbrir\">" + traduzirTextoHtml("Contagem de inventário") + "</button>") : ''}</div>${body}`;
  }
};
ACT.estTab = el => { estUI.tab = el.dataset.t; render(); };
IN.estBusca = el => { estUI.busca = el.value; $('#est-mov').innerHTML = movTable(estMovFiltrados()); };
CH.estTipo = el => { estUI.tipo = el.value; $('#est-mov').innerHTML = movTable(estMovFiltrados()); };
ACT.copiarRepor = () => {
  const list = state.produtos.filter(p => p.ativo && !semContagemFisica(p) && p.estoque <= p.estoqueMin);
  const txt = `Pedido ${state.config.loja.nome} (${fmtKey(dayKey())}):\n` + list.map(p => `• ${Math.max(p.estoqueMin * 2 - p.estoque, 1)}x ${nomeProduto(p)}`).join('\n');
  navigator.clipboard.writeText(txt).then(() => toast(traduzirTexto("Lista copiada. Cole no WhatsApp do fornecedor."), 'ok'), () => toast(traduzirTexto("Não foi possível copiar"), 'bad'));
};

// ===================== CLIENTES =====================
const cliUI = { busca: '', filtro: 'todos' };
let cliAfter = null;
function cliTable() {
  const t = norm(cliUI.busca), dq = digits(cliUI.busca);
  const stats = {}; state.vendas.forEach(v => { if (v.status === 'ok' && v.clienteId) { const s = stats[v.clienteId] = stats[v.clienteId] || { n: 0, tot: 0, ult: '' }; s.n++; s.tot += v.total; if (v.data > s.ult) s.ult = v.data; } });
  let list = state.clientes.filter(c => !t || norm(c.nome).includes(t) || (dq && (digits(c.telefone).includes(dq) || digits(c.cpf).includes(dq))));
  if (cliUI.filtro === 'devedores') list = list.filter(c => saldoFiado(c.id) > 0);
  list.sort((a, b) => a.nome.localeCompare(b.nome));
  if (!list.length) return ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum cliente encontrado.") + "</div>");
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Cliente")}</th><th>${traduzirTextoHtml("Telefone")}</th><th>CPF</th><th class="right">${traduzirTextoHtml("Compras")}</th><th class="right">${traduzirTextoHtml("Total comprado")}</th><th>${traduzirTextoHtml("Última compra")}</th><th class="right">${traduzirTextoHtml("Crediário")}</th><th></th></tr></thead><tbody>
  ${list.map(c => { const s = stats[c.id] || { n: 0, tot: 0, ult: '' }; const sd = saldoFiado(c.id); return `<tr class="click" data-act="cliDet" data-id="${c.id}"><td><b>${esc(c.nome)}</b></td><td>${esc(c.telefone)}</td><td>${esc(c.cpf)}</td><td class="right">${s.n}</td><td class="right num">${brl(s.tot)}</td><td>${s.ult ? fmtD(s.ult) : '—'}</td><td class="right">${sd > 0 ? badge(brl(sd), 'red') : '—'}</td><td><div class="acts">${c.telefone ? `<button class="btn sm" data-act="cliWhats" data-id="${c.id}">WhatsApp</button>` : ''}</div></td></tr>`; }).join('')}
  </tbody><tfoot><tr><td colspan="8">${list.length} cliente(s)</td></tr></tfoot></table></div>`;
}
VIEWS.clientes = {
  title: 'Clientes', render() {
    const dev = state.clientes.filter(c => saldoFiado(c.id) > 0);
    return `<div class="toolbar"><input class="search" data-in="cliBusca" placeholder="${traduzirTextoHtml("Buscar por nome, telefone ou CPF")}" value="${esc(cliUI.busca)}" autocomplete="off">
      <div class="tabs"><button class="tab ${cliUI.filtro === 'todos' ? 'on' : ''}" data-act="cliFiltro" data-f="todos">${traduzirTextoHtml("Todos")} <em>${state.clientes.length}</em></button><button class="tab ${cliUI.filtro === 'devedores' ? 'on' : ''}" data-act="cliFiltro" data-f="devedores">${traduzirTextoHtml("Com crediário em aberto")} <em>${dev.length}</em></button></div>
      <div class="sp"></div><button class="btn" data-act="exportCli">${traduzirTextoHtml("Exportar")}</button><button class="btn primary" data-act="novoCliente">${traduzirTextoHtml("+ Novo cliente")}</button></div>
      <div class="card" id="cli-table">${cliTable()}</div>`;
  }
};
IN.cliBusca = el => { cliUI.busca = el.value; $('#cli-table').innerHTML = cliTable(); };
ACT.cliFiltro = el => { cliUI.filtro = el.dataset.f; render(); };
ACT.cliWhats = el => { const c = cliById(+el.dataset.id); whats(c.telefone, `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${state.config.loja.nome}.`); };
ACT.exportCli = () => download(`clientes-${dayKey()}.csv`, toCSV([['nome', 'telefone', 'cpf', 'email', 'nascimento', 'endereco', 'saldo_crediario'], ...state.clientes.map(c => [c.nome, c.telefone, c.cpf, c.email, fmtKey(c.nascimento), c.endereco, moneyIn(saldoFiado(c.id))])]));
function clienteModal(id, after = null, pre = {}) {
  const c = id ? cliById(id) : pre;
  cliAfter = after;
  openModal({ title: id ? 'Editar cliente' : 'Novo cliente', size: 'md', html: `<form data-form="cliente" data-id="${id || ''}"><div class="modal-b"><div class="form-grid">
    ${fld(traduzirTexto("Nome completo *"), 'nome', c.nome, 'c12', 'required autofocus')}${fld(traduzirTexto("Telefone / WhatsApp"), 'telefone', c.telefone, 'c6', 'data-in="fone" inputmode="tel" placeholder="(77) 90000-0000"')}${fld('CPF / CNPJ', 'cpf', c.cpf, 'c6', 'data-in="cpf" inputmode="numeric"')}
    ${fld(traduzirTexto("E-mail"), 'email', c.email, 'c6', 'type="email"')}${fld(traduzirTexto("Data de nascimento"), 'nascimento', c.nascimento, 'c6', 'type="date"')}${fld(traduzirTexto("Endereço"), 'endereco', c.endereco, 'c12')}${area(traduzirTexto("Observações"), 'obs', c.obs, 'c12', 'rows="2"')}
    ${fld(traduzirTexto("Limite de crediário (R$)"), 'limiteCrediario', c.limiteCrediario == null ? '' : moneyIn(c.limiteCrediario),
      'c6', 'inputmode="decimal" placeholder="Sem limite definido"')}
  </div></div>${foot(traduzirTexto("Salvar"))}</form>` });
}
FORMS.cliente = f => {
  const d = formData(f); const id = +f.dataset.id || null;
  if (!d.nome.trim()) return toast(traduzirTexto("Informe o nome"), 'warn');
  if (d.cpf && state.clientes.some(c => c.id !== id && c.cpf && digits(c.cpf) === digits(d.cpf))) return toast(traduzirTexto("Já existe cliente com esse CPF"), 'bad');
  const limite = d.limiteCrediario.trim();
  if (limite && !/^\d+(?:[,.]\d{1,2})?$/.test(limite)) return toast(traduzirTexto("Confira o limite de crediário."), 'warn');
  d.limiteCrediario = limite ? parseMoney(limite) : null;
  d.nome = d.nome.trim();
  let c;
  if (id) { c = cliById(id); Object.assign(c, d); delete c.exemplo; }
  else { c = { id: nextId('clientes'), criado: nowISO(), ...d }; state.clientes.push(c); }
  save(); const a = cliAfter; cliAfter = null; closeModal(); toast(traduzirTexto("Cliente salvo"), 'ok');
  if (a) a(c.id); else render();
};
ACT.cliDet = el => clienteDetalhe(+el.dataset.id);
function clienteDetalhe(id) {
  const c = cliById(id);
  const vendas = state.vendas.filter(v => v.clienteId === id).reverse();
  const oss = state.os.filter(o => o.clienteId === id).reverse();
  const fi = state.fiado.filter(f => f.clienteId === id);
  const saldo = saldoFiado(id);
  const parcelas = crediarioLoja.pendencias(state.fiado, id);
  let run = 0; const ext = fi.map(f => { run += f.tipo === 'debito' ? f.valor : -f.valor; return { ...f, saldo: run }; }).reverse();
  openModal({ title: esc(c.nome), size: 'lg', html: `<div class="modal-b">
    <p class="muted">${esc([c.telefone, c.cpf && 'CPF ' + c.cpf, c.email, c.nascimento && 'Nasc. ' + fmtKey(c.nascimento)].filter(Boolean).join(' · ') || 'Sem dados de contato')}${c.endereco ? '<br>' + esc(c.endereco) : ''}${c.obs ? '<br><i>' + esc(c.obs) + '</i>' : ''}</p>
    <div class="grid g4">${kpi(traduzirTexto("Total comprado"), brl(sum(vendas.filter(v => v.status === 'ok'), v => v.total)))}${kpi(traduzirTexto("Compras"), vendas.filter(v => v.status === 'ok').length)}${kpi(traduzirTexto("Ordens de serviço"), oss.length)}${kpi(traduzirTexto("Deve no crediário"), brl(saldo), '', saldo > 0 ? 'dark' : '')}</div>
    ${parcelas.length ? `<div class="sect"><h3>${traduzirTextoHtml("Parcelas do crediário")}</h3><table class="t"><thead><tr><th>${traduzirTextoHtml("Compra")}</th><th>${traduzirTextoHtml("Parcela")}</th><th>${traduzirTextoHtml("Vencimento")}</th><th class="right">${traduzirTextoHtml("Valor")}</th><th class="right">${traduzirTextoHtml("Pago")}</th><th class="right">${traduzirTextoHtml("Saldo")}</th></tr></thead><tbody>${parcelas.map(p => `<tr><td>${esc(vendas.find(v => v.id === p.vendaId)?.num ?? '—')}</td><td>${p.numero}</td><td>${p.vencimento ? fmtKey(p.vencimento) : '—'}</td><td class="right num">${brl(p.valor)}</td><td class="right num">${brl(p.valor - p.saldo)}</td><td class="right num">${brl(p.saldo)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="sect mt2"><h3>${traduzirTextoHtml("Compras")}</h3>${vendas.length ? `<table class="t"><tbody>${vendas.slice(0, 30).map(v => `<tr class="click" data-act="vendaDet" data-id="${v.id}"><td>Nº ${pad(v.num, 6)}</td><td>${fmtDT(v.data)}</td><td>${esc(v.itens.map(i => i.nome).join(', ').slice(0, 70))}</td><td>${v.status === 'ok' ? '' : badge('cancelada', 'red')}</td><td class="right num b">${brl(v.total)}</td></tr>`).join('')}</tbody></table>` : ("<div class=\"muted\">" + traduzirTextoHtml("Nenhuma compra.") + "</div>")}</div>
    <div class="sect"><h3>${traduzirTextoHtml("Assistência técnica")}</h3>${oss.length ? `<table class="t"><tbody>${oss.map(o => `<tr class="click" data-act="osAbrir" data-id="${o.id}"><td>OS ${pad(o.num, 4)}</td><td>${fmtD(o.data)}</td><td>${esc(o.aparelho.marca + ' ' + o.aparelho.modelo)}</td><td>${badge(traduzirTexto(o.status), OS_COR[o.status])}</td><td class="right num">${brl(osTotais(o).total)}</td></tr>`).join('')}</tbody></table>` : ("<div class=\"muted\">" + traduzirTextoHtml("Nenhuma OS.") + "</div>")}</div>
    ${ext.length ? `<div class="sect"><h3>${traduzirTextoHtml("Extrato do crediário")}</h3><table class="t"><thead><tr><th>${traduzirTextoHtml("Data")}</th><th>${traduzirTextoHtml("Descrição")}</th><th class="right">${traduzirTextoHtml("Valor")}</th><th class="right">${traduzirTextoHtml("Saldo")}</th></tr></thead><tbody>${ext.map(f => `<tr><td>${fmtDT(f.data)}</td><td>${f.tipo === 'debito' ? 'Compra' : 'Pagamento'}${f.forma ? ' · ' + FORMAS[f.forma] : ''} ${esc(f.obs ? '· ' + f.obs : '')}</td><td class="right num ${f.tipo === 'debito' ? 'neg' : 'pos'}">${f.tipo === 'debito' ? '+' : '−'}${brl(f.valor)}</td><td class="right num">${brl(f.saldo)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  </div><div class="modal-f"><button class="btn" data-act="cliEdit" data-id="${id}">${traduzirTextoHtml("Editar")}</button>${c.telefone ? `<button class="btn" data-act="cliWhats" data-id="${id}">WhatsApp</button>` : ''}${saldo > 0 && c.telefone ? `<button class="btn" data-act="cliCobrar" data-id="${id}">${traduzirTextoHtml("Lembrete de pagamento")}</button>` : ''}<button class="btn" data-act="cliNovaOS" data-id="${id}">${traduzirTextoHtml("Nova OS")}</button><div class="sp"></div>${saldo > 0 ? `<button class="btn primary" data-act="receberModal" data-id="${id}">${traduzirTextoHtml("Receber crediário")}</button>` : ''}${isAdmin() && !vendas.length && !oss.length && !fi.length ? `<button class="btn link-danger" data-act="cliDel" data-id="${id}">${traduzirTextoHtml("Excluir")}</button>` : ''}</div>` });
}
ACT.cliEdit = el => { const id = +el.dataset.id; clienteModal(id, () => { closeModal(); render(); clienteDetalhe(id); }); };
ACT.cliNovaOS = el => { closeAllModals(); osNovo(+el.dataset.id); };
ACT.cliCobrar = el => revisarCobrancaCrediario(el);
ACT.cliDel = async el => { const id = +el.dataset.id; if (await confirmDialog(traduzirTexto("Excluir este cliente?"), { ok: 'Excluir', danger: true })) { state.clientes = state.clientes.filter(c => c.id !== id); save(); closeAllModals(); render(); } };
ACT.receberModal = el => {
  if (!caixaAberto()) return toast(traduzirTexto("Abra o caixa para receber pagamentos"), 'warn');
  const c = cliById(+el.dataset.id); const saldo = saldoFiado(c.id);
  const parcelas = crediarioLoja.pendencias(state.fiado, c.id).filter(p => p.saldo > 0);
  openModal({ title: traduzirTexto("Receber crediário"), size: 'sm', html: `<form data-form="receber" data-id="${c.id}"><div class="modal-b"><p><b>${esc(c.nome)}</b><br><span class="muted">Saldo devedor: ${brl(saldo)}</span></p><div class="form-grid">
    ${moneyFld(traduzirTexto("Valor recebido *"), 'valor', saldo, 'c12', 'autofocus')}${sel(traduzirTexto("Forma de pagamento"), 'forma', [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['debito', 'Débito'], ['credito', 'Crédito']], 'dinheiro', 'c12')}${fld(traduzirTexto("Observação"), 'obs', '', 'c12')}
    ${sel(traduzirTexto("Parcela"), 'parcela', [['', 'Abater das pendências em ordem de vencimento'], ...parcelas.map(p => [
      p.fiadoId + '/' + p.numero, (p.vencimento ? fmtKey(p.vencimento) : 'Sem vencimento') + ' · ' + brl(p.saldo),
    ])], '', 'c12', 'data-ch="parcelaReceber"')}
  </div></div>${foot(traduzirTexto("Registrar recebimento"))}</form>` });
};
CH.parcelaReceber = el => {
  const [fiadoId, numero] = el.value.split('/').map(Number);
  const p = crediarioLoja.pendencias(state.fiado, +el.form.dataset.id).find(p => p.fiadoId === fiadoId && p.numero === numero);
  if (p) el.form.valor.value = moneyIn(p.saldo);
};
FORMS.receber = f => {
  const c = cliById(+f.dataset.id); const d = formData(f); const v = parseMoney(d.valor); const saldo = saldoFiado(c.id);
  if (v <= 0) return toast(traduzirTexto("Informe o valor"), 'warn');
  if (v > saldo) return toast(`Valor maior que o saldo devedor (${brl(saldo)})`, 'warn');
  const cx = caixaAberto(); const data = nowISO();
  if (!cx) return toast(traduzirTexto("Abra o caixa para receber pagamentos."), 'warn');
  const [fiadoId, parcela] = d.parcela.split('/').map(Number);
  if (d.parcela) {
    const p = crediarioLoja.pendencias(state.fiado, c.id).find(p => p.fiadoId === fiadoId && p.numero === parcela);
    if (!p || v > p.saldo) return toast(traduzirTexto("Confira o saldo da parcela escolhida."), 'warn');
  }
  const rec = { id: nextId('fiado'), clienteId: c.id, data, tipo: 'pagamento', valor: v, forma: d.forma, obs: d.obs.trim(),
    userId: user.id, fiadoId: d.parcela ? fiadoId : null, parcela: d.parcela ? parcela : null };
  state.fiado.push(rec);
  cx.movs.push({ tipo: 'recebimento', forma: d.forma, valor: v, obs: `Crediário: ${c.nome}`, data, userId: user.id, clienteId: c.id });
  save(); closeAllModals(); render();
  openModal({ title: traduzirTexto("Recebimento registrado"), size: 'sm', html: `<div class="modal-b center"><div class="ok-ico">✓</div><h2>${brl(v)} recebido</h2><p class="muted">Novo saldo de ${esc(c.nome)}: ${brl(saldoFiado(c.id))}</p></div><div class="modal-f col"><button class="btn primary" data-act="printRecibo" data-id="${rec.id}">${traduzirTextoHtml("Imprimir recibo")}</button><button class="btn" data-act="closeModal">OK</button></div>` });
};
ACT.printRecibo = el => {
  const r = state.fiado.find(x => x.id === +el.dataset.id); const c = cliById(r.clienteId);
  printHTML(`${lojaHeaderCupom()}<div class="c b">${traduzirTextoHtml("RECIBO DE PAGAMENTO")}</div><div class="c">${fmtDT(r.data)}</div><div class="hr"></div><div>Recebemos de ${esc(c.nome)}${c.cpf ? ', CPF ' + esc(c.cpf) : ''}, a quantia de</div><div class="c big">${brl(r.valor)}</div><div>referente a pagamento de crediário (${FORMAS[r.forma]}).</div>${r.obs ? `<div>Obs: ${esc(r.obs)}</div>` : ''}<div class="hr"></div><div class="row"><span>${traduzirTextoHtml("Saldo restante")}</span><span>${brl(saldoFiado(c.id))}</span></div><br><br><div class="c">_____________________________</div><div class="c">${esc(state.config.loja.nome)}</div><div class="c sm">${traduzirTextoHtml("NÃO É DOCUMENTO FISCAL")}</div>`);
};

// ===================== ASSISTÊNCIA TÉCNICA (OS) =====================
const osUI = { tab: 'ativas', busca: '' };
let osDraft = null;
let osSessao = null;
/* INÍCIO DO CATÁLOGO GERADO */
const OS_CATALOGO = {
  "Apple": [
    "iPhone SE",
    "iPhone XR",
    "iPhone 11",
    "iPhone 12",
    "iPhone 13",
    "iPhone 14",
    "iPhone 15",
    "iPhone 16",
    "iPhone 16e",
    "iPhone 17"
  ],
  "Samsung": [
    "Galaxy A14",
    "Galaxy A15",
    "Galaxy A16",
    "Galaxy A25",
    "Galaxy A35",
    "Galaxy A55",
    "Galaxy S22",
    "Galaxy S23",
    "Galaxy S24",
    "Galaxy S25"
  ],
  "Motorola": [
    "Moto E13",
    "Moto G14",
    "Moto G24",
    "Moto G34",
    "Moto G54",
    "Moto G84",
    "Edge 40",
    "Edge 50"
  ],
  "Xiaomi": [
    "Xiaomi 12",
    "Xiaomi 13",
    "Xiaomi 14",
    "Xiaomi 15"
  ],
  "Redmi": [
    "Redmi 12",
    "Redmi 13C",
    "Redmi 14C",
    "Redmi Note 12",
    "Redmi Note 13",
    "Redmi Note 14"
  ],
  "POCO": [
    "POCO C65",
    "POCO X5",
    "POCO X6",
    "POCO X7",
    "POCO F5",
    "POCO F6",
    "POCO F7"
  ],
  "LG": [
    "K41S",
    "K51S",
    "K61",
    "Velvet"
  ],
  "ASUS": [
    "Zenfone 9",
    "Zenfone 10",
    "ROG Phone 8"
  ],
  "realme": [
    "C55",
    "C67",
    "C75",
    "12 Pro",
    "13 Pro"
  ],
  "Nokia": [
    "C32",
    "G42"
  ],
  "Huawei": [
    "P30",
    "P40",
    "P60 Pro"
  ],
  "HONOR": [
    "HONOR 90",
    "HONOR 200"
  ],
  "Google": [
    "Pixel 7",
    "Pixel 8",
    "Pixel 8a",
    "Pixel 9",
    "Pixel 9a"
  ]
};
const OS_MARCAS_RAPIDAS = ['Samsung', 'Apple', 'Motorola', 'Xiaomi', 'Redmi', 'POCO', 'LG', 'ASUS', 'realme', 'Nokia', 'Huawei', 'HONOR', 'Google'];
const osOrdemModelo = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
const osMarcaChave = s => norm(s).trim().replace(/[^\p{L}\p{N}]/gu, '');
let osSeletor = null;

function osCampoCatalogo(campo, valor) {
  const marca = campo === 'marca';
  return `<div class="field c4"><label for="os-ap-${campo}">${marca ? 'Marca' : 'Modelo *'}</label><div class="os-catalogo-campo">
    <input id="os-ap-${campo}" name="ap_${campo}" value="${esc(valor)}" autocomplete="off" placeholder="${marca ? 'Selecione a marca' : 'Selecione o modelo'}">
    <button type="button" class="btn sm os-catalogo-abrir" data-act="osAbrirCatalogo" data-campo="${campo}" aria-label="${marca ? 'Selecionar marca' : 'Selecionar modelo'}" aria-haspopup="dialog"><span aria-hidden="true">▾</span></button>
  </div></div>`;
}

function osDadosCatalogo(campo, aparelho, cadastrados = []) {
  const marcas = new Map(), modelos = new Map();
  const marcaAtual = osMarcaChave(aparelho.marca);
  const guardar = (lista, nome, detalhe = '') => {
    const chave = norm(nome).trim();
    if (chave && !lista.has(chave)) lista.set(chave, { nome, detalhe, busca: norm(nome + ' ' + detalhe) });
  };
  const celular = aparelho.tipo === 'Celular';
  const marcasCatalogo = celular ? Object.keys(OS_CATALOGO) : [];
  const marcaCanonica = marcasCatalogo.find(m => osMarcaChave(m) === marcaAtual);
  const marca = marcaCanonica || aparelho.marca;
  if (campo === 'marca' && celular) {
    for (const m of OS_MARCAS_RAPIDAS) if (Object.hasOwn(OS_CATALOGO, m)) guardar(marcas, m, m === 'Apple' ? 'iPhone' : '');
  }
  for (const a of [...cadastrados, ...state.os.slice().reverse().map(o => o.aparelho)]) {
    if (!a || (a.tipo || 'Celular') !== aparelho.tipo) continue;
    if (campo === 'marca') {
      const canonica = marcasCatalogo.find(m => osMarcaChave(m) === osMarcaChave(a.marca));
      if (a.marca) guardar(marcas, canonica || a.marca, (canonica || a.marca) === 'Apple' ? 'iPhone' : '');
    } else if (a.modelo && a.marca && osMarcaChave(a.marca) === marcaAtual) guardar(modelos, a.modelo);
  }
  if (campo === 'marca') {
    for (const m of marcasCatalogo.slice().sort(osOrdemModelo.compare)) guardar(marcas, m);
    return [...marcas.values()];
  }
  const familias = marca === 'Xiaomi' ? ['Xiaomi', 'Redmi', 'POCO'] : [marca];
  const resultados = celular ? familias.flatMap(m => Object.hasOwn(OS_CATALOGO, m) ? OS_CATALOGO[m] : []) : [];
  const nome = item => typeof item === 'string' ? item : item[0];
  resultados.sort((a, b) => (marca === 'Apple' ? -1 : 1) * osOrdemModelo.compare(nome(a), nome(b)));
  for (const item of resultados) guardar(modelos, nome(item), typeof item === 'string' ? '' : item[1].join(' · '));
  return [...modelos.values()];
}

function osCatalogoResultados() {
  const seletor = osSeletor;
  const texto = $('#os-catalogo-busca').value.trim().slice(0, 100);
  const q = norm(texto);
  const termos = q.split(/\s+/).filter(Boolean);
  const encontrados = termos.length ? seletor.opcoes.filter(o => termos.every(t => o.busca.includes(t))) : seletor.opcoes;
  if (q) encontrados.sort((a, b) => {
    const peso = o => norm(o.nome) === q ? 0 : o.detalhe.split(' · ').some(c => norm(c) === q) ? 1 : norm(o.nome).startsWith(q) ? 2 : 3;
    return peso(a) - peso(b);
  });
  seletor.visiveis = encontrados.slice(0, seletor.limite);
  const manual = !seletor.listaDoProduto && texto && !encontrados.some(o => norm(o.nome) === q);
  $('#os-catalogo-itens').innerHTML = seletor.visiveis.map((o, i) => `<button type="button" class="pick os-catalogo-opcao" data-act="osCatalogoEscolher" data-i="${i}"><div><b>${esc(o.nome)}</b>${o.detalhe ? `<small>${esc(o.detalhe)}</small>` : ''}</div></button>`).join('') ||
    `<div class="empty">${q ? 'Nenhum resultado para esta busca.' : 'Ainda não há opções para este aparelho.'}</div>`;
  $('#os-catalogo-contagem').textContent = encontrados.length ? `Mostrando ${seletor.visiveis.length} de ${encontrados.length}` : '';
  $('#os-catalogo-manual').hidden = !manual;
  $('#os-catalogo-manual').textContent = manual ? `Usar “${texto}”` : '';
  $('#os-catalogo-mais').hidden = encontrados.length <= seletor.limite;
}

function osAbrirCatalogo(campo) {
  if (!osSessao || osSessao.ocupado || !['marca', 'modelo'].includes(campo)) return;
  osSync();
  const aparelho = osDraft.aparelho;
  if (campo === 'modelo' && !aparelho.marca) return osAbrirCatalogo('marca');
  const sessao = osSessao;
  abrirSeletorAparelho(campo, aparelho, () => osSessao === sessao, nome => {
    if (campo === 'marca' && osMarcaChave(aparelho.marca) !== osMarcaChave(nome)) aparelho.modelo = '';
    aparelho[campo] = nome;
    osRerender();
    if (campo === 'marca') osAbrirCatalogo('modelo');
  });
}

function abrirSeletorAparelho(campo, aparelho, ativo, aplicar, cadastrados, listaDoProduto) {
  const opcoes = listaDoProduto ? listaDoProduto.map(nome => ({ nome, detalhe: '', busca: norm(nome) })) :
    osDadosCatalogo(campo, aparelho, cadastrados);
  const seletor = osSeletor = { ativo, aplicar, opcoes, listaDoProduto, visiveis: [], limite: 60 };
  const titulo = campo === 'marca' ? traduzirTextoHtml('Escolher marca') : traduzirTextoHtml('Escolher modelo') +
    (aparelho.marca ? ' · ' + esc(aparelho.marca) : '');
  const codigos = campo === 'modelo' && seletor.opcoes.some(o => o.detalhe);
  openModal({
    title: titulo, size: 'md',
    html: `<form data-form="osCatalogo"><div class="modal-b os-catalogo-modal"><div class="field"><label for="os-catalogo-busca">${traduzirTextoHtml(campo === 'marca' ? 'Buscar marca' : codigos ? 'Buscar modelo ou código' : 'Buscar modelo')}</label>
      <input id="os-catalogo-busca" maxlength="100" autocomplete="off" data-in="osCatalogo" autofocus></div>
      <p class="muted small" id="os-catalogo-contagem" aria-live="polite"></p><div class="pick-list os-catalogo-itens" id="os-catalogo-itens"></div>
      <button type="button" class="btn sm ghost" id="os-catalogo-mais" data-act="osCatalogoMais" hidden>${traduzirTextoHtml("Mostrar mais")}</button></div>
      <div class="modal-f"><button type="button" class="btn" data-act="closeModal">${traduzirTextoHtml("Voltar")}</button><button type="button" class="btn primary" id="os-catalogo-manual" data-act="osCatalogoManual" hidden></button></div></form>`,
    onOpen: osCatalogoResultados,
    onClose: () => { if (osSeletor === seletor) osSeletor = null; },
  });
}

function osCatalogoAplicar(nome) {
  const seletor = osSeletor;
  if (!seletor || !seletor.ativo() || !nome || (seletor.listaDoProduto && !seletor.listaDoProduto.includes(nome))) return;
  closeModal();
  seletor.aplicar(nome);
}

function prodSugerirNome(f) {
  const marca = f.marca.value.trim(), modelo = f.modelo.value.trim();
  if (!marca || !modelo || (f.nome.value.trim() && f.nome.value !== f.nome.dataset.sugerido)) return;
  f.nome.value = f.nome.dataset.sugerido = marca === 'Apple' || norm(modelo).startsWith(norm(marca) + ' ') ? modelo : marca + ' ' + modelo;
}
CH.prodIdentificarModelo = el => prodSugerirNome(el.form);
ACT.prodSelecionarMarca = ACT.prodSelecionarModelo = el => {
  const f = el.closest('form');
  const aparelho = { tipo: 'Celular', marca: f.marca.value.trim() };
  const cadastrados = state.produtos.map(p => ({ tipo: 'Celular', marca: p.marca, modelo: p.modelo }));
  const ativo = () => f.isConnected && !f.closest('.saindo');
  const selecionarModelo = () => abrirSeletorAparelho('modelo', aparelho, ativo, modelo => {
    f.marca.value = aparelho.marca;
    f.modelo.value = modelo;
    prodSugerirNome(f);
    f.modelo.focus();
  }, cadastrados);
  if (aparelho.marca && el.dataset.act === 'prodSelecionarModelo') selecionarModelo();
  else abrirSeletorAparelho('marca', aparelho, ativo, marca => {
    aparelho.marca = marca;
    selecionarModelo();
  }, cadastrados);
};
ACT.osAbrirCatalogo = el => osAbrirCatalogo(el.dataset.campo);
IN.osCatalogo = () => { osSeletor.limite = 60; osCatalogoResultados(); $('#os-catalogo-itens').scrollTop = 0; };
ACT.osCatalogoMais = () => { osSeletor.limite += 60; osCatalogoResultados(); };
ACT.osCatalogoEscolher = el => osCatalogoAplicar(osSeletor?.visiveis[Number(el.dataset.i)]?.nome);
ACT.osCatalogoManual = () => osCatalogoAplicar($('#os-catalogo-busca').value.trim().slice(0, 100));
FORMS.osCatalogo = () => {
  const q = $('#os-catalogo-busca').value.trim();
  const opcoes = osSeletor.visiveis;
  if (opcoes.length === 1 || (q && norm(opcoes[0]?.nome) === norm(q))) osCatalogoAplicar(opcoes[0].nome);
  else if (opcoes.length) $('#os-catalogo-itens button').focus();
  else if (q) osCatalogoAplicar(q);
};
const OS_FASES = { entrada: 'Entrada · como chegou', saida: 'Saída · como saiu' };
const OS_MAX_FOTOS = 8;
const OS_FOTO_NOME = /^[a-f0-9]{24}\.(webp|jpg|png)$/;
function osFotos(o, fase) {
  const fotos = o?.fotos?.[fase];
  return Array.isArray(fotos) ? fotos.filter(f => typeof f?.nome === 'string' && OS_FOTO_NOME.test(f.nome)) : [];
}
function osTotais(o) { const serv = sum(o.servicos, s => s.valor || 0); const pec = sum(o.pecas, p => (p.valor || 0) * (p.qtd || 1)); return { serv, pec, total: Math.max(0, serv + pec - (o.desconto || 0)) }; }
const aparelhoTxt = o => [o.aparelho.marca, o.aparelho.modelo].filter(Boolean).join(' ') || o.aparelho.tipo;
function osFiltradas(tab=osUI.tab) {
  const t = norm(osUI.busca);
  return state.os.filter(o => {
    if (tab === 'atrasadas') return osAtiva(o) && o.previsao && o.previsao < dayKey() &&
      (!t || norm(`${pad(o.num, 4)} ${cliById(o.clienteId)?.nome || ''} ${aparelhoTxt(o)} ${o.defeito}`).includes(t));
    if (tab === 'ativas' && !osAtiva(o)) return false;
    if (tab !== 'ativas' && tab !== 'todas' && o.status !== tab) return false;
    if (!t) return true;
    const c = cliById(o.clienteId) || {};
    return norm(`${pad(o.num, 4)} ${c.nome} ${c.telefone} ${o.aparelho.marca} ${o.aparelho.modelo} ${o.aparelho.imei || ''} ${o.aparelho.imei2 || ''} ${o.aparelho.serial || ''} ${o.defeito}`).includes(t);
  }).reverse();
}
const osTexto = (pt,en) => idiomaPdv === 'en' ? en : pt;
function modoQuadro() {
  if (osUI.quadro === undefined) {
    try { osUI.quadro = localStorage.getItem('zoom-os-quadro') === '1'; } catch { osUI.quadro=false; }
  }
  return osUI.quadro;
}
const temOrcamentoOS = o => o.servicos.some(s=>s.desc?.trim() || s.valor) || o.pecas.some(p=>p.prodId || p.desc?.trim() || p.valor);
ACT.novoOrcOS = () => osNovo(null,true);
ACT.filtroOrcOS = el => { osUI.filtroOrc = el.dataset.filtro; render(); };
function orcamentosOS() {
  const t=osTexto, filtro=osUI.filtroOrc || '';
  const lista=osFiltradas('todas').filter(temOrcamentoOS);
  const filtros=[['',t('Todos','All')],['Aguardando aprovação',t('Aguardando aprovação','Awaiting approval')],['Aprovada',t('Aprovada','Approved')],['Cancelada',t('Cancelada','Cancelled')]];
  return `<div class="toolbar">${osModos()}<div class="sp"></div><button class="btn primary" data-act="novoOrcOS">${t('+ Novo orçamento','+ New estimate')}</button></div>
    <p class="muted">${t('Cada orçamento fica na própria OS. Para orçar uma OS já aberta, edite os serviços e peças nela.','Each estimate belongs to its work order. For existing orders, edit their services and parts.')}</p>
    <div class="toolbar"><input class="search" data-in="osBusca" placeholder="${traduzirTextoHtml('Buscar OS, cliente, aparelho, IMEI ou série')}" value="${esc(osUI.busca)}"><div class="chips">
    ${filtros.map(([k,l])=>`<button class="chip ${k===filtro?'on':''}" data-act="filtroOrcOS" data-filtro="${k}">${l}<em>${lista.filter(o=>!k||o.status===k).length}</em></button>`).join('')}</div></div>
    <div id="os-table" class="os-orc-lista">${listaOrcOS()}</div>`;
}
function listaOrcOS(){
  const t=osTexto;
  return osFiltradas(osUI.filtroOrc || 'todas').filter(temOrcamentoOS).map(o=>{
    const c=cliById(o.clienteId), total=osTotais(o);
    return `<article class="card os-orc-card">
      <div class="row-flex"><b>OS ${pad(o.num,4)}</b><span class="muted small">${fmtD(o.data)}</span><div class="sp"></div>${badge(traduzirTexto(o.status),OS_COR[o.status])}</div>
      <strong>${esc(aparelhoTxt(o))}</strong><div>${esc(c?.nome || '—')}</div>
      <div class="muted small">${esc(o.defeito)}</div>
      <div class="small">${t('Serviços','Labor')} ${brl(total.serv)} · ${t('Peças','Parts')} ${brl(total.pec)}${o.desconto?' − '+brl(o.desconto):''}</div>
      <strong>${brl(total.total)}</strong>
      <div class="row-flex"><button class="btn sm" data-act="osAbrir" data-id="${o.id}">${t('Abrir OS','Open order')}</button><button class="btn sm primary" data-act="osOrcId" data-id="${o.id}">${t('Imprimir orçamento','Print estimate')}</button>
      ${c?.telefone && o.status==='Aguardando aprovação'?`<button class="btn sm" data-act="osWhatsId" data-id="${o.id}">WhatsApp</button>`:''}</div>
    </article>`;
  }).join('') || `<p class="muted">${t('Nenhum orçamento encontrado.','No estimates found.')}</p>`;
}

function osModos() {
  return '<div class="os-modos" role="group" aria-label="'+osTexto('Visualização','View')+'">'+
    ['lista','quadro','orcamentos'].map((m,i)=>'<button type="button" data-act="osModo" data-modo="'+m+'" aria-pressed="'+
      (i===2 ? !!osUI.orcamentos : !osUI.orcamentos && modoQuadro()===!!i)+'">'+(i===2?osTexto('Orçamentos','Estimates'):i?'Kanban':osTexto('Lista','List'))+'</button>').join('')+'</div>';
}
ACT.osModo = el => {
  osUI.orcamentos = el.dataset.modo === 'orcamentos';
  if (osUI.orcamentos) return render();
  osUI.quadro = el.dataset.modo === 'quadro';
  try { localStorage.setItem('zoom-os-quadro',osUI.quadro?'1':'0'); } catch {}
  render();
};
const etapasOS = OS_STATUS.filter(s=>!['Entregue','Cancelada'].includes(s));
function quadroOS(lista) {
  const hoje=dayKey(), t=osTexto;
  const etapas = osUI.tab==='todas' ? OS_STATUS : OS_STATUS.includes(osUI.tab) ? [osUI.tab] : etapasOS;
  const cores=['#3986ef','#7869db','#dc8c15','#13a89a','#d67038','#8559d6','#179bc7','#219663','#808694','#db5151'];
  const opcoes = etapasOS.map(s=>'<option value="'+esc(s)+'">'+esc(traduzirTexto(s))+'</option>').join('');
  const cartao = o => {
    const atraso=osAtiva(o) && o.previsao && o.previsao<hoje;
    const num=pad(o.num,4);
    return `<article class="os-cartao" data-os="${o.id}" data-origem="${esc(o.status)}" draggable="${osAtiva(o)}">
      <button class="os-ficha" data-act="osAbrir" data-id="${o.id}">
        <span><b>OS #${num}</b><small class="${atraso?'overdue':''}">${atraso?t('Atrasada · ','Late · '):''}${o.previsao ? fmtKey(o.previsao) : t('Sem prazo','No due date')}</small></span>
        <strong>${esc(aparelhoTxt(o))}</strong>
        <span>${esc(cliById(o.clienteId)?.nome || '—')}</span>
        <p>${esc(o.defeito)}</p>
        <small>${esc(o.tecnico || t('Sem técnico','Unassigned'))}</small>
      </button>
      ${osAtiva(o)?`<select data-ch="osMover" aria-label="${t('Mover OS','Move ticket')} ${num}"><option value="">${t('Mover para…','Move to…')}</option>${opcoes}</select>`:''}
    </article>`;
  };
  return `<div class="os-kbar"><span>${lista.length} OS · ${t('Arraste o cartão ou escolha “Mover para…”','Drag a card or select “Move to…”')}</span>
    ${etapas.length>1?`<div><button class="btn sm" data-act="osRolar" data-dir="-1" aria-label="${t('Etapa anterior','Previous stage')}">←</button>
    <button class="btn sm" data-act="osRolar" data-dir="1" aria-label="${t('Próxima etapa','Next stage')}">→</button></div>`:''}</div>
    <div class="os-quadro" tabindex="0" aria-label="Kanban">${etapas.map(s=>{
      const grupo=lista.filter(o=>o.status===s).sort((a,b)=>(a.previsao||'9999').localeCompare(b.previsao||'9999'));
      return `<section class="os-coluna" style="--etapa:${cores[OS_STATUS.indexOf(s)]}" data-etapa="${esc(s)}">
        <h3>${esc(traduzirTexto(s))}<span>${grupo.length}</span></h3>
        ${grupo.map(cartao).join('') || '<div class="os-vazia">'+t('Nenhuma OS','No tickets')+'</div>'}</section>`;
    }).join('')}</div>`;
}
ACT.osRolar = el => {
  const board=$('.os-quadro');
  board.scrollBy({left:(board.firstElementChild.offsetWidth+12)*Number(el.dataset.dir),behavior:'smooth'});
};
let osArraste=null;
function fimArrasteOS() {
  osArraste=null;
  document.querySelectorAll('.os-coluna.destino').forEach(el=>el.classList.remove('destino'));
}
document.addEventListener('dragstart',e=>{
  const cartao=e.target.closest?.('.os-cartao[draggable="true"]');
  if (!cartao || e.target.closest('select')) return;
  osArraste={...cartao.dataset};
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain','OS '+cartao.dataset.os);
});
document.addEventListener('dragend',fimArrasteOS);
document.addEventListener('dragover',e=>{
  if (!osArraste) return;
  const col=e.target.closest?.('.os-coluna');
  if (!col || !etapasOS.includes(col.dataset.etapa)) return;
  e.preventDefault();
  document.querySelectorAll('.os-coluna.destino').forEach(c=>{if(c!==col)c.classList.remove('destino');});
  col.classList.add('destino');
  const board=col.parentElement, r=board.getBoundingClientRect();
  if(e.clientX<r.left+36)board.scrollLeft-=30;
  else if(e.clientX>r.right-36)board.scrollLeft+=30;
});
document.addEventListener('drop',e=>{
  if (!osArraste) return;
  const etapa=e.target.closest?.('.os-coluna')?.dataset.etapa;
  const origem=osArraste;
  fimArrasteOS();
  if (etapa) { e.preventDefault(); moverOrdemOS(origem,etapa); }
});
CH.osMover = el => {
  const etapa=el.value;
  el.value='';
  return moverOrdemOS(el.closest('.os-cartao').dataset,etapa);
};
async function moverOrdemOS({os,origem}, destino) {
  if (!user || view!=='os' || !podeVerTela('os') || !etapasOS.includes(destino) || destino===origem) return;
  const antes=osById(+os), operador=user.id;
  if(!antes || !osAtiva(antes) || antes.status!==origem) return;
  const resposta=antes.respostaOrcamentoPortal?.data;
  if (destino==='Aprovada' && !await confirmDialog(osTexto('O cliente aprovou o orçamento da OS #','Has the customer approved ticket #')+pad(antes.num,4)+'?')) return;
  const o=osById(+os);
  if (!o || user?.id!==operador || !podeVerTela('os') || o.status!==origem || o.respostaOrcamentoPortal?.data!==resposta) {
    return toast(osTexto('A OS mudou. Confira antes de mover.','The ticket changed. Review it before moving.'),'warn');
  }
  const pos=$('.os-quadro')?.scrollLeft || 0;
  o.status=destino;
  (o.historico ||= []).push({data:nowISO(),status:destino,userId:user.id,obs:'Kanban'});
  save();
  if (OS_STATUS.includes(osUI.tab)) osUI.tab=destino;
  render();
  const board=$('.os-quadro');
  if (board) {
    board.scrollLeft=pos;
    board.querySelector('[data-os="'+o.id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  toast('OS #'+pad(o.num,4)+' · '+traduzirTexto(destino),'ok');
}


function osTable() {
  const list = osFiltradas(); const hoje = dayKey();
  if (modoQuadro()) return quadroOS(list);
  if (!list.length) return ("<div class=\"empty\">" + traduzirTextoHtml("Nenhuma ordem de serviço aqui.") + "</div>");
  return `<div class="tbl-wrap"><table class="t lista-movel ordens-movel"><thead><tr><th>OS</th><th>${traduzirTextoHtml("Entrada")}</th><th>${traduzirTextoHtml("Cliente")}</th><th>${traduzirTextoHtml("Aparelho")}</th><th>${traduzirTextoHtml("Defeito")}</th><th>Status</th><th>${traduzirTextoHtml("Previsão")}</th><th class="right">${traduzirTextoHtml("Valor")}</th></tr></thead><tbody>
  ${list.map(o => { const c = cliById(o.clienteId) || {}; const atraso = osAtiva(o) && o.previsao && o.previsao < hoje; return `<tr class="click" data-act="osAbrir" data-id="${o.id}"><td class="b" data-rotulo="OS">${pad(o.num, 4)}</td><td data-rotulo="${traduzirTextoHtml('Entrada')}">${fmtD(o.data)}</td><td>${esc(c.nome || '-')}<small>${esc(c.telefone || '')}</small></td><td>${esc(aparelhoTxt(o))}<small>${esc(o.aparelho.imei || '')}</small></td><td data-rotulo="${traduzirTextoHtml('Defeito')}">${esc(o.defeito.length > 50 ? o.defeito.slice(0, 50) + '…' : o.defeito)}</td><td>${badge(traduzirTexto(o.status), OS_COR[o.status])}</td><td class="${atraso ? 'overdue' : ''}" data-rotulo="${traduzirTextoHtml('Previsão')}">${o.previsao ? fmtKey(o.previsao) : '—'}${atraso ? ' (atrasada)' : ''}</td><td class="right num" data-rotulo="${traduzirTextoHtml('Valor')}">${brl(osTotais(o).total)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
VIEWS.os = {
  title: 'Assistência técnica', render() {
    if (osUI.orcamentos) return orcamentosOS();
    const cnt = s => state.os.filter(o => o.status === s).length;
    const pendencias = [['Aguardando aprovação','Aguardando aprovação'], ['Aguardando peça','Aguardando peça'],
      ['Em teste','Em teste'], ['Pronta','Pronta para retirada'],
      ['atrasadas','Atrasadas',state.os.filter(o => osAtiva(o) && o.previsao && o.previsao < dayKey()).length]];
    const tabs = [['ativas', 'Em andamento', state.os.filter(osAtiva).length], ...OS_STATUS.map(s => [s, s, cnt(s)]).filter(([, , n], i) => n || ['Pronta', 'Entregue'].includes(OS_STATUS[i])), ['todas', 'Todas', state.os.length]];
    return `<div class="toolbar"><input class="search" data-in="osBusca" placeholder="${traduzirTextoHtml("Buscar OS, cliente, aparelho, IMEI ou série")}" value="${esc(osUI.busca)}" autocomplete="off"><div class="sp"></div>${osModos()}<button class="btn primary" data-act="novaOS">${traduzirTextoHtml("+ Nova OS")}</button></div>
    <div class="os-pendencias">${pendencias.map(([k,l,n]) => `<button class="btn" data-act="osTab" data-t="${esc(k)}"
      aria-pressed="${osUI.tab === k}"><b>${n ?? cnt(k)}</b> ${l}</button>`).join('')}</div>
    <div class="chips" style="margin-bottom:16px">${tabs.filter(([k]) => !pendencias.some(([p]) => p === k)).map(([k, l, n]) => `<button class="chip ${osUI.tab === k ? 'on' : ''}" data-act="osTab" data-t="${esc(k)}">${esc(l)}<em>${n}</em></button>`).join('')}</div>
    <div class="card" id="os-table">${osTable()}</div>`;
  }
};
IN.osBusca = el => {
  osUI.busca = el.value;
  if (osUI.orcamentos) {
    const lista=osFiltradas('todas').filter(temOrcamentoOS);
    for (const el of $$('[data-act="filtroOrcOS"]')) {
      const filtro=el.dataset.filtro;
      el.querySelector('em').textContent=lista.filter(o=>!filtro || o.status===filtro).length;
    }
  }
  $('#os-table').innerHTML = osUI.orcamentos ? listaOrcOS() : osTable();
};
ACT.osTab = el => { osUI.tab = el.dataset.t; render(); };
function osNovo(clienteId = null, orcamento = false) {
  osDraft = { id: null, clienteId, aparelho: { tipo: 'Celular', marca: '', modelo: '', cor: '', imei: '', senha: '' }, defeito: '', checklist: {}, danos: [], acessorios: '', obsEntrada: '', laudo: '', servicos: [{ desc: '', valor: 0 }], pecas: [], desconto: 0, status: 'Aberta', tecnico: '', previsao: '', garantiaDias: state.config.garantiaOS, historico: [] };
  if (orcamento) osDraft.status = 'Aguardando aprovação';
  osModal(orcamento);
}
function garantiaOrigemOS(o) {
  const origem = o.garantiaOrigem;
  if (!origem) return '';
  return origem.osId ? 'OS ' + pad(origem.numero, 4) : 'Venda ' + pad(origem.numero, 6) + ' · item ' + (origem.indice + 1);
}
ACT.osAbrir = el => { const o = state.os.find(x => x.id === +el.dataset.id); if (!o) return; osDraft = clone(o); osModal(); };
function osModal(orcamento = false) {
  [ph3d.rx, ph3d.ry] = PH_VIEWS.front;
  const sessao = osSessao = { orcamento, fotos: new Map(), abort: new AbortController(), ocupado: '', usb: null,
    baseStatus: osDraft.status, baseIcloud: osDraft.icloud, baseFotos: Object.fromEntries(Object.keys(OS_FASES).map(f => [f, osFotos(osDraft, f)])) };
  openModal({
    title: orcamento ? osTexto('Novo orçamento de reparo','New repair estimate') : osDraft.id ? `${traduzirTextoHtml('Ordem de serviço')} Nº ${pad(osDraft.num, 4)}` : traduzirTextoHtml('Nova ordem de serviço'), size: 'xl',
    html: `<div class="modal-b ${orcamento?'os-orc-form':''}" id="os-body">${osBody()}</div><div class="modal-f" id="os-foot">${osFooter()}</div>`,
    onOpen: () => { osFotosMontar(); osSenhaMontar(); },
    onClose: () => {
      sessao.abort.abort();
      for (const f of sessao.fotos.values()) if (f.url) URL.revokeObjectURL(f.url);
      if (osSessao === sessao) osSessao = null;
    },
  });
}
function prodOptions(selId) { return state.produtos.filter(p => p.ativo || p.id === selId).sort((a, b) => (b.categoria === 'Peças') - (a.categoria === 'Peças') || nomeProduto(a).localeCompare(nomeProduto(b))).map(p => `<option value="${p.id}" ${p.id === selId ? 'selected' : ''}>${esc(nomeProduto(p))} · ${brl(p.preco)} (est. ${saldoExibido(p)})</option>`).join(''); }
const OS_TESTES_BANCADA = [
  'Confirmar o sintoma informado', 'Inspecionar o aparelho e registrar evidências',
  'Testar a função afetada', 'Repetir o teste após o reparo',
];
const OS_TRIAGEM = {
  Carga:'Compare com uma fonte e um cabo conhecidos. Verifique se o defeito ocorre também na conexão de dados.',
  Tela:'Separe falta de imagem de falha de toque. Verifique se o aparelho dá sinais de funcionamento.',
  Bateria:'Registre o percentual inicial, o tempo de uso em teste e se há desligamento sob carga.',
  'Câmera':'Teste separadamente a câmera frontal, as traseiras e o flash.',
  'Áudio':'Compare reprodução, chamadas, viva-voz e gravação para localizar a função afetada.',
  Energia:'Anote se o aparelho não dá sinais, para no logotipo ou reinicia. Registre em que condição isso ocorre.',
};
function osAssunto(defeito) {
  const t = norm(defeito);
  if (/carreg|conector|usb|lightning/.test(t)) return ['Carga', 'charging port'];
  if (/tela|touch|display|imagem/.test(t)) return ['Tela', 'screen'];
  if (/bateria|descarga/.test(t)) return ['Bateria', 'battery'];
  if (/camera|flash/.test(t)) return ['Câmera', 'camera'];
  if (/microfone|audio|som|alto.falante/.test(t)) return ['Áudio', 'speaker microphone'];
  if (/liga|reinici|aquec|curto/.test(t)) return ['Energia', 'power'];
  return ['', ''];
}
function osBancada(o) {
  const b = o.bancada || {};
  return `<div class="sect"><div class="os-foto-bar"><h3>${traduzirTextoHtml("Bancada")}</h3>
    <button class="btn sm" data-act="osApoio">${traduzirTextoHtml("Consultar guias e histórico")}</button></div>
    <p id="os-bancada-triagem" class="muted small">${esc(OS_TRIAGEM[osAssunto(o.defeito)[0]] || '')}</p>
    <div class="form-grid">
      ${OS_TESTES_BANCADA.map((t, i) => `<label class="chk c12"><input type="checkbox" data-os-bancada="${i}" ${b.testes?.includes(i) ? 'checked' : ''}>${esc(t)}</label>`).join('')}
      ${area(traduzirTexto("Testes e medições"), 'bancada_testes', b.medicoes, 'c12', 'rows="2" maxlength="3000"')}
      ${area(traduzirTexto("Causa confirmada"), 'bancada_causa', b.causa, 'c12', 'rows="2" maxlength="1000"')}
      ${area(traduzirTexto("Solução aplicada"), 'bancada_solucao', b.solucao, 'c12', 'rows="2" maxlength="1500"')}
    </div></div>`;
}
IN.osTriagem = el => { const painel = $('#os-bancada-triagem'); if (painel) painel.textContent = OS_TRIAGEM[osAssunto(el.value)[0]] || ''; };
const osChaveModelo = texto => norm(texto).replace(/[^a-z0-9]/g, '');
function osSemelhantes(o) {
  const modelo = osChaveModelo(o.aparelho.modelo);
  const [assunto] = osAssunto(o.defeito);
  const sintoma = norm(o.defeito).trim();
  return state.os.filter(x => x.id !== o.id && ['Pronta', 'Entregue'].includes(x.status) &&
    x.bancada?.causa && x.bancada?.solucao && osChaveModelo(x.aparelho?.modelo) === modelo &&
    (!o.aparelho.marca || osChaveModelo(x.aparelho?.marca) === osChaveModelo(o.aparelho.marca)))
    .sort((a,b) => {
      const relevancia = x => Number(Boolean(sintoma) && norm(x.defeito).trim() === sintoma) * 2 +
        Number(Boolean(assunto) && osAssunto(x.defeito)[0] === assunto);
      return relevancia(b) - relevancia(a) || b.id - a.id;
    }).slice(0,5);
}
ACT.osApoio = async () => {
  osSync();
  const o = clone(osDraft), sessao = osSessao, modelo = o.aparelho.modelo;
  if (!modelo) return toast(traduzirTexto("Selecione ou leia o modelo do aparelho primeiro."), 'warn');
  const [assunto, termo] = osAssunto(o.defeito);
  const buscar = (path) => fetch(path).then(r => r.ok ? r.json() : null).catch(() => null);
  const [iphone, acervo] = await Promise.all([buscar('/reparos-iphone.json'), buscar('/reparos-dados.json')]);
  if (sessao !== osSessao || modelo !== $('#os-ap-modelo')?.value.trim()) return;
  const chave = osChaveModelo(modelo);
  const ficha = iphone?.modelos.find(m => [m.nome, ...m.codigos, ...(m.aliases || [])].some(n => osChaveModelo(n) === chave));
  const marca = osChaveModelo(o.aparelho.marca);
  const gerais = (acervo || []).filter(d => (!marca || osChaveModelo(d.marca) === marca) &&
    [d.modelo,d.codigo].some(n => n && osChaveModelo(n) === chave));
  const prioridade = d => (d.assunto && assunto && norm(d.assunto).includes(norm(assunto)) ? 2 : 0) + (d.principal ? 1 : 0);
  const refs = ficha ? ficha.referencias.filter(r => ['manual','tutorial','diagnostico','defeito'].includes(r.tipo))
    .sort((a,b) => prioridade(b)-prioridade(a)) : gerais;
  const casos = osSemelhantes(o);
  const q = [o.aparelho.marca, modelo, termo].filter(Boolean).join(' ');
  const web = 'https://www.ifixit.com/Search?' + new URLSearchParams({ query:q });
  openModal({ title: 'Apoio de bancada · ' + modelo, size:'lg', html:`<div class="modal-b">
    <h3>Guias${assunto ? ' · ' + esc(assunto) : ''}</h3>
    ${refs.slice(0,8).map(r => `<div class="list-item"><div class="grow"><a target="_blank" rel="noopener noreferrer" href="${esc(r.url)}">${esc(r.titulo || r.modelo)}</a><small>${esc(r.fonte)}</small></div></div>`).join('') || ("<p class=\"muted\">" + traduzirTextoHtml("Nenhum material exato encontrado na biblioteca.") + "</p>")}
    <a class="btn sm" href="${esc(web)}" target="_blank" rel="noopener noreferrer">${traduzirTextoHtml("Buscar mais guias na iFixit")}</a>
    <h3 class="mt">${traduzirTextoHtml("Reparos anteriores da loja")}</h3>
    ${casos.map(x => `<div class="list-item"><div class="grow"><b>OS ${pad(x.num,4)} · ${esc(x.defeito)}</b>
      <small>Causa: ${esc(x.bancada.causa)}</small><small>Solução: ${esc(x.bancada.solucao)}</small></div></div>`).join('') || ("<p class=\"muted\">" + traduzirTextoHtml("Ainda não há casos concluídos com causa e solução para este modelo.") + "</p>")}
    </div><div class="modal-f"><button class="btn" data-act="closeModal">${traduzirTextoHtml("Voltar à OS")}</button></div>` });
};
const OS_FASE_DIAG = [['entrada','Entrada'],['saida','Saída']];
const OS_DIAG_TESTES = [
  ['liga','Liga e inicia','Verifique se inicia e permanece ligado.'],
  ['carga','Carregamento e USB','Use cabo e fonte de referência. Anote se o computador reconhece o aparelho.'],
  ['tela','Tela e toque','Confira imagem, brilho e resposta ao toque em toda a tela.'],
  ['bateria','Bateria','Anote o percentual inicial e observe se há desligamento durante o teste.'],
  ['camera','Câmeras e flash','Valide frontal, traseiras e flash separadamente.'],
  ['som','Áudio e microfone','Compare chamada, viva-voz, reprodução e gravação.'],
  ['biometria','Biometria','Teste Face ID, Touch ID ou leitor compatível com autorização do cliente.'],
  ['rede','Rede e conexões','Verifique Wi-Fi, Bluetooth e rede móvel conforme as funções disponíveis.'],
  ['botoes','Botões','Valide volume e liga/desliga.'],
];
const OS_DIAG_RESULTADOS = [['','Não testado'], ['ok','OK'], ['falha','Falhou'], ['na','Não se aplica']];
const OS_DIAG_ORIGENS = [['','Selecione a origem'], ['sistema','Leitura do sistema'], ['medicao','Medição manual'], ['observacao','Observação do técnico']];
const osDiagOpcoes = (lista, v) => lista.map(([id,nome]) => `<option value="${id}" ${id === (v || '') ? 'selected' : ''}>${nome}</option>`).join('');
function osDiagSituacao(a,b) {
  if (b?.resultado === 'falha') return a?.resultado === 'falha' ? 'Falha persiste' : 'Falhou na saída';
  if (b?.resultado === 'ok') return a?.resultado === 'falha' ? 'Corrigido' : 'Validado na saída';
  if (b?.resultado === 'na') return 'Não se aplica';
  return 'Pendente na saída';
}
function osDiagnosticoHTML(o) {
  const aval = o.avaliacoes || {};
  return `<div class="sect"><div class="os-foto-bar"><h3>${traduzirTextoHtml("Diagnóstico de entrada e saída")}</h3>
    <button class="btn sm" data-act="osLaudoEntrega" ${osSessao?.ocupado ? 'disabled' : ''}>${traduzirTextoHtml("Laudo de entrega")}</button></div>
    <p class="muted small">${traduzirTextoHtml("Use o mesmo roteiro antes e depois. Registre a origem de cada resultado.")}</p>
    ${OS_FASE_DIAG.map(([fase,rotulo]) => `<details class="os-diag-fase"><summary>${rotulo} · ${Object.values(aval[fase]?.testes || {}).filter(t => t.resultado).length} registrados</summary>
    ${aval[fase]?.laudoId ? `<button class="btn sm" data-act="dgLaudoId" data-id="${+aval[fase].laudoId}">${traduzirTextoHtml("Ver laudo Android desta etapa")}</button>` : ''}
    ${OS_DIAG_TESTES.map(([id,titulo,dica]) => {
      const t = aval[fase]?.testes?.[id] || {};
      return `<div class="os-diag-item" data-os-diag-fase="${fase}" data-os-diag-id="${id}">
        <div><b>${titulo}</b><small>${dica}</small></div>
        <select data-ch="osDiagComparar" data-os-diag="resultado" aria-label="Resultado de ${titulo} na ${rotulo}">${osDiagOpcoes(OS_DIAG_RESULTADOS,t.resultado)}</select>
        <select data-os-diag="origem" aria-label="Origem de ${titulo} na ${rotulo}">${osDiagOpcoes(OS_DIAG_ORIGENS,t.origem)}</select>
        <input data-os-diag="evidencia" maxlength="500" aria-label="Evidência de ${titulo} na ${rotulo}" placeholder="${traduzirTextoHtml("Evidência ou medição")}" value="${esc(t.evidencia || '')}">
      </div>`;
    }).join('')}</details>`).join('')}
    <details class="os-diag-fase"><summary>${traduzirTextoHtml("Comparativo")}</summary><div id="os-diag-comparativo">${osDiagComparativo(aval)}</div></details></div>`;
}
function osDiagComparativo(aval) {
  const resultado = t => OS_DIAG_RESULTADOS.find(([id]) => id === t?.resultado)?.[1] || 'Não testado';
  return `<table class="t"><thead><tr><th>${traduzirTextoHtml("Função")}</th><th>${traduzirTextoHtml("Entrada")}</th><th>${traduzirTextoHtml("Saída")}</th><th>${traduzirTextoHtml("Entrega")}</th></tr></thead><tbody>
    ${OS_DIAG_TESTES.map(([id,titulo]) => {
      const a = aval.entrada?.testes?.[id], b = aval.saida?.testes?.[id];
      return `<tr><td>${titulo}</td><td>${resultado(a)}</td><td>${resultado(b)}</td><td>${osDiagSituacao(a,b)}</td></tr>`;
    }).join('')}</tbody></table>`;
}
function osLerAvaliacoes(b,o) {
  const aval = {};
  for (const [fase] of OS_FASE_DIAG) {
    const anterior = o.avaliacoes?.[fase] || {};
    const testes = Object.fromEntries($$('[data-os-diag-fase="'+fase+'"]',b).map(l => {
      const resultado = $('[data-os-diag=resultado]',l).value;
      const origem = $('[data-os-diag=origem]',l).value;
      const evidencia = $('[data-os-diag=evidencia]',l).value.trim();
      const teste = { resultado, origem, evidencia };
      const salvo = anterior.testes?.[l.dataset.osDiagId];
      if (salvo?.laudoId && mesmoResultadoDiag(teste, salvo)) teste.laudoId = salvo.laudoId;
      return [l.dataset.osDiagId, teste];
    }).filter(([,v]) => v.resultado || v.evidencia));
    if (Object.keys(testes).length || anterior.laudoId) aval[fase] = {...anterior,testes};
  }
  return aval;
}
CH.osDiagComparar = el => {
  const linha = el.closest('[data-os-diag-fase]');
  const origem = $('[data-os-diag=origem]', linha);
  if (el.value && !origem.value) origem.value = 'observacao';
  const b = $('#os-body');
  $('#os-diag-comparativo').innerHTML = osDiagComparativo(osLerAvaliacoes(b,osDraft));
};
ACT.osLaudoEntrega = async () => {
  const o = await osPersist(); if (!o) return;
  osRerender();
  const a = o.avaliacoes || {};
  const c = cliById(o.clienteId);
  printHTML(`${lojaHeaderA4('LAUDO DE ENTREGA', 'OS Nº '+pad(o.num,4))}
    <div class="box"><b>${esc(c?.nome || '')}</b><p>${esc(aparelhoTxt(o))}</p></div>
    <div class="box"><b>${traduzirTextoHtml("Defeito relatado")}</b><p>${esc(o.defeito)}</p>
    <b>${traduzirTextoHtml("Causa confirmada")}</b><p>${esc(o.bancada?.causa || 'Não registrada')}</p>
    <b>${traduzirTextoHtml("Serviço executado")}</b><p>${esc(o.bancada?.solucao || o.laudo || 'Não registrado')}</p></div>
    ${osDiagComparativo(a)}`, 'a4');
};
function osLimparEnvioSenha(aparelho, guardada) {
  for (const campo of ['senhaTipo', 'senha', 'senhaPadrao', 'senhaEnvelope', 'senhaRemover']) delete aparelho[campo];
  aparelho.senhaGuardada = guardada;
}
async function osCifrarSenha(valor) {
  if (!srv.on || !globalThis.crypto?.subtle || !srv.bancoId) {
    throw new Error('Para guardar a senha, abra o Zoom PDV instalado ou acesse o servidor por HTTPS.');
  }
  const texto = new TextEncoder().encode(String(valor.texto || ''));
  if (texto.length > 128) throw new Error('A senha do aparelho é longa demais para este campo.');
  const nome = 'zoom-pdv-chave-os:' + srv.bancoId;
  let publica;
  try { publica = JSON.parse(lsGet(nome) || 'null'); } catch { }
  if (!publica) {
    const r = await api('/api/os-chave', { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('Não foi possível obter a chave do servidor da loja.');
    publica = (await r.json()).chave;
    lsSet(nome, JSON.stringify(publica));
  }
  const chave = await crypto.subtle.importKey('jwk', publica, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const dados = new TextEncoder().encode(JSON.stringify(valor));
  const cifrado = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, chave, dados);
  return btoa(String.fromCharCode(...new Uint8Array(cifrado)));
}
function osSenhaHTML(a) {
  const padrao = Array.isArray(a.senhaPadrao) ? a.senhaPadrao : [];
  const tipo = a.senhaTipo || (a.senha ? 'senha' : '');
  return `${a.senhaGuardada || a.senhaEnvelope ? `<div class="c12 row-flex"><span class="muted small">${traduzirTextoHtml("Senha guardada")}</span>
      ${a.senhaGuardada && osDraft?.id && ['admin', 'tecnico'].includes(user?.papel) ? ("<button type=\"button\" class=\"btn sm\" data-act=\"osRevelarSenha\">" + traduzirTextoHtml("Ver senha") + "</button>") : ''}
      <button type="button" class="btn sm" data-act="osRemoverSenha">${traduzirTextoHtml("Remover senha")}</button></div>` : ''}
    <div class="field c4"><label for="os-senha-tipo">${traduzirTextoHtml("Tipo de senha")}</label>
    <select name="ap_senha_tipo" id="os-senha-tipo">
      ${[['','Não informada'],['pin','PIN'],['senha','Senha de texto'],['padrao','Padrão de desenho']].map(([k,l]) =>
        `<option value="${k}" ${k === tipo ? 'selected' : ''}>${l}</option>`).join('')}
    </select></div>
    <div class="c12 os-senha-texto" hidden>
      <label for="os-senha-texto">${traduzirTextoHtml("Senha do aparelho")}</label>
      <input id="os-senha-texto" name="ap_senha" type="password" autocomplete="off" maxlength="128" value="${esc(a.senha || '')}">
    </div>
    <div class="c12 os-senha-padrao" hidden>
      <div id="os-padrao-grade" class="os-padrao-grade" role="group" aria-label="${traduzirTextoHtml("Grade de nove pontos")}">
        <canvas width="300" height="300" aria-hidden="true"></canvas>
        ${Array.from({length:9},(_,i) => `<button type="button" data-ponto="${i+1}" aria-label="Ponto ${i+1}" aria-pressed="false"></button>`).join('')}
      </div>
      <p id="os-padrao-estado" class="muted small" role="status"></p>
      <button class="btn sm" id="os-padrao-mostrar" type="button" hidden>${traduzirTextoHtml("Mostrar padrão salvo")}</button>
      <button class="btn sm" id="os-padrao-limpar" type="button">${traduzirTextoHtml("Limpar padrão")}</button>
      <input name="ap_senha_padrao" type="hidden" value="${esc(padrao.join(','))}">
    </div>`;
}
const osPontosPadrao = v => String(v || '').split(',').map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 9);
ACT.osRemoverSenha = () => {
  osSync();
  osLimparEnvioSenha(osDraft.aparelho, false);
  osDraft.aparelho.senhaRemover = true;
  osRerender();
};
ACT.osRevelarSenha = async el => {
  const sessao = osSessao;
  el.disabled = true;
  try {
    const { senha } = await operarLoja('os-senha/revelar', { osId: osDraft.id });
    if (osSessao !== sessao || !el.isConnected) return;
    const pontos = senha.tipo === 'padrao' ? senha.pontos.join(' → ') : null;
    openModal({ title: traduzirTexto("Senha do aparelho"), size: 'sm', html: `<div class="modal-b">
      <p>${pontos ? 'Ordem dos pontos na grade, da esquerda para a direita e de cima para baixo.' : 'Senha informada para este atendimento.'}</p>
      <p class="num">${esc(pontos || senha.texto)}</p></div><div class="modal-f"><button class="btn" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
  } catch (e) { toast(e.message, 'warn'); }
  finally { el.disabled = false; }
};
function osSenhaMontar() {
  const menu = $('#os-senha-tipo'), input = $('[name=ap_senha_padrao]'), grade = $('#os-padrao-grade');
  if (!menu || !input || !grade) return;
  const texto = $('#os-senha-texto'), mostrar = $('#os-padrao-mostrar'), limpar = $('#os-padrao-limpar');
  const pontos = $$('[data-ponto]',grade);
  const ctx = $('canvas',grade).getContext('2d');
  let seq = osPontosPadrao(input.value), visivel = false, cursor = null, ativo = null, anterior;
  const centro = n => [((n-1)%3)*100+50, Math.floor((n-1)/3)*100+50];
  const localizar = e => {
    const r = grade.getBoundingClientRect();
    return [300*(e.clientX-r.left)/r.width,300*(e.clientY-r.top)/r.height];
  };
  const perto = ([x,y]) => pontos.find(p => {
    const [px,py] = centro(+p.dataset.ponto);
    return Math.hypot(px-x,py-y) <= 38;
  });
  function desenhar() {
    if (ctx) {
      ctx.clearRect(0,0,300,300);
      if (visivel && seq.length) {
        ctx.beginPath(); ctx.moveTo(...centro(seq[0]));
        for (const n of seq.slice(1)) ctx.lineTo(...centro(n));
        if (cursor) ctx.lineTo(...cursor);
        ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = getComputedStyle(grade).getPropertyValue('--accent').trim() || '#0071e3';
        ctx.stroke();
      }
    }
    for (const p of pontos) p.setAttribute('aria-pressed', String(visivel && seq.includes(+p.dataset.ponto)));
    mostrar.hidden = !seq.length;
    mostrar.textContent = visivel ? 'Ocultar padrão' : 'Mostrar padrão salvo';
    $('#os-padrao-estado').textContent = !seq.length ? 'Desenhe com mouse ou toque, passando por pelo menos quatro pontos.' :
      visivel ? seq.length + (seq.length === 1 ? ' ponto selecionado' : ' pontos selecionados') : 'Padrão registrado e oculto.';
    input.value = seq.join(',');
  }
  function incluir(n) {
    if (seq.includes(n)) return;
    if (seq.length) {
      const [x,y] = centro(seq.at(-1)), [nx,ny] = centro(n);
      const px = (x+nx)/2, py = (y+ny)/2;
      if (px%100 === 50 && py%100 === 50) {
        const meio = Math.floor(py/100)*3 + Math.floor(px/100)+1;
        if (!seq.includes(meio)) seq.push(meio);
      }
    }
    seq.push(n);
  }
  menu.onchange = () => {
    $('.os-senha-padrao').hidden = menu.value !== 'padrao';
    $('.os-senha-texto').hidden = !['pin','senha'].includes(menu.value);
    texto.inputMode = menu.value === 'pin' ? 'numeric' : 'text';
    if (menu.value !== 'padrao') visivel = false;
    desenhar();
  };
  grade.onpointerdown = e => {
    if (ativo !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const xy = localizar(e), ponto = perto(xy);
    if (!ponto) return;
    e.preventDefault(); ativo = e.pointerId; anterior = {seq, visivel};
    grade.setPointerCapture(e.pointerId);
    seq = []; cursor = xy; visivel = true;
    incluir(+ponto.dataset.ponto); desenhar();
  };
  grade.onpointermove = e => {
    if (ativo !== e.pointerId) return;
    const eventos = e.getCoalescedEvents?.() || [];
    for (const amostra of eventos.length ? eventos : [e]) {
      cursor = localizar(amostra);
      const ponto = perto(cursor); if (ponto) incluir(+ponto.dataset.ponto);
    }
    desenhar();
  };
  const concluir = (e, cancelar) => {
    if (ativo !== e.pointerId) return;
    if (cancelar) ({seq, visivel} = anterior);
    else grade.onpointermove(e);
    ativo = null; cursor = null; desenhar();
  };
  grade.onpointerup = e => concluir(e,false);
  grade.onpointercancel = grade.onlostpointercapture = e => concluir(e,true);
  for (const ponto of pontos) ponto.onclick = e => {
    if (e.detail) return;
    if (!visivel) seq = [];
    visivel = true; incluir(+ponto.dataset.ponto); desenhar();
  };
  mostrar.onclick = () => { visivel = !visivel; desenhar(); };
  limpar.onclick = () => { seq = []; visivel = false; desenhar(); };
  menu.onchange();
}
const OS_ICLOUD_STATUS = { ativado: 'Ativado', desativado: 'Desativado', inconclusivo: 'Inconclusivo' };
const OS_ICLOUD_FONTES = { aparelho: 'Conferido no aparelho', '3utools': 'Relatório do 3uTools (ID Lock)', cliente: 'Informado pelo cliente' };
const osMesmoIcloud = (a, b) => a?.status === b?.status && a?.fonte === b?.fonte;
const OS_MEDIDAS_APARELHO = {
  bateriaSaude: { rotulo: 'Saúde da bateria (%)', min: 0, max: 100 },
  bateriaCiclos: { rotulo: 'Ciclos de carga', min: 0, max: 100000 },
  capacidadeGB: { rotulo: 'Capacidade (GB)', min: 1, max: 65536 },
};
function osMedidasAparelhoHTML(a) {
  return Object.entries(OS_MEDIDAS_APARELHO).map(([k, { rotulo, min, max }]) =>
    fld(traduzirTexto(rotulo), 'ap_' + k, a[k] ?? '', 'c3', `type="number" min="${min}" max="${max}" step="1"`)
  ).join('') + fld(traduzirTexto('Versão do sistema'), 'ap_versaoSistema', a.versaoSistema ?? (a.ios || a.android || ''), 'c3', 'maxlength="40"');
}
function osIcloudHTML(registro) {
  const opcoes = (lista, vazio) => [['', traduzirTexto(vazio)], ...Object.entries(lista).map(([valor, nome]) => [valor, traduzirTexto(nome)])];
  return `<div class="sect">
    <h3>${traduzirTextoHtml('Bloqueio de Ativação (iCloud)')}</h3>
    <div class="form-grid">
      ${sel(traduzirTexto('Status do iCloud'), 'icloud_status', opcoes(OS_ICLOUD_STATUS, 'Não verificado'), registro?.status, 'c6')}
      ${sel(traduzirTexto('Fonte da verificação'), 'icloud_fonte', opcoes(OS_ICLOUD_FONTES, 'Selecione a fonte'), registro?.fonte, 'c6')}
    </div>
    ${registro?.em ? `<small class="muted">${traduzirTextoHtml('Registro salvo em')} ${fmtDT(registro.em)}.</small>` : ''}
  </div>`;
}
function osBody() {
  const o = osDraft; const c = o.clienteId ? cliById(o.clienteId) : null; const t = osTotais(o);
  return `${osSessao?.orcamento ? '<p class="hint">'+osTexto('Ao salvar, será criada uma OS aguardando aprovação, sem cobrança ou baixa de estoque.','Saving creates a work order pending approval without payment or stock changes.')+'</p>':''}<div class="os-grid"><div>
    ${o.garantiaOrigem ? `<p class="alert">Atendimento em garantia · ${esc(garantiaOrigemOS(o))}</p>` : ''}
    <div class="sect"><h3>${traduzirTextoHtml("Cliente")}</h3><div class="pick-cli"><div id="os-cli">${c ? `<b>${esc(c.nome)}</b><small>${esc(c.telefone || 'sem telefone')}</small>` : ("<span class=\"muted\">" + traduzirTextoHtml("Nenhum cliente selecionado") + "</span>")}</div><button class="btn sm" data-act="osCli">${c ? 'Trocar' : 'Selecionar cliente'}</button></div></div>
    <div class="sect"><div class="os-foto-bar"><h3>${traduzirTextoHtml("Aparelho")}</h3><div>
      <button class="btn sm" data-act="osEscolherRelatorio3u" ${osSessao?.ocupado ? 'disabled' : ''}>${traduzirTextoHtml('Importar TXT do 3uTools')}</button>
      ${srv.on && srv.local ? `<button class="btn sm primary" data-act="osLerUSB" ${osSessao?.ocupado ? 'disabled' : ''}>${traduzirTextoHtml("Ler aparelho pelo USB")}</button>` : ''}
      <input type="file" id="os-relatorio-3u" data-ch="osRelatorio3u" accept=".txt,text/plain" hidden>
    </div></div><div class="form-grid">
      ${sel(traduzirTexto("Tipo"), 'ap_tipo', ['Celular', 'Tablet', 'Smartwatch', 'Notebook', 'Fone', 'Outro'], o.aparelho.tipo, 'c4')}${osCampoCatalogo('marca', o.aparelho.marca)}${osCampoCatalogo('modelo', o.aparelho.modelo)}
      ${fld(traduzirTexto("Cor"), 'ap_cor', o.aparelho.cor, 'c4')}${fld('IMEI', 'ap_imei', o.aparelho.imei, 'c4', 'placeholder="15 dígitos" inputmode="numeric"')}${fld('IMEI 2', 'ap_imei2', o.aparelho.imei2 || '', 'c4', 'inputmode="numeric"')}
      ${fld(traduzirTexto("Número de série"), 'ap_serial', o.aparelho.serial || '', 'c8')}${osSenhaHTML(o.aparelho)}
      ${osMedidasAparelhoHTML(o.aparelho)}
    </div>
    ${o.aparelho.ios || o.aparelho.android || o.aparelho.armazenamento ? `<p class="muted small os-usb-info">${esc([o.aparelho.ios && 'iOS ' + o.aparelho.ios, o.aparelho.android && 'Android ' + o.aparelho.android, o.aparelho.armazenamento && fmtBytes(o.aparelho.armazenamento) + ' na partição de dados', o.aparelho.build].filter(Boolean).join(' · '))}</p>` : ''}
    ${osSessao?.usb ? `<div class="os-foto-bar os-usb-info"><span class="muted small">${traduzirTextoHtml("Se o IMEI não veio, abra")} <b>*#06#</b> ${traduzirTextoHtml("no aparelho ou digite os 15 dígitos.")}</span><button class="btn sm" data-act="osImeiTela" ${osSessao.ocupado ? 'disabled' : ''}>${traduzirTextoHtml("Ler IMEI da tela")}</button></div>` : ''}</div>
    ${osIcloudHTML(o.icloud)}
    <div class="sect"><h3>${traduzirTextoHtml("Entrada")}</h3><div class="form-grid">${area(traduzirTexto("Defeito relatado pelo cliente *"), 'defeito', o.defeito, 'c12', 'rows="2" data-in="osTriagem"')}${fld(traduzirTexto("Acessórios deixados"), 'acessorios', o.acessorios, 'c12', 'placeholder="Ex.: chip, capinha, carregador"')}${area(traduzirTexto("Estado do aparelho / observações"), 'obsEntrada', o.obsEntrada, 'c12', 'rows="2" placeholder="Riscos, trincas, sinais de umidade, aparelho já aberto…"')}</div></div>
    <div ${osSessao?.orcamento ? 'hidden' : 'style="display:contents"'}>${osBancada(o)}
    ${osDiagnosticoHTML(o)}
    <div class="sect"><h3>${traduzirTextoHtml("Fotos do aparelho")}</h3>${Object.entries(OS_FASES).map(([fase, titulo]) => osFotosHTML(o, fase, titulo)).join('')}
      ${srv.on && osFotos(o, 'entrada').length && osFotos(o, 'saida').length ? '<button class="btn sm" data-act="osFotosComparar">Comparar antes e depois</button>' : ''}
      <label class="ck"><input type="checkbox" name="compartilharFotosPortal" ${o.compartilharFotosPortal ? 'checked' : ''}> Mostrar fotos no link do cliente</label></div>
    <div class="sect"><h3>${traduzirTextoHtml("Avarias do aparelho (3D)")}</h3><div id="ph3d-wrap">${ph3dHTML(o)}</div></div>
    <div class="sect"><h3>${traduzirTextoHtml("Checklist de entrada")}</h3>${o.diagId ? (() => { const d = (state.diagnosticos || []).find(x => x.id === o.diagId); return d ? `<div class="alert" style="margin-bottom:10px">Diagnóstico pelo cabo USB: laudo nº ${pad(d.num, 4)} de ${fmtDT(d.data)}. O checklist foi preenchido pelos testes.<button class="btn sm" data-act="dgLaudoId" data-id="${d.id}">${traduzirTextoHtml("Imprimir laudo")}</button></div>` : ''; })() : ''}<div class="check-grid">${CHECKLIST.map(k => `<label class="ck"><span>${esc(k)}</span><select data-ck="${esc(k)}">${['', 'OK', 'Defeito', 'Não testado'].map(x => `<option value="${x}" ${(o.checklist[k] || '') === x ? 'selected' : ''}>${x || '—'}</option>`).join('')}</select></label>`).join('')}</div></div>
  </div></div><div>
    <div class="sect"><h3>${traduzirTextoHtml("Orçamento")}</h3>
      ${o.respostaOrcamentoPortal ? `<div class="alert">${{ aprovar: 'Aprovado pelo cliente', parcial: 'Aprovado parcialmente pelo cliente', recusar: 'Recusado pelo cliente' }[o.respostaOrcamentoPortal.tipo] || ''}
        · ${fmtDT(o.respostaOrcamentoPortal.data)}${o.respostaOrcamentoPortal.tipo !== 'recusar' ? ' · ' + brl(o.respostaOrcamentoPortal.total) : ''}</div>` : ''}
      <div class="sub">${traduzirTextoHtml("Serviços / mão de obra")}</div>
      ${o.servicos.map((s, i) => `<div class="os-serv"><input name="s_desc" value="${esc(s.desc)}" placeholder="${traduzirTextoHtml("Ex.: Troca de tela")}" data-in="osCalc"><input name="s_valor" class="money" inputmode="decimal" value="${s.valor ? moneyIn(s.valor) : ''}" placeholder="0,00" data-in="osCalc"><button class="icon-btn" data-act="osDelServ" data-i="${i}" title="${traduzirTextoHtml("Remover")}">×</button></div>`).join('')}
      <button class="btn sm ghost" data-act="osAddServ">${traduzirTextoHtml("+ Serviço")}</button>
      ${isAdmin() && verFinanceiro() ? `<div class="form-grid" data-finance-value ${financeiroOculto()}>${moneyFld(traduzirTexto("Custo interno da mão de obra"), 'custoTrabalho', o.custoTrabalho, 'c12')}</div>` : ''}
      <div class="sub">${traduzirTextoHtml("Peças")}</div>
      ${o.pecas.map((p, i) => `<div class="os-peca"><select name="p_prod" data-ch="osPecaProd" data-i="${i}"><option value="">${traduzirTextoHtml("Peça avulsa (sem estoque)")}</option>${prodOptions(p.prodId)}</select><input name="p_desc" value="${esc(p.desc)}" placeholder="${traduzirTextoHtml("Descrição da peça")}"><input name="p_qtd" type="number" min="1" value="${p.qtd || 1}" data-in="osCalc" title="${traduzirTextoHtml("Quantidade")}"><input name="p_valor" class="money" inputmode="decimal" value="${p.valor ? moneyIn(p.valor) : ''}" placeholder="${traduzirTextoHtml("Valor")}" data-in="osCalc"><button class="icon-btn" data-act="osDelPeca" data-i="${i}" title="${traduzirTextoHtml("Remover")}">×</button>${p.prodId ? '' : `<input type="hidden" name="p_custo" value="${p.custo || 0}">`}</div>`).join('')}
      <button class="btn sm ghost" data-act="osAddPeca">${traduzirTextoHtml("+ Peça")}</button>
      ${o.id && srv.on && isAdmin() && osAtiva(o) ? `<button class="btn sm" data-act="reservarPecasOS">${traduzirTextoHtml("Reservar peças")}</button>
        ${state.reservasEstoque.some(r => r.tipo === 'os' && r.origemId === o.id && r.status === 'reservada' && r.expira > nowISO())
          ? ("<button class=\"btn sm\" data-act=\"reservarPecasOS\" data-liberar=\"1\">" + traduzirTextoHtml("Liberar reserva") + "</button>") : ''}` : ''}
      <div class="os-tot"><span class="muted small">${traduzirTextoHtml("Desconto")}</span><input name="desconto" class="money" inputmode="decimal" value="${o.desconto ? moneyIn(o.desconto) : ''}" placeholder="0,00" data-in="osCalc"><b id="os-total">${brl(t.total)}</b></div>
      ${isAdmin() && o.id ? `<button class="btn sm ghost" data-act="osResultado">${traduzirTextoHtml("Resultado da OS")}</button>` : ''}
      <div class="form-grid">${area(traduzirTexto("Laudo técnico / serviço executado"), 'laudo', o.laudo, 'c12', 'rows="2"')}</div>
    </div>
    <div class="sect"><h3>${traduzirTextoHtml("Andamento")}</h3><div class="form-grid">${sel('Status', 'status', osSessao?.orcamento ? [o.status] : OS_STATUS, o.status, 'c6')}${fld(traduzirTexto("Técnico"), 'tecnico', o.tecnico, 'c6')}${fld(traduzirTexto("Previsão de entrega"), 'previsao', o.previsao, 'c6', 'type="date"')}${fld(traduzirTexto("Garantia (dias)"), 'garantiaDias', o.garantiaDias, 'c6', 'type="number" min="0"')}</div></div>
    ${o.historico.length ? `<div class="sect"><h3>${traduzirTextoHtml("Histórico")}</h3><div class="hist">${o.historico.slice().reverse().map(h => `<div><span class="muted">${fmtDT(h.data)}</span>${badge(h.status, OS_COR[h.status])}<span>${esc(h.obs || '')} ${h.userId ? '· ' + esc((userById(h.userId) || {}).nome || '') : ''}</span></div>`).join('')}</div></div>` : ''}
  </div></div>`;
}
function osFooter() {
  const o = osDraft;
  const ocupado = osSessao?.ocupado;
  return `${o.id ? `<button class="btn" data-act="osDocs" ${ocupado ? 'disabled' : ''}>${icon('doc').replace('class="i"', 'class="i" style="width:16px;height:16px"')} Imprimir documentos</button><button class="btn" data-act="osWhats" ${ocupado ? 'disabled' : ''}>${traduzirTextoHtml("Avisar no WhatsApp")}</button>${isAdmin() && srv.on ? `<button class="btn" data-act="osPortal" ${ocupado ? 'disabled' : ''}>${traduzirTextoHtml("Link do cliente")}</button>` : ''}` : ''}<div class="sp"></div><button class="btn" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button>${o.id && osAtiva(o) ? `<button class="btn ok" data-act="osCobrar" ${ocupado ? 'disabled' : ''}>${traduzirTextoHtml("Cobrar e entregar")}</button>` : ''}<button class="btn primary" data-act="osSalvar" ${ocupado ? 'disabled' : ''}>${ocupado || (osSessao?.orcamento ? osTexto('Salvar orçamento','Save estimate') : o.id ? 'Salvar' : 'Abrir OS')}</button>`;
}
function osSync() {
  const b = $('#os-body'); if (!b) return;
  const o = osDraft; const v = n => { const el = b.querySelector(`[name="${n}"]`); return el ? el.value : ''; };
  o.avaliacoes = osLerAvaliacoes(b,o);
  const senhaTipo = v('ap_senha_tipo');
  o.aparelho = { ...o.aparelho, tipo: v('ap_tipo'), marca: v('ap_marca').trim(), modelo: v('ap_modelo').trim(), cor: v('ap_cor').trim(), imei: v('ap_imei').trim(), imei2: v('ap_imei2').trim(), serial: v('ap_serial').trim(), senhaTipo,
    senha: ['pin','senha'].includes(senhaTipo) ? v('ap_senha') : '', senhaPadrao: senhaTipo === 'padrao' ? osPontosPadrao(v('ap_senha_padrao')) : [],
    versaoSistema: v('ap_versaoSistema').trim() };
  for (const k of Object.keys(OS_MEDIDAS_APARELHO)) {
    const input = b.querySelector(`[name="ap_${k}"]`);
    o.aparelho[k] = input.value ? Number(input.value) : (input.validity.badInput ? NaN : null);
  }
  const statusIcloud = v('icloud_status');
  const icloud = statusIcloud ? { status: statusIcloud, fonte: v('icloud_fonte') } : null;
  if (!osMesmoIcloud(o.icloud, icloud)) o.icloud = icloud;
  o.defeito = v('defeito'); o.acessorios = v('acessorios'); o.obsEntrada = v('obsEntrada'); o.laudo = v('laudo');
  o.compartilharFotosPortal = b.querySelector('[name=compartilharFotosPortal]').checked;
  o.bancada = { testes: $$('[data-os-bancada]:checked', b).map(el => +el.dataset.osBancada),
    medicoes: v('bancada_testes').trim(), causa: v('bancada_causa').trim(), solucao: v('bancada_solucao').trim() };
  o.checklist = {}; $$('[data-ck]', b).forEach(s => { if (s.value) o.checklist[s.dataset.ck] = s.value; });
  o.servicos = $$('.os-serv', b).map(r => ({ desc: r.querySelector('[name=s_desc]').value, valor: parseMoney(r.querySelector('[name=s_valor]').value) }));
  o.pecas = $$('.os-peca', b).map(r => {
    const pid = +r.querySelector('[name=p_prod]').value || null; const p = pid ? prodById(pid) : null;
    const hc = r.querySelector('[name=p_custo]');
    return { prodId: p ? p.id : null, desc: r.querySelector('[name=p_desc]').value, qtd: Math.max(1, parseInt(r.querySelector('[name=p_qtd]').value, 10) || 1), valor: parseMoney(r.querySelector('[name=p_valor]').value), custo: p ? p.custo : (hc ? +hc.value || 0 : 0), custoInformado: p?.custoInformado === true };
  });
  o.desconto = parseMoney(v('desconto')); o.status = v('status'); o.tecnico = v('tecnico'); o.previsao = v('previsao'); o.garantiaDias = parseInt(v('garantiaDias'), 10) || 0;
  const custoTrabalho = b.querySelector('[name=custoTrabalho]');
  if (custoTrabalho && verFinanceiro()) o.custoTrabalho = custoTrabalho.value.trim() ? Math.max(0, parseMoney(custoTrabalho.value)) : null;
}
function osRerender() { const b = $('#os-body'); if (!b) return; const st = b.scrollTop; b.innerHTML = osBody(); b.scrollTop = st; $('#os-foot').innerHTML = osFooter(); osFotosMontar(); osSenhaMontar(); }
const RELATORIO_3U_PECAS = {
  tela: ['Tela', 'screen sn'],
  bateria: ['Bateria', 'battery sn'],
  placa: ['Placa lógica', 'logic board sn'],
  cameraFrontal: ['Câmera frontal', 'front camera'],
  cameraTraseira: ['Câmera traseira', 'rear camera'],
};
function osInterpretarRelatorio3u(texto) {
  const dados = new Map(), leituras = new Map(), comparacoes = new Map();
  let tabela = false;
  for (const linha of texto.split(/\r?\n/)) {
    const tabs = linha.trim().split(/\t+/);
    const colunas = tabs.length === 3 && tabela ? [...tabs[0].split(/ {2,}/, 2), ...tabs.slice(1)]
      : tabs.length === 1 ? tabs[0].split(/ {2,}/) : tabs;
    const [rotulo, primeiro, lido, resultado] = colunas;
    const chave = norm(rotulo.replace(/:$/, ''));
    if (chave === 'test items' && norm(lido || '') === 'read value') {
      tabela = true;
      continue;
    }
    if (tabela && lido && colunas.length >= 4) {
      leituras.set(chave, lido.trim());
      comparacoes.set(chave, { fabrica: primeiro.trim(), lido: lido.trim(), resultado: norm(resultado.trim()) });
    }
    else if (!tabela && primeiro) dados.set(chave, primeiro.trim());
  }
  const modelo = leituras.get('model name');
  if (!tabela || !/^(?:iPhone|iPad|iPod)\b[\w .()+-]{0,55}$/i.test(modelo || '')) return null;
  const aparelho = { marca: 'Apple', modelo, tipo: /^iPad\b/i.test(modelo) ? 'Tablet' : /^iPod\b/i.test(modelo) ? 'Outro' : 'Celular' };
  const serial = leituras.get('serial number');
  if (/^[a-z\d]{6,20}$/i.test(serial || '') && !/^(?:Unknown|Normal)$/i.test(serial)) aparelho.serial = serial;
  const cor = leituras.get('device color');
  if (cor && /\p{L}/u.test(cor) && cor.length <= 100 && !/^(?:Unknown|N\/A|None)$/i.test(cor)) aparelho.cor = cor.replace(/，\s*/g, ', ');
  const versao = dados.get('ios version');
  if (versao && versao.length <= 40 && /^\d+(?:\.\d+){0,3}(?:\s*\([\da-z]+\))?$/i.test(versao)) aparelho.versaoSistema = versao;
  const medidas = {
    bateriaSaude: /^(\d+)\s*%$/.exec(dados.get('battery life')),
    bateriaCiclos: /^(\d+)$/.exec(dados.get('charge cycles')),
    capacidadeGB: /^(\d+)\s*(GB|TB)$/i.exec(leituras.get('capacity')),
  };
  for (const [k, valor] of Object.entries(medidas)) {
    if (!valor) continue;
    const n = Number(valor[1]) * (valor[2]?.toUpperCase() === 'TB' ? 1024 : 1);
    const { min, max } = OS_MEDIDAS_APARELHO[k];
    if (Number.isInteger(n) && n >= min && n <= max) aparelho[k] = n;
  }
  for (const [campo, rotulo] of [['imei', 'imei'], ['imei2', 'imei 2']]) {
    const n = leituras.get(rotulo) || dados.get(rotulo);
    if (n && dgImeiValido(n)) aparelho[campo] = n;
  }
  if (aparelho.imei === aparelho.imei2) delete aparelho.imei2;
  const idLock = norm(dados.get('id lock') || '');
  const status = idLock === 'on' ? 'ativado' : idLock === 'off' ? 'desativado' : idLock === 'unknown' ? 'inconclusivo' : '';
  const pecas = {};
  for (const [k, [, chave]] of Object.entries(RELATORIO_3U_PECAS)) {
    const linha = comparacoes.get(chave);
    if (!linha) continue;
    const numero = s => s.replace(/\s*\d{2}\/\d{2}\/\d{4}$/, '').toUpperCase();
    const fabrica = numero(linha.fabrica), lido = numero(linha.lido);
    const legivel = s => /^[A-Z\d+-]{6,}$/.test(s) && !/^(?:UNKNOWN|NORMAL|(.)\1+)$/.test(s);
    if (['changed', 'mismatch', 'not match', 'abnormal'].includes(linha.resultado)) pecas[k] = 'divergente';
    else if (linha.resultado === 'normal' && legivel(fabrica) && legivel(lido)) pecas[k] = fabrica === lido ? 'confere' : 'divergente';
    else pecas[k] = 'inconclusivo';
  }
  return { aparelho, icloud: status ? { status, fonte: '3utools' } : null, pecas };
}
ACT.osEscolherRelatorio3u = () => $('#os-relatorio-3u')?.click();
async function lerRelatorio3u(input) {
  const arquivo = input.files[0];
  input.value = '';
  if (!arquivo) return null;
  if (arquivo.size > 512 * 1024) throw new Error('O relatório TXT deve ter até 512 KB.');
  let relatorio;
  try {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const codificacao = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
    let texto;
    try { texto = new TextDecoder(codificacao, { fatal: true }).decode(bytes); }
    catch {
      try { texto = new TextDecoder('gb18030', { fatal: true }).decode(bytes); }
      catch { texto = new TextDecoder('windows-1252').decode(bytes); }
    }
    relatorio = osInterpretarRelatorio3u(texto);
  } catch {
    throw new Error('Não foi possível ler o arquivo TXT.');
  }
  if (!relatorio) throw new Error('Selecione o TXT exportado pelo Relatório de Verificação do 3uTools.');
  return relatorio;
}
function pecasRelatorio3u(pecas) {
  const status = { confere: ['✅ Confere', 'green'], divergente: ['⚠ Divergente', 'orange'], inconclusivo: ['Inconclusivo', 'gray'], ausente: ['Sem leitura', 'gray'] };
  return `<div class="sect"><h3>${traduzirTextoHtml('Conferência de peças pelo 3uTools')}</h3><ul class="pecas-3u">
    ${Object.entries(RELATORIO_3U_PECAS).map(([k, [rotulo]]) => {
      const [nome, cor] = status[pecas?.[k]] || status.ausente;
      return `<li><span>${traduzirTextoHtml(rotulo)}</span>${badge(traduzirTexto(nome), cor)}</li>`;
    }).join('')}</ul><p class="muted small">${traduzirTextoHtml('O ✅ indica que a leitura coincidiu com a referência do relatório. Para verificar a originalidade, consulte o Histórico de Peças e Serviço nos Ajustes do iPhone.')}</p></div>`;
}
function previaRelatorio3u({ aparelho, icloud }) {
  const campos = { tipo: 'Tipo', marca: 'Marca', modelo: 'Modelo', cor: 'Cor', serial: 'Número de série', imei: 'IMEI', imei2: 'IMEI 2',
    versaoSistema: 'Versão do sistema', ...Object.fromEntries(Object.entries(OS_MEDIDAS_APARELHO).map(([k, m]) => [k, m.rotulo])) };
  const linhas = Object.entries(aparelho).map(([k, v]) => [campos[k], k === 'tipo' ? traduzirTexto(v) : v]);
  if (icloud) linhas.push(['Status do iCloud', traduzirTexto(OS_ICLOUD_STATUS[icloud.status])]);
  return linhas.map(([rotulo, valor]) => `${traduzirTextoHtml(rotulo)} · <b>${esc(valor)}</b>`).join('<br>');
}
CH.osRelatorio3u = async input => {
  const sessao = osSessao;
  if (!sessao || sessao.ocupado) return;
  let relatorio;
  try { relatorio = await lerRelatorio3u(input); }
  catch (e) {
    if (osSessao === sessao && input.isConnected) toast(traduzirTexto(e.message), 'warn');
    return;
  }
  if (!relatorio || osSessao !== sessao || !input.isConnected || sessao.ocupado) return;
  osSync();
  const { aparelho, icloud } = relatorio;
  if (['serial', 'imei', 'imei2'].some(k => aparelho[k] && osDraft.aparelho[k] && norm(aparelho[k]) !== norm(osDraft.aparelho[k]))) {
    return toast(traduzirTexto('O número de série ou IMEI do relatório diverge do aparelho desta OS.'), 'warn');
  }
  const manterIcloud = icloud?.status === 'inconclusivo' && ['ativado', 'desativado'].includes(osDraft.icloud?.status);
  const mensagem = manterIcloud ? 'O resultado inconclusivo do relatório mantém o status do iCloud já registrado.' : 'Revise os dados que serão copiados para a ficha do aparelho.';
  if (!(await confirmDialog(`${traduzirTextoHtml(mensagem)}<br><br>${previaRelatorio3u(relatorio)}`,
    { title: traduzirTextoHtml('Revisar relatório do 3uTools'), ok: traduzirTextoHtml('Preencher ficha') })) || osSessao !== sessao || !input.isConnected) return;
  Object.assign(osDraft.aparelho, aparelho);
  if (icloud && !manterIcloud && !osMesmoIcloud(osDraft.icloud, icloud)) osDraft.icloud = icloud;
  osRerender();
};
function osFotosHTML(o, fase, titulo) {
  const fotos = osFotos(o, fase);
  const adicionar = srv.on && fotos.length < OS_MAX_FOTOS && !osSessao?.ocupado;
  return `<div class="os-foto-fase"><div class="os-foto-bar"><b>${titulo}</b><span class="muted small">${fotos.length}/${OS_MAX_FOTOS} fotos</span></div>
    <div class="row-flex"><button type="button" class="btn sm" data-act="osFotoEscolher" data-alvo="${fase}-camera" ${adicionar ? '' : 'disabled'}>${traduzirTextoHtml("Tirar foto")}</button>
    <button type="button" class="btn sm" data-act="osFotoEscolher" data-alvo="${fase}-arquivos" ${adicionar ? '' : 'disabled'}>${traduzirTextoHtml("Escolher fotos")}</button></div>
    <input type="file" hidden id="os-foto-${fase}-camera" accept="image/*" capture="environment" data-ch="osFotosSelecionar" data-fase="${fase}">
    <input type="file" hidden id="os-foto-${fase}-arquivos" accept="image/*" multiple data-ch="osFotosSelecionar" data-fase="${fase}">
    ${fotos.length ? `<div class="os-galeria">${fotos.map((f, i) => `<div class="os-foto-card"><button type="button" class="os-foto-mini" data-act="osFotoVer" data-fase="${fase}" data-nome="${f.nome}" aria-label="Abrir foto ${i + 1}"><span>Foto ${i + 1}</span><img hidden data-os-imagem="${f.nome}" alt=""></button><div class="os-foto-bar"><small class="muted">${esc(fmtDT(f.em))}</small><button type="button" class="btn sm ghost" data-act="osFotoRemover" data-fase="${fase}" data-nome="${f.nome}" ${osSessao?.ocupado ? 'disabled' : ''}>${traduzirTextoHtml("Remover")}</button></div></div>`).join('')}</div>` : ("<p class=\"muted small os-usb-info\">" + traduzirTextoHtml("Nenhuma foto nesta etapa.") + "</p>")}</div>`;
}
function osCarregarFoto(sessao, nome) {
  if (!OS_FOTO_NOME.test(nome)) return Promise.reject(new Error('Foto inválida.'));
  const cache = sessao.fotos.get(nome);
  if (cache) return cache.promise;
  const item = {};
  item.promise = api('/api/os-foto/' + nome, { signal: sessao.abort.signal }).then(async r => {
    if (!r.ok) throw new Error('Foto indisponível.');
    const blob = await r.blob();
    if (sessao.abort.signal.aborted) throw new Error('Ordem fechada.');
    item.url = URL.createObjectURL(blob);
    return item.url;
  }).catch(e => { sessao.fotos.delete(nome); throw e; });
  sessao.fotos.set(nome, item);
  return item.promise;
}
function osFotosMontar() {
  const b = $('#os-body'), sessao = osSessao;
  if (!b || !sessao || !srv.on) return;
  $$('[data-os-imagem]', b).forEach(img => {
    osCarregarFoto(sessao, img.dataset.osImagem).then(url => {
      if (osSessao === sessao && img.isConnected) { img.src = url; img.hidden = false; }
    }).catch(() => {});
  });
}
function osJuntarFotos(rascunho, atual, base) {
  return Object.fromEntries(Object.keys(OS_FASES).map(fase => {
    const feitas = osFotos(rascunho, fase);
    const iniciais = new Set((base[fase] || []).map(f => f.nome));
    const mantidas = new Set(feitas.map(f => f.nome));
    const juntas = new Map(osFotos(atual, fase).filter(f => !iniciais.has(f.nome) || mantidas.has(f.nome)).map(f => [f.nome, f]));
    for (const f of feitas) if (!iniciais.has(f.nome)) juntas.set(f.nome, f);
    return [fase, [...juntas.values()]];
  }));
}
function osDefinirFotos(o, fase, fotos) { o.fotos = { entrada: osFotos(o, 'entrada'), saida: osFotos(o, 'saida'), [fase]: fotos }; }
ACT.osFotoEscolher = el => { if (osSessao && !osSessao.ocupado && srv.on) $('#os-foto-' + el.dataset.alvo)?.click(); };
CH.osFotosSelecionar = async el => {
  const sessao = osSessao, fase = el.dataset.fase, arquivos = Array.from(el.files || []);
  el.value = '';
  if (!sessao || sessao.ocupado || !Object.hasOwn(OS_FASES, fase) || !arquivos.length) return;
  const vagas = OS_MAX_FOTOS - osFotos(osDraft, fase).length;
  if (arquivos.length > vagas) return toast(`Selecione até ${vagas} foto(s) para esta etapa.`, 'warn');
  const erros = [];
  osSync(); sessao.ocupado = 'Enviando fotos…'; osRerender();
  for (const arq of arquivos) {
    if (osSessao !== sessao) break;
    try {
      if (arq.size > 24 * 1024 * 1024) throw new Error('o arquivo original excede 24 MB.');
      const blob = await fotoReduzir(arq, 1600);
      if (!blob || !['image/jpeg', 'image/webp'].includes(blob.type)) throw new Error('o formato da imagem não foi reconhecido.');
      if (osSessao !== sessao) break;
      const r = await api('/api/os-foto', { method: 'POST', body: blob, tipo: blob.type, signal: sessao.abort.signal });
      const f = await r.json();
      if (!r.ok || !OS_FOTO_NOME.test(f.nome || '')) throw new Error(f.erro || 'falha ao guardar.');
      if (osSessao === sessao) osDefinirFotos(osDraft, fase, [...osFotos(osDraft, fase), f]);
    } catch (e) { erros.push(`${arq.name}: ${e.message || 'imagem ilegível'}`); }
  }
  if (osSessao !== sessao) return;
  osSync(); sessao.ocupado = ''; osRerender();
  if (erros.length) toast(erros[0] + (erros.length > 1 ? ` (+${erros.length - 1} foto(s))` : ''), 'warn');
};
ACT.osFotoVer = async el => {
  const sessao = osSessao, fase = el.dataset.fase, nome = el.dataset.nome;
  if (!sessao || !Object.hasOwn(OS_FASES, fase) || !osFotos(osDraft, fase).some(f => f.nome === nome)) return;
  try {
    const url = await osCarregarFoto(sessao, nome);
    if (osSessao === sessao) openModal({ title: OS_FASES[fase], size: 'lg', html: `<div class="modal-b center"><img class="os-foto-ampliada" src="${esc(url)}" alt="Foto do aparelho"></div><div class="modal-f"><button class="btn primary" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
  } catch (e) { if (osSessao === sessao) toast(e.message, 'warn'); }
};
ACT.osFotosComparar = () => {
  const sessao = osSessao;
  if (!sessao || sessao.ocupado) return;
  const fases = Object.entries(OS_FASES);
  const html = fases.map(([fase, titulo]) => {
    const fotos = osFotos(osDraft, fase);
    const opcoes = fotos.map((f, i) => [f.nome, `Foto ${i + 1}${f.fonte === 'microscopio' ? ' · microscópio' : ''}`]);
    return `<section data-os-comparar="${fase}">${sel(titulo, 'os_comparar_' + fase, opcoes, fotos.at(-1)?.nome)}
      <img class="os-foto-ampliada" alt="${esc(titulo)}"><p class="muted small"></p></section>`;
  }).join('');
  openModal({ title: 'Comparar antes e depois', size: 'lg', html: `<div class="modal-b os-grid">${html}</div>` });
  for (const [fase] of fases) {
    const secao = document.querySelector(`[data-os-comparar="${fase}"]`);
    const campo = secao.querySelector('select'), imagem = secao.querySelector('img'), nota = secao.querySelector('p');
    const carregar = async () => {
      const nome = campo.value;
      const f = osFotos(osDraft, fase).find(f => f.nome === nome);
      imagem.removeAttribute('src');
      nota.textContent = f?.nota || '';
      try {
        const url = await osCarregarFoto(sessao, nome);
        if (secao.isConnected && campo.value === nome) imagem.src = url;
      } catch { if (secao.isConnected && campo.value === nome) nota.textContent = 'Foto indisponível.'; }
    };
    campo.onchange = carregar;
    void carregar();
  }
};
ACT.osFotoRemover = async el => {
  const sessao = osSessao, fase = el.dataset.fase, nome = el.dataset.nome;
  if (!sessao || sessao.ocupado || !Object.hasOwn(OS_FASES, fase)) return;
  if (!(await confirmDialog(traduzirTexto("Remover esta foto da ordem de serviço?"), { ok: 'Remover' })) || osSessao !== sessao) return;
  osSync(); osDefinirFotos(osDraft, fase, osFotos(osDraft, fase).filter(f => f.nome !== nome)); osRerender();
};
async function osConsultaUSB(sessao, titulo, fn) {
  if (!sessao || sessao.ocupado) return;
  osSync(); sessao.ocupado = titulo; osRerender();
  try { return await fn(); }
  catch (e) { if (osSessao === sessao) toast(e.message, 'warn'); }
  finally { if (osSessao === sessao) { osSync(); sessao.ocupado = ''; osRerender(); } }
}
ACT.osLerUSB = async () => {
  const sessao = osSessao;
  const consultas = await osConsultaUSB(sessao, 'Procurando USB…', () => Promise.allSettled([
    dgApi('/api/diag/status'),
    dgApi('/api/iphone/usb', { acao: 'listar' }),
  ]));
  if (!consultas || osSessao !== sessao) return;
  const [android, apple] = consultas.map(r => r.status === 'fulfilled' ? r.value : { erro: r.reason.message });
  const aparelhos = [
    ...(android.aparelhos || []).filter(d => d.usb && d.estado === 'device').map(d => ({
      id: d.serial, transporte: d.transporte, modelo: d.modelo || 'Android', detalhe: d.serial, sistema: 'android',
    })),
    ...(apple.aparelhos || []).map(d => ({
      id: d.id, modelo: 'iPhone', detalhe: 'USB · ' + d.id.slice(-6), sistema: 'ios',
    })),
  ];
  if (!aparelhos.length) {
    return openModal({ title: traduzirTexto("Nenhum aparelho pronto para leitura"), size: 'sm', html: `<div class="modal-b">
      <p><b>iPhone</b><br>${esc(apple.erro || 'Conecte pelo cabo de dados, desbloqueie o iPhone e toque em Confiar se solicitado.')}</p>
      <p><b>Android</b><br>${esc(android.erro || (android.adb ? 'Conecte por USB e autorize a depuração no celular.' : 'Abra Diagnóstico e instale a ferramenta oficial do Android (ADB).'))}</p>
      </div><div class="modal-f"><button class="btn" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
  }
  if (aparelhos.length === 1) {
    const d = aparelhos[0];
    return osIdentificarUSB(d.id, d.transporte, d.sistema);
  }
  openModal({ title: traduzirTexto("Escolha o aparelho da OS"), size: 'sm', html: `<div class="modal-b"><div class="pick-list">${aparelhos.map(d => `<button class="pick" data-act="osEscolherUSB" data-s="${esc(d.id)}" data-t="${esc(d.transporte || '')}" data-sistema="${d.sistema}"><div><b>${esc(d.modelo)}</b><small>${esc(d.detalhe)}</small></div></button>`).join('')}</div></div>` });
};
ACT.osEscolherUSB = el => { closeModal(); return osIdentificarUSB(el.dataset.s, el.dataset.t, el.dataset.sistema); };
async function osIdentificarUSB(serial, transporte, sistema) {
  const sessao = osSessao;
  const ios = sistema === 'ios';
  const dados = await osConsultaUSB(sessao, 'Identificando…', () => ios
    ? dgApi('/api/iphone/usb', { acao: 'identificar', id: serial })
    : dgApi('/api/diag/acao', { serial, acao: 'identificar', params: { transporte } }));
  if (!dados || osSessao !== sessao) return;
  const alvo = osDraft.aparelho;
  const diferente = ['marca', 'modelo', 'serial', 'imei', 'imei2'].some(k => alvo[k] && dados[k] && norm(dados[k]) !== norm(alvo[k]));
  if (diferente && !(await confirmDialog(`Atualizar os dados desta OS para o aparelho lido: <b>${esc([dados.marca, dados.modelo].filter(Boolean).join(' '))}</b>?`, { ok: 'Usar aparelho lido' }))) return;
  if (osSessao !== sessao) return;
  const outro = ['marca', 'serial', 'imei', 'imei2'].some(k => alvo[k] && dados[k] && norm(dados[k]) !== norm(alvo[k]));
  sessao.usb = ios ? null : { serial, transporte: dados.transporte };
  const campos = ['tipo', 'marca', 'modelo', 'serial', 'android', 'ios', 'build', 'armazenamento', 'imei', 'imei2'];
  const opcionaisAntigos = ['serial', 'android', 'ios', 'build', 'armazenamento', 'imei', 'imei2'];
  osDraft.aparelho = { ...osDraft.aparelho, ...Object.fromEntries(campos.filter(k => dados[k] || (outro && opcionaisAntigos.includes(k))).map(k => [k, dados[k] ?? ''])) };
  if (ios) { delete osDraft.aparelho.android; delete osDraft.aparelho.armazenamento; }
  else delete osDraft.aparelho.ios;
  if (outro) {
    for (const k of Object.keys(OS_MEDIDAS_APARELHO)) osDraft.aparelho[k] = null;
    osDraft.icloud = null;
  }
  if (outro || dados.ios || dados.android) osDraft.aparelho.versaoSistema = dados.ios || dados.android || '';
  osRerender();
  if (!dados.imei && !dados.imei2) toast(ios
    ? 'iPhone identificado. Consulte Ajustes → Geral → Sobre para completar o IMEI.'
    : 'Dados do aparelho preenchidos. Abra *#06# no Android para completar o IMEI.', 'ok');
}
ACT.osImeiTela = async () => {
  const sessao = osSessao, usb = sessao?.usb;
  if (!usb || !(await confirmDialog(traduzirTexto("Com autorização do cliente, abra a tela de IMEI digitando *#06# no Android. Deixe os números visíveis e confirme para ler."), { ok: 'Ler IMEI visível' })) || osSessao !== sessao) return;
  const dados = await osConsultaUSB(sessao, 'Lendo IMEI…', () => dgApi('/api/diag/acao', { serial: usb.serial, acao: 'identificarImeiTela', params: { transporte: usb.transporte } }));
  if (!dados || osSessao !== sessao) return;
  if (!dados.imei && !dados.imei2) return toast(traduzirTexto("O Android não disponibilizou o IMEI desta tela. Copie os dígitos exibidos para o campo da OS."), 'warn');
  if (['imei', 'imei2'].some(k => dados[k] && osDraft.aparelho[k] && dados[k] !== osDraft.aparelho[k]) &&
      !(await confirmDialog(traduzirTexto("Substituir o IMEI que já está preenchido pelo número mostrado na tela do Android?"), { ok: 'Substituir' }))) return;
  if (osSessao !== sessao) return;
  Object.assign(osDraft.aparelho, Object.fromEntries(['imei', 'imei2'].filter(k => dados[k]).map(k => [k, dados[k]])));
  osRerender();
};
IN.osCalc = () => { osSync(); $('#os-total').textContent = brl(osTotais(osDraft).total); };
ACT.osAddServ = () => { osSync(); osDraft.servicos.push({ desc: '', valor: 0 }); osRerender(); };
ACT.osDelServ = el => { osSync(); osDraft.servicos.splice(+el.dataset.i, 1); osRerender(); };
ACT.osAddPeca = () => { osSync(); osDraft.pecas.push({ prodId: null, desc: '', qtd: 1, valor: 0, custo: 0 }); osRerender(); };
ACT.osDelPeca = el => { osSync(); osDraft.pecas.splice(+el.dataset.i, 1); osRerender(); };
CH.osPecaProd = el => { osSync(); const pc = osDraft.pecas[+el.dataset.i]; const p = prodById(+el.value); if (p) { pc.desc = nomeProduto(p); pc.valor = p.preco; pc.custo = p.custo; } osRerender(); };
ACT.osCli = () => { osSync(); clienteSelectModal(id => { osDraft.clienteId = id; osRerender(); }); };
async function osPersist() {
  if (osSessao?.ocupado) { toast(traduzirTexto("Aguarde a operação em andamento."), 'warn'); return null; }
  osSync(); const o = osDraft;
  if (osSessao?.orcamento && (!temOrcamentoOS(o) || o.servicos.some(s=>s.valor && !s.desc.trim()) || o.pecas.some(p=>!p.prodId && !p.desc.trim()) || o.desconto > osTotais(o).serv + osTotais(o).pec)) {
    toast(osTexto('Descreva os serviços ou peças e confira o desconto.','Describe services or parts and check the discount.'),'warn'); return null;
  }
  if (!o.clienteId) { toast(traduzirTexto("Selecione o cliente"), 'warn'); return null; }
  if (!o.aparelho.modelo && !o.aparelho.marca) { toast(traduzirTexto("Informe a marca/modelo do aparelho"), 'warn'); return null; }
  if (!o.defeito.trim()) { toast(traduzirTexto("Descreva o defeito relatado"), 'warn'); return null; }
  for (const [k, { min, max }] of Object.entries(OS_MEDIDAS_APARELHO)) {
    const n = o.aparelho[k];
    if (n !== null && (!Number.isInteger(n) || n < min || n > max)) {
      const mensagem = k === 'bateriaSaude' ? 'A saúde da bateria deve ser um número inteiro entre 0 e 100.'
        : 'Confira os ciclos de carga e a capacidade do aparelho.';
      toast(traduzirTexto(mensagem), 'warn');
      return null;
    }
  }
  if (o.icloud && !Object.hasOwn(OS_ICLOUD_FONTES, o.icloud.fonte)) {
    toast(traduzirTexto('Informe a fonte da verificação do iCloud.'), 'warn');
    return null;
  }
  if (o.icloud && !o.icloud.em) o.icloud = { ...o.icloud, em: nowISO() };
  if (o.aparelho.senhaTipo === 'padrao' && new Set(o.aparelho.senhaPadrao).size < 4) {
    toast(traduzirTexto("Desenhe um padrão de pelo menos quatro pontos ou selecione outro tipo de senha."), 'warn'); return null;
  }
  const antigo = o.id && osById(o.id)?.aparelho;
  for (const k of ['imei', 'imei2']) {
    const atual = o.aparelho[k];
    if (atual && atual !== antigo?.[k] && !dgImeiValido(atual)) { toast(`Confira os 15 dígitos do ${k === 'imei' ? 'IMEI' : 'IMEI 2'}. Para a série, use o campo separado.`, 'warn'); return null; }
  }
  if (o.aparelho.imei && o.aparelho.imei === o.aparelho.imei2 && o.aparelho.imei2 !== antigo?.imei2) { toast(traduzirTexto("O IMEI 2 deve ser diferente do primeiro IMEI."), 'warn'); return null; }
  const a = o.aparelho;
  if (['Entregue', 'Cancelada'].includes(o.status)) {
    osLimparEnvioSenha(a, false);
  } else if (a.senha || a.senhaPadrao?.length) {
    const sessao = osSessao;
    const valor = a.senhaTipo === 'padrao' ? { tipo: 'padrao', pontos: a.senhaPadrao } : { tipo: a.senhaTipo, texto: a.senha };
    if (sessao) { sessao.ocupado = 'Protegendo senha…'; $('#os-foot').innerHTML = osFooter(); }
    try {
      const envelope = await osCifrarSenha(valor);
      if (osSessao !== sessao || osDraft !== o) return null;
      osLimparEnvioSenha(a, true);
      a.senhaEnvelope = envelope;
    } catch (e) {
      toast(e.message || 'Não foi possível proteger a senha.', 'warn');
      return null;
    } finally {
      if (sessao && osSessao === sessao) { sessao.ocupado = ''; $('#os-foot').innerHTML = osFooter(); }
    }
  } else {
    delete a.senhaTipo; delete a.senha; delete a.senhaPadrao;
  }
  o.servicos = o.servicos.filter(s => s.desc.trim() || s.valor);
  o.pecas = o.pecas.filter(p => p.prodId || p.desc.trim() || p.valor);
  let saved;
  if (!o.id) {
    o.id = nextId('os'); o.num = o.id; o.data = nowISO(); o.userId = user.id;
    const origem = garantiaOrigemOS(o);
    o.historico = [{ data: o.data, status: o.status, userId: user.id,
      obs: origem ? 'Retorno de garantia de ' + origem : 'OS aberta' }];
    saved = clone(o); state.os.push(saved);
  } else {
    const idx = state.os.findIndex(x => x.id === o.id); const old = state.os[idx];
    if (!old) { toast(traduzirTexto("Esta OS saiu da lista. Abra novamente antes de salvar."), 'warn'); return null; }
    if (old.respostaOrcamentoPortal?.data !== o.respostaOrcamentoPortal?.data) {
      toast('O cliente respondeu pelo portal. Reabra a OS para conferir o orçamento antes de editar.', 'warn');
      return null;
    }
    if (osSessao) o.fotos = osJuntarFotos(o, old, osSessao.baseFotos);
    if (osSessao && o.status === osSessao.baseStatus) o.status = old.status;
    if (osSessao && osMesmoIcloud(o.icloud, osSessao.baseIcloud)) o.icloud = old.icloud;
    o.historico = [...(old.historico || [])];
    if (old.status !== o.status) { o.historico.push({ data: nowISO(), status: o.status, userId: user.id }); if (o.status === 'Entregue' && !o.entregueEm) o.entregueEm = nowISO(); }
    saved = clone(o); state.os[idx] = saved;
  }
  if (saved.diagId) { const d = (state.diagnosticos || []).find(x => x.id === saved.diagId); if (d) d.osId = saved.id; }
  osDraft = clone(saved);
  if (osSessao) {
    osSessao.baseStatus = saved.status;
    osSessao.baseIcloud = saved.icloud;
    osSessao.baseFotos = Object.fromEntries(Object.keys(OS_FASES).map(f => [f, osFotos(saved, f)]));
  }
  save(); return saved;
}
ACT.osSalvar = async () => {
  const orcamento = osSessao?.orcamento;
  const novo = !osDraft.id; const o = await osPersist(); if (!o) return;
  if (orcamento) { osUI.busca=''; osUI.filtroOrc=''; }
  closeModal(); render();
  if (orcamento) {
    openModal({title:osTexto('Orçamento salvo','Estimate saved'),size:'sm',html:`<div class="modal-b">OS ${pad(o.num,4)} · ${esc(aparelhoTxt(o))} · <b>${brl(osTotais(o).total)}</b></div><div class="modal-f"><button class="btn" data-act="closeModal">${traduzirTextoHtml('Fechar')}</button><button class="btn primary" data-act="osOrcId" data-id="${o.id}">${osTexto('Imprimir orçamento','Print estimate')}</button></div>`});
  } else if (novo) {
    const c = cliById(o.clienteId);
    openModal({ title: '', size: 'sm', html: `<div class="modal-b center"><div class="ok-ico">✓</div><h2>OS nº ${pad(o.num, 4)} aberta</h2><p class="muted">${esc(aparelhoTxt(o))} · ${esc(c.nome)}</p></div><div class="modal-f col"><button class="btn primary" data-act="osPrintId" data-id="${o.id}">${traduzirTextoHtml("Imprimir OS (A4, 2 vias)")}</button><div class="row-flex"><button class="btn" data-act="osCupomId" data-id="${o.id}">${traduzirTextoHtml("Comprovante 80mm")}</button>${c.telefone ? `<button class="btn" data-act="osWhatsId" data-id="${o.id}">${traduzirTextoHtml("Enviar no WhatsApp")}</button>` : ''}</div></div>` });
  } else toast(traduzirTexto("OS salva"), 'ok');
};
ACT.osPrint = async () => { const o = await osPersist(); if (o) { osRerender(); printHTML(osPrintHTML(o), 'a4'); } };
ACT.osPrintCupom = async () => { const o = await osPersist(); if (o) { osRerender(); printHTML(osCupomHTML(o)); } };
ACT.osWhats = async () => { const o = await osPersist(); if (!o) return; osRerender(); osRevisarWhats(o); };
ACT.osPrintId = el => printHTML(osPrintHTML(state.os.find(o => o.id === +el.dataset.id)), 'a4');
ACT.osCupomId = el => printHTML(osCupomHTML(state.os.find(o => o.id === +el.dataset.id)));
ACT.osWhatsId = el => osRevisarWhats(state.os.find(x => x.id === +el.dataset.id));
ACT.osPortal = () => {
  const osId = osDraft.id;
  const portal = state.portaisOS.find(p => p.osId === osId && p.expira > nowISO());
  openModal({ title: traduzirTexto("Link de acompanhamento"), size: 'sm', html: `<div class="modal-b">
    <p>${traduzirTextoHtml("O link mostra o andamento e o orçamento e vale por 30 dias. Para aceitar respostas, salve a OS como")} <b>${traduzirTextoHtml("Aguardando aprovação")}</b>.</p>
    ${portal?.decisao ? `<p>${traduzirTextoHtml("Última resposta do cliente:")} <b>${{ aprovar: 'Aprovado', parcial: 'Aprovado parcialmente', recusar: 'Recusado' }[portal.decisao.tipo] || ''}</b> em ${fmtDT(portal.decisao.data)}.</p>` : ''}
    ${portal ? ("<p>" + traduzirTextoHtml("Gerar outro link invalida o anterior.") + "</p>") : ''}</div>
    <div class="modal-f">${portal ? `<button class="btn link-danger" data-act="osRevogarPortal" data-id="${osId}">${traduzirTextoHtml("Revogar link")}</button>` : ''}
    <button class="btn primary" data-act="osGerarPortal" data-id="${osId}">${traduzirTextoHtml("Salvar OS e gerar link")}</button></div>` });
};
ACT.osGerarPortal = async el => {
  const o = await osPersist();
  if (!o || o.id !== +el.dataset.id) return;
  el.disabled = true;
  try {
    const { url, acesso } = await operarLoja('os-link', { osId: o.id }, true);
    const telefone = cliById(o.clienteId)?.telefone;
    closeModal();
    openModal({ title: traduzirTexto("Link do cliente"), size: 'sm', html: `<div class="modal-b">
      <p>Acesso: ${esc(acesso)}.</p><input aria-label="${traduzirTextoHtml("Link do cliente")}" id="os-link-gerado" readonly value="${esc(url)}">
      </div><div class="modal-f"><button class="btn" data-act="copiarPortal">${traduzirTextoHtml("Copiar link")}</button>
      ${telefone && acesso !== 'somente neste PC' ? `<button class="btn primary" data-act="whatsPortal" data-id="${o.id}">${traduzirTextoHtml("Abrir no WhatsApp")}</button>` : ''}
      <button class="btn" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
  } catch (e) { toast(e.message, 'warn'); } finally { el.disabled = false; }
};
ACT.copiarPortal = async () => {
  const campo = $('#os-link-gerado');
  campo.select();
  try { await navigator.clipboard.writeText(campo.value); toast(traduzirTexto("Link copiado."), 'ok'); }
  catch { toast(traduzirTexto("Link selecionado. Use Ctrl+C para copiar."), 'warn'); }
};
ACT.whatsPortal = el => {
  const o = osById(+el.dataset.id);
  const telefone = o && cliById(o.clienteId)?.telefone;
  if (telefone) whats(telefone, `Acompanhe a ordem de serviço nº ${pad(o.num, 4)}: ${$('#os-link-gerado').value}`);
};
ACT.osRevogarPortal = async el => {
  if (!await confirmDialog(traduzirTexto("Revogar o link do cliente?"), { ok: 'Revogar' })) return;
  try {
    await operarLoja('os-link/revogar', { osId: +el.dataset.id }, true);
    closeModal(); toast(traduzirTexto("Link revogado."), 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
function osRevisarWhats(o) {
  const c = o && cliById(o.clienteId);
  if (!c?.telefone) return toast(traduzirTexto("Cadastre o telefone do cliente primeiro."), 'warn');
  openModal({ title:traduzirTexto("Revisar mensagem da OS"), size:'sm', html:`<form data-form="osWhatsEnviar" data-id="${o.id}">
    <div class="modal-b"><p>${esc(c.nome)} · ${esc(c.telefone)}</p>
    <label for="os-whats-msg">${traduzirTextoHtml("Mensagem")}</label><textarea id="os-whats-msg" rows="8" required maxlength="4000">${esc(osMsg(o))}</textarea></div>
    <div class="modal-f"><button class="btn" type="button" data-act="closeModal">${traduzirTextoHtml("Voltar")}</button><button class="btn primary">${traduzirTextoHtml("Abrir no WhatsApp")}</button></div>
    </form>` });
}
FORMS.osWhatsEnviar = form => {
  const o = state.os.find(x => x.id === +form.dataset.id);
  const c = o && cliById(o.clienteId);
  const msg = form.querySelector('textarea').value.trim();
  if (c?.telefone && msg) whats(c.telefone,msg);
};
function osMsg(o) {
  const c = cliById(o.clienteId); const nome = c.nome.split(' ')[0]; const ap = aparelhoTxt(o); const L = state.config.loja; const t = osTotais(o);
  const itens = [...o.servicos.map(s => `• ${s.desc}: ${brl(s.valor)}`), ...o.pecas.map(p => `• ${p.qtd > 1 ? p.qtd + 'x ' : ''}${p.desc}: ${brl(p.valor * p.qtd)}`)].join('\n');
  const head = `Olá, ${nome}! Aqui é da ${L.nome}.\n`;
  switch (o.status) {
    case 'Aberta': return `${head}Recebemos seu ${ap} para análise. Sua ordem de serviço é a nº ${pad(o.num, 4)}.${o.previsao ? ` Previsão: ${fmtKey(o.previsao)}.` : ''} Avisaremos assim que tivermos o orçamento.`;
    case 'Aguardando aprovação': return `${head}O orçamento do seu ${ap} (OS nº ${pad(o.num, 4)}) ficou pronto:\n\n${itens}${o.desconto ? `\nDesconto: −${brl(o.desconto)}` : ''}\n*Total: ${brl(t.total)}*\n\nPodemos seguir com o conserto? Responda SIM para aprovar.`;
    case 'Aguardando peça': return `${head}Seu ${ap} (OS nº ${pad(o.num, 4)}) está aguardando a chegada da peça. Assim que chegar, damos continuidade e avisamos você.`;
    case 'Em teste': return `${head}Seu ${ap} (OS nº ${pad(o.num, 4)}) está em teste. Avisaremos quando estiver pronto para retirada.`;
    case 'Pronta': return `${head}Boa notícia: seu ${ap} está *pronto para retirada*! (OS nº ${pad(o.num, 4)})\nValor: ${brl(t.total)}\n\nAceitamos Pix, cartão e dinheiro. Te esperamos!`;
    case 'Entregue': return `${head}Obrigado por confiar na gente com o seu ${ap}! O serviço tem garantia de ${o.garantiaDias} dias. Qualquer coisa, estamos à disposição.`;
    default: return `${head}Atualização da OS nº ${pad(o.num, 4)} (${ap}): ${o.status}.`;
  }
}
function osPrintHTML(o) {
  const c = cliById(o.clienteId) || {}; const t = osTotais(o); const L = state.config.loja;
  const via = nomeVia => `${lojaHeaderA4('OS Nº ' + pad(o.num, 4), 'Entrada: ' + fmtDT(o.data) + ' · ' + nomeVia)}
  <div class="g2"><div class="box"><div class="k">${traduzirTextoHtml("Cliente")}</div><b>${esc(c.nome)}</b><div>${esc([c.telefone, c.cpf && 'CPF ' + c.cpf].filter(Boolean).join(' · '))}</div>${c.endereco ? `<div class="small">${esc(c.endereco)}</div>` : ''}</div>
  <div class="box"><div class="k">${traduzirTextoHtml("Aparelho")}</div><b>${esc(o.aparelho.tipo)} ${esc(aparelhoTxt(o))}</b><div>${esc([o.aparelho.cor && 'Cor ' + o.aparelho.cor, o.aparelho.imei && (dgImeiValido(o.aparelho.imei) ? 'IMEI ' : 'Identificador ') + o.aparelho.imei, o.aparelho.imei2 && 'IMEI 2 ' + o.aparelho.imei2, o.aparelho.serial && 'Série ' + o.aparelho.serial].filter(Boolean).join(' · '))}</div><div class="small">Senha/padrão: ${o.aparelho.senhaGuardada || o.aparelho.senhaEnvelope ? 'informada (registrada no sistema)' : 'não informada'}</div></div></div>
  <div class="box"><div class="k">${traduzirTextoHtml("Defeito relatado")}</div>${esc(o.defeito)}${o.acessorios ? `<div class="small" style="margin-top:4px"><b>${traduzirTextoHtml("Acessórios:")}</b> ${esc(o.acessorios)}</div>` : ''}${o.obsEntrada ? `<div class="small"><b>${traduzirTextoHtml("Estado do aparelho:")}</b> ${esc(o.obsEntrada)}</div>` : ''}</div>
  ${avariasBoxA4(o)}
  ${Object.keys(o.checklist).length ? `<div class="box"><div class="k">${traduzirTextoHtml("Checklist de entrada")}</div><div class="small">${Object.entries(o.checklist).map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join(' &nbsp;·&nbsp; ')}</div></div>` : ''}
  ${o.servicos.length || o.pecas.length ? `<table><thead><tr><th>${traduzirTextoHtml("Descrição")}</th><th class="r" style="width:50px">${traduzirTextoHtml("Qtd")}</th><th class="r" style="width:100px">${traduzirTextoHtml("Valor")}</th></tr></thead><tbody>${o.servicos.map(s => `<tr><td>${esc(s.desc)}</td><td class="r">1</td><td class="r">${brl(s.valor)}</td></tr>`).join('')}${o.pecas.map(p => `<tr><td>${esc(p.desc)}</td><td class="r">${p.qtd}</td><td class="r">${brl(p.valor * p.qtd)}</td></tr>`).join('')}${o.desconto ? `<tr><td colspan="2">${traduzirTextoHtml("Desconto")}</td><td class="r">-${brl(o.desconto)}</td></tr>` : ''}</tbody></table><div class="tot">Total: ${brl(t.total)}</div>` : ("<div class=\"box small\">" + traduzirTextoHtml("Orçamento: a definir após análise técnica.") + "</div>")}
  ${o.laudo ? `<div class="box"><div class="k">${traduzirTextoHtml("Laudo técnico")}</div>${esc(o.laudo)}</div>` : ''}
  <div class="small" style="margin-top:6px">Status: <b>${esc(o.status)}</b>${o.previsao ? ` · Previsão: <b>${fmtKey(o.previsao)}</b>` : ''} · Garantia do serviço: <b>${o.garantiaDias} dias</b>${o.tecnico ? ` · Técnico: ${esc(o.tecnico)}` : ''}</div>
  <p class="small muted" style="margin-top:8px">${esc(state.config.osTermos)}</p>
  <div class="sign"><div>${esc(c.nome)}<br><span class="small">${traduzirTextoHtml("Cliente")}</span></div><div>${esc(L.nome)}<br><span class="small">${traduzirTextoHtml("Loja")}</span></div></div>`;
  return `<div>${via('Via da loja')}</div><div style="page-break-before:always">${via('Via do cliente')}</div>`;
}
function osCupomHTML(o) {
  const c = cliById(o.clienteId) || {}; const t = osTotais(o);
  return `${lojaHeaderCupom()}<div class="c b">ORDEM DE SERVIÇO Nº ${pad(o.num, 4)}</div><div class="c">${fmtDT(o.data)}</div><div class="hr"></div>
  <div>Cliente: ${esc(c.nome)}</div><div>Tel: ${esc(c.telefone || '-')}</div><div>Aparelho: ${esc(aparelhoTxt(o))}</div>${o.aparelho.imei ? `<div>IMEI: ${esc(o.aparelho.imei)}</div>` : ''}
  <div class="hr"></div><div class="b">${traduzirTextoHtml("Defeito:")}</div><div>${esc(o.defeito)}</div>${o.acessorios ? `<div>Acessórios: ${esc(o.acessorios)}</div>` : ''}<div>Avarias: ${(o.danos || []).length ? esc(avariasTxt(o)) : 'nenhuma aparente'}</div>
  ${t.total ? `<div class="hr"></div>${o.servicos.map(s => `<div class="row"><span>${esc(s.desc)}</span><span>${brl(s.valor)}</span></div>`).join('')}${o.pecas.map(p => `<div class="row"><span>${esc(p.desc)}</span><span>${brl(p.valor * p.qtd)}</span></div>`).join('')}<div class="row big"><span>TOTAL</span><span>${brl(t.total)}</span></div>` : ''}
  <div class="hr"></div><div>Status: ${esc(o.status)}</div>${o.previsao ? `<div>Previsão: ${fmtKey(o.previsao)}</div>` : ''}<div>Garantia: ${o.garantiaDias} dias</div>
  <div class="hr"></div><div class="sm">${esc(state.config.osTermos)}</div><br><div class="c">_____________________________</div><div class="c">${traduzirTextoHtml("Assinatura do cliente")}</div><div class="c sm">${traduzirTextoHtml("Apresente este comprovante na retirada")}</div>`;
}
// ----- Mapa de avarias 3D (entrada da OS) -----
const AVARIAS = { 'Trincado': '#ff3b30', 'Risco': '#ff9500', 'Amassado': '#af52de', 'Umidade / oxidação': '#007aff', 'Peça faltando': '#8e8e93', 'Outro': '#34c759' };
const FACES = { front: 'Frente', back: 'Traseira', left: 'Lateral esquerda', right: 'Lateral direita', top: 'Topo', bottom: 'Base' };
const PH_VIEWS = { front: [-12, 22], back: [-12, 202], left: [0, 90], right: [0, -90], top: [-90, 0], bottom: [90, 0] };
const ph3d = { rx: -12, ry: 22, tipo: 'Trincado' };
function phDims(tipo) { return tipo === 'Tablet' ? { w: 230, h: 320, d: 12, r: 18, s: 0.88 } : { w: 150, h: 304, d: 16, r: 24, s: 1 }; }
const ph3dTr = s => `scale(${s}) rotateX(${ph3d.rx}deg) rotateY(${ph3d.ry}deg)`;
function ph3dHTML(o) {
  o.danos = o.danos || [];
  const D = phDims(o.aparelho.tipo); const sw = D.w - 2 * D.r, sh = D.h - 2 * D.r;
  const face = (f, w, h, tr, cls, inner) => `<div class="ph-face ${cls}" data-face="${f}" title="${FACES[f]}" style="width:${w}px;height:${h}px;left:${(D.w - w) / 2}px;top:${(D.h - h) / 2}px;transform:${tr}">${inner}${o.danos.map((d, i) => d.face === f ? `<span class="ph-mk" style="left:${d.x}%;top:${d.y}%;background:${AVARIAS[d.tipo] || '#34c759'}">${i + 1}</span>` : '').join('')}</div>`;
  const slabs = Array.from({ length: Math.floor(D.d / 2) }, (_, i) => `<div class="ph-slab" style="border-radius:${D.r}px;transform:translateZ(${-D.d / 2 + 1 + i * 2}px)"></div>`).join('');
  const body = slabs
    + face('front', D.w, D.h, `translateZ(${D.d / 2}px)`, 'ph-front', '<i class="ph-notch"></i>')
    + face('back', D.w, D.h, `rotateY(180deg) translateZ(${D.d / 2}px)`, 'ph-back', '<i class="ph-cam"><b></b><b></b><b></b></i>')
    + face('left', D.d, sh, `rotateY(-90deg) translateZ(${D.w / 2}px)`, 'ph-side', '<i class="ph-key" style="top:14%;height:12%"></i><i class="ph-key" style="top:30%;height:12%"></i>')
    + face('right', D.d, sh, `rotateY(90deg) translateZ(${D.w / 2}px)`, 'ph-side', '<i class="ph-key" style="top:20%;height:16%"></i>')
    + face('top', sw, D.d, `rotateX(90deg) translateZ(${D.h / 2}px)`, 'ph-side', '')
    + face('bottom', sw, D.d, `rotateX(-90deg) translateZ(${D.h / 2}px)`, 'ph-side', '<i class="ph-port"></i>');
  const lista = o.danos.length ? o.danos.map((d, i) => `<div class="ph-li"><span class="ph-n" style="background:${AVARIAS[d.tipo] || '#34c759'}">${i + 1}</span><select data-ch="ph3dTipoItem" data-i="${i}">${Object.keys(AVARIAS).map(t => `<option ${t === d.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select><small class="muted">${FACES[d.face]}</small><input data-in="ph3dObs" data-i="${i}" value="${esc(d.obs || '')}" placeholder="${traduzirTextoHtml("Detalhe (opcional)")}"><button class="icon-btn" data-act="ph3dDel" data-i="${i}" title="${traduzirTextoHtml("Remover")}">×</button></div>`).join('')
    : ("<div class=\"muted small\">" + traduzirTextoHtml("Nenhuma avaria marcada. Se o aparelho tiver danos, escolha o tipo acima e clique no lugar do dano no celular.") + "</div>");
  return `<div class="ph-wrap"><div class="ph-stage" title="${traduzirTextoHtml("Arraste para girar · clique para marcar")}"><div class="ph-body" data-s="${D.s}" style="width:${D.w}px;height:${D.h}px;transform:${ph3dTr(D.s)}">${body}</div><div class="ph-hint">${traduzirTextoHtml("Arraste para girar · clique para marcar")}</div></div>
    <div class="ph-panel"><div class="sub" style="margin-top:0">${traduzirTextoHtml("Tipo de avaria")}</div><div class="chips ph-tipos">${Object.entries(AVARIAS).map(([t, c]) => `<button class="chip ${ph3d.tipo === t ? 'on' : ''}" data-act="ph3dTipo" data-t="${esc(t)}"><span class="ph-dot" style="background:${c}"></span>${esc(t)}</button>`).join('')}</div>
    <div class="sub">${traduzirTextoHtml("Ver lado")}</div><div class="ph-views">${Object.keys(PH_VIEWS).map(v => `<button class="btn sm" data-act="ph3dView" data-v="${v}">${{ left: 'Esquerda', right: 'Direita' }[v] || FACES[v]}</button>`).join('')}</div>
    <div class="sub">Marcações ${o.danos.length ? `<button class="btn sm ghost" data-act="ph3dLimpar" style="float:right;margin-top:-6px">${traduzirTextoHtml("Limpar")}</button>` : ''}</div>${lista}</div></div>`;
}
function ph3dRefresh() { const w = $('#ph3d-wrap'); if (w) w.innerHTML = ph3dHTML(osDraft); }
function ph3dApply(drag) { const b = $('.ph-body'); if (!b) return; b.classList.toggle('drag', !!drag); b.style.transform = ph3dTr(+b.dataset.s || 1); }
ACT.ph3dTipo = el => { ph3d.tipo = el.dataset.t; ph3dRefresh(); };
ACT.ph3dView = el => { [ph3d.rx, ph3d.ry] = PH_VIEWS[el.dataset.v]; ph3dApply(); };
ACT.ph3dDel = el => { osDraft.danos.splice(+el.dataset.i, 1); ph3dRefresh(); };
ACT.ph3dLimpar = async () => { if (await confirmDialog(traduzirTexto("Apagar todas as marcações de avaria?"), { ok: 'Apagar' })) { osDraft.danos = []; ph3dRefresh(); } };
CH.ph3dTipoItem = el => { osDraft.danos[+el.dataset.i].tipo = el.value; ph3dRefresh(); };
IN.ph3dObs = el => { osDraft.danos[+el.dataset.i].obs = el.value; };
document.addEventListener('pointerdown', e => {
  const st = e.target.closest('.ph-stage'); if (!st || e.button !== 0 || !osDraft) return;
  e.preventDefault();
  const face = e.target.closest('[data-face]');
  const g = { x: e.clientX, y: e.clientY, rx: ph3d.rx, ry: ph3d.ry, moved: false, face, ox: e.offsetX, oy: e.offsetY };
  st.setPointerCapture(e.pointerId);
  const mv = ev => {
    const dx = ev.clientX - g.x, dy = ev.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    g.moved = true; ph3d.ry = g.ry + dx * 0.6; ph3d.rx = Math.max(-90, Math.min(90, g.rx - dy * 0.6)); ph3dApply(true);
  };
  const up = () => {
    st.removeEventListener('pointermove', mv); st.removeEventListener('pointerup', up); st.removeEventListener('pointercancel', up);
    if (g.moved) { ph3dApply(); return; }
    if (!g.face) return;
    const x = Math.round(Math.min(100, Math.max(0, g.ox / g.face.clientWidth * 100)) * 10) / 10;
    const y = Math.round(Math.min(100, Math.max(0, g.oy / g.face.clientHeight * 100)) * 10) / 10;
    osDraft.danos.push({ face: g.face.dataset.face, x, y, tipo: ph3d.tipo, obs: '' });
    ph3dRefresh();
  };
  st.addEventListener('pointermove', mv); st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
});
function avariasSVG(o) {
  const R = { left: [0, 16, 10, 180], front: [16, 16, 90, 180], right: [112, 16, 10, 180], top: [16, 0, 90, 10], bottom: [16, 202, 90, 10], back: [146, 16, 90, 180] };
  const rect = (f, rx) => { const [x, y, w, h] = R[f]; return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="#fff" stroke="#333" stroke-width="1"/>`; };
  const mk = (o.danos || []).map((d, i) => { const [x, y, w, h] = R[d.face]; const cx = (x + w * d.x / 100).toFixed(1), cy = (y + h * d.y / 100).toFixed(1); return `<circle cx="${cx}" cy="${cy}" r="6" fill="${AVARIAS[d.tipo] || '#34c759'}" stroke="#fff" stroke-width="1"/><text x="${cx}" y="${(+cy + 2.6).toFixed(1)}" font-size="7.5" font-weight="700" text-anchor="middle" fill="#fff">${i + 1}</text>`; }).join('');
  return `<svg viewBox="-8 -8 252 248" width="180" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI,Arial,sans-serif">${rect('front', 12)}<rect x="21" y="21" width="80" height="170" rx="8" fill="#f1f1f1" stroke="#999" stroke-width=".6"/><rect x="52" y="24" width="18" height="5" rx="2.5" fill="#999"/>${rect('back', 12)}<rect x="152" y="22" width="26" height="26" rx="7" fill="#f1f1f1" stroke="#999" stroke-width=".6"/><circle cx="159" cy="29" r="4" fill="#999"/><circle cx="171" cy="29" r="4" fill="#999"/><circle cx="159" cy="41" r="4" fill="#999"/>${rect('left', 4)}${rect('right', 4)}${rect('top', 4)}${rect('bottom', 4)}<text x="5" y="10" font-size="7" text-anchor="middle" fill="#666">E</text><text x="117" y="10" font-size="7" text-anchor="middle" fill="#666">D</text><text x="61" y="7.5" font-size="6" text-anchor="middle" fill="#999">${traduzirTextoHtml("topo")}</text><text x="61" y="209.5" font-size="6" text-anchor="middle" fill="#999">base</text><text x="61" y="230" font-size="9" text-anchor="middle" fill="#333">${traduzirTextoHtml("Frente")}</text><text x="191" y="230" font-size="9" text-anchor="middle" fill="#333">${traduzirTextoHtml("Traseira")}</text>${mk}</svg>`;
}
function avariasBoxA4(o) {
  const d = o.danos || [];
  return `<div class="box" style="display:flex;gap:14px;align-items:flex-start"><div>${avariasSVG(o)}</div><div style="flex:1"><div class="k">${traduzirTextoHtml("Avarias constatadas na entrada")}</div>${d.length ? `<ol style="margin:4px 0 0 18px;padding:0">${d.map(x => `<li><b>${esc(x.tipo)}</b> · ${FACES[x.face]}${x.obs ? ' — ' + esc(x.obs) : ''}</li>`).join('')}</ol>` : ("<div style=\"margin-top:4px\">" + traduzirTextoHtml("Nenhuma avaria marcada: aparelho recebido sem danos externos aparentes.") + "</div>")}<div class="small muted" style="margin-top:8px">${traduzirTextoHtml("As marcações foram feitas na presença do cliente, que as confere ao assinar esta ordem de serviço.")}</div></div></div>`;
}
const avariasTxt = o => (o.danos || []).map((d, i) => `${i + 1}. ${d.tipo} (${FACES[d.face]}${d.obs ? ': ' + d.obs : ''})`).join('; ');

ACT.osCobrar = async () => {
  const o = await osPersist(); if (!o) return;
  if (!caixaAberto()) return toast(traduzirTexto("Abra o caixa antes de cobrar a OS"), 'warn');
  const indisponivel = o.pecas.find(p => {
    const produto = prodById(p.prodId);
    return produto?.imei && (p.qtd > produto.estoque || p.qtd > 1000);
  });
  if (indisponivel) return toast(traduzirTexto("Confira o estoque das peças que exigem IMEI ou número de série."), 'warn');
  if (pdv.itens.length && pdv.osId !== o.id && !(await confirmDialog(traduzirTexto("O carrinho da tela de venda tem itens. Substituir pelos itens desta OS?"), { ok: 'Substituir' }))) return;
  pdv = newCart(); pdv.clienteId = o.clienteId; pdv.osId = o.id;
  o.servicos.forEach(s => pdv.itens.push({ key: uid(), prodId: null, nome: `Serviço: ${s.desc || 'reparo'}`, qtd: 1, preco: s.valor, custo: 0, desc: 0, imei: '' }));
  for (const p of o.pecas) {
    const produto = prodById(p.prodId);
    const linha = { prodId: p.prodId, nome: p.desc || produto?.nome || 'Peça', qtd: p.qtd, preco: p.valor,
      custo: p.custo || 0, custoInformado: p.custoInformado === true, desc: 0, imei: '' };
    if (produto?.imei) {
      for (let i = 0; i < p.qtd; i++) pdv.itens.push({ ...linha, key: uid(), qtd: 1, imeiReq: true });
    } else pdv.itens.push({ ...linha, key: uid() });
  }
  if (!pdv.itens.length) pdv.itens.push({ key: uid(), prodId: null, nome: `Serviço OS nº ${pad(o.num, 4)}`, qtd: 1, preco: 0, custo: 0, desc: 0, imei: '' });
  pdv.desconto = o.desconto || 0;
  closeAllModals(); view = 'pdv'; render(); toast(`OS nº ${pad(o.num, 4)} enviada para a tela de venda`, 'ok');
};

// ===================== VENDAS =====================
const vendUI = { de: addDays(dayKey(), -6), ate: dayKey(), busca: '', status: 'todas' };
function vendasFiltradas() {
  const t = norm(vendUI.busca);
  return state.vendas.filter(v => {
    const k = dayKey(v.data); if (k < vendUI.de || k > vendUI.ate) return false;
    if (vendUI.status !== 'todas' && v.status !== vendUI.status) return false;
    if (!t) return true;
    const c = v.clienteId ? cliById(v.clienteId) || {} : {};
    return norm(`${pad(v.num, 6)} ${v.num} ${c.nome || ''} ${v.itens.map(i => i.nome + ' ' + i.imei).join(' ')}`).includes(t);
  }).reverse();
}
function vendTable() {
  const list = vendasFiltradas(); const ok = list.filter(v => v.status === 'ok');
  if (!list.length) return ("<div class=\"empty\">" + traduzirTextoHtml("Nenhuma venda no período.") + "</div>");
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Nº")}</th><th>${traduzirTextoHtml("Data")}</th><th>${traduzirTextoHtml("Cliente")}</th><th>${traduzirTextoHtml("Itens")}</th><th>${traduzirTextoHtml("Pagamento")}</th><th>${traduzirTextoHtml("Atendente")}</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>
  ${list.map(v => `<tr class="click" data-act="vendaDet" data-id="${v.id}"><td class="b num">${pad(v.num, 6)}</td><td>${fmtDT(v.data)}</td><td>${esc(v.clienteId ? (cliById(v.clienteId) || {}).nome || '' : 'Consumidor final')}</td><td>${esc(v.itens.map(i => (i.qtd > 1 ? i.qtd + 'x ' : '') + i.nome).join(', ').slice(0, 60))}</td><td>${v.pagamentos.map(p => FORMAS[p.forma]).join(' + ')}</td><td>${esc((userById(v.userId) || {}).nome || '')}</td><td>${v.status === 'ok' ? badge('Concluída', 'green') : badge('Cancelada', 'red')}</td><td class="right num b">${brl(v.total)}</td></tr>`).join('')}
  </tbody><tfoot><tr><td colspan="7">${ok.length} venda(s) concluída(s)${list.length - ok.length ? ` · ${list.length - ok.length} cancelada(s)` : ''}</td><td class="right num">${brl(sum(ok, v => v.total))}</td></tr></tfoot></table></div>`;
}
VIEWS.vendas = {
  title: 'Vendas', render() {
    return `<div class="toolbar"><input class="search" data-in="vendBusca" placeholder="${traduzirTextoHtml("Nº da venda, cliente, produto ou IMEI")}" value="${esc(vendUI.busca)}" autocomplete="off">
      <input type="date" value="${vendUI.de}" data-ch="vendDe"><span class="muted">${traduzirTextoHtml("até")}</span><input type="date" value="${vendUI.ate}" data-ch="vendAte">
      <div class="tabs"><button class="tab" data-act="vendRange" data-r="0">${traduzirTextoHtml("Hoje")}</button><button class="tab" data-act="vendRange" data-r="6">${traduzirTextoHtml("7 dias")}</button><button class="tab" data-act="vendRange" data-r="29">${traduzirTextoHtml("30 dias")}</button></div>
      <select data-ch="vendStatus"><option value="todas">${traduzirTextoHtml("Todas")}</option><option value="ok" ${vendUI.status === 'ok' ? 'selected' : ''}>${traduzirTextoHtml("Concluídas")}</option><option value="cancelada" ${vendUI.status === 'cancelada' ? 'selected' : ''}>${traduzirTextoHtml("Canceladas")}</option></select>
      <div class="sp"></div><button class="btn" data-act="exportVendas">${traduzirTextoHtml("Exportar")}</button></div>
      <div class="card" id="vend-table">${vendTable()}</div>`;
  }
};
IN.vendBusca = el => { vendUI.busca = el.value; $('#vend-table').innerHTML = vendTable(); };
CH.vendDe = el => { if (el.value) { vendUI.de = el.value; $('#vend-table').innerHTML = vendTable(); } };
CH.vendAte = el => { if (el.value) { vendUI.ate = el.value; $('#vend-table').innerHTML = vendTable(); } };
CH.vendStatus = el => { vendUI.status = el.value; $('#vend-table').innerHTML = vendTable(); };
ACT.vendRange = el => { vendUI.ate = dayKey(); vendUI.de = addDays(vendUI.ate, -(+el.dataset.r)); render(); };
ACT.exportVendas = () => {
  const rows = [['numero', 'data', 'cliente', 'itens', 'subtotal', 'descontos', 'total', 'custo', 'lucro', 'pagamento', 'atendente', 'status']];
  vendasFiltradas().reverse().forEach(v => rows.push([v.num, fmtDT(v.data), v.clienteId ? (cliById(v.clienteId) || {}).nome : 'Consumidor final', v.itens.map(i => `${i.qtd}x ${i.nome}`).join(' | '), moneyIn(v.subtotal), moneyIn(v.descItens + v.desconto), moneyIn(v.total), moneyIn(custoVenda(v)), moneyIn(v.total - custoVenda(v)), v.pagamentos.map(p => FORMAS[p.forma] + ' ' + moneyIn(p.valor)).join(' + '), (userById(v.userId) || {}).nome, v.status]));
  if (!verFinanceiro()) {
    const colunaCusto = rows[0].indexOf('custo');
    rows.forEach(row => row.splice(colunaCusto, 2));
  }
  download(`vendas-${vendUI.de}-a-${vendUI.ate}.csv`, toCSV(rows));
};
ACT.vendaDet = el => vendaDetalhe(+el.dataset.id);
const devolucoesDaVenda = id => state.devolucoes.filter(d => d.vendaId === id);
function devolucoesResumo(id) {
  return devolucoesDaVenda(id).map(d => {
    const troca = d.tipo === 'troca';
    const nova = troca && state.vendas.find(v => v.trocaId === d.id && v.status === 'ok');
    return `<div class="list-item"><div class="grow"><b>${troca ? 'Troca' : 'Devolução'} de ${fmtDT(d.data)}</b>
    <small>${esc(d.motivo)} · ${d.itens.map(i => `${i.qtd} × ${esc(i.nome)}`).join(', ')}</small>
    <small>${d.pagamentos.map(p => `${FORMAS[p.forma]} ${brl(p.valor)}`).join(' · ')}</small></div><b>${brl(d.total)}</b>
    ${nova ? `<button class="btn sm" data-act="vendaDet" data-id="${nova.id}">Venda da troca nº ${pad(nova.num, 6)}</button>` :
      troca && isAdmin() ? `<button class="btn sm" data-act="venderTroca" data-id="${d.id}">${traduzirTextoHtml("Abrir venda da troca")}</button>` : ''}</div>`;
  }).join('');
}
ACT.venderTroca = el => {
  if (!isAdmin()) return;
  const troca = state.devolucoes.find(d => d.id === el.dataset.id && d.tipo === 'troca');
  const venda = troca && state.vendas.find(v => v.id === troca.vendaId);
  if (!venda || state.vendas.some(v => v.status === 'ok' && v.trocaId === troca.id)) return toast(traduzirTexto("A troca já tem uma venda vinculada."), 'warn');
  if (pdv.itens.length || pdv.osId || pdv.orcId) return toast(traduzirTexto("Conclua o carrinho atual antes de lançar a venda da troca."), 'warn');
  pdv = { ...newCart(), trocaId: troca.id, clienteId: venda.clienteId };
  closeAllModals(); view = 'pdv'; render(); toast(traduzirTexto("Selecione os produtos de substituição e finalize a nova venda."), 'ok');
};
ACT.devolverItens = async el => {
  const vendaId = +el.dataset.id;
  el.disabled = true;
  try {
    const { itens } = await operarLoja('devolucao/itens', { vendaId });
    const disponiveis = itens.filter(i => i.qtd > i.devolvido);
    if (!disponiveis.length) return toast(traduzirTexto("Todos os itens desta venda já foram devolvidos."), 'warn');
    openModal({ title: traduzirTexto("Devolver itens da venda"), size: 'lg', html: `<form data-form="devolucao" data-id="${vendaId}" data-operacao="${idOperacao()}">
      <div class="modal-b"><p>${traduzirTextoHtml("Selecione as quantidades e marque quais unidades voltarão ao estoque.")}</p>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th>${traduzirTextoHtml("Disponível")}</th><th>${traduzirTextoHtml("Devolver")}</th><th>${traduzirTextoHtml("Repor estoque")}</th></tr></thead><tbody>
      ${disponiveis.map(i => `<tr data-indice="${i.indice}"><td>${esc(i.nome)}</td><td>${i.qtd - i.devolvido}</td><td><input aria-label="Quantidade de ${esc(i.nome)}" name="quantidade" type="number" min="0" max="${i.qtd - i.devolvido}" step="1" value="0"></td>
        <td><input aria-label="Repor ${esc(i.nome)} no estoque" name="repor" type="checkbox" ${i.produto ? 'checked' : 'disabled'}></td></tr>`).join('')}
      </tbody></table></div>
      <div class="form-grid">${sel(traduzirTexto("Operação"), 'tipo', [['devolucao', 'Devolução'], ['troca', 'Troca com nova venda']], 'devolucao', 'c4')}
      ${fld(traduzirTexto("Motivo *"), 'motivo', '', 'c8', 'maxlength="200" required')}</div>
      <p class="hint">${traduzirTextoHtml("O estorno é registrado no PDV. Na troca, faça também a nova venda vinculada. Confirme os movimentos no banco ou na maquininha.")}</p>
      </div>${foot(traduzirTexto("Revisar devolução"))}</form>` });
  } catch (e) { toast(e.message, 'warn'); } finally { el.disabled = false; }
};
FORMS.devolucao = async f => {
  const itens = $$('tr[data-indice]', f).map(row => ({ indice: +row.dataset.indice,
    qtd: +$('[name="quantidade"]', row).value, repor: $('[name="repor"]', row).checked })).filter(i => i.qtd > 0);
  const pedido = { vendaId: +f.dataset.id, id: f.dataset.operacao, itens, motivo: f.motivo.value.trim(), tipo: f.tipo.value };
  const botao = $('button[type="submit"], .btn.primary', f);
  botao.disabled = true;
  try {
    const previa = await operarLoja('devolucao/previa', pedido);
    const texto = previa.pagamentos.map(p => `${FORMAS[p.forma]} ${brl(p.valor)}`).join(' · ');
    if (!await confirmDialog(`Registrar devolução de ${brl(previa.total)}?${texto ? ' Meios: ' + texto : ''}`, { ok: 'Registrar devolução' })) return;
    const acao = { tipo: 'devolucao', ref: String(pedido.vendaId) + '/' + pedido.id, valor: previa.total };
    const autorizacao = acaoPermitidaLocal(acao) ? null : await pedirAutorizacao(acao);
    if (!acaoPermitidaLocal(acao) && !autorizacao) return;
    const { registro } = await operarLoja('devolucao', { ...pedido, autorizacao, totalConfirmado: previa.total,
      formasConfirmadas: previa.pagamentos }, true);
    closeAllModals(); render(); toast(registro.tipo === 'troca' ? 'Retorno da troca registrado.' : 'Devolução registrada.', 'ok');
    if (registro.tipo === 'troca') ACT.venderTroca({ dataset: { id: registro.id } });
  } catch (e) { toast(e.message, 'warn'); } finally { botao.disabled = false; }
};
function vendaDetalhe(id) {
  const v = state.vendas.find(x => x.id === id); const c = v.clienteId ? cliById(v.clienteId) : null;
  const controlesPix = srv.on && (isAdmin() || (v.userId === user.id && user.papel !== 'estoque'));
  openModal({ title: `Venda nº ${pad(v.num, 6)} ${v.status === 'ok' ? '' : badge('Cancelada', 'red')}`, size: 'lg', html: `<div class="modal-b">
    <p class="muted">${fmtDT(v.data)} · Atendente: ${esc((userById(v.userId) || {}).nome || '-')} · Caixa nº ${v.caixaId} · Cliente: ${esc(c ? c.nome : 'Consumidor final')}${v.osId ? ` · OS nº ${pad(v.osId, 4)}` : ''}</p>
    ${v.status === 'cancelada' ? `<div class="alert warn">Cancelada em ${fmtDT(v.canceladaEm)} por ${esc((userById(v.canceladaPor) || {}).nome || '-')}. Motivo: ${esc(v.motivo || '-')}</div>` : ''}
    <table class="t"><thead><tr><th>Item</th><th class="right">${traduzirTextoHtml("Qtd")}</th><th class="right">${traduzirTextoHtml("Unitário")}</th><th class="right">${traduzirTextoHtml("Desconto")}</th><th class="right">Total</th></tr></thead><tbody>
    ${v.itens.map(i => `<tr><td>${esc(nomeItemVenda(i))}${i.imei ? `<small>IMEI/série: ${esc(i.imei)}</small>` : ''}</td><td class="right">${i.qtd}</td><td class="right num">${brl(i.preco)}</td><td class="right num">${i.desc ? brl(i.desc) : '—'}</td><td class="right num">${brl(lineTotal(i))}</td></tr>`).join('')}
    </tbody><tfoot>${v.desconto ? `<tr><td colspan="4">${traduzirTextoHtml("Desconto na venda")}</td><td class="right num">−${brl(v.desconto)}</td></tr>` : ''}<tr><td colspan="4">Total</td><td class="right num">${brl(v.total)}</td></tr></tfoot></table>
    <div class="grid g2 mt"><div class="card" style="box-shadow:none;border:1px solid var(--line)"><div class="card-h"><h3>${traduzirTextoHtml("Pagamento")}</h3></div>${v.pagamentos.map((p, indice) => {
      const anexo = controlesPix && p.forma === 'pix' ? state.comprovantesPix.find(x => x.vendaId === v.id && x.indice === indice) : null;
      const linhaPix = p.forma === 'pix' ? `<small>${p.pixIntegrado && p.provedorId ? 'Confirmado pelo provedor' : 'Pix registrado manualmente'}${anexo ? ' · comprovante anexado' : ''}</small>` : '';
      return `<div class="list-item"><div class="grow">${FORMAS[p.forma]}${p.parcelas > 1 ? ` · ${p.parcelas}x` : ''}${linhaPix}</div><b class="num">${brl(p.valor)}</b></div>
      ${controlesPix && p.forma === 'pix' ? `<div class="row-flex">
        ${anexo ? `<button class="btn sm" data-act="baixarPixComprovante" data-id="${v.id}" data-indice="${indice}">${traduzirTextoHtml("Baixar comprovante")}</button>` : ''}
        ${v.status === 'ok' ? `<button class="btn sm" data-act="anexarPixComprovante" data-id="${v.id}" data-indice="${indice}">${anexo ? 'Substituir comprovante' : 'Anexar comprovante Pix'}</button>` : ''}
      </div>` : ''}`;
    }).join('')}${v.troco ? `<div class="list-item"><div class="grow">${traduzirTextoHtml("Troco")}</div><b class="num">${brl(v.troco)}</b></div>` : ''}</div>
    ${isAdmin() ? `<div class="card" style="box-shadow:none;border:1px solid var(--line)"><div class="card-h"><h3>${traduzirTextoHtml("Resultado")}</h3></div><div class="list-item"><div class="grow">${traduzirTextoHtml("Custo dos produtos")}</div><b class="num">${valorPrivado(brl(custoVenda(v)))}</b></div><div class="list-item"><div class="grow">${traduzirTextoHtml("Lucro bruto")}</div><b class="num pos">${valorPrivado(brl(v.total - custoVenda(v)))}</b></div><div class="list-item"><div class="grow">${traduzirTextoHtml("Margem")}</div><b>${valorPrivado(fmtPct(pct(v.total - custoVenda(v), v.total)))}</b></div></div>` : ''}</div>
  ${devolucoesResumo(v.id)}
  ${isAdmin() && srv.on && !v.osId ? `<div class="sect"><h3>NFC-e</h3><button class="btn" data-act="fiscalVenda" data-id="${v.id}">${traduzirTextoHtml("Conferir situação fiscal")}</button></div>` : ''}
  </div><div class="modal-f"><button class="btn" data-act="printVenda" data-id="${v.id}">${traduzirTextoHtml("Imprimir comprovante")}</button>${garBtn(v)}${c && c.telefone ? `<button class="btn" data-act="whatsVenda" data-id="${v.id}">${traduzirTextoHtml("Enviar no WhatsApp")}</button>` : ''}<div class="sp"></div>${(isAdmin() || controleAtivo()) && v.status === 'ok' ? `<button class="btn" data-act="devolverItens" data-id="${v.id}">${traduzirTextoHtml("Devolver itens")}</button>${devolucoesDaVenda(v.id).length ? '' : `<button class="btn link-danger" data-act="cancelarVenda" data-id="${v.id}">${traduzirTextoHtml("Cancelar venda")}</button>`}` : ''}<button class="btn primary" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
}
ACT.fiscalVenda = async el => {
  const vendaId = +el.dataset.id;
  el.disabled = true;
  try {
    const { configurado, registro } = await operarLoja('fiscal/situacao', { vendaId });
    mostrarFiscalVenda(vendaId, configurado, registro);
  } catch (e) { toast(e.message, 'warn'); }
  finally { el.disabled = false; }
};
function mostrarFiscalVenda(vendaId, configurado, registro) {
  const venda = state.vendas.find(v => v.id === vendaId);
  const situacao = { autorizado: 'Autorizada em teste', processando_autorizacao: 'Em processamento',
    erro_autorizacao: 'Rejeitada', denegado: 'Denegada', cancelado: 'Cancelada' };
  openModal({ title: traduzirTexto("NFC-e de homologação"), html: `<div class="modal-b">
    <p>${traduzirTextoHtml("Documentos deste ambiente são testes, sem validade fiscal.")}</p>
    ${!configurado ? ("<div class=\"alert warn\">" + traduzirTextoHtml("Emissor de homologação desativado neste servidor.") + "</div>") : ''}
    <p>${registro ? esc(situacao[registro.status] || registro.status) : 'Nenhum documento de teste registrado.'}</p>
    ${registro?.chave ? `<p class="num">${esc(registro.chave)}</p>` : ''}
    ${registro?.mensagem ? `<p>${esc(registro.mensagem)}</p>` : ''}
    </div><div class="modal-f">
    ${configurado ? `<button class="btn" data-act="fiscalOperar" data-modo="consultar" data-id="${vendaId}">${traduzirTextoHtml("Consultar emissor")}</button>` : ''}
    ${configurado && venda?.status === 'ok' && !registro ? `<button class="btn primary" data-act="fiscalOperar" data-modo="emitir" data-id="${vendaId}">${traduzirTextoHtml("Emitir teste")}</button>` : ''}
    ${configurado && ['autorizado', 'cancelado'].includes(registro?.status) ? `
      <button class="btn" data-act="fiscalBaixar" data-tipo="xml" data-id="${vendaId}">${traduzirTextoHtml("Baixar XML")}</button>
      <button class="btn" data-act="fiscalBaixar" data-tipo="danfce" data-id="${vendaId}">${traduzirTextoHtml("Baixar DANFC-e")}</button>` : ''}
    <div class="sp"></div><button class="btn" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
}
ACT.fiscalOperar = async el => {
  const vendaId = +el.dataset.id;
  const modal = modals.at(-1);
  el.disabled = true;
  try {
    const { registro } = await operarLoja('fiscal/' + el.dataset.modo, { vendaId }, true);
    if (modals.at(-1) === modal) { closeModal(); mostrarFiscalVenda(vendaId, true, registro); }
  } catch (e) { toast(e.message, 'warn'); }
  finally { el.disabled = false; }
};
ACT.fiscalBaixar = async el => {
  el.disabled = true;
  try {
    const r = await api('/api/loja/fiscal/' + el.dataset.tipo, { method: 'POST', body: JSON.stringify({
      bancoId: srv.bancoId, vendaId: +el.dataset.id, operadorId: user.id, pin: controleAtivo() ? undefined : String(user.pin),
    }), signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error((await r.json()).erro || 'Não foi possível baixar o documento fiscal.');
    const nome = /^attachment; filename="(zoom-[a-f0-9]{32}-(?:xml|danfce)\.(?:xml|html?|pdf))"$/
      .exec(r.headers.get('content-disposition') || '')?.[1];
    if (!nome) throw new Error('O servidor retornou um documento fiscal inválido.');
    download(nome, await r.blob(), 'application/octet-stream');
  } catch (e) { toast(e.message, 'warn'); }
  finally { el.disabled = false; }
};
ACT.cancelarVenda = async el => {
  const v = state.vendas.find(x => x.id === +el.dataset.id);
  if (devolucoesDaVenda(v.id).length) return toast(traduzirTexto("Use a devolução por item para o saldo restante."), 'warn');
  if (!await prepararAutorizacao({ tipo: 'cancelamento', ref: String(v.id), valor: v.total })) return;
  const motivo = await promptDialog('Cancelar venda nº ' + pad(v.num, 6), 'Motivo do cancelamento *', { ok: 'Cancelar venda', danger: true });
  if (motivo === null) return;
  if (!motivo.trim()) return toast(traduzirTexto("Informe o motivo"), 'warn');
  const data = nowISO();
  Object.assign(v, { status: 'cancelada', canceladaEm: data, canceladaPor: user.id, motivo: motivo.trim() });
  v.itens.forEach(i => { if (i.prodId) { const p = prodById(i.prodId); if (p) addMov(p, 'cancelamento', i.qtd,
    '', 'Venda nº ' + pad(v.num, 6), null, temCustoRegistrado(i) ? custoLinha(i) : false); } });
  const cred = sum(v.pagamentos.filter(p => p.forma === 'crediario'), p => p.valor);
  if (cred) state.fiado.push({ id: nextId('fiado'), clienteId: v.clienteId, vendaId: v.id, data, tipo: 'pagamento', valor: cred, obs: 'Estorno da venda nº ' + pad(v.num, 6), userId: user.id });
  if (v.osId) { const o = state.os.find(x => x.id === v.osId); if (o) { o.status = 'Pronta'; o.vendaId = null; o.entregueEm = null; o.historico.push({ data, status: 'Pronta', userId: user.id, obs: 'Venda cancelada' }); } }
  if (v.orcId) { const oc = state.orcamentos.find(x => x.id === v.orcId); if (oc) { oc.status = 'Aprovado'; oc.vendaId = null; } }
  let aviso = '';
  const cxV = state.caixas.find(c => c.id === v.caixaId);
  const din = sum(v.pagamentos.filter(p => p.forma === 'dinheiro'), p => p.valor) - (v.troco || 0);
  if (cxV && cxV.status === 'fechado' && din > 0) {
    const cx = caixaAberto();
    if (cx) { cx.movs.push({ tipo: 'estorno', forma: 'dinheiro', valor: din, obs: 'Estorno da venda nº ' + pad(v.num, 6), data, userId: user.id }); aviso = ` ${brl(din)} saiu do caixa atual como estorno.`; }
    else aviso = ` Devolva ${brl(din)} em dinheiro ao cliente (nenhum caixa aberto para registrar).`;
  }
  save(); closeAllModals(); render(); toast('Venda cancelada. Estoque devolvido.' + aviso, 'ok');
};

// ===================== FINANCEIRO =====================
const finUI = { tab: 'despesas', mes: dayKey().slice(0, 7) };
VIEWS.financeiro = {
  title: 'Financeiro', admin: true, render() {
    const tabs = `<div class="tabs" style="margin-bottom:16px"><button class="tab ${finUI.tab === 'despesas' ? 'on' : ''}" data-act="finTab" data-t="despesas">${traduzirTextoHtml("Contas a pagar")}</button><button class="tab ${finUI.tab === 'receber' ? 'on' : ''}" data-act="finTab" data-t="receber">${traduzirTextoHtml("Crediário a receber")}</button><button class="tab ${finUI.tab === 'projecao' ? 'on' : ''}" data-act="finTab" data-t="projecao">${traduzirTextoHtml("Fluxo projetado")}</button></div>`;
    const hoje = dayKey();
    if (finUI.tab === 'projecao') return tabs + projecaoFinanceira(hoje);
    if (finUI.tab === 'receber') {
      const list = state.clientes.map(c => ({ c, s: saldoFiado(c.id) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
      return tabs + `<div class="grid g3">${kpi(traduzirTexto("Total a receber"), brl(sum(list, x => x.s)), '', 'dark')}${kpi(traduzirTexto("Clientes devendo"), list.length)}${kpi(traduzirTexto("Recebido no mês"), brl(sum(state.fiado.filter(f => f.tipo === 'pagamento' && f.data.slice(0, 7) === hoje.slice(0, 7) && !f.obs.startsWith('Estorno')), f => f.valor)))}</div>
      <div class="card mt">${list.length ? `<table class="t"><thead><tr><th>${traduzirTextoHtml("Cliente")}</th><th>${traduzirTextoHtml("Telefone")}</th><th>${traduzirTextoHtml("Última compra no crediário")}</th><th class="right">${traduzirTextoHtml("Saldo")}</th><th></th></tr></thead><tbody>${list.map(({ c, s }) => { const ult = state.fiado.filter(f => f.clienteId === c.id && f.tipo === 'debito').slice(-1)[0]; return `<tr class="click" data-act="cliDet" data-id="${c.id}"><td><b>${esc(c.nome)}</b></td><td>${esc(c.telefone)}</td><td>${ult ? fmtD(ult.data) : '—'}</td><td class="right num b neg">${brl(s)}</td><td><div class="acts">${c.telefone ? `<button class="btn sm" data-act="cliCobrar" data-id="${c.id}">${traduzirTextoHtml("Lembrar no WhatsApp")}</button>` : ''}<button class="btn sm primary" data-act="receberModal" data-id="${c.id}">${traduzirTextoHtml("Receber")}</button></div></td></tr>`; }).join('')}</tbody></table>` : ("<div class=\"empty\">" + traduzirTextoHtml("Ninguém devendo no crediário.") + "</div>")}</div>`;
    }
    const list = state.despesas.filter(d => (d.vencimento || '').slice(0, 7) === finUI.mes).sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''));
    const pago = sum(list.filter(d => d.pago), d => d.valor), pend = sum(list.filter(d => !d.pago), d => d.valor);
    const venc = list.filter(d => !d.pago && d.vencimento < hoje);
    const [y, m] = finUI.mes.split('-').map(Number);
    const inicio = `${finUI.mes}-01`, fim = `${finUI.mes}-31`;
    const fat = metricas(vendasNoPeriodo(inicio, fim), devolucoesNoPeriodo(inicio, fim));
    return tabs + `<div class="toolbar"><input type="month" value="${finUI.mes}" data-ch="finMes"><span class="muted">${MESES[m - 1]} de ${y}</span><div class="sp"></div><button class="btn primary" data-act="despesaModal">${traduzirTextoHtml("+ Nova conta / despesa")}</button></div>
    <div class="grid g4">${kpi(traduzirTexto("Despesas do mês"), brl(pago + pend))}${kpi(traduzirTexto("Pagas"), brl(pago))}${kpi(traduzirTexto("A pagar"), brl(pend), venc.length ? `<span class="neg">${venc.length} vencida(s)</span>` : '')}${kpi(traduzirTexto("Lucro do mês"), valorPrivado(brl(fat.lucro - pago)), valorPrivado(`Lucro bruto ${brl(fat.lucro)} − despesas pagas`), 'dark')}</div>
    <div class="card mt">${list.length ? `<table class="t"><thead><tr><th>${traduzirTextoHtml("Vencimento")}</th><th>${traduzirTextoHtml("Descrição")}</th><th>${traduzirTextoHtml("Categoria")}</th><th class="right">${traduzirTextoHtml("Valor")}</th><th>${traduzirTextoHtml("Situação")}</th><th></th></tr></thead><tbody>${list.map(d => `<tr><td class="${!d.pago && d.vencimento < hoje ? 'overdue' : ''}">${fmtKey(d.vencimento)}</td><td><b>${esc(d.desc)}</b>${d.obs ? `<small>${esc(d.obs)}</small>` : ''}</td><td>${esc(d.categoria)}</td><td class="right num">${brl(d.valor)}</td><td>${d.pago ? badge('Paga ' + (d.pagoEm ? fmtD(d.pagoEm) : ''), 'green') : d.vencimento < hoje ? badge('Vencida', 'red') : badge('A pagar', 'orange')}</td><td><div class="acts">${d.pago ? '' : `<button class="btn sm ok" data-act="despPagar" data-id="${d.id}">${traduzirTextoHtml("Pagar")}</button>`}<button class="btn sm" data-act="despesaModal" data-id="${d.id}">${traduzirTextoHtml("Editar")}</button></div></td></tr>`).join('')}</tbody></table>` : ("<div class=\"empty\">" + traduzirTextoHtml("Nenhuma conta neste mês.") + "</div>")}</div>`;
  }
};
ACT.finTab = el => { finUI.tab = el.dataset.t; render(); };
CH.finMes = el => { if (el.value) { finUI.mes = el.value; render(); } };
ACT.despesaModal = el => {
  const id = el && el.dataset.id ? +el.dataset.id : null;
  const d = id ? state.despesas.find(x => x.id === id) : { vencimento: dayKey(), categoria: 'Outros', pago: false };
  const cx = caixaAberto();
  openModal({ title: id ? 'Editar conta' : 'Nova conta / despesa', size: 'md', html: `<form data-form="despesa" data-id="${id || ''}"><div class="modal-b"><div class="form-grid">
    ${fld(traduzirTexto("Descrição *"), 'desc', d.desc, 'c12', 'required autofocus placeholder="Ex.: Aluguel da loja"')}${sel(traduzirTexto("Categoria"), 'categoria', DESP_CAT, d.categoria, 'c6')}${moneyFld(traduzirTexto("Valor *"), 'valor', d.valor, 'c6')}
    ${fld(traduzirTexto("Vencimento"), 'vencimento', d.vencimento, 'c6', 'type="date"')}${id ? '' : fld(traduzirTexto("Repetir por (meses)"), 'repetir', 1, 'c6', 'type="number" min="1" max="24" title="Para contas fixas como aluguel"')}
    ${chk(traduzirTexto("Já está paga"), 'pago', d.pago, 'c6')}${!id && cx ? chk(traduzirTexto("Pagar com dinheiro do caixa (registra sangria)"), 'doCaixa', false, 'c12') : ''}${area(traduzirTexto("Observação"), 'obs', d.obs, 'c12', 'rows="2"')}
    ${id && d.pago && srv.on ? `<div class="c12 row-flex"><button type="button" class="btn" data-act="despesaComprovante" data-id="${id}">${d.comprovante ? 'Substituir comprovante' : 'Anexar comprovante'}</button>
      ${d.comprovante ? `<button type="button" class="btn" data-act="despesaBaixarComprovante" data-id="${id}">${traduzirTextoHtml("Baixar comprovante")}</button>` : ''}</div>` : ''}
  </div></div>${foot(traduzirTexto("Salvar"), id ? `<button type="button" class="btn link-danger" data-act="despDel" data-id="${id}">${traduzirTextoHtml("Excluir")}</button>` : '')}</form>` });
};
FORMS.despesa = f => {
  const d = formData(f); const id = +f.dataset.id || null; const valor = parseMoney(d.valor);
  if (!d.desc.trim() || valor <= 0) return toast(traduzirTexto("Informe descrição e valor"), 'warn');
  if (!d.vencimento) return toast(traduzirTexto("Informe o vencimento"), 'warn');
  const caixa = !id && d.doCaixa ? caixaAberto() : null;
  if (!id && d.doCaixa && !caixa) return toast(traduzirTexto("Abra o caixa antes de pagar a despesa."), 'warn');
  if (caixa && valor > caixaResumo(caixa).esperado.dinheiro) return toast(traduzirTexto("Valor maior que o dinheiro na gaveta"), 'warn');
  if (id) { const x = state.despesas.find(z => z.id === id); const eraPaga = x.pago; Object.assign(x, { desc: d.desc.trim(), categoria: d.categoria, valor, vencimento: d.vencimento, pago: d.pago, obs: d.obs }); if (d.pago && !eraPaga) x.pagoEm = nowISO(); if (!d.pago) x.pagoEm = null; }
  else {
    const n = Math.max(1, Math.min(24, parseInt(d.repetir, 10) || 1));
    for (let i = 0; i < n; i++) {
      const dt = keyDate(d.vencimento); dt.setMonth(dt.getMonth() + i);
      const pago = i === 0 && (d.pago || Boolean(caixa));
      state.despesas.push({ id: nextId('despesas'), desc: d.desc.trim() + (n > 1 ? ` (${i + 1}/${n})` : ''), categoria: d.categoria, valor, vencimento: dayKey(dt), pago, pagoEm: pago ? nowISO() : null, obs: d.obs, criado: nowISO() });
    }
    if (caixa) caixa.movs.push({ tipo: 'sangria', forma: 'dinheiro', valor, obs: 'Despesa: ' + d.desc.trim(), data: nowISO(), userId: user.id });
  }
  save(); closeModal(); render(); toast(traduzirTexto("Conta salva"), 'ok');
};
ACT.despPagar = el => { const d = state.despesas.find(x => x.id === +el.dataset.id); d.pago = true; d.pagoEm = nowISO(); save(); render(); toast(traduzirTexto("Conta marcada como paga"), 'ok'); };
function lerComprovante(arquivo) {
  if (!arquivo || arquivo.size > 4 * 1024 * 1024) return Promise.reject(new Error('Escolha um arquivo de até 4 MB.'));
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(',')[1]);
    leitor.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}
async function baixarComprovanteLoja(rota, dados, nome) {
  const r = await api('/api/loja/' + rota, { method: 'POST', body: JSON.stringify({
    bancoId: srv.bancoId, ...dados, operadorId: user.id, pin: controleAtivo() ? undefined : String(user.pin),
  }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error((await r.json()).erro || 'Não foi possível baixar o comprovante.');
  const ext = /\.(pdf|jpg|png|webp)"$/.exec(r.headers.get('content-disposition') || '')?.[1];
  if (!ext) throw new Error('Formato de comprovante inválido.');
  download(nome + '.' + ext, await r.blob(), 'application/octet-stream');
}
ACT.anexarPixComprovante = el => openModal({
  title: traduzirTexto("Comprovante de Pix"), size: 'sm', html: `<form data-form="pixComprovante" data-id="${+el.dataset.id}" data-indice="${+el.dataset.indice}">
    <div class="modal-b"><label class="field">${traduzirTextoHtml("PDF ou imagem de até 4 MB")}
      <input type="file" name="arquivo" accept=".pdf,.png,.jpg,.jpeg,.webp" required></label>
      <p class="muted">${traduzirTextoHtml("O arquivo fica vinculado ao pagamento. Confira o crédito pelo extrato ou pelo provedor.")}</p></div>${foot(traduzirTexto("Guardar comprovante"))}</form>`,
});
FORMS.pixComprovante = async f => {
  const botao = $('.btn.primary', f);
  botao.disabled = true;
  try {
    const vendaId = +f.dataset.id, indice = +f.dataset.indice;
    const arquivo = await lerComprovante(f.arquivo.files[0]);
    const { comprovante } = await operarLoja('pix/anexar', { vendaId, indice, arquivo }, true);
    const id = String(vendaId) + ':' + indice;
    state.comprovantesPix = state.comprovantesPix.filter(p => p.id !== id);
    state.comprovantesPix.push({ ...comprovante, id, vendaId, indice });
    if (f.isConnected) {
      closeModal(); closeModal();
      vendaDetalhe(vendaId);
    }
    toast(traduzirTexto("Comprovante Pix guardado."), 'ok');
  } catch (e) { toast(e.message, 'warn'); }
  finally { botao.disabled = false; }
};
ACT.baixarPixComprovante = async el => {
  const vendaId = +el.dataset.id, indice = +el.dataset.indice;
  try { await baixarComprovanteLoja('pix/baixar-comprovante', { vendaId, indice }, 'comprovante-pix-' + vendaId + '-' + (indice + 1)); }
  catch (e) { toast(e.message, 'warn'); }
};
ACT.despesaComprovante = el => openModal({
  title: traduzirTexto("Comprovante da conta"), size: 'sm', html: `<form data-form="despesaComprovante" data-id="${+el.dataset.id}">
    <div class="modal-b"><label class="field">${traduzirTextoHtml("PDF ou imagem de até 4 MB")}
      <input type="file" name="arquivo" accept=".pdf,.png,.jpg,.jpeg,.webp" required></label></div>
    ${foot(traduzirTexto("Guardar comprovante"))}</form>`,
});
FORMS.despesaComprovante = async f => {
  const botao = $('.btn.primary', f);
  botao.disabled = true;
  try {
    const base64 = await lerComprovante(f.arquivo.files[0]);
    const id = +f.dataset.id;
    const { comprovante } = await operarLoja('despesas/comprovante', { despesaId: id, arquivo: base64 }, true);
    const despesa = state.despesas.find(d => d.id === id);
    if (despesa) despesa.comprovante = comprovante;
    if (f.isConnected) {
      closeModal(); closeModal();
      ACT.despesaModal({ dataset: { id } });
    }
    toast(traduzirTexto("Comprovante guardado."), 'ok');
  } catch (e) { toast(e.message, 'warn'); }
  finally { botao.disabled = false; }
};
ACT.despesaBaixarComprovante = async el => {
  const despesaId = +el.dataset.id;
  try { await baixarComprovanteLoja('despesas/baixar-comprovante', { despesaId }, 'comprovante-' + despesaId); }
  catch (e) { toast(e.message, 'warn'); }
};
ACT.despDel = async el => { const id = +el.dataset.id; if (await confirmDialog(traduzirTexto("Excluir esta conta?"), { ok: 'Excluir', danger: true })) { state.despesas = state.despesas.filter(x => x.id !== id); save(); closeAllModals(); render(); } };

// ===================== RELATÓRIOS =====================
const relUI = { periodo: 'mes', de: '', ate: '' };
function periodoRange(p) {
  const h = dayKey(); const d = keyDate(h);
  switch (p) {
    case 'hoje': return [h, h];
    case 'ontem': return [addDays(h, -1), addDays(h, -1)];
    case '7d': return [addDays(h, -6), h];
    case '30d': return [addDays(h, -29), h];
    case 'mes': return [h.slice(0, 8) + '01', h];
    case 'mesAnt': { const a = new Date(d.getFullYear(), d.getMonth() - 1, 1), b = new Date(d.getFullYear(), d.getMonth(), 0); return [dayKey(a), dayKey(b)]; }
    case 'ano': return [h.slice(0, 4) + '-01-01', h];
    default: return [relUI.de || h, relUI.ate || h];
  }
}
function relatorio(de, ate) {
  const vs = vendasNoPeriodo(de, ate), devolucoes = devolucoesNoPeriodo(de, ate);
  const m = metricas(vs, devolucoes);
  const forma = { dinheiro: 0, pix: 0, debito: 0, credito: 0, crediario: 0 };
  const cat = Object.create(null), prod = Object.create(null), vend = Object.create(null);
  const taxasVenda = resultadoLoja.taxasPorVenda(state.caixas, state.vendas, state.devolucoes);
  let servicos = 0, descontos = 0, taxasRateadas = 0, vendasTaxaPendente = 0;
  vs.forEach(v => {
    v.pagamentos.forEach(p => { forma[p.forma] += p.valor; }); forma.dinheiro -= v.troco || 0;
    descontos += (v.descItens || 0) + (v.desconto || 0);
    const taxa = taxasVenda.get(v.id);
    // O histórico de estornos usa os valores de venda rateados pelo acumulado de itens.
    const liquidoItens = sum(v.itens, lineTotal);
    let liquidoAcumulado = 0, receitaDistribuida = 0;
    const receita = v.itens.map(i => {
      liquidoAcumulado += lineTotal(i);
      const receitaAteAqui = liquidoItens > 0 ? Math.round(v.total * (liquidoAcumulado / liquidoItens)) : 0;
      const parcela = receitaAteAqui - receitaDistribuida;
      receitaDistribuida = receitaAteAqui;
      return parcela;
    });
    const taxas = resultadoLoja.ratear(taxa.valor, receita);
    taxasRateadas += sum(taxas);
    if (taxa.pendente) vendasTaxaPendente++;
    v.itens.forEach((i, indice) => {
      const val = receita[indice];
      const p = i.prodId ? prodById(i.prodId) : null;
      const cn = p ? p.categoria : 'Serviços / avulsos'; if (!i.prodId) servicos += val;
      const c = cat[cn] = cat[cn] || { v: 0, q: 0, c: 0 }; c.v += val; c.q += i.qtd; c.c += custoLinha(i);
      const k = i.prodId ? 'p' + i.prodId : 'a' + i.nome;
      const pr = prod[k] = prod[k] || { nome: i.nome, prodId: i.prodId, v: 0, q: 0, c: 0, semCusto: 0, taxas: 0, estornos: 0, taxaPendente: false };
      pr.v += val;
      pr.q += i.qtd;
      pr.c += custoLinha(i);
      pr.taxas += taxas[indice];
      if (taxa.pendente && val) pr.taxaPendente = true;
      if (i.prodId && !temCustoRegistrado(i)) pr.semCusto += i.qtd;
    });
    const u = (userById(v.userId) || {}).nome || '—'; const vv = vend[u] = vend[u] || { v: 0, n: 0 }; vv.v += v.total; vv.n++;
  });
  for (const d of devolucoes) {
    for (const meio of d.pagamentos) forma[meio.forma] -= meio.valor;
    for (const item of d.itens) {
      const p = item.prodId ? prodById(item.prodId) : null;
      const nomeCategoria = p ? p.categoria : 'Serviços / avulsos';
      const c = cat[nomeCategoria] ||= { v: 0, q: 0, c: 0 };
      const k = item.prodId ? 'p' + item.prodId : 'a' + item.nome;
      const pr = prod[k] ||= { nome: item.nome, prodId: item.prodId, v: 0, q: 0, c: 0, semCusto: 0, taxas: 0, estornos: 0, taxaPendente: false };
      const custoReposto = item.repor ? custoLinha(item) : 0;
      c.v -= item.valor; c.q -= item.qtd; c.c -= custoReposto;
      pr.v -= item.valor; pr.q -= item.qtd; pr.c -= custoReposto; pr.estornos += item.valor;
      if (item.repor && !temCustoRegistrado(item)) pr.semCusto += item.qtd;
      if (!item.prodId) servicos -= item.valor;
    }
  }
  const desp = state.despesas.filter(d => { if (!d.pago) return false; const k = d.pagoEm ? dayKey(d.pagoEm) : d.vencimento; return k >= de && k <= ate; });
  const despTot = sum(desp, d => d.valor);
  const osEnt = state.os.filter(o => o.entregueEm && dayKey(o.entregueEm) >= de && dayKey(o.entregueEm) <= ate).length;
  const osAb = state.os.filter(o => dayKey(o.data) >= de && dayKey(o.data) <= ate).length;
  const canc = state.vendas.filter(v => v.status === 'cancelada' && dayKey(v.data) >= de && dayKey(v.data) <= ate);
  const nd = Math.round((keyDate(ate) - keyDate(de)) / 864e5) + 1;
  let serie = [];
  if (nd <= 62) { for (let k = de; k <= ate; k = addDays(k, 1)) { const dd = keyDate(k); serie.push({ label: nd <= 14 ? DIAS[dd.getDay()] + ' ' + dd.getDate() : String(dd.getDate()), title: fmtKey(k), value: faturamentoNoPeriodo(k, k) }); } }
  else {
    const mm = {};
    for (const registro of [...vs, ...devolucoes]) {
      const k = dayKey(registro.data).slice(0, 7);
      mm[k] = (mm[k] || 0) + (registro.vendaId == null ? registro.total : -registro.total);
    }
    for (let k = de.slice(0, 7); k <= ate.slice(0, 7);) {
      const [yy, mo] = k.split('-').map(Number);
      serie.push({ label: MESES[mo - 1] + (de.slice(0, 4) !== ate.slice(0, 4) ? '/' + String(yy).slice(2) : ''), value: mm[k] || 0 });
      k = mo === 12 ? `${yy + 1}-01` : `${yy}-${pad(mo + 1)}`;
    }
  }
  return { vs, m, forma, cat, prod, vend, servicos, descontos, despTot, taxasRateadas, vendasTaxaPendente,
    lucroLiq: m.lucro - despTot - taxasRateadas,
    osEnt, osAb, canc, serie, nd, devolucoes, totalDevolvido: sum(devolucoes, d => d.total) };
}
function relProdutosTabela(produtos, imprimir = false, incluirFinanceiro = false) {
  const lista = Object.values(produtos).filter(p => p.prodId)
    .sort((a, b) => b.v - a.v || a.nome.localeCompare(b.nome, 'pt-BR'));
  if (!lista.length) return ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum produto vendido neste período.") + "</div>");
  const num = imprimir ? 'r' : 'right num';
  const comFinanceiro = !imprimir || incluirFinanceiro;
  const mostrar = imprimir ? valor => valor : valorPrivado;
  const temPendencias = lista.some(p => p.semCusto);
  return `
    ${!imprimir && temPendencias ? ("<p class=\"muted small\">" + traduzirTextoHtml("Há vendas antigas com custo sem confirmação. Os resultados desses produtos e os totais gerais de lucro podem estar incompletos.") + "</p>") : ''}
    <div class="${imprimir ? '' : 'tbl-wrap'}"><table class="${imprimir ? '' : 't'}">
      <thead><tr><th>${traduzirTextoHtml("Produto")}</th><th class="${num}">${traduzirTextoHtml("Qtd. líquida")}</th><th class="${num}">${traduzirTextoHtml("Receita após descontos e estornos")}</th>${comFinanceiro ? `<th class="${num}">${traduzirTextoHtml("Estornos")}</th><th class="${num}">${traduzirTextoHtml("Custo dos vendidos")}</th><th class="${num}">${traduzirTextoHtml("Taxas rateadas")}</th><th class="${num}">${traduzirTextoHtml("Resultado após taxas")}</th><th class="${num}">${traduzirTextoHtml("Margem")}</th>` : ''}</tr></thead>
      <tbody>${lista.map(p => {
        const resultado = p.v - p.c - p.taxas;
        return `<tr><td>${esc(p.nome)}${comFinanceiro && p.semCusto ? `<div class="muted small">Custo a confirmar em ${p.semCusto} un.</div>` : ''}</td><td class="${num}">${p.q}</td><td class="${num}">${brl(p.v)}</td>${comFinanceiro ? `<td class="${num}">${brl(p.estornos)}</td><td class="${num}">${mostrar((p.semCusto ? 'Parcial · ' : '') + brl(p.c))}</td><td class="${num}">${mostrar(p.taxaPendente ? 'Parcial · ' + brl(p.taxas) : brl(p.taxas))}</td><td class="${num}">${mostrar(p.semCusto || p.taxaPendente ? '—' : brl(resultado))}</td><td class="${num}">${mostrar(p.semCusto || p.taxaPendente || !p.v ? '—' : fmtPct(pct(resultado, p.v)))}</td>` : ''}</tr>`;
      }).join('')}</tbody>
    </table></div>`;
}
function relPerdasTabela(de, ate, devolucoes, imprimir = false) {
  const baixas = state.mov.filter(m => m.tipo === 'perda' && m.qtd < 0 && dayKey(m.data) >= de && dayKey(m.data) <= ate)
    .map(m => ({ data: m.data, produto: m.nome, qtd: -m.qtd, origem: 'Perda no estoque', ref: m.ref, motivo: m.obs }));
  const retornos = devolucoes.flatMap(d => d.itens.filter(i => i.prodId && i.repor === false)
    .map(i => ({ data: d.data, produto: i.nome, qtd: i.qtd, origem: 'Devolução sem reposição',
      ref: 'Venda nº ' + pad(d.vendaNum ?? d.vendaId, 6), motivo: d.motivo })));
  const linhas = [...baixas, ...retornos].sort((a, b) => b.data.localeCompare(a.data));
  if (!linhas.length) return '';
  const tabela = `<table class="${imprimir ? '' : 't'}"><thead><tr><th>${traduzirTextoHtml("Data")}</th><th>${traduzirTextoHtml("Produto")}</th><th>${traduzirTextoHtml("Qtd.")}</th><th>${traduzirTextoHtml("Origem")}</th><th>${traduzirTextoHtml("Referência e motivo")}</th></tr></thead>
    <tbody>${linhas.map(l => `<tr><td>${fmtDT(l.data)}</td><td>${esc(l.produto)}</td><td>${l.qtd}</td><td>${esc(l.origem)}</td>
      <td>${esc([l.ref, l.motivo].filter(Boolean).join(' · ')) || '—'}</td></tr>`).join('')}</tbody></table>`;
  const titulo = 'Perdas e devoluções sem reposição';
  const total = `<p>${sum(linhas, l => l.qtd)} unidade(s) no período.</p>`;
  return imprimir ? `<h2>${titulo}</h2>${total}${tabela}` :
    `<section class="card mt"><div class="card-h"><h3>${titulo}</h3></div>${total}<div class="tbl-wrap">${tabela}</div></section>`;
}
const AUDITORIA_CAMPOS = { custo: 'Custo', preco: 'Preço', estoque: 'Estoque', desconto: 'Desconto', total: 'Total',
  status: 'Situação', motivo: 'Motivo' };
function auditoriaValores(valores) {
  if (!valores) return '—';
  return Object.entries(valores).map(([campo, valor]) => {
    const exibicao = valor == null ? '—' : ['preco', 'total', 'custo', 'desconto'].includes(campo) ? brl(valor) : esc(valor);
    return `<div>${esc(AUDITORIA_CAMPOS[campo] || campo)}: ${campo === 'custo' ? valorPrivado(exibicao) : exibicao}</div>`;
  }).join('');
}
ACT.auditoriaLoja = async el => {
  const pagina = +el.dataset.pagina || 0;
  el.disabled = true;
  try {
    const { eventos, anterior, seguinte } = await operarLoja('auditoria', { pagina });
    if (el.closest('.modal-bg')) closeModal();
    openModal({ title: traduzirTexto("Histórico de alterações"), size: 'lg', html: `<div class="modal-b">
      ${eventos.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Data")}</th><th>${traduzirTextoHtml("Operador")}</th><th>${traduzirTextoHtml("Ação")}</th><th>${traduzirTextoHtml("Antes")}</th><th>${traduzirTextoHtml("Depois")}</th></tr></thead><tbody>
      ${eventos.map(e => `<tr><td>${fmtDT(e.data)}</td><td>${esc(e.operador)}</td><td><b>${esc(e.acao)}</b><small>${esc(e.referencia)}</small></td>
        <td>${auditoriaValores(e.antes)}</td><td>${auditoriaValores(e.depois)}</td></tr>`).join('')}</tbody></table></div>`
      : ("<div class=\"empty\">" + traduzirTextoHtml("Nenhuma alteração registrada.") + "</div>")}</div><div class="modal-f">
      ${anterior ? `<button class="btn" data-act="auditoriaLoja" data-pagina="${pagina - 1}">${traduzirTextoHtml("Mais recentes")}</button>` : ''}
      ${seguinte ? `<button class="btn" data-act="auditoriaLoja" data-pagina="${pagina + 1}">${traduzirTextoHtml("Mais antigas")}</button>` : ''}
      <button class="btn primary" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
  } catch (e) { toast(e.message, 'warn'); } finally { el.disabled = false; }
};
VIEWS.relatorios = {
  title: 'Relatórios', admin: true, render() {
    const [de, ate] = periodoRange(relUI.periodo); const r = relatorio(de, ate);
    const P = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'], ['30d', '30 dias'], ['mes', 'Este mês'], ['mesAnt', 'Mês passado'], ['ano', 'Este ano'], ['custom', 'Personalizado']];
    const emEstoque = state.produtos.filter(p => p.ativo && !semContagemFisica(p) && p.estoque > 0);
    const variavel = emEstoque.some(p => p.precoNaVenda);
    const vendaPotencial = sum(emEstoque, p => p.estoque * p.preco);
    const saldos = emEstoque.map(p => custoEstoque.saldo(p).total);
    const custoAtual = sum(saldos, total => total ?? 0);
    const tituloCusto = saldos.includes(null) ? traduzirTexto("Custo parcial do estoque atual") : traduzirTexto("Custo do estoque atual");
    const topQ = Object.values(r.prod).sort((a, b) => b.q - a.q).slice(0, 10);
    const topL = Object.values(r.prod).filter(p => !p.semCusto).sort((a, b) => (b.v - b.c) - (a.v - a.c)).slice(0, 10);
    return `<div class="toolbar"><div class="tabs">${P.map(([k, l]) => `<button class="tab ${relUI.periodo === k ? 'on' : ''}" data-act="relPer" data-p="${k}">${l}</button>`).join('')}</div>
      ${relUI.periodo === 'custom' ? `<input type="date" value="${de}" data-ch="relDe"><span class="muted">${traduzirTextoHtml("até")}</span><input type="date" value="${ate}" data-ch="relAte">` : `<span class="muted">${fmtKey(de)}${de !== ate ? ' a ' + fmtKey(ate) : ''}</span>`}
      <div class="sp"></div><button class="btn" data-act="relComparar">${traduzirTextoHtml("Comparar períodos")}</button><button class="btn" data-act="relIdadeEstoque">${traduzirTextoHtml("Idade do estoque")}</button><button class="btn" data-act="auditoriaLoja">${traduzirTextoHtml("Histórico de alterações")}</button><button class="btn" data-act="relCSV">${traduzirTextoHtml("Exportar CSV")}</button><button class="btn" data-act="relPrint">${traduzirTextoHtml("Imprimir relatório")}</button></div>
    <div class="grid g4 mt">
      ${kpi(tituloCusto, valorPrivado(brl(custoAtual)), traduzirTexto("Capital investido"))}
      ${kpi(traduzirTexto("Valor de venda"), brl(vendaPotencial), traduzirTexto(variavel ? "Só preços fixos" : "Estoque atual"))}
      ${kpi(traduzirTexto("Lucro potencial"), valorPrivado(variavel || saldos.includes(null) ? traduzirTexto("A confirmar") : brl(vendaPotencial - custoAtual)), traduzirTexto("Antes de taxas e despesas"))}
      ${kpi(traduzirTexto("Unidades em estoque"), sum(emEstoque, p => p.estoque))}
    </div>
    <div class="grid g4 mt">${kpi(traduzirTexto("Faturamento"), brl(r.m.fat), `${r.m.n} vendas · ticket ${brl(r.m.ticket)}`, 'dark')}${kpi(traduzirTexto("Lucro bruto"), valorPrivado(brl(r.m.lucro)), valorPrivado('Margem ' + fmtPct(r.m.margem)))}${kpi(traduzirTexto("Despesas pagas"), brl(r.despTot))}${kpi(r.vendasTaxaPendente || Object.values(r.prod).some(p => p.semCusto) ? 'Resultado parcial' : 'Resultado após despesas e taxas', valorPrivado(brl(r.lucroLiq)), valorPrivado('Taxas das vendas ' + brl(r.taxasRateadas)))}</div>
    <div class="grid g4 mt">${kpi(traduzirTexto("Custo das vendas no período"), valorPrivado(brl(r.m.custo)))}${kpi(traduzirTexto("Descontos concedidos"), brl(r.descontos))}${kpi(traduzirTexto("Receita de serviços"), brl(r.servicos), `${r.osAb} OS abertas · ${r.osEnt} entregues`)}${kpi(traduzirTexto("Vendas canceladas"), r.canc.length, brl(sum(r.canc, v => v.total)))}</div>
    <section class="card mt"><div class="card-h"><h3>${traduzirTextoHtml("Resultado por produto")}</h3></div>
    ${r.vendasTaxaPendente ? `<p class="muted small">${r.vendasTaxaPendente} venda(s) com conciliação pendente ou divergente no período.</p>` : ''}
    <p class="muted small">${traduzirTextoHtml("As taxas conciliadas são rateadas pelo valor capturado em cada meio de pagamento.")}</p>${relProdutosTabela(r.prod)}</section>
    ${r.devolucoes.length ? `<div class="card mt"><div class="card-h"><h3>${traduzirTextoHtml("Devoluções do período")}</h3></div>
      <p>${r.devolucoes.length} registro(s) · ${brl(r.totalDevolvido)} em estornos</p></div>` : ''}
    ${relPerdasTabela(de, ate, r.devolucoes)}
    <div class="card mt"><div class="card-h"><h3>Faturamento ${r.nd <= 62 ? 'por dia' : 'por mês'}</h3></div>${barChart(r.serie, { h: 220 })}</div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Por forma de pagamento")}</h3></div>${hbars(Object.entries(r.forma).filter(([, v]) => v).map(([k, v]) => ({ l: FORMAS[k], v })))}</div>
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Por categoria")}</h3></div>${hbars(Object.entries(r.cat).sort((a, b) => b[1].v - a[1].v).map(([k, c]) => ({ l: k, v: c.v })))}</div>
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Mais vendidos (quantidade)")}</h3></div>${topQ.length ? `<table class="t"><tbody>${topQ.map((p, i) => `<tr><td class="muted">${i + 1}</td><td>${esc(p.nome)}</td><td class="right b">${p.q}</td><td class="right num">${brl(p.v)}</td></tr>`).join('')}</tbody></table>` : ("<div class=\"empty\">" + traduzirTextoHtml("Sem vendas.") + "</div>")}</div>
      <div class="card" data-finance-value ${financeiroOculto()}><div class="card-h"><h3>${traduzirTextoHtml("Mais lucrativos")}</h3></div>${topL.length ? `<table class="t"><tbody>${topL.map((p, i) => `<tr><td class="muted">${i + 1}</td><td>${esc(p.nome)}</td><td class="right num pos b">${brl(p.v - p.c)}</td><td class="right muted">${fmtPct(pct(p.v - p.c, p.v))}</td></tr>`).join('')}</tbody></table>` : ("<div class=\"empty\">" + traduzirTextoHtml("Sem vendas.") + "</div>")}</div>
      <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Por atendente")}</h3></div>${Object.keys(r.vend).length ? `<table class="t"><thead><tr><th>${traduzirTextoHtml("Atendente")}</th><th class="right">${traduzirTextoHtml("Vendas")}</th><th class="right">Total</th><th class="right">Ticket</th></tr></thead><tbody>${Object.entries(r.vend).sort((a, b) => b[1].v - a[1].v).map(([k, x]) => `<tr><td>${esc(k)}</td><td class="right">${x.n}</td><td class="right num">${brl(x.v)}</td><td class="right num">${brl(x.v / x.n)}</td></tr>`).join('')}</tbody></table>` : ("<div class=\"empty\">" + traduzirTextoHtml("Sem vendas.") + "</div>")}</div>
      <div class="card" data-finance-value ${financeiroOculto()}><div class="card-h"><h3>${traduzirTextoHtml("Categorias: lucro")}</h3></div>${Object.keys(r.cat).length ? `<table class="t"><thead><tr><th>${traduzirTextoHtml("Categoria")}</th><th class="right">${traduzirTextoHtml("Qtd")}</th><th class="right">${traduzirTextoHtml("Lucro")}</th><th class="right">${traduzirTextoHtml("Margem")}</th></tr></thead><tbody>${Object.entries(r.cat).sort((a, b) => (b[1].v - b[1].c) - (a[1].v - a[1].c)).map(([k, c]) => `<tr><td>${esc(k)}</td><td class="right">${c.q}</td><td class="right num">${brl(c.v - c.c)}</td><td class="right">${fmtPct(pct(c.v - c.c, c.v))}</td></tr>`).join('')}</tbody></table>` : ("<div class=\"empty\">" + traduzirTextoHtml("Sem vendas.") + "</div>")}</div>
    </div>`;
  }
};
ACT.relPer = el => { relUI.periodo = el.dataset.p; if (relUI.periodo === 'custom' && !relUI.de) { relUI.ate = dayKey(); relUI.de = addDays(relUI.ate, -6); } render(); };
CH.relDe = el => { if (el.value) { relUI.de = el.value; render(); } };
CH.relAte = el => { if (el.value) { relUI.ate = el.value; render(); } };
ACT.relPrint = () => {
  if (!isAdmin()) return;
  const incluirFinanceiro = verFinanceiro();
  const [de, ate] = periodoRange(relUI.periodo); const r = relatorio(de, ate);
  printHTML(`${lojaHeaderA4('Relatório de vendas', fmtKey(de) + (de !== ate ? ' a ' + fmtKey(ate) : ''))}
  <div class="g4">${[['Faturamento', brl(r.m.fat)], ['Vendas', r.m.n], ['Ticket médio', brl(r.m.ticket)]].map(([k, v]) => `<div class="box"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('')}</div>
  <h2>${traduzirTextoHtml("Formas de pagamento")}</h2><table><tbody>${Object.entries(r.forma).map(([k, v]) => `<tr><td>${FORMAS[k]}</td><td class="r">${brl(v)}</td></tr>`).join('')}</tbody></table>
  <h2>${traduzirTextoHtml("Categorias")}</h2><table><thead><tr><th>${traduzirTextoHtml("Categoria")}</th><th class="r">${traduzirTextoHtml("Qtd")}</th><th class="r">${traduzirTextoHtml("Faturamento")}</th></tr></thead><tbody>${Object.entries(r.cat).map(([k, c]) => `<tr><td>${esc(k)}</td><td class="r">${c.q}</td><td class="r">${brl(c.v)}</td></tr>`).join('')}</tbody></table>
   <h2>${traduzirTextoHtml("Resultado por produto")}</h2>${relProdutosTabela(r.prod, true, incluirFinanceiro)}
   ${relPerdasTabela(de, ate, r.devolucoes, true)}
  <p class="small muted">Emitido em ${fmtDT(nowISO())} por ${esc(user.nome)}.</p>`, 'a4');
};

// ===================== CONFIGURAÇÕES =====================
function painelMP() {
  const t=osTexto;
  const local=srv.on && srv.local && ['127.0.0.1','localhost'].includes(location.hostname);
  return `<section class="card mt" id="cfg-mp"><h3>Mercado Pago · Pix</h3>
    ${local ? `<p class="muted" id="mp-status" role="status">${t('Consultando configuração…','Checking settings…')}</p>
    <div id="mp-controles" hidden>
      <p class="muted small">${t('Cole o Access Token da aplicação. A validação consulta o Mercado Pago sem criar cobrança. Confira o ambiente no painel do Mercado Pago.','Paste the application Access Token. Validation makes no charge. Check the environment in Mercado Pago.')}</p>
      <label class="field mt">Access Token<input id="mp-token" type="password" autocomplete="off" spellcheck="false" autocapitalize="none" maxlength="420" placeholder="${t('Cole a credencial aqui','Paste credential here')}"></label>
      <div class="row-flex mt" style="flex-wrap:wrap">
        <button type="button" class="btn" data-act="mpChave" data-op="validar">${t('Validar','Validate')}</button>
        <button type="button" class="btn primary" data-act="mpChave" data-op="salvar">${t('Salvar e ativar','Save and enable')}</button>
        <button type="button" class="btn link-danger" style="display:none" hidden data-act="mpChave" data-op="remover">${t('Remover chave','Remove key')}</button>
      </div>
      <div id="mp-qr" class="mt"></div>
      <p class="small muted mt">${t('A chave fica protegida pelo Windows neste PC, fora do banco da loja.','Windows protects the key on this PC, outside the store database.')}</p>
    </div>` : `<p class="muted">${t('Para configurar, abra o Zoom PDV no PC principal da loja.','Open Zoom PDV on the main store PC to configure.')}</p>`}
  </section>`;
}
async function configurarMP(op='info') {
  const box=$('#cfg-mp'), campo=$('#mp-token'), status=$('#mp-status'), t=osTexto;
  if (!campo || !isAdmin() || box.dataset.busy) return;
  const token=op==='salvar'||op==='validar' ? campo.value.trim() : '';
  if (['salvar','validar'].includes(op) && !token) return campo.focus();
  if (op==='salvar' && !confirm(t('Confirma que a chave é de PRODUÇÃO da sua loja? Isso ativa o Pix no caixa e substitui a chave salva.','Confirm this is your store’s PRODUCTION key. This enables Pix and replaces the stored key.'))) return;
  if (op==='remover' && !confirm(t('Remover a chave salva? Se houver uma variável de ambiente, ela voltará a ser usada.','Remove the saved key? The environment key will be used if set.'))) return;
  box.dataset.busy='1';
  campo.disabled=true;
  const botoes=box.querySelectorAll('button');
  botoes.forEach(b=>b.disabled=true);
  status.textContent=t('Verificando…','Checking…');
  try {
    const r=await operarLoja('pix/credencial',{acao:op,token});
    if (!r.disponivel) {
      status.textContent=t('Use a variável de ambiente ZOOM_MP_ACCESS_TOKEN no servidor.','Set ZOOM_MP_ACCESS_TOKEN on the server.');
      return;
    }
    box.querySelector('#mp-controles').hidden=false;
    const remover=box.querySelector('[data-op=remover]');
    remover.hidden=!r.salva;
    remover.style.display=r.salva?'':'none';
    box.querySelector('#mp-qr').innerHTML=!r.ativo?'':`<b>QR presencial</b>
      <p class="muted small">${r.caixaQR?'Ativo · '+esc(r.caixaQR)+' · Sem pedir e-mail ou CPF no balcão.':'Vincule um caixa para gerar o QR sem pedir e-mail ou CPF.'}</p>
      ${r.fixoQR?'':r.caixaQR?'<button type="button" class="btn sm" data-act="mpCaixas" data-op="desligarQR">Desativar QR presencial</button>':'<button type="button" class="btn sm" data-act="mpCaixas" data-op="listarQR">Buscar caixas do Mercado Pago</button><div class="row-flex mt" id="mp-lista-qr"></div>'}`;
    const estado=r.falhou ? t('Não foi possível abrir a chave salva.','Stored key unavailable.') :
      r.salva ? t('Pix ativo · chave protegida no PC','Pix enabled · key protected on PC') :
      r.ambiente ? t('Pix ativo pela variável de ambiente','Pix enabled via environment') : t('Pix integrado desativado','Integrated Pix disabled');
    status.textContent=(op==='validar'?t('Chave aceita e Pix disponível. Nada foi salvo. ','Key accepted, Pix available. Nothing saved. '):'')+estado;
  } catch(e) {
    status.textContent=e.message || t('Falha na consulta.','Check failed.');
  } finally {
    if (op!=='validar') campo.value='';
    campo.disabled=false;
    botoes.forEach(b=>b.disabled=false);
    delete box.dataset.busy;
  }
}
ACT.mpCaixas=async el=>{
  if (el.disabled) return;
  const acao=el.dataset.op;
  if (acao==='criarQR' && !confirm('Criar um caixa integrado chamado Zoom PDV na loja da conta Mercado Pago e ativar o QR presencial? O caixa avulso será preservado.')) return;
  if (acao==='desligarQR' && !confirm('Voltar ao Pix com dados do pagador? O caixa no Mercado Pago será mantido.')) return;
  el.disabled=true;
  try {
    const r=await operarLoja('pix/credencial',{acao,id:el.dataset.id});
    if (acao==='listarQR') {
      const lista=$('#mp-lista-qr');
      if(!lista) return;
      lista.innerHTML=r.caixas.map(c=>`<button type="button" class="btn sm" data-act="mpCaixas" data-op="vincularQR" data-id="${esc(c.id)}">Usar ${esc(c.nome)} · ${esc(c.id)}</button>`).join('') ||
        (r.criar ? '<button type="button" class="btn primary" data-act="mpCaixas" data-op="criarQR">Criar caixa Zoom PDV e ativar</button>' : '<p>Cadastre um caixa integrado com identificador externo na sua loja Mercado Pago.</p>');
    } else {
      await configurarMP();
      toast(acao==='desligarQR'?'QR presencial desativado':'QR presencial ativado','ok');
    }
  } catch(e) { toast(e.message,'warn'); }
  finally { el.disabled=false; }
};

ACT.mpChave=el=>configurarMP(el.dataset.op);

VIEWS.config = {
  title: 'Configurações', admin: true, render() {
    const C = state.config, L = C.loja;
    const usados = {}; state.produtos.forEach(p => { usados[p.categoria] = (usados[p.categoria] || 0) + 1; });
    return `<div class="cfg"><div>
      <form class="card" data-form="config"><h3>${traduzirTextoHtml("Dados da loja")}</h3><p class="muted">${traduzirTextoHtml("Aparecem nos comprovantes, OS e relatórios.")}</p><div class="form-grid">
        ${fld(traduzirTexto("Nome da loja"), 'nome', L.nome, 'c8')}${fld('CNPJ', 'cnpj', L.cnpj, 'c4', 'data-in="cpf"')}${fld(traduzirTexto("Telefone / WhatsApp"), 'telefone', L.telefone, 'c6', 'data-in="fone"')}${fld('Instagram', 'instagram', L.instagram, 'c6')}${fld(traduzirTexto("Endereço"), 'endereco', L.endereco, 'c8')}${fld(traduzirTexto("Cidade"), 'cidade', L.cidade, 'c4')}
      </div><h3 class="mt2">${traduzirTextoHtml("Vendas")}</h3><div class="form-grid mt">
        ${fld(traduzirTexto("Garantia padrão de produtos (dias)"), 'garantiaVenda', C.garantiaVenda, 'c6', 'type="number" min="0"')}${fld(traduzirTexto("Garantia padrão de serviços (dias)"), 'garantiaOS', C.garantiaOS, 'c6', 'type="number" min="0"')}
        ${area(traduzirTexto("Mensagem no fim do comprovante"), 'cupomMsg', C.cupomMsg, 'c12', 'rows="2"')}
        ${chk(traduzirTexto("Imprimir comprovante automaticamente ao concluir a venda"), 'imprimirAuto', C.imprimirAuto)}${chk(traduzirTexto("Permitir vender produto sem estoque"), 'permitirSemEstoque', C.permitirSemEstoque)}
        ${area(traduzirTexto("Termos da ordem de serviço"), 'osTermos', C.osTermos, 'c12', 'rows="4"')}
        ${area(traduzirTexto("Termos do certificado de garantia (produtos)"), 'garantiaTermos', C.garantiaTermos, 'c12', 'rows="4"')}
        ${area(traduzirTexto("Termos da nota de reparo (garantia do serviço)"), 'reparoTermos', C.reparoTermos, 'c12', 'rows="3"')}
        ${fld(traduzirTexto("Validade padrão do orçamento (dias)"), 'validadeOrc', C.validadeOrc, 'c6', 'type="number" min="1"')}
        ${area(traduzirTexto("Texto no rodapé do orçamento"), 'orcTexto', C.orcTexto, 'c12', 'rows="2"')}
      </div><div class="mt" style="text-align:right"><button class="btn primary">${traduzirTextoHtml("Salvar configurações")}</button></div></form>
    </div><div>
      <div class="card"><h3>${traduzirTextoHtml("Usuários")}</h3><p class="muted">${traduzirTextoHtml("Cada operador entra com seu PIN.")}</p>
        ${state.users.map(u => `<div class="list-item"><span class="avatar">${esc(initials(u.nome))}</span><div class="grow">${esc(u.nome)} ${u.ativo === false ? badge('inativo') : ''}<small>${nomePerfil(u.papel)}${u.id === user.id ? ' · você' : ''}</small></div><button class="btn sm" data-act="userModal" data-id="${u.id}">${traduzirTextoHtml("Editar")}</button></div>`).join('')}
        <button class="btn sm ghost mt" data-act="userModal">${traduzirTextoHtml("+ Adicionar usuário")}</button>
        ${srv.on && !controleAtivo() ? `<p class="muted">${traduzirTextoHtml("Permissões desligadas. Troque o PIN inicial e ative o controle por função.")}</p>` : ''}
        ${srv.on ? ("<button class=\"btn sm mt\" data-act=\"permissoesAbrir\">" + traduzirTextoHtml("Permissões por função") + "</button>") : ''}</div>
      ${srv.on && srv.local ? ("<div class=\"card mt\" id=\"cfg-protecao\"><h3>" + traduzirTextoHtml("Segurança dos dados") + "</h3><p class=\"muted\">" + traduzirTextoHtml("Carregando…") + "</p></div>") : ''}
      ${painelMP()}
      <form class="card mt" id="cfg-pix" data-form="pix"><h3>Pix</h3><p class="muted">${traduzirTextoHtml("Com a chave cadastrada, a tela de pagamento mostra um QR code com o valor da venda. O dinheiro cai direto na sua conta, sem taxa e sem precisar de internet no PDV.")}</p>
        <div class="form-grid">${sel(traduzirTexto("Tipo de chave"), 'tipo', PIX_TIPOS, (C.pix || {}).tipo || 'cpf', 'c5')}${fld(traduzirTexto("Chave Pix"), 'chave', (C.pix || {}).chave, 'c7', 'autocomplete="off"')}
        ${fld(traduzirTexto("Nome de quem recebe (como no banco)"), 'nome', (C.pix || {}).nome || L.nome, 'c8', 'maxlength="25"')}${fld(traduzirTexto("Cidade"), 'cidade', (C.pix || {}).cidade || String(L.cidade || '').split(/[-/,]/)[0].trim(), 'c4', 'maxlength="15"')}</div>
        ${(C.pix || {}).chave ? (pixCodigo(0) ? `<div class="pix-box mt">${qrSVG(pixCodigo(0), 130)}<p class="muted small">${traduzirTextoHtml("Teste: leia este QR com o app do seu banco e confira se aparecem o nome e a chave certos. Não precisa pagar.")}</p></div>` : ("<p class=\"neg small mt\">" + traduzirTextoHtml("A chave não está no formato certo para o tipo escolhido.") + "</p>")) : ''}
        <div class="mt" style="text-align:right"><button class="btn primary">${traduzirTextoHtml("Salvar Pix")}</button></div></form>
      <form class="card mt" id="cfg-credito" data-form="credito"><h3>${traduzirTextoHtml("Cartão de crédito")}</h3><p class="muted">Parcelamento em no máximo ${MAX_PARC}x. Os juros ficam por conta do cliente: coloque a taxa que a maquininha cobra em cada caso, e o PDV mostra quanto passar para a loja receber o valor cheio.</p>
        <div class="form-grid">${Array.from({ length: MAX_PARC }, (_, i) => fld(`Taxa ${i + 1}x (%)${i ? '' : ' · deixe 0 se não repassa'}`, 'taxa' + (i + 1), (C.credito || {})['taxa' + (i + 1)] || '', 'c4', 'inputmode="decimal" placeholder="Ex.: 4,99"')).join('')}</div>
        ${taxaParc(MAX_PARC) ? `<p class="muted small mt">Venda de R$ 100,00 em ${MAX_PARC}x: passar ${brl(comJuros(10000, MAX_PARC))} (${parcelasCartaoTxt(comJuros(10000, MAX_PARC), MAX_PARC)}).</p>` : ''}
        <div class="mt" style="text-align:right"><button class="btn primary">${traduzirTextoHtml("Salvar taxas")}</button></div></form>
      ${srv.on && controleAtivo() ? `<form class="card mt" data-form="pisoVenda"><h3>Preço mínimo no caixa</h3>
        <p class="muted">Inclui o custo dos produtos e brindes e as taxas que a loja absorve. Abaixo do limite, o vendedor pede autorização.</p>
        <div class="form-grid">${chk('Ativar preço mínimo', 'precoMinimoBalcao', C.precoMinimoBalcao === true, 'c12')}
          ${fld('Taxa de débito (%)', 'taxaDebitoBalcao', C.taxaDebitoBalcao || '0', 'c6', 'inputmode="decimal"')}</div>
        <button class="btn primary mt">Salvar preço mínimo</button></form>` : ''}
      <div class="card mt"><h3>${traduzirTextoHtml("Aparência")}</h3><p class="muted">${traduzirTextoHtml("Vale só para este aparelho. No automático, segue o modo claro ou escuro do Windows ou do celular.")}</p>
        <div class="chips">${[['claro', 'Claro'], ['escuro', 'Escuro'], ['auto', 'Automático']].map(([t, l]) => `<button class="chip ${temaPref() === t ? 'on' : ''}" data-act="temaSet" data-t="${t}">${l}</button>`).join('')}</div></div>
      <div class="card mt"><h3>${traduzirTextoHtml("Categorias de produto")}</h3><p class="muted">${traduzirTextoHtml("Usadas para organizar a tela de venda e os relatórios.")}</p>
        <div class="chips">${state.categorias.map(c => `<span class="chip">${esc(c)}<em>${usados[c] || 0}</em><span class="x" data-act="catDel" data-c="${esc(c)}" title="${traduzirTextoHtml("Remover")}">×</span></span>`).join('')}</div>
        <div class="row-flex mt"><input id="cat-new" placeholder="${traduzirTextoHtml("Nova categoria")}"><button class="btn" data-act="catAdd">${traduzirTextoHtml("Adicionar")}</button></div></div>
      <div class="card mt"><h3>${traduzirTextoHtml("Dados e backup")}</h3><p class="muted">${srv.on ? ("Os dados ficam no banco de dados do PDV, na pasta <b>" + traduzirTextoHtml("dados") + "</b> do sistema neste computador, com uma cópia automática por dia. Mesmo assim, baixe um backup de vez em quando e guarde fora do PC (pendrive ou Google Drive).") :'Os dados ficam salvos neste computador, dentro do navegador. Para não perder nada, vincule um arquivo (de preferência numa pasta do Google Drive ou OneDrive) e faça backups.'}</p>
        <div class="list-item"><div class="grow"><b>${traduzirTextoHtml("Diagnóstico do sistema")}</b><small>${traduzirTextoHtml("Servidor, banco, leitor e impressora")}</small></div><button class="btn sm" data-act="diagnosticoSistema">${traduzirTextoHtml("Abrir diagnóstico")}</button></div>
        ${srv.on && srv.local ? ("<div class=\"list-item\"><div class=\"grow\"><b>" + traduzirTextoHtml("Banco de dados") + "</b><small id=\"cfg-banco\">" + traduzirTextoHtml("Carregando…") + "</small></div></div>") : ''}
        <div class="list-item"><div class="grow"><b>${traduzirTextoHtml("Arquivo de dados automático")}</b><small>${fileHandle ? `Vinculado: ${esc(fileHandle.name)} · ${filePerm === 'granted' ? 'salvando a cada alteração' : 'precisa reativar'}` : 'Não vinculado'}</small></div>${fileHandle ? (filePerm === 'granted' ? ("<button class=\"btn sm\" data-act=\"desvincularArquivo\">" + traduzirTextoHtml("Desvincular") + "</button>") : ("<button class=\"btn sm primary\" data-act=\"reativarArquivo\">" + traduzirTextoHtml("Reativar") + "</button>")) : ("<button class=\"btn sm primary\" data-act=\"vincularArquivo\">" + traduzirTextoHtml("Vincular arquivo") + "</button>")}</div>
        <div class="list-item"><div class="grow"><b>${traduzirTextoHtml("Backup manual")}</b><small>Último: ${C.ultimoBackup ? fmtDT(C.ultimoBackup) : 'nunca'}</small></div><button class="btn sm" data-act="exportar">${traduzirTextoHtml("Baixar backup")}</button><button class="btn sm" data-act="pickBackup">${traduzirTextoHtml("Restaurar backup")}</button></div>
        <div class="list-item"><div class="grow"><b>${traduzirTextoHtml("Resumo")}</b><small>${state.produtos.length} produtos · ${state.clientes.length} clientes · ${state.vendas.length} vendas · ${state.os.length} OS</small></div></div>
        ${C.exemplo ? ("<div class=\"list-item\"><div class=\"grow\"><b>" + traduzirTextoHtml("Dados de exemplo") + "</b><small>" + traduzirTextoHtml("Produtos e cliente de teste") + "</small></div><button class=\"btn sm\" data-act=\"limparExemplo\">" + traduzirTextoHtml("Remover exemplos") + "</button></div>") : ''}
        <div class="list-item"><div class="grow"><b>${traduzirTextoHtml("Apagar tudo")}</b><small>${traduzirTextoHtml("Zera o sistema. Faça backup antes.")}</small></div><button class="btn sm link-danger" data-act="apagarTudo">${traduzirTextoHtml("Apagar todos os dados")}</button></div>
        <input type="file" id="bk-in" accept=".json,application/json" hidden data-ch="importBackup"></div>
    </div></div>`;
  },
  async mount() {
    configurarMP();
    protCarregar();
    const el = $('#cfg-banco'); if (!el) return;
    try {
      const r = await api('/api/banco'); if (!r.ok) throw 0; const b = await r.json();
      const alvo = $('#cfg-banco'); if (!alvo) return;
      alvo.textContent = b.tipo === 'sqlite'
        ? `SQLite (zoom-pdv.db) · ${b.tamanho < 1e6 ? Math.max(1, Math.round(b.tamanho / 1024)) + ' KB' : (b.tamanho / 1048576).toFixed(1).replace('.', ',') + ' MB'} · ${b.registros.toLocaleString('pt-BR')} registros em ${b.tabelas.length} tabelas · ${b.backups} ${b.backups === 1 ? 'cópia diária' : 'cópias diárias'}${b.ultimoBackup ? ` (última: ${b.ultimoBackup.slice(6, 16).split('-').reverse().join('/')})` : ''}`
        : 'Arquivo estado.json (atualize o Node.js para a versão 22 ou mais nova para usar o banco SQLite)';
    } catch (e) { const alvo = $('#cfg-banco'); if (alvo) alvo.textContent = 'Não foi possível ler as informações do banco.'; }
  },
};
FORMS.config = f => {
  const d = formData(f); const C = state.config;
  Object.assign(C.loja, { nome: d.nome.trim() || 'Minha loja', cnpj: d.cnpj, telefone: d.telefone, instagram: d.instagram, endereco: d.endereco, cidade: d.cidade });
  Object.assign(C, { garantiaVenda: parseInt(d.garantiaVenda, 10) || 0, garantiaOS: parseInt(d.garantiaOS, 10) || 0, cupomMsg: d.cupomMsg, imprimirAuto: d.imprimirAuto, permitirSemEstoque: d.permitirSemEstoque, osTermos: d.osTermos, garantiaTermos: d.garantiaTermos, reparoTermos: d.reparoTermos, validadeOrc: Math.max(1, parseInt(d.validadeOrc, 10) || 7), orcTexto: d.orcTexto });
  save(); render(); toast(traduzirTexto("Configurações salvas"), 'ok');
};
FORMS.pisoVenda = f => {
  if (!isAdmin() || !controleAtivo()) return;
  const taxa = Number(f.taxaDebitoBalcao.value.replace(',', '.'));
  if (!Number.isFinite(taxa) || taxa < 0 || taxa >= 50) return toast('Informe uma taxa de débito entre 0 e 49,99%.', 'warn');
  state.config.precoMinimoBalcao = f.precoMinimoBalcao.checked;
  state.config.taxaDebitoBalcao = Math.round(taxa * 100) / 100;
  save(); render(); toast('Preço mínimo atualizado.', 'ok');
};
// ---------- segurança dos dados: cópia na nuvem e início com o Windows ----------
let prot = null;
async function protCarregar() {
  if (!$('#cfg-protecao')) return;
  try { const r = await api('/api/protecao'); prot = r.ok ? await r.json() : null; } catch (e) { prot = null; }
  const box = $('#cfg-protecao'); if (box) box.innerHTML = protHTML();
}
function protHTML() {
  const h = ("<h3>" + traduzirTextoHtml("Segurança dos dados") + "</h3>");
  if (!prot) return h + ("<p class=\"muted\">" + traduzirTextoHtml("Não foi possível falar com o servidor do PDV.") + "</p>");
  const N = prot.nuvem;
  const R = prot.restauro;
  const D = prot.drive;
  const backupDrive = D ? `<div class="list-item mt"><div class="grow"><b>${traduzirTextoHtml('Backup direto no Google Drive')}</b>
    <small>${traduzirTextoHtml('Envia uma cópia verificada do banco, das fotos e dos comprovantes enquanto este servidor estiver ligado.')}</small>
    ${D.erro ? `<small role="status">${esc(D.erro)}</small>` : ''}
    ${D.conectado ? `<small>${traduzirTextoHtml('Google Drive conectado')}${D.ultima ? ' · ' + fmtDT(D.ultima) : ''}</small>
    <div class="row-flex mt"><button class="btn sm" data-act="protDrive" data-op="copiar" ${D.enviando ? 'disabled' : ''}>${traduzirTextoHtml(D.enviando ? 'Enviando backup…' : 'Enviar backup agora')}</button>
    <button class="btn sm" data-act="protDrive" data-op="desligar" ${D.enviando ? 'disabled' : ''}>${traduzirTextoHtml('Desconectar Google Drive')}</button></div>` :
    `<div class="row-flex mt"><input id="prot-drive-oauth" type="file" accept=".json,application/json" aria-label="${traduzirTextoHtml('Arquivo OAuth do tipo Aplicativo para computador')}">
    <button class="btn sm" data-act="protDrive" data-op="conectar">${traduzirTextoHtml('Conectar Google Drive')}</button></div>`}</div></div>` : '';
  const verificacao = srv.local ? `<div class="list-item mt"><div class="grow"><b>${traduzirTextoHtml("Cópia verificável")}</b>
    <small>${R?.valido ? 'Última cópia válida: ' + fmtDT(R.criada) + ' · Testada em ' + fmtDT(R.testada) +
    ' · ' + R.ordens + ' OS · ' + R.fotos + ' fotos · ' + (R.comprovantes || 0) + (R.comprovantes === 1 ? ' comprovante' : ' comprovantes') : R?.erro ? 'Última verificação falhou: ' + esc(R.erro) : 'Nenhuma cópia verificável criada.'}</small>
    <small>${N.pasta ? 'Destino: pasta de backup configurada.' : 'Destino: pasta de backups deste PC.'} O teste confere o banco, os anexos e as configurações em uma pasta temporária.</small>
    <div class="row-flex mt"><button class="btn sm" data-act="protRestauro">${traduzirTextoHtml("Criar cópia verificável")}</button>
    ${R ? ("<button class=\"btn sm\" data-act=\"protRestauro\" data-testar=\"1\">" + traduzirTextoHtml("Testar última cópia") + "</button>") : ''}</div></div></div>` : '';
  const sug = N.sugestoes.filter(s => s.pasta.toLowerCase() !== N.pasta.toLowerCase());
  const atual = N.sugestoes.find(s => s.pasta.toLowerCase() === N.pasta.toLowerCase());
  const status = !N.pasta ? `<div class="alert warn"><div class="prot-st">${traduzirTextoHtml("As cópias ficam só neste computador. Se ele queimar, for roubado ou o HD pifar, perde tudo. Escolha uma pasta da nuvem abaixo.")}</div></div>`
    : N.erro ? `<div class="alert warn"><div class="prot-st">A última cópia falhou: ${esc(N.erro)}</div></div>`
      : `<div class="alert"><div class="prot-st">${traduzirTextoHtml("Copiando para")} <b>${esc(N.pasta)}\\Zoom PDV - backups</b><br>Última cópia: ${N.ultima ? fmtDT(N.ultima) : 'ainda não'}.${atual && !atual.sincronizando ? '<br><b>Atenção: o programa do ' + esc(atual.nome) + ' está fechado, então a cópia ainda não sobe para a internet. Abra o ' + esc(atual.nome) + ' e entre na sua conta.</b>' : ''}</div></div>`;
  const temGoogle = N.sugestoes.some(s => s.nome === 'Google Drive');
  return h + `<div class="sect" id="cfg-google-drive"><h3>${traduzirTextoHtml('Backup no Google Drive')}</h3>
    <p class="muted">${traduzirTextoHtml('O PC principal salva uma cópia diária do banco, com fotos e comprovantes, e atualiza a cópia a cada hora se houver mudanças. O Google Drive para computador envia a pasta para sua conta.')}</p>
    <p class="muted small">${traduzirTextoHtml('O horário abaixo indica a cópia na pasta do PC. Confira o envio no aplicativo do Google Drive.')}</p>
    ${!temGoogle ? `<div class="row-flex"><a class="btn" href="https://support.google.com/drive/answer/10838124?hl=pt-BR" target="_blank" rel="noopener noreferrer">${traduzirTextoHtml('Configurar Google Drive para computador')}</a>
      <button class="btn" data-act="protAtualizar">${traduzirTextoHtml('Procurar pasta do Google Drive')}</button></div>` : ''}</div>${status}
    ${sug.length ? `<div class="sub">${traduzirTextoHtml("Pastas de nuvem neste computador")}</div>${sug.map(s => `<div class="list-item"><div class="grow"><b>${esc(s.nome)}</b><small>${esc(s.pasta)} · ${traduzirTextoHtml(s.sincronizando ? 'Aplicativo aberto' : 'Aplicativo fechado')}</small></div><button class="btn sm primary" data-act="protPasta" data-p="${esc(s.pasta)}">${traduzirTextoHtml("Usar esta")}</button></div>`).join('')}` : ''}
    <div class="sub">${traduzirTextoHtml("Outra pasta (ex.: pendrive)")}</div>
    <div class="row-flex"><input id="prot-pasta" placeholder="Ex.: E:\\Backup" value=""><button class="btn" data-act="protPasta">${traduzirTextoHtml("Usar")}</button></div>
    ${N.pasta ? `<div class="row-flex mt"><button class="btn sm" data-act="protCopiar">${traduzirTextoHtml("Copiar agora")}</button><button class="btn sm link-danger" data-act="protPasta" data-p="">${traduzirTextoHtml("Parar de copiar")}</button></div>` : ''}
    ${backupDrive}${verificacao}<div class="list-item mt"><div class="grow"><b>${traduzirTextoHtml("Ligar o PDV junto com o Windows")}</b><small>${traduzirTextoHtml("O servidor liga sozinho quando o computador liga, e o acesso pelo celular fica sempre pronto.")}</small></div>
      <label class="chk"><input type="checkbox" data-ch="protInicio" ${prot.inicioWindows ? 'checked' : ''}><span>${prot.inicioWindows ? 'Ligado' : 'Desligado'}</span></label></div>`;
}
ACT.protAtualizar = () => protCarregar();
ACT.protDrive = async el => {
  const op = el.dataset.op;
  let aba;
  el.disabled = true;
  try {
    let corpo = {};
    if (op === 'conectar') {
      const arquivo = $('#prot-drive-oauth')?.files?.[0];
      if (!arquivo || arquivo.size > 65536) throw new Error(traduzirTexto('Selecione o arquivo JSON do cliente OAuth para computador.'));
      aba = window.open('about:blank', '_blank');
      if (aba) aba.opener = null;
      corpo = JSON.parse(await arquivo.text());
    }
    const r = await (await api(`/api/protecao/drive/${op}`, { method: 'POST', body: JSON.stringify(corpo) })).json();
    if (!r.ok) throw new Error(r.erro);
    if (op === 'conectar') {
      (aba || window).location.href = r.url;
      if (aba) window.addEventListener('focus', protCarregar, { once: true });
      return;
    }
    toast(traduzirTexto(op === 'copiar' ? 'Backup enviado ao Google Drive' : 'Google Drive desconectado'), 'ok');
  } catch (e) {
    aba?.close();
    toast(e.message || traduzirTexto('O servidor não respondeu'), 'warn');
  } finally {
    await protCarregar();
  }
};
ACT.protPasta = async el => {
  const p = el.dataset.p != null ? el.dataset.p : ($('#prot-pasta') || {}).value || '';
  if (el.dataset.p == null && !p.trim()) return toast(traduzirTexto("Digite o caminho da pasta"), 'warn');
  el.disabled = true;
  try {
    const r = await (await api('/api/protecao/pasta', { method: 'POST', body: JSON.stringify({ pasta: p }) })).json();
    toast(r.ok ? (p ? 'Pronto! Cópia feita na pasta escolhida.' : 'Cópia na nuvem desligada') : r.erro, r.ok ? 'ok' : 'warn');
  } catch (e) { toast(traduzirTexto("O servidor não respondeu"), 'bad'); }
  protCarregar();
};
ACT.protCopiar = async el => {
  el.disabled = true;
  try { const r = await (await api('/api/protecao/copiar', { method: 'POST', body: '{}' })).json(); toast(r.ok ? 'Cópia feita' : r.erro, r.ok ? 'ok' : 'warn'); } catch (e) { toast(traduzirTexto("O servidor não respondeu"), 'bad'); }
  protCarregar();
};
ACT.protRestauro = async el => {
  const botoes = $$('[data-act="protRestauro"]');
  botoes.forEach(b => { b.disabled = true; });
  try {
    const r = await (await api('/api/protecao/restauro', { method:'POST', body:JSON.stringify({testar:el.dataset.testar === '1'}) })).json();
    toast(r.ok ? 'Cópia validada em pasta temporária.' : r.erro, r.ok ? 'ok' : 'warn');
  } catch { toast(traduzirTexto("Não foi possível verificar a cópia."), 'warn'); }
  await protCarregar();
};
CH.protInicio = async el => {
  try { const r = await (await api('/api/protecao/inicio', { method: 'POST', body: JSON.stringify({ ligar: el.checked }) })).json(); toast(r.ok ? (r.ligado ? 'O PDV vai ligar junto com o Windows' : 'O PDV não liga mais sozinho') : r.erro, r.ok ? 'ok' : 'warn'); } catch (e) { toast(traduzirTexto("O servidor não respondeu"), 'bad'); }
  protCarregar();
};
FORMS.pix = f => {
  const d = formData(f);
  const P = { tipo: d.tipo, chave: d.chave.trim(), nome: d.nome.trim().slice(0, 25), cidade: d.cidade.trim().slice(0, 15) };
  if (P.chave && !pixChave(P)) return toast(P.tipo === 'cpf' ? 'CPF precisa ter 11 números e CNPJ 14.' : P.tipo === 'tel' ? 'Celular com DDD, ex.: (11) 90000-0000.' : P.tipo === 'email' ? 'E-mail inválido.' : 'A chave aleatória tem 32 letras e números com tracinhos.', 'warn');
  state.config.pix = P; save(); render(); toast(P.chave ? 'Chave Pix salva' : 'Chave Pix removida', 'ok');
};
FORMS.credito = f => {
  const d = formData(f); const T = {};
  for (let n = 1; n <= MAX_PARC; n++) {
    const s = String(d['taxa' + n] || '').trim().replace('%', '');
    const t = s ? parseFloat(s.replace(',', '.')) : 0;
    if (s && !(t >= 0 && t < 50)) return toast(`Taxa de ${n}x inválida. Use só números, ex.: 4,99`, 'warn');
    T['taxa' + n] = s && t > 0 ? String(t).replace('.', ',') : '';
  }
  state.config.credito = T; save(); render(); toast(traduzirTexto("Taxas do cartão salvas"), 'ok');
};
ACT.userModal = el => {
  const id = el.dataset.id ? +el.dataset.id : null; const u = id ? userById(id) : { papel: 'vendedor', ativo: true };
  openModal({ title: id ? 'Editar usuário' : 'Novo usuário', size: 'sm', html: `<form data-form="usuario" data-id="${id || ''}"><div class="modal-b"><div class="form-grid">
    ${fld(traduzirTexto("Nome *"), 'nome', u.nome, 'c12', 'required autofocus')}${fld(id ? 'Novo PIN (deixe vazio para manter)' : 'PIN (4 a 8 números) *', 'pin', '', 'c12', 'type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"')}
    ${u.papel === 'admin' && u.pin === '1234' ? fld(traduzirTexto("Confirmar novo PIN"), 'confirmarPin', '', 'c12', 'type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"') : ''}
    ${sel(traduzirTexto("Perfil"), 'papel', [['vendedor', 'Vendedor'], ['tecnico', 'Técnico'], ['estoque', 'Estoque'], ['admin', 'Administrador']], u.papel, 'c12')}${chk(traduzirTexto("Ativo"), 'ativo', u.ativo !== false)}
  </div></div>${foot(traduzirTexto("Salvar"), id && id !== user.id ? `<button type="button" class="btn link-danger" data-act="userDel" data-id="${id}">${traduzirTextoHtml("Excluir")}</button>` : '')}</form>` });
};
FORMS.usuario = async f => {
  const d = formData(f); const id = +f.dataset.id || null;
  if (!d.nome.trim()) return toast(traduzirTexto("Informe o nome"), 'warn');
  if ((!id || d.pin) && !/^\d{4,8}$/.test(d.pin)) return toast(traduzirTexto("O PIN deve ter de 4 a 8 números"), 'warn');
  if (f.elements.confirmarPin && d.pin !== d.confirmarPin) return toast(traduzirTexto("Os PINs não coincidem."), 'warn');
  delete d.confirmarPin;
  if (d.papel === 'admin' && d.pin === '1234') return toast(traduzirTexto("Escolha um PIN diferente do inicial."), 'warn');
  const outrosAdmins = state.users.filter(u => u.id !== id && u.papel === 'admin' && u.ativo !== false).length;
  if (!outrosAdmins && (d.papel !== 'admin' || !d.ativo)) return toast(traduzirTexto("É preciso ter pelo menos um administrador ativo"), 'bad');
  if (controleAtivo()) {
    try {
      await operarLoja('operador', { id, ...d }, true);
      if (id === user.id && d.pin) {
        await abrirSessaoOperador(id, d.pin);
        await srvCarregarOperador(id);
      }
      closeModal(); render(); toast(traduzirTexto("Usuário salvo"), 'ok');
    } catch (e) { toast(e.message, 'warn'); }
    return;
  }
  if (id) { const u = userById(id); Object.assign(u, { nome: d.nome.trim(), papel: d.papel, ativo: d.ativo }); if (d.pin) { u.pin = d.pin; if (u.papel === 'admin') state.config.primeiroAcesso = false; } }
  else state.users.push({ id: nextId('users'), nome: d.nome.trim(), pin: d.pin, papel: d.papel, ativo: d.ativo });
  save(); closeModal(); render(); toast(traduzirTexto("Usuário salvo"), 'ok');
};
ACT.userDel = async el => {
  const id = +el.dataset.id; const u = userById(id);
  if (u.papel === 'admin' && state.users.filter(x => x.papel === 'admin' && x.ativo !== false).length <= 1) return toast(traduzirTexto("Não dá para excluir o único administrador"), 'bad');
  const temHist = state.vendas.some(v => v.userId === id);
  if (controleAtivo()) {
    if (!await confirmDialog(traduzirTexto("Desativar este operador?"), { ok: 'Desativar', danger: true })) return;
    try { await operarLoja('operador', { id, acao: 'desativar' }, true); closeAllModals(); render(); }
    catch (e) { toast(e.message, 'warn'); }
    return;
  }
  if (await confirmDialog(temHist ? `${esc(u.nome)} tem vendas registradas. Ele será desativado para manter o histórico.` : `Excluir ${esc(u.nome)}?`, { ok: temHist ? 'Desativar' : 'Excluir', danger: true })) {
    if (temHist) u.ativo = false; else state.users = state.users.filter(x => x.id !== id);
    save(); closeAllModals(); render();
  }
};
ACT.catAdd = () => { const i = $('#cat-new'); const v = i.value.trim(); if (!v) return; if (state.categorias.some(c => norm(c) === norm(v))) return toast(traduzirTexto("Essa categoria já existe"), 'warn'); state.categorias.push(v); save(); render(); };
ACT.catDel = async el => {
  const c = el.dataset.c; const n = state.produtos.filter(p => p.categoria === c).length;
  if (n) return toast(`Há ${n} produto(s) nessa categoria. Mude a categoria deles antes.`, 'warn');
  if (state.categorias.length <= 1) return;
  if (await confirmDialog(`Remover a categoria <b>${esc(c)}</b>?`, { ok: 'Remover', danger: true })) { state.categorias = state.categorias.filter(x => x !== c); save(); render(); }
};
ACT.exportar = () => {
  state.config.ultimoBackup = nowISO();
  download(`zoom-pdv-backup-${dayKey()}.json`, JSON.stringify(state), 'application/json');
  save(); render(); toast(traduzirTexto("Backup baixado. Guarde o arquivo num lugar seguro."), 'ok');
};
ACT.pickBackup = () => $('#bk-in').click();
CH.importBackup = async el => {
  const file = el.files[0]; el.value = ''; if (!file) return;
  try {
    const obj = JSON.parse(await readFileText(file));
    if (!obj || !Array.isArray(obj.produtos) || !Array.isArray(obj.vendas)) return toast(traduzirTexto("Esse arquivo não é um backup do Zoom PDV"), 'bad');
    if (!(await confirmDialog(`Restaurar o backup de <b>${fmtDT(obj.salvoEm || obj.criado)}</b>?<br>${obj.produtos.length} produtos · ${obj.vendas.length} vendas.<br><br><b>${traduzirTextoHtml("Os dados atuais serão substituídos.")}</b>`, { ok: 'Restaurar', danger: true }))) return;
    state = migrate(obj); save({ substituir: true });
    user = state.users.find(u => u.id === user.id && u.ativo !== false) || null;
    render(); toast(traduzirTexto("Backup restaurado"), 'ok');
  } catch (e) { console.error(e); toast(traduzirTexto("Não foi possível ler o arquivo"), 'bad'); }
};
ACT.vincularArquivo = async () => {
  if (!window.showSaveFilePicker) return toast(traduzirTexto("Seu navegador não permite. Use o Microsoft Edge ou o Google Chrome."), 'bad');
  try {
    fileHandle = await window.showSaveFilePicker({ suggestedName: 'zoom-pdv-dados.json', types: [{ description: 'Dados do Zoom PDV', accept: { 'application/json': ['.json'] } }] });
    await idbSet('fileHandle', fileHandle); filePerm = 'granted';
    await writeFile(); render(); toast(traduzirTexto("Arquivo vinculado. Tudo será salvo nele automaticamente."), 'ok');
  } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast(traduzirTexto("Não foi possível vincular o arquivo"), 'bad'); } }
};
ACT.reativarArquivo = async () => {
  try { filePerm = await fileHandle.requestPermission({ mode: 'readwrite' }); if (filePerm === 'granted') { await writeFile(); toast(traduzirTexto("Salvamento no arquivo reativado"), 'ok'); } }
  catch (e) { toast(traduzirTexto("Não foi possível acessar o arquivo. Vincule novamente em Configurações."), 'bad'); }
  render();
};
ACT.desvincularArquivo = async () => { if (await confirmDialog(traduzirTexto("Parar de salvar no arquivo? Os dados continuam no navegador."), { ok: 'Desvincular' })) { fileHandle = null; filePerm = 'none'; await idbDel('fileHandle'); render(); } };
ACT.apagarTudo = async () => {
  const v = await promptDialog(traduzirTexto("Apagar todos os dados"), ("Isso apaga produtos, clientes, vendas, OS e caixa. Digite <b>" + traduzirTextoHtml("APAGAR") + "</b> para confirmar."), { ok: 'Apagar tudo', danger: true });
  if (v === null) return;
  if (v.trim().toUpperCase() !== 'APAGAR') return toast(traduzirTexto("Texto não confere. Nada foi apagado."), 'warn');
  const loja = state.config.loja;
  state = migrate(seedEmpty()); state.config.loja = loja; save({ substituir: true });
  user = null; render(); toast(traduzirTexto("Dados apagados. Entre com o PIN 1234."), 'ok');
};

// ===================== ORÇAMENTOS =====================
const orcUI = { tab: 'abertos', busca: '' };
let orcDraft = null;
const ORC_COR = { Aberto: 'blue', Aprovado: 'purple', Convertido: 'green', Recusado: 'red', Vencido: 'gray' };
const orcTotais = o => { const sub = sum(o.itens, i => i.preco * i.qtd); return { sub, total: Math.max(0, sub - (o.desconto || 0)) }; };
const orcValidoAte = o => addDays(dayKey(o.data), o.validadeDias || 0);
const orcStatus = o => (o.status === 'Aberto' || o.status === 'Aprovado') && orcValidoAte(o) < dayKey() ? 'Vencido' : o.status;
const orcCli = o => o.clienteId ? cliById(o.clienteId) : null;
const orcCliNome = o => { const c = orcCli(o); return c ? c.nome : (o.nomeCliente || ''); };
const orcTel = o => { const c = orcCli(o); return c ? c.telefone : o.telefone; };
function orcCreate(d) {
  const id = nextId('orcamentos');
  const o = { id, num: id, data: nowISO(), userId: user.id, status: 'Aberto', validadeDias: state.config.validadeOrc, obs: '', nomeCliente: '', telefone: '', clienteId: null, itens: [], desconto: 0, ...d };
  state.orcamentos.push(o); save(); return o;
}
function orcFiltrados() {
  const t = norm(orcUI.busca);
  return state.orcamentos.filter(o => {
    const s = orcStatus(o);
    if (orcUI.tab === 'abertos' && !(s === 'Aberto' || s === 'Aprovado')) return false;
    if (!['abertos', 'todos'].includes(orcUI.tab) && s !== orcUI.tab) return false;
    return !t || norm(`${pad(o.num, 4)} ${orcCliNome(o)} ${orcTel(o) || ''} ${o.itens.map(i => i.nome).join(' ')}`).includes(t);
  }).reverse();
}
function orcTable() {
  const list = orcFiltrados();
  if (!list.length) return ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum orçamento aqui.") + "</div>");
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Nº")}</th><th>${traduzirTextoHtml("Data")}</th><th>${traduzirTextoHtml("Cliente")}</th><th>${traduzirTextoHtml("Itens")}</th><th>${traduzirTextoHtml("Válido até")}</th><th>${traduzirTextoHtml("Situação")}</th><th class="right">Total</th></tr></thead><tbody>
  ${list.map(o => { const s = orcStatus(o); return `<tr class="click" data-act="orcAbrir" data-id="${o.id}"><td class="b">${pad(o.num, 4)}</td><td>${fmtD(o.data)}</td><td>${esc(orcCliNome(o) || 'Sem nome')}<small>${esc(orcTel(o) || '')}</small></td><td>${esc(o.itens.map(i => (i.qtd > 1 ? i.qtd + 'x ' : '') + i.nome).join(', ').slice(0, 70))}</td><td>${fmtKey(orcValidoAte(o))}</td><td>${badge(s, ORC_COR[s])}</td><td class="right num b">${brl(orcTotais(o).total)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
VIEWS.orcamentos = {
  title: 'Orçamentos', render() {
    const cnt = s => state.orcamentos.filter(o => orcStatus(o) === s).length;
    const tabs = [['abertos', 'Em aberto', cnt('Aberto') + cnt('Aprovado')], ['Convertido', 'Viraram venda', cnt('Convertido')], ['Recusado', 'Recusados', cnt('Recusado')], ['Vencido', 'Vencidos', cnt('Vencido')], ['todos', 'Todos', state.orcamentos.length]];
    const ab = state.orcamentos.filter(o => ['Aberto', 'Aprovado'].includes(orcStatus(o)));
    const conv = state.orcamentos.length ? pct(cnt('Convertido'), state.orcamentos.length) : 0;
    return `<div class="grid g3" style="margin-bottom:16px">${kpi(traduzirTexto("Orçamentos em aberto"), ab.length, brl(sum(ab, o => orcTotais(o).total)) + ' em negociação', 'dark')}${kpi(traduzirTexto("Viraram venda"), cnt('Convertido'), 'Taxa de conversão ' + fmtPct(conv))}${kpi(traduzirTexto("Vencidos sem resposta"), cnt('Vencido'), 'Vale a pena chamar no WhatsApp')}</div>
    <div class="toolbar"><input class="search" data-in="orcBusca" placeholder="${traduzirTextoHtml("Buscar nº, cliente, telefone ou produto")}" value="${esc(orcUI.busca)}" autocomplete="off"><div class="sp"></div><button class="btn primary" data-act="novoOrc">${traduzirTextoHtml("+ Novo orçamento")}</button></div>
    <div class="chips" style="margin-bottom:16px">${tabs.map(([k, l, n]) => `<button class="chip ${orcUI.tab === k ? 'on' : ''}" data-act="orcTab" data-t="${k}">${traduzirTextoHtml(l)}<em>${n}</em></button>`).join('')}</div>
    <div class="card" id="orc-table">${orcTable()}</div>`;
  }
};
IN.orcBusca = el => { orcUI.busca = el.value; $('#orc-table').innerHTML = orcTable(); };
ACT.orcTab = el => { orcUI.tab = el.dataset.t; render(); };
ACT.novoOrc = () => { orcDraft = { id: null, clienteId: null, nomeCliente: '', telefone: '', itens: [{ prodId: null, nome: '', qtd: 1, preco: 0 }], desconto: 0, validadeDias: state.config.validadeOrc, obs: '', status: 'Aberto' }; orcModal(); };
ACT.orcAbrir = el => { const o = state.orcamentos.find(x => x.id === +el.dataset.id); if (!o) return; orcDraft = clone(o); orcModal(); };
function orcModal() {
  openModal({ title: orcDraft.id ? `Orçamento nº ${pad(orcDraft.num, 4)}` : 'Novo orçamento', size: 'lg', html: `<div class="modal-b" id="orc-body">${orcBody()}</div><div class="modal-f" id="orc-foot">${orcFooter()}</div>` });
}
function orcBody() {
  const o = orcDraft; const c = orcCli(o); const t = orcTotais(o); const travado = o.status === 'Convertido';
  return `${travado ? `<div class="alert">Este orçamento já virou a venda nº ${pad(o.vendaId, 6)}.</div>` : ''}
  <div class="sect"><h3>${traduzirTextoHtml("Cliente")}</h3><div class="pick-cli"><div>${c ? `<b>${esc(c.nome)}</b><small>${esc(c.telefone || 'sem telefone')}</small>` : ("<span class=\"muted\">" + traduzirTextoHtml("Cliente sem cadastro: preencha nome e telefone abaixo, ou escolha um cadastrado") + "</span>")}</div>${c ? ("<button class=\"btn sm\" data-act=\"orcCliLimpar\">" + traduzirTextoHtml("Remover") + "</button>") : ''}<button class="btn sm" data-act="orcCli">${c ? 'Trocar' : 'Escolher cadastrado'}</button></div>
  ${c ? '' : `<div class="form-grid mt">${fld(traduzirTexto("Nome do cliente"), 'o_nome', o.nomeCliente, 'c7')}${fld(traduzirTexto("Telefone / WhatsApp"), 'o_tel', o.telefone, 'c5', 'data-in="fone" inputmode="tel"')}</div>`}</div>
  <div class="sect"><h3>${traduzirTextoHtml("Itens")}</h3>
  ${o.itens.map((i, k) => `<div class="os-peca orc-row"><select name="i_prod" data-ch="orcProd" data-i="${k}"><option value="">${traduzirTextoHtml("Item avulso / serviço")}</option>${prodOptions(i.prodId)}</select><input name="i_nome" value="${esc(i.nome)}" placeholder="${traduzirTextoHtml("Descrição")}"><input name="i_qtd" type="number" min="1" value="${i.qtd}" data-in="orcCalc" title="${traduzirTextoHtml("Quantidade")}"><input name="i_preco" class="money" inputmode="decimal" value="${i.preco ? moneyIn(i.preco) : ''}" placeholder="${traduzirTextoHtml("Valor unit.")}" data-in="orcCalc"><button class="icon-btn" data-act="orcDel" data-i="${k}" title="${traduzirTextoHtml("Remover")}">×</button></div>`).join('')}
  <button class="btn sm ghost" data-act="orcAdd">+ Item</button>
  <div class="os-tot"><span class="muted small">${traduzirTextoHtml("Desconto")}</span><input name="o_desc" class="money" inputmode="decimal" value="${o.desconto ? moneyIn(o.desconto) : ''}" placeholder="0,00" data-in="orcCalc"><b id="orc-total">${brl(t.total)}</b></div></div>
  <div class="sect"><h3>${traduzirTextoHtml("Condições")}</h3><div class="form-grid">${fld(traduzirTexto("Validade (dias)"), 'o_val', o.validadeDias, 'c4', 'type="number" min="1"')}${o.id && !travado ? sel(traduzirTexto("Situação"), 'o_status', ['Aberto', 'Aprovado', 'Recusado'], o.status, 'c4') : ''}
  ${area(traduzirTexto("Condições de pagamento / observações"), 'o_obs', o.obs, 'c12', 'rows="2" placeholder="Ex.: 5% de desconto no Pix ou em até 12x no cartão"')}</div></div>`;
}
function orcFooter() {
  const o = orcDraft; const ativo = o.id && o.status !== 'Convertido' && o.status !== 'Recusado';
  return `${o.id ? `<button class="btn" data-act="orcDocs">${traduzirTextoHtml("Imprimir / enviar")}</button>` : ''}${o.id && o.status !== 'Convertido' ? ("<button class=\"btn link-danger\" data-act=\"orcExcluir\">" + traduzirTextoHtml("Excluir") + "</button>") : ''}<div class="sp"></div><button class="btn" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button>${ativo ? ("<button class=\"btn ok\" data-act=\"orcVender\">" + traduzirTextoHtml("Transformar em venda") + "</button>") : ''}${o.status !== 'Convertido' ? `<button class="btn primary" data-act="orcSalvar">${o.id ? 'Salvar' : 'Criar orçamento'}</button>` : ''}`;
}
function orcSync() {
  const b = $('#orc-body'); if (!b) return; const o = orcDraft;
  const v = n => { const el = b.querySelector(`[name="${n}"]`); return el ? el.value : null; };
  if (v('o_nome') !== null) { o.nomeCliente = v('o_nome').trim(); o.telefone = v('o_tel'); }
  o.itens = $$('.orc-row', b).map(r => { const pid = +r.querySelector('[name=i_prod]').value || null; return { prodId: pid && prodById(pid) ? pid : null, nome: r.querySelector('[name=i_nome]').value, qtd: Math.max(1, parseInt(r.querySelector('[name=i_qtd]').value, 10) || 1), preco: parseMoney(r.querySelector('[name=i_preco]').value) }; });
  o.desconto = parseMoney(v('o_desc') || ''); o.validadeDias = Math.max(1, parseInt(v('o_val'), 10) || 1);
  if (v('o_status') !== null) o.status = v('o_status');
  o.obs = v('o_obs') || '';
}
function orcRerender() { const b = $('#orc-body'); if (!b) return; const st = b.scrollTop; b.innerHTML = orcBody(); b.scrollTop = st; $('#orc-foot').innerHTML = orcFooter(); }
IN.orcCalc = () => { orcSync(); $('#orc-total').textContent = brl(orcTotais(orcDraft).total); };
ACT.orcAdd = () => { orcSync(); orcDraft.itens.push({ prodId: null, nome: '', qtd: 1, preco: 0 }); orcRerender(); };
ACT.orcDel = el => { orcSync(); orcDraft.itens.splice(+el.dataset.i, 1); orcRerender(); };
CH.orcProd = el => { orcSync(); const it = orcDraft.itens[+el.dataset.i]; const p = prodById(+el.value); if (p) { it.nome = nomeProduto(p); it.preco = p.preco; } orcRerender(); };
ACT.orcCli = () => { orcSync(); clienteSelectModal(id => { orcDraft.clienteId = id; orcRerender(); }); };
ACT.orcCliLimpar = () => { orcSync(); orcDraft.clienteId = null; orcRerender(); };
function orcPersist() {
  if (orcDraft.status === 'Convertido') return state.orcamentos.find(x => x.id === orcDraft.id);
  orcSync(); const o = orcDraft;
  o.itens = o.itens.filter(i => i.prodId || i.nome.trim() || i.preco).map(i => {
    const produto = prodById(i.prodId);
    return { ...i, nome: i.nome.trim() || (produto ? nomeProduto(produto) : 'Item') };
  });
  if (!o.itens.length) { toast(traduzirTexto("Adicione pelo menos um item"), 'warn'); return null; }
  let saved;
  if (!o.id) { const { id, ...rest } = o; saved = orcCreate(rest); }
  else { const idx = state.orcamentos.findIndex(x => x.id === o.id); saved = clone(o); state.orcamentos[idx] = saved; save(); }
  orcDraft = clone(saved); return saved;
}
ACT.orcSalvar = () => { const novo = !orcDraft.id; const o = orcPersist(); if (!o) return; closeModal(); render(); if (novo) orcDocsModal(o, true); else toast(traduzirTexto("Orçamento salvo"), 'ok'); };
ACT.orcDocs = () => { const o = orcPersist(); if (!o) return; orcRerender(); orcDocsModal(o); };
ACT.orcExcluir = async () => { const id = orcDraft.id; if (await confirmDialog(traduzirTexto("Excluir este orçamento?"), { ok: 'Excluir', danger: true })) { state.orcamentos = state.orcamentos.filter(x => x.id !== id); save(); closeAllModals(); render(); } };
const docBtn = (act, id, t, s) => `<button class="pick" data-act="${act}" data-id="${id}"><span class="avatar doc-ico">${icon('doc')}</span><div><b>${t}</b><small>${s}</small></div></button>`;
function orcDocsModal(o, novo = false) {
  const tel = orcTel(o);
  openModal({ title: novo ? `Orçamento nº ${pad(o.num, 4)} criado` : `Orçamento nº ${pad(o.num, 4)}`, size: 'sm', html: `<div class="modal-b">${novo ? `<p class="muted">Total de ${brl(orcTotais(o).total)}, válido até ${fmtKey(orcValidoAte(o))}.</p>` : ''}
    ${docBtn('orcPrintId', o.id, 'Imprimir orçamento (A4)', 'Folha com itens, validade e campo de assinatura')}
    ${docBtn('orcCupomId', o.id, 'Imprimir orçamento (80mm)', 'Para a impressora térmica')}
    ${tel ? docBtn('orcWhatsId', o.id, 'Enviar no WhatsApp', 'Mensagem pronta com itens e total para ' + esc(tel)) : ''}
  </div><div class="modal-f"><button class="btn primary" data-act="closeModal">OK</button></div>` });
}
ACT.pdvOrcamento = () => {
  if (!pdv.itens.length) return toast(traduzirTexto("Adicione itens primeiro"), 'warn');
  const t = cartTotals(); const itens = [];
  pdv.itens.forEach(i => { const ex = itens.find(x => x.prodId && x.prodId === i.prodId && x.preco === i.preco); if (ex) ex.qtd += i.qtd; else itens.push({ prodId: i.prodId, nome: i.nome, qtd: i.qtd, preco: i.preco }); });
  const o = orcCreate({ clienteId: pdv.clienteId, itens, desconto: t.descItens + t.desconto });
  pdv = newCart(); renderCart(); orcDocsModal(o, true);
};
ACT.orcVender = async () => {
  const o = orcPersist(); if (!o) return;
  if (!caixaAberto()) return toast(traduzirTexto("Abra o caixa antes de vender"), 'warn');
  if (pdv.itens.length && pdv.orcId !== o.id && !(await confirmDialog(traduzirTexto("O carrinho da tela de venda tem itens. Substituir pelos itens deste orçamento?"), { ok: 'Substituir' }))) return;
  pdv = newCart(); pdv.clienteId = o.clienteId; pdv.orcId = o.id; pdv.desconto = o.desconto || 0;
  o.itens.forEach(i => {
    const p = i.prodId ? prodById(i.prodId) : null;
    if (p && p.imei) { for (let k = 0; k < i.qtd; k++) pdv.itens.push({ key: uid(), prodId: p.id, nome: i.nome, qtd: 1, preco: i.preco, custo: p.custo, custoInformado: p.custoInformado === true, desc: 0, imei: '', imeiReq: true }); }
    else pdv.itens.push({ key: uid(), prodId: p ? p.id : null, nome: i.nome, qtd: i.qtd, preco: i.preco, custo: p ? p.custo : 0, custoInformado: p?.custoInformado === true, desc: 0, imei: '' });
  });
  const falta = o.itens.filter(i => { const p = i.prodId && prodById(i.prodId); return p && p.estoque < i.qtd; });
  closeAllModals(); view = 'pdv'; render();
  toast(falta.length ? 'Atenção: estoque insuficiente de ' + falta.map(i => i.nome).join(', ') : `Orçamento nº ${pad(o.num, 4)} enviado para a tela de venda`, falta.length ? 'warn' : 'ok');
};
const orcById = id => state.orcamentos.find(x => x.id === id);
function orcPrintHTML(o) {
  const c = orcCli(o); const t = orcTotais(o);
  return `${lojaHeaderA4('ORÇAMENTO Nº ' + pad(o.num, 4), 'Emitido em ' + fmtD(o.data) + ' · válido até ' + fmtKey(orcValidoAte(o)))}
  <div class="box"><div class="k">${traduzirTextoHtml("Cliente")}</div><b>${esc(orcCliNome(o) || '________________________________')}</b><div>${esc([orcTel(o), c && c.cpf && 'CPF ' + c.cpf].filter(Boolean).join(' · '))}</div></div>
  <table><thead><tr><th>${traduzirTextoHtml("Descrição")}</th><th class="r" style="width:50px">${traduzirTextoHtml("Qtd")}</th><th class="r" style="width:110px">${traduzirTextoHtml("Unitário")}</th><th class="r" style="width:110px">Total</th></tr></thead><tbody>
  ${o.itens.map(i => `<tr><td>${esc(i.nome)}</td><td class="r">${i.qtd}</td><td class="r">${brl(i.preco)}</td><td class="r">${brl(i.preco * i.qtd)}</td></tr>`).join('')}
  ${o.desconto ? `<tr><td colspan="3">${traduzirTextoHtml("Desconto")}</td><td class="r">-${brl(o.desconto)}</td></tr>` : ''}</tbody></table>
  <div class="tot">Total: ${brl(t.total)}</div>
  ${o.obs ? `<div class="box" style="margin-top:10px"><div class="k">${traduzirTextoHtml("Condições de pagamento")}</div>${esc(o.obs)}</div>` : ''}
  <p class="small muted" style="margin-top:10px">${esc(state.config.orcTexto)} Atendente: ${esc((userById(o.userId) || {}).nome || '')}.</p>
  <div class="sign"><div>${esc(state.config.loja.nome)}<br><span class="small">${traduzirTextoHtml("Responsável")}</span></div><div>${esc(orcCliNome(o) || 'Cliente')}<br><span class="small">${traduzirTextoHtml("De acordo")}</span></div></div>`;
}
function orcCupomHTML(o) {
  const t = orcTotais(o);
  return `${lojaHeaderCupom()}<div class="c b">ORÇAMENTO Nº ${pad(o.num, 4)}</div><div class="c">${fmtDT(o.data)}</div>${orcCliNome(o) ? `<div>Cliente: ${esc(orcCliNome(o))}</div>` : ''}<div class="hr"></div>
  ${o.itens.map(i => `<div>${esc(i.nome)}</div><div class="row"><span>${i.qtd} x ${brl(i.preco)}</span><span>${brl(i.preco * i.qtd)}</span></div>`).join('')}
  <div class="hr"></div>${o.desconto ? `<div class="row"><span>${traduzirTextoHtml("Desconto")}</span><span>-${brl(o.desconto)}</span></div>` : ''}<div class="row big"><span>TOTAL</span><span>${brl(t.total)}</span></div>
  ${o.obs ? `<div class="hr"></div><div>${esc(o.obs)}</div>` : ''}<div class="hr"></div><div class="c b">Válido até ${fmtKey(orcValidoAte(o))}</div><div class="c sm">${esc(state.config.orcTexto)}</div><div class="c sm">${traduzirTextoHtml("NÃO É DOCUMENTO FISCAL")}</div>`;
}
function orcMsg(o) {
  const n = orcCliNome(o); const t = orcTotais(o);
  return `Olá${n ? ', ' + n.split(' ')[0] : ''}! Segue o orçamento nº ${pad(o.num, 4)} da ${state.config.loja.nome}:\n\n${o.itens.map(i => `• ${i.qtd > 1 ? i.qtd + 'x ' : ''}${i.nome}: ${brl(i.preco * i.qtd)}`).join('\n')}${o.desconto ? `\nDesconto: −${brl(o.desconto)}` : ''}\n\n*Total: ${brl(t.total)}*\nVálido até ${fmtKey(orcValidoAte(o))}.${o.obs ? '\n' + o.obs : ''}\n\nPara garantir, é só responder esta mensagem!`;
}
ACT.orcPrintId = el => printHTML(orcPrintHTML(orcById(+el.dataset.id)), 'a4');
ACT.orcCupomId = el => printHTML(orcCupomHTML(orcById(+el.dataset.id)));
ACT.orcWhatsId = el => { const o = orcById(+el.dataset.id); whats(orcTel(o), orcMsg(o)); };

// ===================== GARANTIAS =====================
const itemGar = (v, i) => i.garantiaDias != null ? i.garantiaDias : (v.garantiaDias || 0);
function itensComGarantia(v) {
  const devolvidos = devolucoesDaVenda(v.id).flatMap(d => d.itens);
  return v.itens.flatMap((item, indice) => {
    const qtd = item.qtd - sum(devolvidos.filter(l => l.indice === indice), l => l.qtd);
    const dias = itemGar(v, item);
    return qtd > 0 && dias > 0 ? [{ item, qtd, dias, indice }] : [];
  });
}
const garBtn = v => v.osId ? `<button class="btn" data-act="osReparoId" data-id="${v.osId}">${traduzirTextoHtml("Nota de reparo")}</button><button class="btn" data-act="osTecnicoPrint" data-id="${v.osId}">${osTexto("Relatório sem valores","Report without prices")}</button>` : v.status === 'ok' && itensComGarantia(v).length ? `<button class="btn" data-act="printGarantia" data-id="${v.id}">${traduzirTextoHtml("Certificado de garantia")}</button>` : '';
const garUI = { tab: 'vigentes', busca: '' };
function garantiasLista() {
  const L = [];
  state.vendas.forEach(v => {
    if (v.status !== 'ok' || v.osId) return;
    for (const { item, indice, dias } of itensComGarantia(v)) {
      const ini = dayKey(v.data);
      L.push({ tipo: 'Produto', numero: v.num, ref: 'Venda ' + pad(v.num, 6), vendaId: v.id, indice,
        act: `data-act="vendaDet" data-id="${v.id}"`, print: `data-act="printGarantia" data-id="${v.id}"`,
        clienteId: v.clienteId, desc: item.nome, imei: item.imei, ini, ate: addDays(ini, dias) });
    }
  });
  state.os.forEach(o => {
    if (o.status !== 'Entregue' || !o.garantiaDias) return;
    const ini = dayKey(o.entregueEm || o.data);
    L.push({ tipo: 'Reparo', numero: o.num, ref: 'OS ' + pad(o.num, 4), osId: o.id, act: `data-act="osAbrir" data-id="${o.id}"`, print: `data-act="osReparoId" data-id="${o.id}"`, clienteId: o.clienteId, desc: aparelhoTxt(o) + ': ' + (o.servicos.map(s => s.desc).join(', ') || o.laudo || 'reparo'), imei: o.aparelho.imei, imei2: o.aparelho.imei2, serial: o.aparelho.serial, ini, ate: addDays(ini, o.garantiaDias) });
  });
  return L.sort((a, b) => b.ini.localeCompare(a.ini));
}
function garTable() {
  const hoje = dayKey(); const t = norm(garUI.busca).trim();
  const referencia = /^(os|venda)\s*(?:n[º°o.]\s*|#\s*)?(\d+)$/.exec(t);
  const numeros = /^[\d\s()+./-]+$/.test(t) ? digits(t) : '';
  const list = garantiasLista().filter(g => {
    if (garUI.tab === 'vigentes' && g.ate < hoje) return false;
    if (garUI.tab === 'vencidas' && g.ate >= hoje) return false;
    if (!t) return true;
    if (referencia) return Boolean(referencia[1] === 'os' ? g.osId : g.vendaId) && Number(g.numero) === Number(referencia[2]);
    const c = cliById(g.clienteId) || {};
    if (numeros.length >= 3 && [g.imei, g.imei2, c.telefone].some(valor => digits(valor).includes(numeros))) return true;
    return norm(`${g.ref} ${g.desc} ${g.imei || ''} ${g.imei2 || ''} ${g.serial || ''} ${c.nome || ''} ${digits(c.telefone)}`).includes(t);
  });
  if (!list.length) return `<div class="empty">${garUI.busca ? 'Nada encontrado para essa busca.' : 'Nenhuma garantia aqui.'}</div>`;
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("Tipo")}</th><th>${traduzirTextoHtml("Referência")}</th><th>${traduzirTextoHtml("Cliente")}</th><th>Item</th><th>${traduzirTextoHtml("IMEI / série")}</th><th>${traduzirTextoHtml("Início")}</th><th>${traduzirTextoHtml("Válida até")}</th><th>${traduzirTextoHtml("Situação")}</th><th></th></tr></thead><tbody>
  ${list.map(g => { const c = cliById(g.clienteId); const dias = Math.round((keyDate(g.ate) - keyDate(hoje)) / 864e5); return `<tr class="click" ${g.act}><td>${badge(g.tipo, g.tipo === 'Reparo' ? 'purple' : 'blue')}</td><td class="b">${g.ref}</td><td>${esc(c ? c.nome : 'Consumidor final')}<small>${esc(c ? c.telefone || '' : '')}</small></td><td>${esc(g.desc)}</td><td class="num">${esc([g.imei, g.imei2, g.serial].filter(Boolean).join(' · ') || '—')}</td><td>${fmtKey(g.ini)}</td><td>${fmtKey(g.ate)}</td><td>${dias >= 0 ? badge(dias === 0 ? 'Vence hoje' : `Em garantia · ${dias} dia${dias > 1 ? 's' : ''}`, dias <= 7 ? 'orange' : 'green') : badge('Vencida', 'gray')}</td><td><button class="btn sm" ${g.print}>${traduzirTextoHtml("Imprimir")}</button>${dias >= 0 ? `<button class="btn sm" data-act="garAtender" data-os="${g.osId ?? ''}" data-venda="${g.vendaId ?? ''}" data-indice="${g.indice ?? ''}">${traduzirTextoHtml("Acionar garantia")}</button>` : ''}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
VIEWS.garantias = {
  title: 'Garantias', render() {
    const hoje = dayKey(); const L = garantiasLista(); const vig = L.filter(g => g.ate >= hoje);
    const tabs = [['vigentes', 'Em garantia', vig.length], ['vencidas', 'Vencidas', L.length - vig.length], ['todas', 'Todas', L.length]];
    return `<div class="toolbar"><input class="search" style="width:420px" data-in="garBusca" placeholder="${traduzirTextoHtml("Consultar por IMEI, nome, telefone, nº da venda ou OS")}" value="${esc(garUI.busca)}" autocomplete="off" autofocus>
      <div class="tabs">${tabs.map(([k, l, n]) => `<button class="tab ${garUI.tab === k ? 'on' : ''}" data-act="garTab" data-t="${k}">${traduzirTextoHtml(l)} <em>${n}</em></button>`).join('')}</div></div>
    <p class="hint" style="margin:-6px 0 14px">${traduzirTextoHtml("Cliente voltou com defeito? Digite o IMEI ou o nome para ver na hora se ainda está na garantia.")}</p>
    <div class="card" id="gar-table">${garTable()}</div>`;
  },
  mount() { const s = $('[data-in=garBusca]'); if (s) s.focus(); }
};
IN.garBusca = el => { garUI.busca = el.value; $('#gar-table').innerHTML = garTable(); };
ACT.garTab = el => { garUI.tab = el.dataset.t; render(); };
ACT.garAtender = el => {
  const osId = +el.dataset.os, vendaId = +el.dataset.venda, indice = +el.dataset.indice;
  const g = garantiasLista().find(g => osId ? g.osId === osId : g.vendaId === vendaId && g.indice === indice);
  if (!g || g.ate < dayKey()) return toast(traduzirTexto("A garantia não está disponível. Atualize a lista."), 'warn');
  const anteriores = state.os.filter(o => {
    const origem = o.garantiaOrigem;
    return origem && (osId ? origem.osId === osId : origem.vendaId === vendaId && origem.indice === indice);
  });
  const andamento = anteriores.find(o => !['Entregue', 'Cancelada'].includes(o.status));
  if (andamento) return ACT.osAbrir({ dataset: { id: andamento.id } });
  osNovo(g.clienteId || null);
  if (osId) {
    const o = osById(osId), { tipo, marca, modelo, cor, imei, imei2, serial } = o.aparelho;
    Object.assign(osDraft.aparelho, { tipo, marca, modelo, cor, imei, imei2, serial });
    osDraft.garantiaOrigem = { osId, numero: o.num };
  } else {
    const v = state.vendas.find(v => v.id === vendaId), item = v.itens[indice], p = prodById(item.prodId);
    const codigo = item.imei || '';
    Object.assign(osDraft.aparelho, { tipo: 'Outro', modelo: item.nome, marca: p?.marca || '',
      imei: dgImeiValido(codigo) ? codigo : '', serial: dgImeiValido(codigo) ? '' : codigo });
    osDraft.garantiaOrigem = { vendaId, indice, numero: v.num };
  }
  osRerender();
};
function garantiaVendaHTML(v) {
  const c = v.clienteId ? cliById(v.clienteId) : null;
  const itens = itensComGarantia(v);
  return `${lojaHeaderA4('CERTIFICADO DE GARANTIA', 'Venda nº ' + pad(v.num, 6) + ' · ' + fmtD(v.data))}
  <div class="g2"><div class="box"><div class="k">${traduzirTextoHtml("Cliente")}</div><b>${esc(c ? c.nome : '________________________________')}</b><div>${esc(c ? [c.telefone, c.cpf && 'CPF ' + c.cpf].filter(Boolean).join(' · ') : '')}</div></div>
  <div class="box"><div class="k">${traduzirTextoHtml("Compra")}</div><b>Venda nº ${pad(v.num, 6)}</b><div>Data: ${fmtDT(v.data)} · Atendente: ${esc((userById(v.userId) || {}).nome || '-')}</div></div></div>
  <table><thead><tr><th>${traduzirTextoHtml("Produto")}</th><th>${traduzirTextoHtml("IMEI / nº de série")}</th><th class="r">${traduzirTextoHtml("Garantia")}</th><th class="r">${traduzirTextoHtml("Válida até")}</th></tr></thead><tbody>
  ${itens.map(({ item, qtd, dias }) => `<tr><td>${qtd > 1 ? qtd + 'x ' : ''}${esc(item.nome)}</td><td>${esc(item.imei || '—')}</td><td class="r">${dias} dias</td><td class="r"><b>${fmtKey(addDays(dayKey(v.data), dias))}</b></td></tr>`).join('')}
  </tbody></table>
  <h2>${traduzirTextoHtml("Condições da garantia")}</h2><p class="small">${esc(state.config.garantiaTermos)}</p>
  <p class="small">Para acionar a garantia, procure a ${esc(state.config.loja.nome)} com este certificado e o produto${state.config.loja.telefone ? ', ou chame no WhatsApp ' + esc(state.config.loja.telefone) : ''}.</p>
  <div class="sign"><div>${esc(c ? c.nome : 'Cliente')}<br><span class="small">${traduzirTextoHtml("Cliente")}</span></div><div>${esc(state.config.loja.nome)}<br><span class="small">${traduzirTextoHtml("Loja")}</span></div></div>`;
}
ACT.printGarantia = el => printHTML(garantiaVendaHTML(state.vendas.find(v => v.id === +el.dataset.id)), 'a4');

// ---------- documentos da OS: orçamento e nota de reparo ----------
function osBoxesA4(o) {
  const c = cliById(o.clienteId) || {};
  return `<div class="g2"><div class="box"><div class="k">${traduzirTextoHtml("Cliente")}</div><b>${esc(c.nome)}</b><div>${esc([c.telefone, c.cpf && 'CPF ' + c.cpf].filter(Boolean).join(' · '))}</div></div>
  <div class="box"><div class="k">${traduzirTextoHtml("Aparelho")}</div><b>${esc(o.aparelho.tipo)} ${esc(aparelhoTxt(o))}</b><div>${esc([o.aparelho.cor && 'Cor ' + o.aparelho.cor, o.aparelho.imei && 'IMEI/série ' + o.aparelho.imei].filter(Boolean).join(' · '))}</div></div></div>`;
}
function osItensA4(o) {
  const t = osTotais(o);
  if (!o.servicos.length && !o.pecas.length) return '';
  return `<table><thead><tr><th>${traduzirTextoHtml("Descrição")}</th><th class="r" style="width:50px">${traduzirTextoHtml("Qtd")}</th><th class="r" style="width:110px">${traduzirTextoHtml("Valor")}</th></tr></thead><tbody>${o.servicos.map(s => `<tr><td>${esc(s.desc)}</td><td class="r">1</td><td class="r">${brl(s.valor)}</td></tr>`).join('')}${o.pecas.map(p => `<tr><td>${esc(p.desc)}</td><td class="r">${p.qtd}</td><td class="r">${brl(p.valor * p.qtd)}</td></tr>`).join('')}${o.desconto ? `<tr><td colspan="2">${traduzirTextoHtml("Desconto")}</td><td class="r">-${brl(o.desconto)}</td></tr>` : ''}</tbody></table><div class="tot">Total: ${brl(t.total)}</div>`;
}
function osOrcHTML(o) {
  const val = addDays(dayKey(), state.config.validadeOrc);
  return `${lojaHeaderA4('ORÇAMENTO DE REPARO', 'OS nº ' + pad(o.num, 4) + ' · ' + fmtD(nowISO()) + ' · válido até ' + fmtKey(val))}${osBoxesA4(o)}
  <div class="g2"><div class="box"><div class="k">${traduzirTextoHtml("Defeito relatado")}</div>${esc(o.defeito)}</div><div class="box"><div class="k">${traduzirTextoHtml("Diagnóstico técnico")}</div>${esc(o.laudo || 'Conforme itens abaixo.')}</div></div>
  ${osItensA4(o)}
  <div class="small" style="margin-top:6px">${o.previsao ? `Previsão de entrega: <b>${fmtKey(o.previsao)}</b> · ` : ''}Garantia do serviço: <b>${o.garantiaDias ? o.garantiaDias + ' dias' : 'sem garantia'}</b> ${traduzirTextoHtml("· Orçamento válido até")} <b>${fmtKey(val)}</b></div>
  <p class="small muted" style="margin-top:8px">${esc(state.config.orcTexto)}</p>
  <div class="box" style="margin-top:14px"><b>${traduzirTextoHtml("Autorização do cliente")}</b><div class="small">( &nbsp; ) Autorizo a execução do serviço descrito acima pelo valor de ${brl(osTotais(o).total)}. &nbsp;&nbsp; ( &nbsp; ) Não autorizo. Retirarei o aparelho no estado em que se encontra.</div></div>
  <div class="sign"><div>${esc((cliById(o.clienteId) || {}).nome || 'Cliente')}<br><span class="small">${traduzirTextoHtml("Cliente")}</span></div><div>${esc(state.config.loja.nome)}<br><span class="small">${traduzirTextoHtml("Loja")}</span></div></div>`;
}
// O relatório técnico usa apenas campos de assistência, sem dados de pagamento.
function osRelatorioTecnico(o, termica) {
  const t=osTexto, titulo=t('RELATÓRIO DE REPARO','REPAIR REPORT');
  const ref='OS #'+pad(o.num,4)+' · '+fmtDT(o.data);
  const livre = v => esc(String(v || '').replace(/(?:R\s*\$|US\$|\$|€|BRL\s*)\s*[\d.,]+|\b\d[\d.,]*\s*(?:reais|BRL)\b|\b(?:custo|preço|valor|total|desconto|pagamento|orçamento)\s*[:=]?\s*\d[\d.,]*/gi,'').trim() || '—');
  const bloco=(nome,conteudo)=>`<div class="${termica?'':'box'}" style="margin:9px 0;break-inside:avoid"><div class="${termica?'b':'k'}">${nome}</div><div style="white-space:pre-wrap">${conteudo}</div></div>`;
  const garantia=o.garantiaDias ? o.garantiaDias+t(' dias',' days')+(o.entregueEm?' · '+t('até ','until ')+fmtKey(addDays(dayKey(o.entregueEm),o.garantiaDias)):'') : t('Sem garantia','No warranty');
  const cliente=cliById(o.clienteId) || {};
  const servicos=(o.servicos||[]).filter(s=>s.desc).map(s=>livre(s.desc));
  const pecas=(o.pecas||[]).map(p=>esc(p.qtd || 1)+' × '+livre(p.desc));
  return `<div style="overflow-wrap:anywhere">
    ${termica ? lojaHeaderCupom()+'<div class="c b">'+titulo+'</div><div class="c">'+ref+'</div>' : lojaHeaderA4(titulo,ref)}
    <div class="g2">${bloco(t('Cliente','Customer'),esc(cliente.nome || '—'))}
    ${bloco(t('Aparelho','Device'),esc([aparelhoTxt(o),o.aparelho.cor,o.aparelho.imei || o.aparelho.serial].filter(Boolean).join(' · ')))}</div>
    <div class="g2">${bloco('Status',esc(traduzirTexto(o.status))+(o.entregueEm?' · '+fmtDT(o.entregueEm):''))}
    ${bloco(t('Técnico','Technician'),livre(o.tecnico))}</div>
    ${bloco(t('Defeito relatado','Reported problem'),livre(o.defeito))}
    ${o.laudo?bloco(t('Laudo técnico','Technical findings'),livre(o.laudo)):''}
    ${servicos.length?bloco(t('Serviços','Services'),servicos.join('<br>')):''}
    ${pecas.length?bloco(t('Peças','Parts'),pecas.join('<br>')):''}
    ${bloco(t('Garantia do serviço','Service warranty'),garantia)}
    <div style="margin-top:38px;border-top:1px solid;text-align:center;padding-top:6px">${t('Assinatura do cliente','Customer signature')}</div>
    </div>`;
}
ACT.osTecnicoPrint = el => {
  const o=osById(+el.dataset.id);
  if (!o) return;
  const termica=el.dataset.formato==='cupom';
  printHTML(osRelatorioTecnico(o,termica),termica?'cupom':'a4');
};
ACT.osTecnicoCupom = el => ACT.osTecnicoPrint({dataset:{id:el.dataset.id,formato:'cupom'}});


function osReparoHTML(o) {
  const v = o.vendaId ? state.vendas.find(x => x.id === o.vendaId) : null;
  const ent = o.entregueEm || nowISO(); const ate = addDays(dayKey(ent), o.garantiaDias || 0);
  return `${lojaHeaderA4(traduzirTexto("NOTA DE REPARO"), 'OS nº ' + pad(o.num, 4) + ' · ' + (o.entregueEm ? 'entregue em ' + fmtD(ent) : 'emitida em ' + fmtD(ent)))}${osBoxesA4(o)}
  <div class="g2"><div class="box"><div class="k">${traduzirTextoHtml("Defeito relatado")}</div>${esc(o.defeito)}</div><div class="box"><div class="k">${traduzirTextoHtml("Serviço executado")}</div>${esc(o.laudo || o.servicos.map(s => s.desc).join(', ') || '-')}</div></div>
  ${osItensA4(o)}
  <div class="g2" style="margin-top:8px"><div class="box"><div class="k">${traduzirTextoHtml("Datas")}</div>Entrada: ${fmtDT(o.data)}<br>Entrega: ${o.entregueEm ? fmtDT(o.entregueEm) : '____/____/______'}${o.tecnico ? '<br>Técnico: ' + esc(o.tecnico) : ''}</div>
  <div class="box"><div class="k">${traduzirTextoHtml("Pagamento")}</div>${v ? v.pagamentos.map(p => `${FORMAS[p.forma]}${p.parcelas > 1 ? ' ' + p.parcelas + 'x' : ''}: ${brl(p.valor)}`).join('<br>') + `<br><span class="small">Venda nº ${pad(v.num, 6)}</span>` : 'A pagar na retirada'}</div></div>
  <div class="box" style="margin-top:4px;border:2px solid #111"><div class="k">${traduzirTextoHtml("Garantia do serviço")}</div>${o.garantiaDias ? `<b>${o.garantiaDias} dias</b>, de ${fmtD(ent)} até <b>${fmtKey(ate)}</b>.` : ("<b>" + traduzirTextoHtml("Serviço sem garantia.") + "</b>")}<div class="small" style="margin-top:4px">${esc(state.config.reparoTermos)}</div></div>
  <div class="sign"><div>${esc((cliById(o.clienteId) || {}).nome || 'Cliente')}<br><span class="small">${traduzirTextoHtml("Recebi o aparelho funcionando")}</span></div><div>${esc(state.config.loja.nome)}<br><span class="small">${traduzirTextoHtml("Loja")}</span></div></div>`;
}
function osReparoCupomHTML(o) {
  const c = cliById(o.clienteId) || {}; const t = osTotais(o); const ent = o.entregueEm || nowISO(); const ate = addDays(dayKey(ent), o.garantiaDias || 0);
  return `${lojaHeaderCupom()}<div class="c b">${traduzirTextoHtml("NOTA DE REPARO")}</div><div class="c">OS Nº ${pad(o.num, 4)} · ${fmtDT(ent)}</div><div class="hr"></div>
  <div>Cliente: ${esc(c.nome)}</div><div>Aparelho: ${esc(aparelhoTxt(o))}</div>${o.aparelho.imei ? `<div>IMEI: ${esc(o.aparelho.imei)}</div>` : ''}<div class="hr"></div>
  <div class="b">${traduzirTextoHtml("Serviço executado:")}</div><div>${esc(o.laudo || o.servicos.map(s => s.desc).join(', ') || '-')}</div><div class="hr"></div>
  ${o.servicos.map(s => `<div class="row"><span>${esc(s.desc)}</span><span>${brl(s.valor)}</span></div>`).join('')}${o.pecas.map(p => `<div class="row"><span>${esc(p.desc)}</span><span>${brl(p.valor * p.qtd)}</span></div>`).join('')}
  ${o.desconto ? `<div class="row"><span>${traduzirTextoHtml("Desconto")}</span><span>-${brl(o.desconto)}</span></div>` : ''}<div class="row big"><span>TOTAL</span><span>${brl(t.total)}</span></div><div class="hr"></div>
  <div class="c b">${o.garantiaDias ? `GARANTIA ${o.garantiaDias} DIAS<br>até ${fmtKey(ate)}` : 'SEM GARANTIA'}</div><div class="sm">${esc(state.config.reparoTermos)}</div>
  <br><div class="c">_____________________________</div><div class="c">${traduzirTextoHtml("Assinatura do cliente")}</div><div class="c sm">${traduzirTextoHtml("NÃO É DOCUMENTO FISCAL")}</div>`;
}
const osById = id => state.os.find(o => o.id === id);
ACT.osDocs = async () => { const o = await osPersist(); if (!o) return; osRerender(); osDocsModal(o); };
function osDocsModal(o) {
  const tem = o.servicos.length || o.pecas.length; const pronta = o.status === 'Pronta' || o.status === 'Entregue';
  openModal({ title: `Documentos da OS nº ${pad(o.num, 4)}`, size: 'sm', html: `<div class="modal-b">
    ${docBtn('osPrintId', o.id, 'Ordem de serviço (entrada)', 'A4, 2 vias, com checklist, termos e assinatura')}
    ${docBtn('osCupomId', o.id, 'Comprovante de entrada (80mm)', 'Para o cliente guardar até a retirada')}
    ${tem ? docBtn('osOrcId', o.id, 'Orçamento de reparo', 'Valores, validade e campo para o cliente autorizar') : ("<p class=\"hint\">" + traduzirTextoHtml("Preencha os serviços ou peças para gerar o orçamento.") + "</p>")}
    ${docBtn('osTecnicoPrint',o.id,osTexto('Relatório de reparo sem valores (A4)','Repair report without prices (A4)'),osTexto('Laudo, serviços, peças e garantia','Findings, services, parts and warranty'))}
    ${docBtn('osTecnicoCupom',o.id,osTexto('Relatório sem valores (80 mm)','Report without prices (80 mm)'),osTexto('Impressora térmica','Thermal printer'))}
    ${docBtn('osReparoId', o.id, 'Nota de reparo com garantia (A4)', pronta ? 'Serviço executado, pagamento e prazo da garantia' : 'Use quando o aparelho estiver pronto')}
    ${docBtn('osReparoCupomId', o.id, 'Nota de reparo (80mm)', 'Versão para a impressora térmica')}
    ${o.diagId ? docBtn('dgLaudoId', o.diagId, 'Laudo de diagnóstico (A4)', 'Bateria, armazenamento, testes e otimizações feitas pelo cabo USB') : ''}
  </div><div class="modal-f"><button class="btn primary" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
}
ACT.osOrcId = el => printHTML(osOrcHTML(osById(+el.dataset.id)), 'a4');
ACT.osReparoId = el => printHTML(osReparoHTML(osById(+el.dataset.id)), 'a4');
ACT.osReparoCupomId = el => printHTML(osReparoCupomHTML(osById(+el.dataset.id)));

// ===================== DIAGNÓSTICO USB (Android) =====================
const dg = { status: null, serial: null, info: null, coletando: false, sondando: false, erro: '', t: null, testes: {}, manuais: {}, botoes: null, otim: [], job: null, diagId: null, ocupado: '', amostras: [], nota: '', imei: '' };
let dgTimer = null;
const fmtBytes = b => b == null ? '—' : b >= 1e9 ? (b / 1e9).toFixed(b >= 1e11 ? 0 : 1).replace('.', ',') + ' GB' : (b / 1e6).toFixed(0) + ' MB';
const fmtUptime = s => { if (s == null) return '—'; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600); return d ? `${d} dia${d > 1 ? 's' : ''} e ${h} h` : `${h} h ${Math.floor(s % 3600 / 60)} min`; };
const DG_TESTES = [['tela', 'Tela (cores / manchas)'], ['touch', 'Touch'], ['multitoque', 'Multitoque'], ['alto', 'Alto-falante'], ['mic', 'Microfone'], ['camtras', 'Câmera traseira'], ['camfront', 'Câmera frontal'], ['vibra', 'Vibração'], ['sensores', 'Sensores de movimento'], ['lanterna', 'Lanterna'], ['proximidade', 'Proximidade'], ['auricular', 'Auricular'], ['wifi', 'Wi-Fi (navegação)'], ['bluetooth', 'Bluetooth (pareamento)'], ['chip', 'Chip e rede móvel'], ['carga', 'Carregamento']];
const DG_TECLAS = [['KEY_VOLUMEUP', 'Volume +'], ['KEY_VOLUMEDOWN', 'Volume −'], ['KEY_POWER', 'Liga/desliga']];
function dgApi(p, body) { return api(p, body ? { method: 'POST', body: JSON.stringify(body) } : {}).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || 'Erro ' + r.status); return j; }); }
const dgResultados = () => ({ ...dg.testes, ...dg.manuais });
function dgAcao(acao, params = {}, serial = dg.serial) {
  return dgApi('/api/diag/acao', { serial, acao, params: { ...params, transporte: dg.info?.coleta?.transporte } });
}
function dgConectado() {
  const t = dg.info?.coleta?.transporte;
  return (dg.status?.aparelhos || []).some(d => d.serial === dg.serial && d.estado === 'device' && d.usb && (!t || d.transporte === t));
}
function dgHistorico(A) {
  return (state.diagnosticos || []).filter(d => d.id !== dg.diagId && A.serial && d.aparelho?.serial === A.serial)
    .sort((a, b) => String(b.atualizado || b.data).localeCompare(String(a.atualizado || a.data))).slice(0, 5);
}
function dgAnalise(I) {
  const A = I.aparelho, B = I.bateria, S = I.armazenamento, M = I.memoria, Y = I.sistema, C = I.conexao, H = I.hardware;
  const G = []; const g = (titulo, linhas) => G.push({ titulo, linhas: linhas.filter(Boolean) });
  const L = (k, v, n = '') => ({ k, v: v == null || v === '' ? '—' : String(v), n });
  const sim = v => v == null ? null : v ? 'Sim' : 'Não';
  // bateria
  const sp = B.saudePct;
  const carga = [['USB', B.usb], ['Adaptador', B.ac], ['Sem fio', B.sem_fio]].filter(([, v]) => v === true).map(([n]) => n).join(' · ');
  g('Bateria', [
    L('Carga atual', B.nivel != null ? B.nivel + '%' : null),
    L('Capacidade relativa', sp != null ? `${sp}% · ${B.fonteSaude || 'Estimativa'}` : null, sp == null ? '' : sp < 70 ? 'bad' : sp < 80 ? 'warn' : ''),
    L('Estado informado pelo sistema', B.saude, B.saude === 'Boa' ? 'ok' : B.saude && B.saude !== 'Desconhecida' ? 'warn' : ''),
    L('Ciclos de carga', B.ciclos),
    B.capEstimada ? L(B.capMedida ? 'Capacidade cheia informada' : 'Capacidade cheia estimada', `${B.capEstimada} mAh${B.capProjeto ? ` (projeto ${B.capProjeto} mAh)` : ''}`) : null,
    L('Temperatura', B.temperatura != null ? B.temperatura.toFixed(1).replace('.', ',') + ' °C' : null, B.temperatura > 42 ? 'bad' : B.temperatura > 38 ? 'warn' : B.temperatura != null ? 'ok' : ''),
    L('Tensão', B.voltagem != null ? B.voltagem.toFixed(2).replace('.', ',') + ' V' : null),
    L('Fonte detectada', carga || ([B.usb, B.ac, B.sem_fio].every(v => v === false) ? 'Nenhuma informada como ativa' : null)),
    L('Estado da carga', B.status),
    L('Corrente líquida da bateria', B.correnteMa != null ? `${B.correnteMa > 0 ? '+' : ''}${B.correnteMa} mA` : null),
  ]);
  // armazenamento
  const livrePct = S.total ? S.livre / S.total * 100 : null; const D = S.detalhe || {};
  g('Armazenamento', [
    L('Espaço total', fmtBytes(S.total)),
    L('Livre em /data', livrePct != null && S.livre != null ? `${fmtBytes(S.livre)} (${livrePct.toFixed(0)}%)` : null, livrePct == null ? '' : livrePct < 5 ? 'bad' : livrePct < 15 ? 'warn' : 'ok'),
    D.apps != null ? L('Aplicativos e dados', fmtBytes((D.apps || 0) + (D.dadosApps || 0))) : null,
    D.cacheApps != null ? L('Cache (pode limpar)', fmtBytes(D.cacheApps), D.cacheApps > 2e9 ? 'warn' : '') : null,
    D.fotos != null ? L('Fotos e vídeos', fmtBytes((D.fotos || 0) + (D.videos || 0))) : null,
  ]);
  // desempenho
  const ramPct = M.total && M.disponivel != null ? M.disponivel / M.total * 100 : null;
  const thermal = ['Normal', 'Leve', 'Moderado', 'Severo', 'Crítico', 'Emergência', 'Desligamento'];
  g('Memória e desempenho', [
    L('Memória RAM', M.total ? fmtBytes(M.total) : null),
    L('RAM disponível na coleta', M.disponivel != null ? fmtBytes(M.disponivel) + (ramPct != null ? ` (${ramPct.toFixed(0)}%)` : '') : null),
    L('Processador', [A.cpu, A.nucleos ? A.nucleos + ' núcleos' : ''].filter(Boolean).join(' · ')),
    L('Arquitetura', A.abi),
    L('Estado térmico do Android', thermal[Y.thermal], Y.thermal >= 4 ? 'bad' : Y.thermal >= 2 ? 'warn' : ''),
    L('Tempo ligado sem reiniciar', fmtUptime(Y.uptimeSeg)),
    L('Apps de terceiros', Y.apps3),
    L('Velocidade das animações', Y.animacao != null ? (Y.animacao === 1 ? 'Normal (1x)' : Y.animacao === 0 ? 'Desligadas' : `${String(Y.animacao).replace('.', ',')}x`) : null),
  ]);
  // sistema
  const patchIdade = /^\d{4}-\d{2}-\d{2}$/.test(A.patch || '') ? ((I.coleta?.em || Date.now()) - Date.parse(A.patch)) / 864e5 : NaN;
  g('Sistema e segurança', [
    L('Android', A.android ? `${A.android}${A.sdk ? ` (API ${A.sdk})` : ''}` : null),
    L('Atualização de segurança', Number.isFinite(patchIdade) ? fmtKey(A.patch) : null, patchIdade > 730 ? 'bad' : patchIdade > 365 ? 'warn' : ''),
    L('Indício de root', A.root ? 'Executável su localizado' : 'Nenhum executável su visível', A.root ? 'warn' : ''),
    L('Verificação de inicialização', { green: 'Verde (verificada)', orange: 'Laranja (desbloqueada)', yellow: 'Amarela (chave personalizada)', red: 'Vermelha (falha)' }[A.bootloader] || A.bootloader, A.bootloader === 'red' ? 'bad' : ['orange', 'yellow'].includes(A.bootloader) ? 'warn' : ''),
    L('Criptografia informada', A.criptografia === 'encrypted' ? 'Ativa' : A.criptografia === 'unencrypted' ? 'Inativa' : null),
    L('Compilação', A.build),
  ]);
  // conexão
  const chipTxt = { READY: 'Chip OK', ABSENT: 'Sem chip', PIN_REQUIRED: 'Pede PIN do chip', PUK_REQUIRED: 'Chip bloqueado (PUK)', NETWORK_LOCKED: 'Bloqueado para operadora', NOT_READY: 'Chip não pronto', CARD_IO_ERROR: 'Erro de leitura do chip' };
  const chips = String(C.chip || '').split(',').filter(Boolean);
  g('Conectividade', [
    L('Wi-Fi', C.wifi == null ? null : C.wifi ? 'Ativado no Android' : 'Desativado no Android'),
    L('Bluetooth', C.bluetooth == null ? null : C.bluetooth ? 'Ativado no Android' : 'Desativado no Android'),
    L('Chip', chips.length ? chips.map(c => chipTxt[c] || c).join(' / ') : null, chips.some(c => /PUK|ERROR/.test(c)) ? 'warn' : ''),
    C.operadora ? L('Operadora', C.operadora.split(',').filter(Boolean).join(' / ')) : null,
  ]);
  g('Hardware', [
    L('Tela', A.tela ? `${A.tela}${A.densidade ? ` · ${A.densidade} dpi` : ''}` : null),
    A.telaAtiva ? L('Resolução ajustada no Android', A.telaAtiva) : null,
    L('Câmeras', H.cameras),
    L('Leitor de digital anunciado', sim(H.digital)), L('Reconhecimento facial anunciado', sim(H.faceid)), L('NFC anunciado', sim(H.nfc)), L('Flash anunciado', sim(H.lanterna)),
    L('Sensores', [H.acelerometro && 'acelerômetro', H.giroscopio && 'giroscópio', H.proximidade && 'proximidade', H.luz && 'luz', H.bussola && 'bússola'].filter(Boolean).join(', ')),
  ]);
  return G;
}
function dgChecklist() {
  const C = {}; const T = dgResultados(); const I = dg.info;
  const res = id => T[id] ? T[id].ok : undefined;
  const put = (k, v) => { if (v === true) C[k] = 'OK'; else if (v === false) C[k] = 'Defeito'; };
  if (I) C['Liga'] = 'OK';
  put('Tela / display', res('tela'));
  put('Touch', res('touch') === false || res('multitoque') === false ? false : res('touch'));
  put('Câmera traseira', res('camtras')); put('Câmera frontal', res('camfront'));
  put('Alto-falante', res('alto')); put('Microfone', res('mic')); put('Vibração', res('vibra'));
  if (dg.botoes && DG_TECLAS.every(([k]) => dg.botoes.teclas.includes(k))) C['Botões'] = 'OK';
  put('Wi-Fi', res('wifi')); put('Bluetooth', res('bluetooth'));
  put('Carregamento', res('carga')); put('Sinal / chip', res('chip'));
  return C;
}
const dgAlertas = G => G.flatMap(g => g.linhas.filter(l => l.n === 'bad' || l.n === 'warn').map(l => ({ ...l, grupo: g.titulo })));
function dgNomeAparelho(A) { return A.nome || [A.marca, A.modelo].filter(Boolean).join(' ') || 'Aparelho Android'; }
function dgHTML() {
  return `<div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Roteiro para iPhone")}</h3><span class="sp"></span>
    <button class="btn sm" data-act="dgIphoneOS">${traduzirTextoHtml("Abrir roteiro na OS")}</button></div>
    <p class="muted small">${traduzirTextoHtml("Leia o modelo na OS pelo USB e teste carga, tela, áudio, câmeras e biometria. Use Entrada e Saída para guardar os resultados.")}</p></div>` + dgAndroidHTML();
}
function dgAndroidHTML() {
  if (!srv.on || !srv.local) return `<div class="card"><h3>${traduzirTextoHtml("Disponível só no computador da loja")}</h3><p class="muted">${traduzirTextoHtml("O diagnóstico usa o cabo USB ligado no computador. Abra o PDV pelo atalho")} <b>${traduzirTextoHtml("Abrir Zoom PDV")}</b> ${traduzirTextoHtml("no computador.")}</p></div>`;
  const S = dg.status;
  if (!S) return ("<div class=\"card\"><p class=\"muted\">" + traduzirTextoHtml("Procurando aparelhos…") + "</p></div>");
  if (!S.adb) {
    const I = S.instalacao || {};
    return `<div class="card"><h3>${traduzirTextoHtml("Falta instalar a ferramenta do Android")}</h3><p class="muted">${traduzirTextoHtml("Para conversar com o celular pelo cabo, o computador precisa da ferramenta oficial e gratuita do Google (Android Platform-Tools / ADB). É só instalar uma vez.")}</p>
      ${I.status === 'instalando' ? ("<div class=\"cel-wait\"><span class=\"spin\"></span>" + traduzirTextoHtml("Instalando… pode levar alguns minutos.") + "</div>") : `<button class="btn primary" data-act="dgInstalar">${traduzirTextoHtml("Instalar agora")}</button>`}
      ${I.status === 'erro' ? `<div class="alert warn mt" style="display:block">${traduzirTextoHtml("Não foi possível instalar automaticamente. Abra o Prompt de Comando e rode:")}<pre class="cel-cmd">winget install --id Google.PlatformTools</pre><small>${esc(String(I.saida || '').slice(-300))}</small></div>` : ''}</div>`;
  }
  const aps = S.aparelhos || [];
  const ESTADO = { device: ['Pronto', 'green'], unauthorized: ['Aguardando permissão', 'orange'], offline: ['Reconectando', 'gray'], 'no permissions': ['Sem driver', 'red'], recovery: ['Modo recovery', 'purple'], sideload: ['Modo sideload', 'purple'] };
  const lista = aps.length ? aps.map(d => { const e = ESTADO[d.estado] || [d.estado, 'gray']; return `<div class="list-item"><span class="avatar">${icon('phone').replace('class="i"', 'class="i" style="width:16px;height:16px"')}</span><div class="grow"><b>${esc(d.modelo || 'Aparelho Android')}</b> ${badge(e[0], e[1])}<small>${esc(d.serial)}${d.usb ? ' · cabo USB' : ' · USB ainda não confirmado'}</small>
      ${d.estado === 'unauthorized' ? ("<small class=\"dg-aviso\">" + traduzirTextoHtml("Desbloqueie o celular e toque em") + " <b>" + traduzirTextoHtml("Permitir") + "</b> " + traduzirTextoHtml("quando o Android pedir a autorização de depuração USB.") + "</small>") : ''}</div>
      ${d.estado === 'device' && d.usb ? `<button class="btn ${dg.serial === d.serial ? '' : 'primary'} sm" data-act="dgColetar" data-s="${esc(d.serial)}" ${dg.coletando || dg.ocupado ? 'disabled' : ''}>${dg.serial === d.serial && dg.info ? 'Atualizar leitura' : 'Diagnosticar'}</button>` : ''}</div>`; }).join('')
    : `<div class="dg-passos"><p><b>${traduzirTextoHtml("Nenhum celular conectado.")}</b> ${traduzirTextoHtml("Para conectar um Android:")}</p><ol>
        <li>${traduzirTextoHtml("No celular, abra")} <b>${traduzirTextoHtml("Configurações → Sobre o telefone")}</b> ${traduzirTextoHtml("(no Samsung:")} <b>${traduzirTextoHtml("Sobre o telefone → Informações do software")}</b>).</li>
        <li>${traduzirTextoHtml("Toque")} <b>${traduzirTextoHtml("7 vezes")}</b> ${traduzirTextoHtml("em")} <b>${traduzirTextoHtml("Número da versão")}</b> ${traduzirTextoHtml("(ou")} <b>${traduzirTextoHtml("Número de compilação")}</b>${traduzirTextoHtml(") até aparecer “Você é um desenvolvedor”.")}</li>
        <li>${traduzirTextoHtml("Volte e entre em")} <b>${traduzirTextoHtml("Opções do desenvolvedor")}</b> ${traduzirTextoHtml("→ ligue")} <b>${traduzirTextoHtml("Depuração USB")}</b>.</li>
        <li>${traduzirTextoHtml("Ligue o cabo USB no computador. Se o celular perguntar o modo USB, escolha")} <b>${traduzirTextoHtml("Transferência de arquivos")}</b>.</li>
        <li>${traduzirTextoHtml("Quando aparecer “Permitir depuração USB?”, toque em")} <b>${traduzirTextoHtml("Permitir")}</b>.</li></ol>
        <p class="muted small">${traduzirTextoHtml("iPhone ainda não é compatível com este diagnóstico. Use um cabo que transmita dados (alguns cabos só carregam).")}</p></div>`;
  let corpo = '';
  if (dg.coletando) corpo = ("<div class=\"card mt\"><div class=\"cel-wait\"><span class=\"spin\"></span>" + traduzirTextoHtml("Lendo o aparelho… leva uns 10 segundos.") + "</div></div>");
  else corpo = (dg.erro ? `<div class="alert warn mt">${esc(dg.erro)}</div>` : '') + (dg.info ? dgRelatorioHTML() : '');
  const desconectado = dg.serial && dg.info && !dgConectado();
  return `<div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Aparelhos no cabo USB")}</h3><span class="sp"></span><button class="btn sm ghost" data-act="dgAtualizar">${traduzirTextoHtml("Atualizar")}</button></div>${S.erro ? `<div class="alert warn">${esc(S.erro)}</div>` : lista}</div>
    ${desconectado ? ("<div class=\"alert warn mt\">" + traduzirTextoHtml("A conexão mudou ou caiu. Atualize a leitura para voltar a testar. Você ainda pode salvar o laudo abaixo.") + "</div>") : ''}${corpo}`;
}
function dgRelatorioHTML() {
  const I = dg.info, A = I.aparelho; const G = dgAnalise(I); const al = dgAlertas(G);
  const dot = n => `<i class="dg-dot ${n}"></i>`;
  const T = dgResultados();
  const des = !dgConectado() || dg.ocupado ? 'disabled' : '';
  const feitos = DG_TESTES.filter(([id]) => typeof T[id]?.ok === 'boolean').length;
  const falhas = DG_TESTES.filter(([id]) => T[id]?.ok === false).length;
  const cobertura = Object.values(I.coleta?.fontes || {});
  const testes = DG_TESTES.map(([id, nome]) => { const r = T[id]; return `<div class="dg-t"><div class="grow"><b>${nome}</b>${r?.detalhe ? `<div class="muted small">${esc(r.detalhe)}</div>` : ''}</div>${typeof r?.ok !== 'boolean' ? badge('Não testado', 'gray') : r.ok ? badge('OK', 'green') : badge('Defeito', 'red')}<button class="btn sm ghost" data-act="dgManual" data-t="${id}" aria-label="Registrar ${nome}">${r ? 'Rever' : 'Registrar'}</button></div>`; }).join('');
  const anteriores = dgHistorico(A);
  const amostras = dg.amostras.map(a => `<tr><td>${esc(new Date(a.em).toLocaleTimeString('pt-BR'))}</td><td>${esc(a.status || '—')}</td><td>${a.corrente ?? '—'} mA</td><td>${a.temperatura ?? '—'} °C</td></tr>`).join('');
  const bt = dg.botoes || { ligado: false, teclas: [] };
  const outras = bt.teclas.filter(k => !DG_TECLAS.some(([t]) => t === k));
  const D = I.armazenamento.detalhe || {};
  const OTIM = [
    ['limparCache', 'Limpar cache dos aplicativos', 'Libera espaço apagando arquivos temporários. Não apaga fotos, conversas nem contas.'],
    ['fecharApps', 'Fechar aplicativos em segundo plano', 'O Android decide quais processos em segundo plano podem ser fechados.'],
    ['animacoes', 'Deixar o celular mais ágil (animações 0,5x)', 'As transições de tela ficam mais rápidas. Pode voltar ao normal depois.'],
    ['otimizarApps', 'Solicitar otimização ao Android', 'A disponibilidade depende da versão do Android. Pode demorar; deixe o cabo ligado.'],
    ['reiniciar', 'Reiniciar o aparelho', 'Encerra a sessão atual do aparelho e interrompe os testes.'],
  ];
  const job = dg.job;
  return `<div class="card mt dg-head"><div><h2>${esc(dgNomeAparelho(A))}</h2><p class="muted">${esc([A.marca, A.modelo].filter(Boolean).join(' · '))}${A.android ? ` · Android ${esc(A.android)}` : ''}</p>
      <p class="small">IMEI ${dg.imei || A.imei ? esc(dg.imei || A.imei) : 'não informado'} · Série ${esc(A.serial || '—')}</p>
      <p class="muted small">${I.coleta?.em ? 'Leitura USB às ' + esc(new Date(I.coleta.em).toLocaleTimeString('pt-BR')) : ''}${cobertura.length ? ` · ${cobertura.filter(Boolean).length}/${cobertura.length} fontes principais responderam` : ''}</p></div>
       <div class="dg-resumo">${badge(feitos + '/' + DG_TESTES.length + ' testes registrados', feitos === DG_TESTES.length && !falhas ? 'green' : 'gray')} ${falhas ? badge(falhas + ' com defeito', 'red') : ''} ${al.length ? badge(al.length + ' alertas na leitura', 'orange') : ''}</div>
       <div class="dg-acoes"><button class="btn sm" data-act="dgIdentificar">${traduzirTextoHtml("IMEI e observações")}</button><button class="btn sm" data-act="dgTela" ${des}>${traduzirTextoHtml("Ver tela do celular")}</button><button class="btn sm" data-act="dgImprimir">${traduzirTextoHtml("Imprimir laudo")}</button><button class="btn sm" data-act="dgNovaOS">${traduzirTextoHtml("Abrir OS com este aparelho")}</button><button class="btn sm" data-act="dgAnexar">${traduzirTextoHtml("Anexar a uma OS")}</button><button class="btn sm primary" data-act="dgSalvar">${dg.diagId && !state.diagnosticos.some(d => d.id === dg.diagId && d.osId) ? 'Atualizar laudo salvo' : 'Salvar laudo'}</button></div></div>
    ${al.length ? `<div class="card mt"><h3>${traduzirTextoHtml("Pontos de atenção")}</h3>${al.map(a => `<div class="dg-l">${dot(a.n)}<span>${esc(a.grupo)}: ${esc(a.k)}</span><b>${esc(a.v)}</b></div>`).join('')}</div>` : ''}
     <div class="grid g2 mt">${G.map(g => `<div class="card"><h3>${esc(g.titulo)}</h3>${g.linhas.map(l => `<div class="dg-l">${dot(l.n)}<span>${esc(l.k)}</span><b>${esc(l.v)}</b></div>`).join('')}</div>`).join('')}</div>
     <div class="card mt"><div class="card-h"><h3>${traduzirTextoHtml("Medição de carga USB")}</h3><span class="sp"></span><button class="btn sm" data-act="dgAmostrar" ${des}>${dg.ocupado === 'amostrando' ? 'Medindo…' : 'Coletar 5 amostras'}</button></div>
       <p class="muted small">${traduzirTextoHtml("Mantenha o cabo ligado. Quando o Android informa a corrente líquida da bateria, o valor pode mudar com o uso da tela e dos aplicativos.")}</p>
       ${amostras ? `<table class="t"><thead><tr><th>${traduzirTextoHtml("Hora")}</th><th>${traduzirTextoHtml("Estado")}</th><th>${traduzirTextoHtml("Corrente")}</th><th>${traduzirTextoHtml("Temperatura")}</th></tr></thead><tbody>${amostras}</tbody></table>` : ''}</div>
    <div class="grid g2 mt">
       <div class="card"><div class="card-h"><h3>${traduzirTextoHtml("Testes de funcionamento")}</h3><span class="sp"></span><button class="btn sm ${dg.t ? '' : 'primary'}" data-act="dgTestes" ${des}>${dg.t ? 'Reabrir no celular' : 'Iniciar no celular'}</button></div>
         <p class="muted small">${traduzirTextoHtml("Faça o roteiro no celular ou registre aqui o que foi verificado na bancada.")}</p>${testes}
        <div class="sub">${traduzirTextoHtml("Botões físicos")}</div>
        <div class="chips">${DG_TECLAS.map(([k, n]) => `<span class="chip ${bt.teclas.includes(k) ? 'dg-on' : ''}">${n}${bt.teclas.includes(k) ? ' ✓' : ''}</span>`).join('')}${outras.map(k => `<span class="chip dg-on">${esc(k.replace(/^KEY_|^BTN_/, '').toLowerCase())} ✓</span>`).join('')}</div>
         <button class="btn sm mt" data-act="dgBotoes" data-on="${bt.ligado ? 0 : 1}" ${des}>${bt.ligado ? 'Parar teste de botões' : 'Testar botões'}</button>${bt.ligado ? ("<span class=\"muted small\"> " + traduzirTextoHtml("Aperte cada botão do celular.") + "</span>") : ''}${bt.erro ? `<p class="muted small">${esc(bt.erro)}</p>` : ''}
        ${/samsung/i.test(A.marca) ? ("<div class=\"mt\"><button class=\"btn sm ghost\" data-act=\"dgAcao\" data-a=\"menuSamsung\">" + traduzirTextoHtml("Abrir menu de testes da Samsung (*#0*#)") + "</button></div>") : ''}</div>
       <div class="card"><h3>${traduzirTextoHtml("Otimização")}</h3>${OTIM.map(([a, t, d]) => `<div class="list-item"><div class="grow"><b>${t}</b><small>${d}</small></div><button class="btn sm" data-act="dgAcao" data-a="${a}" ${des} ${a === 'otimizarApps' && job?.status === 'rodando' ? 'disabled' : ''}>${dg.ocupado === a ? '…' : 'Fazer'}</button></div>`).join('')}
        ${I.sistema.animacao != null && I.sistema.animacao !== 1 ? ("<button class=\"btn sm ghost\" data-act=\"dgAcao\" data-a=\"animacoesNormal\">" + traduzirTextoHtml("Voltar animações ao normal") + "</button>") : ''}
        ${job ? `<div class="alert ${job.status === 'erro' ? 'warn' : ''} mt">${job.status === 'rodando' ? '<span class="spin"></span> Otimizando aplicativos… não desconecte o cabo.' : job.status === 'ok' ? 'Aplicativos otimizados ✓' : 'A otimização parou: ' + esc(String(job.saida || '').slice(-160))}</div>` : ''}
        ${dg.otim.length ? `<div class="sub">${traduzirTextoHtml("Feito neste atendimento")}</div>${dg.otim.map(o => `<div class="dg-l">${dot(o.ok ? 'ok' : 'bad')}<span>${esc(o.titulo)}</span><b>${esc(o.res || '')}</b></div>`).join('')}` : ''}</div>
    </div>
    ${D.pesados && D.pesados.length ? `<div class="card mt"><h3>${traduzirTextoHtml("Aplicativos que mais ocupam espaço")}</h3><p class="muted small">${traduzirTextoHtml("Mostre ao cliente. Para desinstalar ou limpar os dados de um app, toque em Abrir no celular (a decisão é do cliente).")}</p>
      ${D.pesados.map(p => `<div class="list-item"><div class="grow">${esc(p.pacote)}<small>${fmtBytes(p.total)}${p.cache > 1e8 ? ` · cache ${fmtBytes(p.cache)}` : ''}</small></div><button class="btn sm ghost" data-act="dgAbrirApp" data-p="${esc(p.pacote)}">${traduzirTextoHtml("Abrir no celular")}</button></div>`).join('')}</div>` : ''}
     ${anteriores.length ? `<div class="card mt"><h3>${traduzirTextoHtml("Laudos deste aparelho")}</h3>${anteriores.map(d => `<div class="list-item"><div class="grow"><b>Laudo ${pad(d.num, 4)} · ${esc(fmtDT(d.atualizado || d.data))}</b><small>Capacidade ${d.bateriaPct ?? '—'}% · Espaço livre ${fmtBytes(d.armazenamento?.livre)}</small></div><button class="btn sm" data-act="dgLaudoId" data-id="${d.id}">${traduzirTextoHtml("Ver laudo")}</button></div>`).join('')}</div>` : ''}
     <div class="card mt"><div class="list-item"><div class="grow"><b>${traduzirTextoHtml("Encerrar atendimento USB")}</b><small>${traduzirTextoHtml("Guarde o laudo antes de retirar o cabo.")}</small></div><button class="btn sm" data-act="dgFecharTestes" ${dg.t ? '' : 'disabled'}>${traduzirTextoHtml("Encerrar testes")}</button><button class="btn sm" data-act="dgAcao" data-a="desligarDepuracao" ${des}>${traduzirTextoHtml("Desligar depuração")}</button></div></div>`;
}
function dgRedesenhar() { const el = $('#dg'); if (el && view === 'diagnostico' && !modals.length) { const st = $('#content') ? $('#content').scrollTop : 0; el.innerHTML = dgHTML(); if ($('#content')) $('#content').scrollTop = st; } }
async function dgTick() {
  if (view !== 'diagnostico' || !user) { clearInterval(dgTimer); dgTimer = null; return; }
  if (dg.sondando) return;
  dg.sondando = true;
  const serial = dg.serial, token = dg.t;
  const antes = JSON.stringify([dg.status, dg.testes, dg.botoes, dg.job, dg.t]);
  try {
    dg.status = await dgApi('/api/diag/status');
    if (token) {
      const r = await dgApi('/api/diag/testes?t=' + token);
      if (token === dg.t) { if (r.resultados) dg.testes = r.resultados; else dg.t = null; }
    }
    if (serial && serial === dg.serial && dg.botoes?.ligado) {
      const q = new URLSearchParams({ serial, transporte: dg.info?.coleta?.transporte || '' });
      const bt = await dgApi('/api/diag/botoes?' + q);
      if (serial === dg.serial) dg.botoes = bt;
    }
    const job = dg.job;
    if (job?.status === 'rodando') {
      const r = await dgApi('/api/diag/job?id=' + job.id);
      if (dg.job?.id === job.id) {
        dg.job = r;
        if (r.status !== 'rodando') dg.otim.push({ titulo: 'Otimizar aplicativos', ok: r.status === 'ok', res: r.status === 'ok' ? 'Concluído pelo Android' : 'Falhou ou resultado indisponível' });
      }
    }
  } catch (e) {
    if (!dg.status) dg.status = { adb: true, aparelhos: [], erro: e.message };
  } finally { dg.sondando = false; }
  if (JSON.stringify([dg.status, dg.testes, dg.botoes, dg.job, dg.t]) !== antes) dgRedesenhar();
}
VIEWS.diagnostico = {
  title: 'Diagnóstico do celular',
  render() { return `<div id="dg">${dgHTML()}</div>`; },
  mount() { if (!srv.on || !srv.local) return; clearInterval(dgTimer); dgTick(); dgTimer = setInterval(dgTick, 2000); },
};
ACT.dgAtualizar = () => dgTick();
ACT.dgInstalar = async () => { try { await dgApi('/api/diag/instalar-adb', {}); toast(traduzirTexto("Instalando a ferramenta do Android…")); } catch (e) { toast(e.message, 'bad'); } dgTick(); };
ACT.dgColetar = async el => {
  const s = el.dataset.s;
  if (dg.coletando || dg.ocupado) return;
  dg.coletando = true; dg.erro = ''; dgRedesenhar();
  try {
    const info = await dgApi('/api/diag/coletar', { serial: s });
    if (s !== dg.serial) {
      if (dg.serial) await dgAcao('finalizarTestes').catch(() => {});
      Object.assign(dg, { serial: s, t: null, testes: {}, manuais: {}, botoes: null, otim: [], job: null, diagId: null, amostras: [], nota: '', imei: '' });
    } else if (dg.info?.coleta?.transporte !== info.coleta?.transporte) {
      await dgAcao('finalizarTestes').catch(() => {});
      dg.t = null; dg.botoes = null;
    }
    dg.info = info;
  } catch (e) { dg.erro = 'Não foi possível ler o aparelho: ' + e.message; }
  finally { dg.coletando = false; dgRedesenhar(); }
};
const DG_ACAO_TITULO = { limparCache: 'Limpar cache', fecharApps: 'Fechar apps em segundo plano', animacoes: 'Animações 0,5x', animacoesNormal: 'Animações normais', reiniciar: 'Reiniciar aparelho', menuSamsung: 'Menu de testes Samsung', desligarDepuracao: 'Depuração USB desligada' };
ACT.dgAcao = async el => {
  const a = el.dataset.a;
  if (!dgConectado() || dg.ocupado) return;
  if (a === 'reiniciar' && !(await confirmDialog(traduzirTexto("Reiniciar o celular agora? Ele desliga e liga de novo (leva cerca de 1 minuto)."), { ok: 'Reiniciar' }))) return;
  if (a === 'desligarDepuracao' && !(await confirmDialog(traduzirTexto("Desligar a depuração USB do celular? O aparelho vai desconectar deste computador."), { ok: 'Desligar' }))) return;
  if (a === 'otimizarApps' && !(await confirmDialog(traduzirTexto("Otimizar os aplicativos? Pode levar de 5 a 20 minutos. Deixe o celular no cabo até terminar."), { ok: 'Otimizar' }))) return;
  if (a === 'limparCache' && !(await confirmDialog(traduzirTexto("Pedir ao Android para limpar os caches dos aplicativos? Algum conteúdo temporário pode precisar ser baixado de novo."), { ok: 'Limpar cache' }))) return;
  if (a === 'fecharApps' && !(await confirmDialog(traduzirTexto("Fechar aplicativos em segundo plano neste aparelho? Isso pode interromper tarefas em andamento."), { ok: 'Fechar apps' }))) return;
  dg.ocupado = a; dgRedesenhar();
  try {
    const params = a === 'animacoes' ? { escala: 0.5 } : a === 'animacoesNormal' ? { escala: 1 } : {};
    const r = await dgAcao(a === 'animacoesNormal' ? 'animacoes' : a, params);
    if (a === 'otimizarApps' && r.job) dg.job = { id: r.job, status: 'rodando' };
    else {
      let res = r.ok ? 'Feito' : 'Falhou';
      if (a === 'limparCache' && r.ok) {
        res = r.liberado == null ? 'Pedido aceito, sem medição' : `${fmtBytes(r.antes)} → ${fmtBytes(r.depois)} livres na coleta`;
        if (r.depois != null) dg.info.armazenamento.livre = r.depois;
      }
      dg.otim.push({ titulo: DG_ACAO_TITULO[a] || a, ok: r.ok, res });
      if (a.startsWith('animacoes') && r.ok && dg.info) dg.info.sistema.animacao = r.escala;
      toast(r.ok ? `${DG_ACAO_TITULO[a] || 'Pronto'}: ${res}` : 'Não funcionou neste aparelho: ' + (r.erro || '').slice(0, 120), r.ok ? 'ok' : 'warn');
      if (a === 'reiniciar' && r.ok) toast(traduzirTexto("O celular está reiniciando. Quando voltar, toque em Diagnosticar de novo."));
    }
  } catch (e) { toast(e.message, 'bad'); }
  dg.ocupado = ''; dgRedesenhar();
};
ACT.dgAbrirApp = async el => { try { const r = await dgAcao('abrirApp', { pacote: el.dataset.p }); if (!r.ok) throw new Error(r.erro || 'O Android recusou o comando.'); toast(traduzirTexto("Aberto no celular"), 'ok'); } catch (e) { toast(e.message, 'bad'); } };
ACT.dgTestes = async () => {
  try {
    const r = await dgAcao('iniciarTestes');
    if (!r.ok) return toast('Não foi possível abrir no celular: ' + (r.erro || '').slice(0, 120), 'warn');
    dg.t = r.sessao; toast(traduzirTexto("O Android recebeu o pedido para abrir os testes. Se perguntar o navegador, escolha o Chrome."), 'ok');
  } catch (e) { toast(e.message, 'bad'); }
  dgRedesenhar();
};
ACT.dgBotoes = async el => {
  const ligar = el.dataset.on === '1';
  try {
    await dgAcao('botoes', { ligar });
    const q = new URLSearchParams({ serial: dg.serial, transporte: dg.info?.coleta?.transporte || '' });
    dg.botoes = await dgApi('/api/diag/botoes?' + q);
  } catch (e) { toast(e.message, 'bad'); }
  dgRedesenhar();
};
ACT.dgTela = async () => {
  if ($('.modal img.dg-print')) closeModal();
  else if (!(await confirmDialog(traduzirTexto("A tela pode mostrar dados pessoais. Peça ao cliente para deixar aberta apenas a tela que deseja mostrar."), { ok: 'Capturar tela' }))) return;
  try {
    const r = await dgAcao('tela');
    if (!r.ok) return toast(r.erro || 'Não foi possível capturar', 'warn');
    openModal({ title: traduzirTexto("Tela do celular agora"), size: 'sm', html: `<div class="modal-b center"><img class="dg-print" src="data:image/png;base64,${r.png}" style="max-width:100%;max-height:70vh;border-radius:14px;border:1px solid var(--line)"></div><div class="modal-f"><button class="btn" data-act="dgTela">${traduzirTextoHtml("Capturar de novo")}</button><button class="btn primary" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
  } catch (e) { toast(e.message, 'bad'); }
};
ACT.dgAmostrar = async () => {
  if (!dgConectado() || dg.ocupado || dg.coletando) return;
  dg.ocupado = 'amostrando'; dgRedesenhar();
  try { const r = await dgAcao('amostrarBateria'); if (!r.ok) throw new Error(r.erro); dg.amostras = r.amostras; }
  catch (e) { toast(e.message, 'warn'); }
  finally { dg.ocupado = ''; dgRedesenhar(); }
};
ACT.dgFecharTestes = async () => {
  try { await dgAcao('finalizarTestes'); dg.t = null; if (dg.botoes) dg.botoes.ligado = false; dgRedesenhar(); }
  catch (e) { toast(e.message, 'warn'); }
};
ACT.dgManual = el => {
  const id = el.dataset.t, teste = DG_TESTES.find(([key]) => key === id);
  if (!teste) return;
  const antes = dgResultados()[id];
  openModal({ title: teste[1], size: 'sm', html: `<form data-form="dgManual"><div class="modal-b"><input type="hidden" name="teste" value="${id}"><div class="field"><label>${traduzirTextoHtml("Resultado na bancada")}</label><select name="resultado"><option value="">${traduzirTextoHtml("Não testado")}</option><option value="ok" ${antes?.ok === true ? 'selected' : ''}>OK</option><option value="falha" ${antes?.ok === false ? 'selected' : ''}>${traduzirTextoHtml("Com defeito")}</option></select></div><div class="field"><label>${traduzirTextoHtml("Detalhe do teste")}</label><textarea name="detalhe" maxlength="200" rows="3">${esc(antes?.detalhe || '')}</textarea></div></div><div class="modal-f"><button class="btn primary">${traduzirTextoHtml("Registrar")}</button></div></form>` });
};
FORMS.dgManual = form => {
  const data = new FormData(form);
  const id = data.get('teste'), valor = data.get('resultado');
  if (!DG_TESTES.some(([key]) => key === id)) return;
  dg.manuais[id] = { ok: valor === 'ok' ? true : valor === 'falha' ? false : null, detalhe: String(data.get('detalhe') || '').trim().slice(0, 200), em: Date.now(), origem: 'Bancada' };
  closeModal(); dgRedesenhar();
};
function dgImeiValido(s) {
  return /^\d{15}$/.test(s) && !/^(\d)\1+$/.test(s) &&
    [...s].reduce((soma, x, i) => { const d = Number(x) * (i % 2 ? 2 : 1); return soma + (d > 9 ? d - 9 : d); }, 0) % 10 === 0;
}
ACT.dgIdentificar = () => openModal({ title: traduzirTexto("Identificação e observações"), size: 'sm', html: `<form data-form="dgIdentificar"><div class="modal-b"><div class="field"><label>${traduzirTextoHtml("IMEI (opcional, no celular: *#06#)")}</label><input name="imei" inputmode="numeric" maxlength="15" value="${esc(dg.imei || dg.info?.aparelho.imei || '')}"></div><div class="field"><label>${traduzirTextoHtml("Observações do técnico")}</label><textarea name="nota" maxlength="600" rows="4">${esc(dg.nota)}</textarea></div></div><div class="modal-f"><button class="btn primary">${traduzirTextoHtml("Guardar")}</button></div></form>` });
FORMS.dgIdentificar = form => {
  const data = new FormData(form);
  const imei = String(data.get('imei') || '').trim();
  if (imei && !dgImeiValido(imei)) return toast(traduzirTexto("Confira os 15 dígitos do IMEI na tela do aparelho."), 'warn');
  dg.imei = imei; dg.nota = String(data.get('nota') || '').trim().slice(0, 600);
  closeModal(); dgRedesenhar();
};
function dgRegistro() {
  const I = dg.info, A = I.aparelho;
  return {
    aparelho: { marca: A.marca, modelo: A.modelo, nome: A.nome, android: A.android, serial: A.serial, imei: dg.imei || A.imei, imei2: A.imei2 },
    analise: dgAnalise(I), testes: dgResultados(), teclas: dg.botoes ? dg.botoes.teclas : [], otim: dg.otim.slice(), checklist: dgChecklist(),
    nota: dg.nota, amostras: dg.amostras.slice(), coletadoEm: I.coleta?.em ? new Date(I.coleta.em).toISOString() : '',
    bateriaPct: I.bateria.saudePct, armazenamento: { total: I.armazenamento.total, livre: I.armazenamento.livre },
  };
}
function dgSalvarRegistro() {
  if (!dg.info) return null;
  state.diagnosticos = state.diagnosticos || [];
  let d = dg.diagId ? state.diagnosticos.find(x => x.id === dg.diagId) : null;
  const registro = dgRegistro();
  if (d?.osId && Object.entries(registro).every(([campo, valor]) => jeq(d[campo], valor))) return d;
  if (d && !d.osId) Object.assign(d, registro, { atualizado: nowISO() });
  else { d = { id: nextId('diagnosticos'), data: nowISO(), userId: user.id, osId: null, ...registro }; d.num = d.id; state.diagnosticos.push(d); dg.diagId = d.id; }
  save(); return d;
}
ACT.dgSalvar = () => { const d = dgSalvarRegistro(); if (d) { toast(`Laudo nº ${pad(d.num, 4)} salvo`, 'ok'); dgRedesenhar(); } };
ACT.dgImprimir = () => { const d = dgSalvarRegistro(); if (d) { printHTML(dgLaudoHTML(d), 'a4'); dgRedesenhar(); } };
ACT.dgNovaOS = () => {
  if (state.diagnosticos.some(d => d.id === dg.diagId && d.osId)) dg.diagId = null;
  const d = dgSalvarRegistro(); if (!d) return;
  osNovo(null);
  const A = d.aparelho;
  osDraft.aparelho = { tipo: 'Celular', marca: A.marca, modelo: A.nome || A.modelo, cor: '', imei: A.imei || '', imei2: A.imei2 || '', serial: A.serial || '', android: A.android || '', senha: '' };
  osDraft.checklist = { ...d.checklist }; osDraft.diagId = d.id;
  osDraft.avaliacoes = { entrada: dgAvalDaLeitura(d) };
  const al = dgAlertas(d.analise);
  if (al.length) osDraft.obsEntrada = 'Diagnóstico USB: ' + al.map(a => `${a.k} ${a.v}`).join('; ');
  osRerender(); toast(traduzirTexto("Aparelho e checklist preenchidos pelo diagnóstico. Escolha o cliente e descreva o defeito."));
};
ACT.dgIphoneOS = () => {
  const lista = state.os.filter(o => osAtiva(o) && /apple|iphone/i.test([o.aparelho.marca,o.aparelho.modelo].join(' '))).reverse();
  openModal({title:traduzirTexto("Diagnóstico de iPhone"),size:'sm',html:`<div class="modal-b">
    <p>${traduzirTextoHtml("Escolha a OS para registrar os testes de entrada e saída.")}</p>
    <div class="pick-list">${lista.map(o=>`<button class="pick" data-act="dgAbrirIphoneOS" data-id="${o.id}">OS ${pad(o.num,4)} · ${esc(aparelhoTxt(o))}</button>`).join('')}</div></div>
    <div class="modal-f"><button class="btn primary" data-act="dgAbrirIphoneOS">${traduzirTextoHtml("Nova OS de iPhone")}</button></div>`});
};
ACT.dgAbrirIphoneOS = el => {
  closeModal();
  if (el.dataset.id) ACT.osAbrir(el);
  else { osNovo(); osDraft.aparelho.marca = 'Apple'; osRerender(); }
};
function dgAvalDaLeitura(d) {
  const campos = { liga:'Liga', carga:'Carregamento', tela:'Touch', som:'Microfone', botoes:'Botões' };
  const testes = {};
  for (const [id,k] of Object.entries(campos)) {
    const valor = d.checklist?.[k];
    if (!valor || valor === 'Não testado') continue;
    // Som e tela são testes parciais do roteiro. A evidência informa a função aferida.
    if (['tela','som'].includes(id) && valor === 'OK') continue;
    testes[id] = {laudoId:d.id, resultado:valor === 'OK' ? 'ok' : 'falha',
      origem:id === 'liga' || id === 'botoes' ? 'sistema' : 'observacao', evidencia:k + ' · Laudo Android nº ' + pad(d.num,4)};
  }
  return {laudoId:d.id, testes};
}
function mesmoResultadoDiag(a, b) {
  return a && b && ['resultado', 'origem', 'evidencia'].every(campo => a[campo] === b[campo]);
}
ACT.dgAnexar = () => {
  if ((state.diagnosticos || []).some(d => d.id === dg.diagId && d.osId)) dg.diagId = null;
  const d = dgSalvarRegistro(); if (!d) return;
  const ativas = state.os.filter(osAtiva).slice().reverse();
  if (!ativas.length) return toast(traduzirTexto("Nenhuma OS em andamento. Use “Abrir OS com este aparelho”."), 'warn');
  openModal({ title: traduzirTexto("Anexar o laudo a qual OS?"), size: 'sm', html: `<div class="modal-b">
    <label for="dg-fase-laudo">${traduzirTextoHtml("Momento do diagnóstico")}</label><select id="dg-fase-laudo">${osDiagOpcoes(OS_FASE_DIAG,'entrada')}</select>
    <div class="pick-list">${ativas.map(o => { const c = cliById(o.clienteId) || {}; return `<button class="pick" data-act="dgAnexarOS" data-id="${o.id}"><span class="avatar">${pad(o.num, 4).slice(-2)}</span><div><b>OS ${pad(o.num, 4)} · ${esc(aparelhoTxt(o))}</b><small>${esc(c.nome || '')} · ${esc(o.status)}</small></div></button>`; }).join('')}</div></div>` });
};
ACT.dgAnexarOS = async el => {
  const o = osById(+el.dataset.id); const d = state.diagnosticos.find(x => x.id === dg.diagId);
  if (!o || !d || !osAtiva(o)) return;
  if (/apple|iphone/i.test([o.aparelho.marca,o.aparelho.modelo].join(' ')) ||
      ['serial','imei'].some(k => o.aparelho[k] && d.aparelho[k] && norm(o.aparelho[k]) !== norm(d.aparelho[k])))
    return toast(traduzirTexto("O diagnóstico Android não corresponde ao aparelho desta OS."), 'warn');
  const fase = $('#dg-fase-laudo').value;
  const aval = o.avaliacoes?.[fase];
  if (aval?.laudoId && !(await confirmDialog(traduzirTexto("Substituir o laudo associado a esta etapa?"), {ok:'Substituir'}))) return;
  if (osById(o.id) !== o || !osAtiva(o) || state.diagnosticos.find(x => x.id === d.id) !== d) {
    return toast(traduzirTexto("A ordem de serviço mudou. Abra o vínculo novamente."), 'warn');
  }
  const atual = dgAvalDaLeitura(d);
  const anterior = state.diagnosticos.find(x => x.id === aval?.laudoId);
  const importados = anterior ? dgAvalDaLeitura(anterior).testes : {};
  const manuais = Object.fromEntries(Object.entries(aval?.testes || {}).filter(([id, teste]) =>
    !(teste.laudoId && teste.laudoId === aval.laudoId) && !mesmoResultadoDiag(teste, importados[id])));
  o.avaliacoes = {...o.avaliacoes,[fase]:{...atual,testes:{...atual.testes,...manuais}}};
  d.osId = o.id;
  if (fase === 'entrada') {
    const checklist = { ...o.checklist };
    for (const [item, resultado] of Object.entries(anterior?.checklist || {})) {
      if (checklist[item] === resultado) delete checklist[item];
    }
    o.diagId = d.id; o.checklist = { ...d.checklist, ...checklist };
  }
  if (!o.aparelho.imei && d.aparelho.imei) o.aparelho.imei = d.aparelho.imei;
  o.historico.push({ data: nowISO(), status: o.status, userId: user.id, obs: `Laudo de diagnóstico nº ${pad(d.num, 4)} anexado` });
  save(); closeModal(); toast(`Laudo de ${fase} anexado à OS ${pad(o.num, 4)}`, 'ok');
};
ACT.dgLaudoId = el => { const d = (state.diagnosticos || []).find(x => x.id === +el.dataset.id); if (d) printHTML(dgLaudoHTML(d), 'a4'); };
function dgLaudoHTML(d) {
  const A = d.aparelho; const os = d.osId ? osById(d.osId) : null; const c = os ? cliById(os.clienteId) : null;
  const N = { ok: '✓', warn: '!', bad: '✗', '': '' };
  const testes = DG_TESTES.map(([id, n]) => {
    const t = d.testes?.[id];
    return `<tr><td>${n}</td><td>${t?.ok === true ? 'OK' : t?.ok === false ? ("<b>" + traduzirTextoHtml("Com defeito") + "</b>") : 'Não testado'}${t ? ` · ${esc(t.origem || 'Roteiro no aparelho')}` : ''}${t?.detalhe ? ' · ' + esc(t.detalhe) : ''}</td></tr>`;
  }).join('');
  const teclas = DG_TECLAS.map(([k, n]) => `${n}: ${d.teclas?.includes(k) ? 'Evento registrado' : 'não confirmado'}`).join(' · ');
  return `${lojaHeaderA4('LAUDO DE DIAGNÓSTICO', 'Nº ' + pad(d.num, 4) + ' · ' + fmtDT(d.atualizado || d.data))}
  <div class="g2"><div class="box"><div class="k">${traduzirTextoHtml("Aparelho")}</div><b>${esc(dgNomeAparelho(A))}</b><div>${esc([A.marca, A.modelo, A.android && 'Android ' + A.android].filter(Boolean).join(' · '))}</div><div class="small">${A.imei ? 'IMEI ' + esc(A.imei) + ' · ' : ''}Série ${esc(A.serial || '—')}</div></div>
  <div class="box"><div class="k">${os ? 'Ordem de serviço' : 'Atendimento'}</div>${os ? `<b>OS nº ${pad(os.num, 4)}</b><div>${esc(c ? c.nome : '')}</div>` : ("<div class=\"small\">" + traduzirTextoHtml("Diagnóstico avulso") + "</div>")}<div class="small">Técnico: ${esc((userById(d.userId) || {}).nome || '')}</div></div></div>
  ${d.analise.map(g => `<h2>${esc(g.titulo)}</h2><table><tbody>${g.linhas.map(l => `<tr><td style="width:45%">${esc(l.k)}</td><td>${N[l.n] ? `<b>${N[l.n]}</b> ` : ''}${esc(l.v)}</td></tr>`).join('')}</tbody></table>`).join('')}
  ${d.coletadoEm ? `<p class="small">Leitura USB: ${esc(fmtDT(d.coletadoEm))}</p>` : ''}
  <h2>${traduzirTextoHtml("Testes de funcionamento")}</h2><table><tbody>${testes}<tr><td>${traduzirTextoHtml("Botões físicos")}</td><td>${teclas}</td></tr></tbody></table>
  ${d.amostras?.length ? `<h2>${traduzirTextoHtml("Medição de carga USB")}</h2><table><tbody>${d.amostras.map(a => `<tr><td>${esc(new Date(a.em).toLocaleTimeString('pt-BR'))}</td><td>${esc(a.status || '')} · ${a.corrente ?? '—'} mA · ${a.temperatura ?? '—'} °C</td></tr>`).join('')}</tbody></table>` : ''}
  ${d.otim?.length ? `<h2>${traduzirTextoHtml("Otimizações realizadas")}</h2><table><tbody>${d.otim.map(o => `<tr><td>${esc(o.titulo)}</td><td>${esc(o.res || '')}</td></tr>`).join('')}</tbody></table>` : ''}
  ${d.nota ? `<h2>${traduzirTextoHtml("Observações do técnico")}</h2><p style="white-space:pre-wrap">${esc(d.nota)}</p>` : ''}
  <p class="small muted" style="margin-top:10px">${traduzirTextoHtml("Os dados do Android são leituras do momento da coleta. “Não testado” indica que o funcionamento não foi confirmado.")}</p>
  <div class="sign"><div>${esc(c ? c.nome : 'Cliente')}<br><span class="small">${traduzirTextoHtml("Cliente")}</span></div><div>${esc(state.config.loja.nome)}<br><span class="small">${traduzirTextoHtml("Técnico responsável")}</span></div></div>`;
}

// ===================== QR CODE (gerado aqui mesmo, sem internet) =====================
// modo byte, correção de erro nível M, versões 1 a 10
function qrMatriz(texto) {
  const dados = [...new TextEncoder().encode(texto)];
  const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26], BLOCOS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
  const rawMod = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
  const capDados = v => Math.floor(rawMod(v) / 8) - ECC[v] * BLOCOS[v];
  let ver = 1;
  for (; ver < ECC.length; ver++) if (4 + (ver < 10 ? 8 : 16) + dados.length * 8 <= capDados(ver) * 8) break;
  if (ver >= ECC.length) throw new Error('Texto grande demais para o QR');
  // bits
  const bits = []; const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(dados.length, ver < 10 ? 8 : 16); dados.forEach(b => put(b, 8));
  const cap = capDados(ver) * 8;
  put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  for (let p = 0xEC; bits.length < cap; p ^= 0xEC ^ 0x11) put(p, 8);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  // Reed-Solomon
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  const divisor = n => { const r = Array(n - 1).fill(0).concat([1]); let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; };
  const resto = (d, div) => { const r = div.map(() => 0); for (const b of d) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; };
  const nb = BLOCOS[ver], ecl = ECC[ver], raw = Math.floor(rawMod(ver) / 8), curtos = nb - raw % nb, lenCurto = Math.floor(raw / nb);
  const div = divisor(ecl); const blocos = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = cw.slice(k, k + lenCurto - ecl + (i < curtos ? 0 : 1)); k += d.length; const e = resto(d, div); if (i < curtos) d.push(0); blocos.push(d.concat(e)); }
  const final = []; for (let i = 0; i < blocos[0].length; i++) blocos.forEach((b, j) => { if (i !== lenCurto - ecl || j >= curtos) final.push(b[i]); });
  // matriz
  const N = ver * 4 + 17; const M = Array.from({ length: N }, () => Array(N).fill(false)); const F = Array.from({ length: N }, () => Array(N).fill(false));
  const fn = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
  for (let i = 0; i < N; i++) { fn(6, i, i % 2 === 0); fn(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && x < N && y >= 0 && y < N) { const d = Math.max(Math.abs(dx), Math.abs(dy)); fn(x, y, d !== 2 && d !== 4); } } };
  finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
  if (ver > 1) {
    const n = Math.floor(ver / 7) + 2, step = Math.floor((ver * 8 + n * 3 + 5) / (n * 4 - 4)) * 2; const pos = [6];
    for (let p = N - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
    pos.forEach((a, i) => pos.forEach((b, j) => { if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fn(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  }
  const formato = mask => {
    const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412; const g = i => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) fn(8, i, g(i));
    fn(8, 7, g(6)); fn(8, 8, g(7)); fn(7, 8, g(8));
    for (let i = 9; i < 15; i++) fn(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) fn(N - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) fn(8, N - 15 + i, g(i));
    fn(8, N - 8, true);
  };
  formato(0);
  if (ver >= 7) {
    let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
    const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) === 1; const a = N - 11 + i % 3, c = Math.floor(i / 3); fn(a, c, d); fn(c, a, d); }
  }
  let bi = 0;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - v : v;
      if (!F[y][x] && bi < final.length * 8) { M[y][x] = ((final[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1; bi++; }
    }
  }
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const aplicar = k => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!F[y][x] && MASK[k](x, y)) M[y][x] = !M[y][x]; };
  const penal = () => {
    let p = 0; const linha = get => { let s = 0, run = 1; for (let i = 1; i < N; i++) { if (get(i) === get(i - 1)) run++; else { if (run >= 5) s += run - 2; run = 1; } } if (run >= 5) s += run - 2; return s; };
    for (let i = 0; i < N; i++) { p += linha(k => M[i][k]); p += linha(k => M[k][i]); }
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
    const pad1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], pad2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (let i = 0; i < N; i++) for (let k = 0; k + 11 <= N; k++) for (const pd of [pad1, pad2]) { if (pd.every((v, t) => +M[i][k + t] === v)) p += 40; if (pd.every((v, t) => +M[k + t][i] === v)) p += 40; }
    let esc = 0; M.forEach(r => r.forEach(c => { if (c) esc++; })); p += Math.floor(Math.abs(esc * 20 - N * N * 10) / (N * N)) * 10;
    return p;
  };
  let melhor = 0, menor = Infinity;
  for (let k = 0; k < 8; k++) { aplicar(k); formato(k); const p = penal(); if (p < menor) { menor = p; melhor = k; } aplicar(k); }
  aplicar(melhor); formato(melhor);
  return M;
}
function qrSVG(texto, px = 220, rotulo = '') {
  const M = qrMatriz(texto); const N = M.length, q = 4;
  let d = ''; M.forEach((r, y) => r.forEach((c, x) => { if (c) d += `M${x + q},${y + q}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${N + q * 2} ${N + q * 2}" width="${px}" height="${px}" ${rotulo ? `role="img" aria-label="${esc(rotulo)}"` : ''} shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// ===================== início =====================
(async function init() {
  if (location.protocol === 'file:') {
    try { await load(); } catch (e) { console.error(e); state = migrate(seed()); }
    const r = await srvMigrarDoArquivo();
    if (r === 'redirect') return;
    if (r === 'bloqueado') { $('#app').innerHTML = srvTela('bloqueado'); return; }
  } else {
    if (window.isSecureContext && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/offline-pdv.js').catch(() => {});
    }
    let r;
    try { r = await srvConectar(); } catch (e) { console.error(e); r = 'offline'; }
    if (r !== 'ok') { $('#app').innerHTML = srvTela(r); return; }
  }
  try { const id = +sessionStorage.getItem('zoom-pdv-user'); user = (!controleAtivo() || sessaoOperador) &&
    state.users.find(u => u.id === id && u.ativo !== false) || null; } catch (e) { }
  if (typeof restaurarRascunhoBalcao === 'function') restaurarRascunhoBalcao();
  render();
  setInterval(tick, 15000);
})();
