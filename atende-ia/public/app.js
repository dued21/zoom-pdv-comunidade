const $ = (s) => document.querySelector(s);
const estado = {
  empresa: null,
  whatsapp: { status: 'desconectado' },
  conversas: [],
  aberta: null, // id da conversa aberta
  teste: [],
  eventos: null,
};

// ---------- Utilidades ----------

async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const r = await fetch(caminho, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== '/api/login') mostrarEntrada();
  if (!r.ok) throw new Error(dados.erro || 'Algo deu errado. Tente de novo.');
  return dados;
}

let timerAviso;
function avisar(texto, alerta = false) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.toggle('alerta', alerta);
  el.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => (el.hidden = true), alerta ? 8000 : 3500);
}

function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) n.append(f);
  return n;
}

// Datas do SQLite vêm em UTC sem fuso ("2026-11-05 12:00:00")
const paraData = (s) => new Date(s.replace(' ', 'T') + 'Z');
function hora(s) {
  if (!s) return '';
  const d = paraData(s);
  const hoje = new Date().toDateString() === d.toDateString();
  return hoje ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

const nomeContato = (c) => c.nome || (c.telefone ? formatarTelefone(c.telefone) : 'Contato sem nome');
function formatarTelefone(t) {
  const m = String(t).match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : `+${t}`;
}

function crescerTextarea(t) {
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 160) + 'px';
}

// Enter envia, Shift+Enter quebra linha
function enviarComEnter(textarea, form) {
  textarea.addEventListener('input', () => crescerTextarea(textarea));
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
}

// ---------- Entrada ----------

let modoCadastro = false;

function mostrarEntrada() {
  estado.eventos?.close();
  $('#tela-app').hidden = true;
  $('#tela-entrada').hidden = false;
}

function alternarModo() {
  modoCadastro = !modoCadastro;
  $('#entrada-titulo').textContent = modoCadastro ? 'Criar conta' : 'Entrar';
  $('#entrada-botao').textContent = modoCadastro ? 'Criar conta' : 'Entrar';
  $('#alternar-entrada').textContent = modoCadastro ? 'Já tenho conta' : 'Ainda não tenho conta';
  document.querySelector('[data-so-cadastro]').hidden = !modoCadastro;
  $('#form-entrada [name=senha]').autocomplete = modoCadastro ? 'new-password' : 'current-password';
  $('#entrada-erro').textContent = '';
}

$('#alternar-entrada').addEventListener('click', alternarModo);
$('#form-entrada').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const botao = $('#entrada-botao');
  botao.disabled = true;
  $('#entrada-erro').textContent = '';
  try {
    await api(modoCadastro ? '/api/cadastro' : '/api/login', { metodo: 'POST', corpo: Object.fromEntries(f) });
    e.target.reset();
    await iniciarApp();
  } catch (err) {
    $('#entrada-erro').textContent = err.message;
  } finally {
    botao.disabled = false;
  }
});

$('#sair').addEventListener('click', async () => {
  await api('/api/logout', { metodo: 'POST' }).catch(() => {});
  mostrarEntrada();
});

// ---------- Navegação ----------

function irPara(aba) {
  for (const b of document.querySelectorAll('.aba')) {
    if (b.dataset.aba === aba) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  for (const s of document.querySelectorAll('.aba-conteudo')) s.hidden = s.id !== `aba-${aba}`;
  history.replaceState(null, '', `#${aba}`);
  if (aba === 'assistente') carregarStatusPdv();
}

async function carregarStatusPdv() {
  const p = await api('/api/pdv').catch(() => null);
  const el = $('#pdv-status');
  $('#teste-numero').hidden = !p?.ligado;
  if (!p?.ligado) return (el.hidden = true);
  el.hidden = false;
  el.classList.toggle('fora', !p.conectado);
  el.textContent = p.conectado
    ? `Zoom PDV conectado: ${p.produtos} produtos e ${p.consertos} consertos em andamento. A assistente consulta preços, estoque e o andamento das OS direto do PDV.`
    : `Zoom PDV não encontrado em ${p.endereco}. Abra o PDV neste computador para a assistente consultar preços e consertos.${p.produtos ? ' Enquanto isso, ela usa a última leitura.' : ''}`;
}
for (const b of document.querySelectorAll('.aba')) b.addEventListener('click', () => irPara(b.dataset.aba));

// ---------- App ----------

async function iniciarApp() {
  const { empresa, whatsapp, numerosLiberados } = await api('/api/me');
  estado.empresa = empresa;
  estado.whatsapp = whatsapp;
  estado.liberados = numerosLiberados || [];
  $('#tela-entrada').hidden = true;
  $('#tela-app').hidden = false;
  $('#nome-empresa').textContent = empresa.nome;
  preencherConfig();
  renderWhatsapp();
  await carregarConversas();
  conectarEventos();
  const inicial = location.hash.slice(1);
  irPara(['conversas', 'conexao', 'assistente'].includes(inicial) ? inicial : whatsapp.status === 'conectado' ? 'conversas' : 'conexao');
}

function conectarEventos() {
  estado.eventos?.close();
  const fonte = new EventSource('/api/eventos');
  estado.eventos = fonte;
  fonte.onmessage = (ev) => {
    const { tipo, dados } = JSON.parse(ev.data);
    if (tipo === 'whatsapp') {
      estado.whatsapp = dados;
      renderWhatsapp();
    }
    if (tipo === 'mensagem') {
      atualizarConversaLocal(dados.conversa);
      if (estado.aberta === dados.conversa.id) {
        adicionarMensagem($('#mensagens'), dados.mensagem);
        if (dados.mensagem.origem === 'cliente') api(`/api/conversas/${dados.conversa.id}/mensagens`).catch(() => {});
      }
    }
    if (tipo === 'respondidas' && estado.aberta === dados.conversaId) marcarRespondidas(dados.ids);
    if (tipo === 'conversa') {
      atualizarConversaLocal(dados.conversa);
      if (dados.aviso) avisar(dados.aviso, true);
    }
  };
}

// ---------- Conversas ----------

async function carregarConversas() {
  const { conversas } = await api('/api/conversas');
  estado.conversas = conversas;
  renderLista();
}

function atualizarConversaLocal(c) {
  const i = estado.conversas.findIndex((x) => x.id === c.id);
  if (estado.aberta === c.id) c.nao_lidas = 0;
  if (i >= 0) estado.conversas.splice(i, 1);
  estado.conversas.unshift(c);
  renderLista();
  if (estado.aberta === c.id) renderTopoChat(c);
}

// Mesma regra do servidor: DDD + 8 últimos dígitos.
function chaveTelefone(t) {
  let d = String(t || '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  return d.length < 10 ? null : d.slice(0, 2) + d.slice(-8);
}
const iaLiberada = (c) => !estado.liberados?.length || estado.liberados.includes(chaveTelefone(c.telefone));

function renderLista() {
  const soHumano = $('#filtro-humano').checked;
  const lista = estado.conversas.filter((c) => !soHumano || c.precisa_humano);
  const ul = $('#lista-conversas');
  ul.replaceChildren(
    ...lista.map((c) =>
      el(
        'li',
        {},
        el(
          'button',
          {
            class: `item-conversa${c.precisa_humano ? ' humano' : ''}`,
            'aria-current': estado.aberta === c.id ? 'true' : null,
            onclick: () => abrirConversa(c.id),
          },
          el('strong', {}, nomeContato(c)),
          el('span', { class: 'hora' }, hora(c.ultima_msg_em)),
          el('span', { class: 'previa' }, c.ultima_msg || ''),
          c.precisa_humano
            ? el('span', { class: 'etiqueta humano' }, 'Precisa de você')
            : !iaLiberada(c)
              ? el('span', { class: 'etiqueta pausada', title: 'A assistente está liberada só para alguns números (IA_SO_NUMEROS no .env).' }, 'Só equipe')
              : c.ia_pausada
                ? el('span', { class: 'etiqueta pausada' }, 'Assistente pausada')
                : null,
          c.sem_resposta ? el('span', { class: 'etiqueta falta' }, `${c.sem_resposta} sem resposta`) : null,
          c.nao_lidas ? el('span', { class: 'etiqueta nova' }, `${c.nao_lidas} nova${c.nao_lidas > 1 ? 's' : ''}`) : null
        )
      )
    )
  );
  $('#lista-vazia').hidden = estado.conversas.length > 0;
  const pendentes = estado.conversas.filter((c) => c.precisa_humano).length;
  $('#contador-humano').hidden = !pendentes;
  $('#contador-humano').textContent = pendentes;
}
$('#filtro-humano').addEventListener('change', renderLista);

async function abrirConversa(id) {
  estado.aberta = id;
  const { conversa, mensagens } = await api(`/api/conversas/${id}/mensagens`);
  $('#chat-vazio').hidden = true;
  $('#chat-aberto').hidden = false;
  $('#aba-conversas').classList.add('com-chat');
  renderTopoChat(conversa);
  const ol = $('#mensagens');
  ol.replaceChildren();
  mensagens.forEach((m) => adicionarMensagem(ol, m, false));
  ol.scrollTop = ol.scrollHeight;
  const i = estado.conversas.findIndex((x) => x.id === id);
  if (i >= 0) estado.conversas[i] = { ...conversa, nao_lidas: 0 };
  renderLista();
  $('#texto-enviar').focus();
}

function renderTopoChat(c) {
  $('#chat-nome').textContent = nomeContato(c);
  $('#chat-telefone').textContent = c.telefone && c.nome ? formatarTelefone(c.telefone) : '';
  $('#faixa-humano').hidden = !c.precisa_humano;
  const b = $('#alternar-ia');
  b.textContent = c.ia_pausada ? 'Reativar assistente' : 'Assumir conversa';
  b.className = c.ia_pausada ? 'botao primario' : 'botao';
}

$('#alternar-ia').addEventListener('click', async () => {
  const c = estado.conversas.find((x) => x.id === estado.aberta);
  if (!c) return;
  const { conversa } = await api(`/api/conversas/${c.id}/ia`, { metodo: 'POST', corpo: { pausada: !c.ia_pausada } });
  atualizarConversaLocal(conversa);
  avisar(conversa.ia_pausada ? 'Você assumiu a conversa. A assistente não vai responder este cliente.' : 'Assistente reativada nesta conversa.');
});

$('#voltar-lista').addEventListener('click', () => {
  estado.aberta = null;
  $('#aba-conversas').classList.remove('com-chat');
  renderLista();
});

const ROTULO = { cliente: 'Cliente', ia: 'Assistente', humano: 'Equipe' };
// Checklist: cada mensagem do cliente mostra se já foi respondida.
function marcaResposta(respondida) {
  return el('span', { class: `check ${respondida ? 'ok' : 'falta'}` }, respondida ? ' · ✓ respondida' : ' · ○ sem resposta');
}
function marcarRespondidas(ids) {
  for (const id of ids || []) {
    const marca = document.querySelector(`#mensagens li[data-id="${id}"] .check`);
    if (marca) marca.replaceWith(marcaResposta(true));
  }
}
function adicionarMensagem(ol, m, rolar = true) {
  const li = el(
    'li',
    { class: `msg ${m.origem}`, 'data-id': m.id ?? null },
    el('div', { class: 'balao' }, m.texto),
    el(
      'span',
      { class: 'meta' },
      `${ROTULO[m.origem]}${m.criado_em ? ' · ' + hora(m.criado_em) : ''}`,
      m.origem === 'cliente' && m.id ? marcaResposta(!!m.respondida_em) : null
    )
  );
  ol.append(li);
  if (rolar) ol.scrollTop = ol.scrollHeight;
  return li;
}

enviarComEnter($('#texto-enviar'), $('#form-enviar'));
$('#form-enviar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const t = $('#texto-enviar');
  const texto = t.value.trim();
  if (!texto || !estado.aberta) return;
  t.value = '';
  crescerTextarea(t);
  try {
    const { conversa, mensagem, respondidas } = await api(`/api/conversas/${estado.aberta}/enviar`, { metodo: 'POST', corpo: { texto } });
    adicionarMensagem($('#mensagens'), mensagem);
    marcarRespondidas(respondidas);
    atualizarConversaLocal(conversa);
  } catch (err) {
    t.value = texto;
    avisar(err.message, true);
  }
});

// ---------- Conexão ----------

function renderWhatsapp() {
  const { status, qr, numero } = estado.whatsapp;
  const caixa = $('#caixa-qr');
  const ponto = $('#ponto-wa');
  ponto.className = `ponto${status === 'conectado' ? ' ligado' : status === 'desconectado' ? '' : ' atencao'}`;

  const conectado = status === 'conectado';
  $('#conexao-titulo').textContent = conectado ? 'WhatsApp conectado' : 'Conecte o WhatsApp da empresa';
  $('#passos').hidden = conectado;
  $('#conexao-nota').textContent = conectado
    ? 'A assistente já está respondendo as mensagens que chegam neste número. Você pode acompanhar tudo em Conversas.'
    : 'Use um número dedicado ao atendimento. Evite enviar mensagens em massa: isso pode bloquear o número.';
  $('#conectar').hidden = status !== 'desconectado';
  $('#desconectar').hidden = status === 'desconectado';
  $('#desconectar').textContent = conectado ? 'Desconectar número' : 'Cancelar';

  if (status === 'qr' && qr) caixa.replaceChildren(el('img', { src: qr, alt: 'QR Code para conectar o WhatsApp' }));
  else if (conectado) caixa.replaceChildren(el('div', {}, el('p', {}, 'Número conectado'), el('p', { class: 'numero' }, numero ? formatarTelefone(numero) : '')));
  else if (status === 'conectando' || status === 'reconectando')
    caixa.replaceChildren(el('div', { class: 'carregando', role: 'img', 'aria-label': 'Conectando' }));
  else caixa.replaceChildren(el('p', {}, 'Clique em Gerar QR Code para começar.'));
}

$('#conectar').addEventListener('click', async () => {
  try {
    estado.whatsapp = await api('/api/whatsapp/conectar', { metodo: 'POST' });
    renderWhatsapp();
  } catch (err) {
    avisar(err.message, true);
  }
});

$('#desconectar').addEventListener('click', async () => {
  if (estado.whatsapp.status === 'conectado' && !confirm('Desconectar este número? A assistente para de responder até você conectar de novo.')) return;
  estado.whatsapp = await api('/api/whatsapp/desconectar', { metodo: 'POST' });
  renderWhatsapp();
});

// ---------- Assistente ----------

const CAMPOS = ['nome', 'nome_assistente', 'base_conhecimento', 'instrucoes', 'msg_transferencia'];

function preencherConfig() {
  const f = $('#form-config');
  for (const c of CAMPOS) f.elements[c].value = estado.empresa[c] || '';
  f.elements.ia_ativa.checked = estado.empresa.ia_ativa;
}

function lerConfig() {
  const f = $('#form-config');
  const dados = Object.fromEntries(CAMPOS.map((c) => [c, f.elements[c].value]));
  dados.ia_ativa = f.elements.ia_ativa.checked;
  return dados;
}

$('#form-config').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const { empresa } = await api('/api/config', { metodo: 'PUT', corpo: lerConfig() });
    estado.empresa = empresa;
    $('#nome-empresa').textContent = empresa.nome;
    $('#config-status').textContent = 'Alterações salvas.';
    setTimeout(() => ($('#config-status').textContent = ''), 3000);
  } catch (err) {
    avisar(err.message, true);
  }
});

// O interruptor salva na hora: ligar/desligar a assistente não deve esperar o botão.
$('#form-config').elements.ia_ativa.addEventListener('change', async (e) => {
  const ativa = e.target.checked;
  const { empresa } = await api('/api/config', { metodo: 'PUT', corpo: { ia_ativa: ativa } });
  estado.empresa = empresa;
  avisar(ativa ? 'Assistente ligada. Ela vai responder os clientes.' : 'Assistente desligada. Nenhum cliente recebe resposta automática.');
});

enviarComEnter($('#texto-teste'), $('#form-teste'));
$('#form-teste').addEventListener('submit', async (e) => {
  e.preventDefault();
  const t = $('#texto-teste');
  const texto = t.value.trim();
  if (!texto) return;
  t.value = '';
  crescerTextarea(t);
  const ol = $('#mensagens-teste');
  estado.teste.push({ origem: 'cliente', texto });
  adicionarMensagem(ol, { origem: 'cliente', texto });
  const pensando = adicionarMensagem(ol, { origem: 'ia', texto: 'Digitando…' });
  pensando.classList.add('pensando');
  try {
    const r = await api('/api/simulador', { metodo: 'POST', corpo: { historico: estado.teste, config: lerConfig(), telefone: $('#telefone-teste').value } });
    pensando.remove();
    if (r.texto) {
      estado.teste.push({ origem: 'ia', texto: r.texto });
      adicionarMensagem(ol, { origem: 'ia', texto: r.texto });
    }
    if (r.transferir) {
      ol.append(el('li', { class: 'sistema' }, `Aqui a conversa iria para a sua equipe. Motivo: ${r.motivo || 'não informado'}`));
      ol.scrollTop = ol.scrollHeight;
    }
  } catch (err) {
    pensando.remove();
    estado.teste.pop();
    ol.append(el('li', { class: 'sistema' }, err.message));
  }
});

$('#limpar-teste').addEventListener('click', () => {
  estado.teste = [];
  $('#mensagens-teste').replaceChildren();
});

// ---------- Início ----------

iniciarApp().catch(() => mostrarEntrada());
