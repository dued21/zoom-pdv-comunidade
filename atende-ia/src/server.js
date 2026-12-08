import fs from 'node:fs';
if (fs.existsSync('.env')) process.loadEnvFile('.env');

const express = (await import('express')).default;
const path = await import('node:path');
const { fileURLToPath } = await import('node:url');
const db = await import('./db.js');
const auth = await import('./auth.js');
const wa = await import('./whatsapp.js');
const { receberMensagem, agendarResposta, NUMEROS_LIBERADOS } = await import('./bot.js');
const { gerarResposta, provedorAtual } = await import('./ia.js');
const { barramento } = await import('./eventos.js');
const pdv = await import('./pdv.js');

const app = express();
const aqui = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(aqui, '..', 'public')));

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Usado pelo Zoom PDV para saber se o painel está ligado (não mostra dado nenhum).
app.get('/api/ping', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.json({ app: 'atende-ia' });
});

// ---------- Conta ----------

app.post('/api/cadastro', (req, res) => {
  const nome = String(req.body?.nome || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const senha = String(req.body?.senha || '');
  if (!nome) return res.status(400).json({ erro: 'Informe o nome da empresa.' });
  if (!EMAIL_VALIDO.test(email)) return res.status(400).json({ erro: 'E-mail inválido.' });
  if (senha.length < 6) return res.status(400).json({ erro: 'A senha precisa ter pelo menos 6 caracteres.' });
  if (db.buscarEmpresaPorEmail(email)) return res.status(409).json({ erro: 'Já existe uma conta com este e-mail.' });

  const empresa = db.criarEmpresa({ nome, email, senhaHash: auth.hashSenha(senha) });
  auth.definirCookie(res, auth.criarToken(empresa.id));
  res.json({ empresa: db.empresaPublica(empresa) });
});

app.post('/api/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const empresa = db.buscarEmpresaPorEmail(email);
  if (!empresa || !auth.conferirSenha(String(req.body?.senha || ''), empresa.senha_hash)) {
    return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
  }
  auth.definirCookie(res, auth.criarToken(empresa.id));
  res.json({ empresa: db.empresaPublica(empresa) });
});

app.post('/api/logout', (req, res) => {
  auth.limparCookie(res);
  res.json({ ok: true });
});

// Tudo abaixo exige login
app.use('/api', auth.exigirLogin);

app.get('/api/me', (req, res) => {
  const empresa = db.buscarEmpresa(req.empresaId);
  if (!empresa) return res.status(401).json({ erro: 'Conta não encontrada.' });
  res.json({ empresa: db.empresaPublica(empresa), whatsapp: wa.statusWhatsapp(req.empresaId), numerosLiberados: NUMEROS_LIBERADOS });
});

app.put('/api/config', (req, res) => {
  const b = req.body || {};
  if (b.nome !== undefined && !String(b.nome).trim()) return res.status(400).json({ erro: 'O nome não pode ficar vazio.' });
  const empresa = db.atualizarConfig(req.empresaId, b);
  res.json({ empresa: db.empresaPublica(empresa) });
});

// ---------- WhatsApp ----------

app.post('/api/whatsapp/conectar', async (req, res) => {
  try {
    res.json(await wa.conectar(req.empresaId));
  } catch (e) {
    console.error(e);
    res.status(500).json({ erro: 'Não foi possível iniciar a conexão com o WhatsApp.' });
  }
});

app.post('/api/whatsapp/desconectar', async (req, res) => {
  await wa.desconectar(req.empresaId);
  res.json(wa.statusWhatsapp(req.empresaId));
});

// ---------- Conversas ----------

function conversaDaEmpresa(req, res) {
  const c = db.buscarConversa(Number(req.params.id));
  if (!c || c.empresa_id !== req.empresaId) {
    res.status(404).json({ erro: 'Conversa não encontrada.' });
    return null;
  }
  return c;
}

app.get('/api/conversas', (req, res) => {
  res.json({ conversas: db.listarConversas(req.empresaId) });
});

app.get('/api/conversas/:id/mensagens', (req, res) => {
  const c = conversaDaEmpresa(req, res);
  if (!c) return;
  db.zerarNaoLidas(c.id);
  res.json({ conversa: db.buscarConversa(c.id), mensagens: db.listarMensagens(c.id) });
});

app.post('/api/conversas/:id/enviar', async (req, res) => {
  const c = conversaDaEmpresa(req, res);
  if (!c) return;
  const texto = String(req.body?.texto || '').trim();
  if (!texto) return res.status(400).json({ erro: 'Digite uma mensagem.' });
  try {
    await wa.enviarTexto(req.empresaId, c.jid, texto);
  } catch (e) {
    return res.status(409).json({ erro: e.message });
  }
  // Quem responde manualmente assume a conversa: a IA pausa até ser reativada.
  const msg = db.salvarMensagem(c.id, 'humano', texto);
  const respondidas = db.marcarRespondidas(c.id);
  const conversa = db.definirPausa(c.id, true, false);
  res.json({ conversa, mensagem: msg, respondidas });
});

app.post('/api/conversas/:id/ia', (req, res) => {
  const c = conversaDaEmpresa(req, res);
  if (!c) return;
  const pausada = !!req.body?.pausada;
  const conversa = db.definirPausa(c.id, pausada, pausada ? c.precisa_humano : false);
  // Reativou e o cliente foi o último a escrever: a assistente responde já.
  if (!pausada && db.listarMensagens(c.id, 1).at(-1)?.origem === 'cliente') agendarResposta(req.empresaId, c.id);
  res.json({ conversa });
});

app.get('/api/pdv', async (req, res) => res.json(await pdv.statusPdv()));

// ---------- Simulador (testar a IA sem WhatsApp) ----------

app.post('/api/simulador', async (req, res) => {
  const historico = Array.isArray(req.body?.historico) ? req.body.historico : [];
  const limpo = historico
    .filter((m) => m && ['cliente', 'ia', 'humano'].includes(m.origem) && typeof m.texto === 'string' && m.texto.trim())
    .slice(-40);
  const empresa = db.buscarEmpresa(req.empresaId);
  // Permite testar com a configuração ainda não salva
  const rascunho = { ...empresa, ...pick(req.body?.config || {}, ['nome_assistente', 'instrucoes', 'base_conhecimento', 'msg_transferencia']) };
  try {
    const telefone = String(req.body?.telefone || '').replace(/\D/g, '');
    res.json(await gerarResposta(rascunho, limpo, await pdv.contextoPdv(telefone)));
  } catch (e) {
    console.error('[simulador]', e?.status, e?.message);
    const chave = provedorAtual() === 'nvidia' ? 'NVIDIA_API_KEY' : 'ANTHROPIC_API_KEY';
    const motivo = e?.status === 429 ? 'Limite de uso da IA atingido. Espere um minuto e tente de novo.' : `A IA não respondeu. Confira a ${chave} no arquivo .env.`;
    res.status(502).json({ erro: motivo });
  }
});

function pick(obj, chaves) {
  return Object.fromEntries(chaves.filter((k) => typeof obj[k] === 'string').map((k) => [k, obj[k]]));
}

// ---------- Eventos em tempo real (SSE) ----------

app.get('/api/eventos', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write(`data: ${JSON.stringify({ tipo: 'whatsapp', dados: wa.statusWhatsapp(req.empresaId) })}\n\n`);
  const canal = `empresa:${req.empresaId}`;
  const enviar = (evento) => res.write(`data: ${JSON.stringify(evento)}\n\n`);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  barramento.on(canal, enviar);
  req.on('close', () => {
    clearInterval(ping);
    barramento.off(canal, enviar);
  });
});

// ---------- Inicialização ----------

wa.definirHandlerMensagens(receberMensagem);

const PORTA = Number(process.env.PORT || 3000);
const servidor = app.listen(PORTA, '127.0.0.1', () => {
  console.log(`AtendeIA rodando em http://localhost:${PORTA}`);
  const chave = provedorAtual() === 'nvidia' ? 'NVIDIA_API_KEY' : 'ANTHROPIC_API_KEY';
  console.log(`IA: ${provedorAtual()}`);
  if (!process.env[chave]) console.warn(`Aviso: ${chave} não definida no .env. A IA não vai responder.`);
  wa.restaurarSessoes();
});
servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.log(`A porta ${PORTA} já está em uso: o AtendeIA provavelmente já está ligado.`);
  else console.error(e);
  process.exit(1);
});
