// Zoom PDV Comunidade, com dados locais em SQLite.
// Não precisa de nenhum pacote extra: só o Node.js.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORTA = +process.env.ZOOM_PORTA || 5270;
const LAN_MICROSCOPIO = process.env.ZOOM_MICRO_LAN === '1';
const RAIZ = __dirname;
const DADOS = process.env.ZOOM_DADOS || path.join(RAIZ, 'dados');
const BACKUPS = path.join(DADOS, 'backups');
const ARQ_CFG = path.join(DADOS, 'servidor.json');
const ESTATICOS = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/offline-pdv.js': ['offline-pdv.js', 'text/javascript; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/idioma-en.js': ['idioma-en.js', 'text/javascript; charset=utf-8'],
  '/idioma.js': ['idioma.js', 'text/javascript; charset=utf-8'],
  '/custo-estoque.js': ['custo-estoque.js', 'text/javascript; charset=utf-8'],
  '/resultado-loja.js': ['resultado-loja.js', 'text/javascript; charset=utf-8'],
  '/ajuda.js': ['ajuda.js', 'text/javascript; charset=utf-8'],
  '/gestao-ui.js': ['gestao-ui.js', 'text/javascript; charset=utf-8'],
  '/peliculas.js': ['peliculas.js','text/javascript; charset=utf-8'],
  '/capinhas.js': ['capinhas.js','text/javascript; charset=utf-8'],
  '/peliculas-ui.js': ['peliculas-ui.js','text/javascript; charset=utf-8'],
  '/peliculas-exportar.js': ['peliculas-exportar.js','text/javascript; charset=utf-8'],
  '/balcao-ui.js': ['balcao-ui.js', 'text/javascript; charset=utf-8'],
  '/crediario-loja.js': ['crediario-loja.js', 'text/javascript; charset=utf-8'],
  '/microscopio.js': ['microscopio.js', 'text/javascript; charset=utf-8'],
  '/microscopio/ao-vivo': ['microscopio-ao-vivo.html', 'text/html; charset=utf-8'],
  '/microscopio-ao-vivo.js': ['microscopio-ao-vivo.js', 'text/javascript; charset=utf-8'],
  '/reparos.js': ['reparos.js', 'text/javascript; charset=utf-8'],
  '/reparos-dados.json': ['reparos-dados.json', 'application/json; charset=utf-8'],
  '/reparos-iphone.js': ['reparos-iphone.js', 'text/javascript; charset=utf-8'],
  '/reparos-iphone.json': ['reparos-iphone.json', 'application/json; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icone.svg': ['icone.svg', 'image/svg+xml'],
};

fs.mkdirSync(BACKUPS, { recursive: true });
// diagnóstico de celular pelo USB. A página de testes abre no celular do cliente por outra porta,
// só acessível pelo cabo (adb reverse), sem nenhum acesso aos dados da loja.
const PORTA_TESTE = PORTA + 1;
const diag = require('./diagnostico').criar({ raiz: RAIZ, portaTeste: PORTA_TESTE });
const iphone = require('./iphone').criar(RAIZ);
const buscarGuiasReparo = require('./reparos-busca').buscar;
const lerJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
function gravar(f, texto) {
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, texto);
  try { fs.renameSync(tmp, f); } catch (e) { fs.writeFileSync(f, texto); try { fs.unlinkSync(tmp); } catch (_) { } }
}

const cfg = lerJSON(ARQ_CFG) || {};
if (!cfg.chave || !cfg.bancoId) {
  cfg.chave ||= crypto.randomBytes(16).toString('hex');
  cfg.bancoId ||= crypto.randomUUID();
  gravar(ARQ_CFG, JSON.stringify(cfg, null, 2));
}

// banco de dados SQLite em dados\zoom-pdv.db (traz o estado.json antigo sozinho na primeira vez)
const db = require('./banco').criar({ dados: DADOS, backups: BACKUPS });
const { validarAgendaCartao } = require('./resultado-loja');
const segredosOS = require('./segredos-os').criar(path.join(DADOS, 'segredos-os.pem'));
const salvarEstado = (state, operacao, operador, complemento) => {
  segredosOS.proteger(state, db.state, operador);
  db.salvar(state, operacao, complemento);
};
const peliculas = require('./peliculas-db').criar(db, BACKUPS, salvarEstado);
function limparSenhasOS() {
  if (!segredosOS.precisaLimpar(db.state)) return;
  try { salvarEstado(structuredClone(db.state)); }
  catch (e) { console.error('Não foi possível atualizar os segredos da assistência:', e.message); }
}
limparSenhasOS();
setInterval(limparSenhasOS, 60000).unref();
const estoqueConfirmado = operador => permissoes.custosOperacionais(db.state, operador, Object.fromEntries(
  (operador?.papel === 'estoque' ? ['reservasEstoque', 'unidadesSeriais'] : ['carrinhos', 'reservasEstoque', 'unidadesSeriais'])
    .map(campo => [campo, db.state?.[campo] || []])
));
const respostaEstado = operador => JSON.stringify({
  rev: db.rev, bancoId: cfg.bancoId, escopo: permissoes.escopoEstado(db.state, operador),
  operadorId: operador?.id ?? null, state: permissoes.camposPublicos(segredosOS.estadoPublico(db.state), operador),
});
const fiscalLoja = require('./fiscal-loja').criar({
  bancoId: cfg.bancoId, token: process.env.ZOOM_FOCUS_NFE_TOKEN_HOMOLOG,
  lerPerfil: () => lerJSON(path.join(DADOS, 'fiscal-homologacao.json')),
  lerEstado: () => db.state, salvarEstado,
});
// cópia na nuvem (Google Drive / OneDrive) e início com o Windows
// fotos dos produtos: arquivos em dados\fotos, com nome aleatório; o produto guarda só o nome do arquivo
const FOTOS = path.join(DADOS, 'fotos');
const FOTOS_OS = path.join(DADOS, 'os-fotos');
const COMPROVANTES = path.join(DADOS, 'comprovantes');
fs.mkdirSync(FOTOS, { recursive: true });
fs.mkdirSync(FOTOS_OS, { recursive: true });
fs.mkdirSync(COMPROVANTES, { recursive: true });
const FOTO_NOME = /^[a-f0-9]{24}\.(webp|jpg|png)$/;
function tipoFoto(buf) {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpg';
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504E47) return 'png';
  return null;
}
const TAMANHO_COMPROVANTE = 4 * 1024 * 1024;
function guardarComprovante(base64, gravarReferencia) {
  if (typeof base64 !== 'string') throw new operacoesLoja.ErroOperacao(400, 'Escolha um arquivo.');
  const arquivo = Buffer.from(base64, 'base64');
  if (!arquivo.length || arquivo.length > TAMANHO_COMPROVANTE) {
    throw new operacoesLoja.ErroOperacao(413, 'O comprovante pode ter até 4 MB.');
  }
  const pdf = arquivo.subarray(0, 5).toString('ascii') === '%PDF-' && arquivo.subarray(-2048).includes(Buffer.from('%%EOF'));
  const ext = pdf ? 'pdf' : tipoFoto(arquivo);
  if (!ext) throw new operacoesLoja.ErroOperacao(422, 'Escolha um PDF, PNG, JPG ou WebP.');
  const nome = crypto.randomBytes(12).toString('hex') + '.' + ext;
  const destino = path.join(COMPROVANTES, nome);
  const comprovante = { nome, data: new Date().toISOString() };
  fs.writeFileSync(destino, arquivo, { flag: 'wx' });
  try { gravarReferencia(comprovante); }
  catch (e) { fs.unlinkSync(destino); throw e; }
  return comprovante;
}
async function enviarComprovante(res, comprovante, rotulo = 'comprovante') {
  if (!/^[a-f0-9]{24}\.(pdf|jpg|png|webp)$/.test(comprovante?.nome || '')) return enviar(res, 404, { erro: 'Comprovante não encontrado.' });
  const arquivo = await fs.promises.readFile(path.join(COMPROVANTES, comprovante.nome)).catch(() => null);
  if (!arquivo) return enviar(res, 404, { erro: 'Arquivo do comprovante não encontrado.' });
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'attachment; filename="' + rotulo + '.' + comprovante.nome.split('.').at(-1) + '"' });
  return res.end(arquivo);
}
// ao ligar, apaga fotos que nenhum produto usa mais (só as com mais de 2 dias, para não pegar uma recém-enviada)
setTimeout(() => {
  try {
    const usadas = new Set(((db.state && db.state.produtos) || []).map(p => p.foto).filter(Boolean));
    for (const u of db.state?.unidadesSeriais || []) for (const foto of u.fichaSeminovo?.fotos || []) usadas.add(foto);
    for (const n of fs.readdirSync(FOTOS)) {
      if (!FOTO_NOME.test(n) || usadas.has(n)) continue;
      const f = path.join(FOTOS, n);
      if (Date.now() - fs.statSync(f).mtimeMs > 2 * 86400e3) fs.unlinkSync(f);
    }
  } catch (e) { console.error('Limpeza de fotos:', e.message); }
}, 20000).unref();
const protecao = require('./protecao').criar({ raiz: RAIZ, db, cfg, fotos: FOTOS, fotosOs: FOTOS_OS, comprovantes: COMPROVANTES,
  salvarCfg: () => gravar(ARQ_CFG, JSON.stringify(cfg, null, 2)) });
const restauro = require('./restauro').criar({ backups: BACKUPS, db, cfg, fotos: FOTOS, fotosOs: FOTOS_OS, comprovantes: COMPROVANTES,
  salvarCfg: () => gravar(ARQ_CFG, JSON.stringify(cfg, null, 2)) });
const driveBackup = require('./drive-backup').criar({ dados: DADOS, porta: PORTA, db, restauro });

// ---------- quem está pedindo ----------
const LOOP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function ehLocal(req) {
  // o próprio PC, acessando por localhost (o túnel também chega por localhost, mas com cabeçalhos da Cloudflare)
  const h = req.headers;
  if (!LOOP.has(req.socket.remoteAddress)) return false;
  if (h['cf-connecting-ip'] || h['cf-ray'] || h['x-forwarded-for']) return false;
  const host = String(h.host || '').toLowerCase();
  return host === `localhost:${PORTA}` || host === `127.0.0.1:${PORTA}`;
}
const autorizado = req => ehLocal(req);

const aparelhos = new Map();
function registrarAparelho(req) {
  const id = String(req.headers['x-aparelho'] || '').slice(0, 40); if (!id) return;
  const via = ehLocal(req) ? 'pc' : (req.headers['cf-connecting-ip'] ? 'internet' : 'wifi');
  let usuario = ''; try { usuario = decodeURIComponent(String(req.headers['x-usuario'] || '')).slice(0, 60); } catch (e) { }
  const ua = String(req.headers['user-agent'] || '');
  const tipo = /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) ? 'iPad' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : 'Navegador';
  aparelhos.set(id, { id, via, usuario, tipo, ip: req.headers['cf-connecting-ip'] || req.socket.remoteAddress, visto: Date.now() });
}

function ipsDaRede() {
  const out = [];
  for (const [nome, lista] of Object.entries(os.networkInterfaces())) {
    if (/vethernet|virtualbox|vmware|hyper-v|wsl|loopback|bluetooth/i.test(nome)) continue;
    for (const a of lista || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ ip: a.address, rede: nome });
  }
  const prio = ip => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  return out.sort((a, b) => prio(a.ip) - prio(b.ip));
}

// Um visor por servidor. A imagem fica só em memória e expira quando a câmera deixa de enviar.
const MICRO_ROTA = '/api/microscopio/ao-vivo';
const MICRO_LIMITE = 320 * 1024;
const ipDaLan = ip => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
let microSessao = null;
function microExpirar() {
  if (microSessao && microSessao.expira <= Date.now()) microSessao = null;
}
setInterval(microExpirar, 2000).unref();

async function microAoVivo(req, res) {
  const local = ehLocal(req);
  const h = req.headers;
  const metodo = req.method;
  if (metodo === 'GET') {
    const remoto = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if (h.forwarded || (!local && (!ipDaLan(remoto) || h['cf-connecting-ip'] || h['cf-ray'] || h['x-forwarded-for']))) {
      return enviar(res, 403, { erro: 'Acesso disponível apenas na rede local.' });
    }
  } else if (!local || h.forwarded || h['x-zoom'] !== '1') return enviar(res, 403, { erro: 'Abra o Zoom PDV no PC do microscópio.' });
  microExpirar();
  if (metodo === 'POST') {
    if (!LAN_MICROSCOPIO) return enviar(res, 409, { erro: 'Abra a opção Microscópio em rede na instalação do Zoom PDV Comunidade.' });
    const enderecos = ipsDaRede().filter(a => ipDaLan(a.ip) && !/tailscale|warp|wireguard|vpn|tunnel/i.test(a.rede))
      .map(a => ({ ip: a.ip, origem: 'http://' + a.ip + ':' + PORTA }));
    if (!enderecos.length) return enviar(res, 409, { erro: 'Conecte o PC ao Wi-Fi ou cabo da rede local.' });
    const codigo = crypto.randomBytes(16).toString('hex');
    microSessao = { codigo, expira: Date.now() + 15000, imagem: null, quadro: 0, visto: 0 };
    return enviar(res, 201, { codigo, enderecos });
  }
  if (!microSessao || h['x-micro-codigo'] !== microSessao.codigo) return enviar(res, 410, { erro: 'Transmissão encerrada.' });
  const sessao = microSessao;
  const semConteudo = () => { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); };
  if (metodo === 'DELETE') { microSessao = null; return semConteudo(); }
  if (metodo === 'GET') {
    sessao.visto = Date.now();
    if (!sessao.imagem || String(sessao.quadro) === h['x-micro-quadro']) return semConteudo();
    res.writeHead(200, {
      'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'X-Micro-Quadro': String(sessao.quadro),
    });
    return res.end(sessao.imagem);
  }
  if (metodo !== 'PUT') return enviar(res, 405, { erro: 'Método inválido.' });
  if (!(Number(h['content-length']) > 3 && Number(h['content-length']) <= MICRO_LIMITE)) return enviar(res, 413, { erro: 'Imagem fora do limite.' });
  const imagem = await lerBuffer(req, MICRO_LIMITE);
  if (microSessao !== sessao || sessao.expira <= Date.now()) return enviar(res, 410, { erro: 'Transmissão encerrada.' });
  if (tipoFoto(imagem) !== 'jpg') return enviar(res, 415, { erro: 'Imagem JPEG inválida.' });
  sessao.imagem = imagem;
  sessao.quadro++;
  sessao.expira = Date.now() + 8000;
  return enviar(res, 200, { assistindo: Date.now() - sessao.visto < 4000 });
}

// atendimento com IA no WhatsApp (pasta atende-ia): liga junto com o PDV real (não nos testes, que usam outra porta)
const whatsIA = require('./whatsapp-ia').criar({ raiz: RAIZ });
const LIGAR_WHATS_IA = PORTA === 5270 && process.env.ZOOM_WHATSAPP_IA === '1';
process.on('exit', () => whatsIA.parar());
['SIGINT', 'SIGTERM', 'SIGHUP'].forEach(s => process.on(s, () => process.exit(0)));

// ---------- HTTP ----------
function enviar(res, status, obj, extra = {}) {
  const corpo = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(corpo);
}
function lerBuffer(req, limite = 80 * 1024 * 1024) {
  return new Promise((ok, falha) => {
    const partes = []; let tam = 0;
    req.on('data', c => { tam += c.length; if (tam > limite) { falha(new Error('grande demais')); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', falha);
  });
}
const lerCorpo = async (req, limite) => (await lerBuffer(req, limite)).toString('utf8');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Private-Network': 'true' };
const operacoesLoja = require('./operacoes-loja');
const permissoes = require('./permissoes-loja');
const controle = permissoes.criarControle();
const pixIntegrado = require('./pix-integrado');
const cofreMP = require('./mp-cofre').criarCofre(DADOS);
function arquivoCaixa(token) {
  return path.join(DADOS,'mp-caixa-'+crypto.createHash('sha256').update(token).digest('hex').slice(0,24)+'.txt');
}
function caixaPresencial() {
  let id=process.env.ZOOM_MP_POS_ID;
  if (!id) {
    try { id=fs.readFileSync(arquivoCaixa(cofreMP.token()),'utf8').trim(); } catch { return ''; }
  }
  return /^[A-Za-z0-9]{1,40}$/.test(id) ? id : '';
}
const mercadoPago = () => {
  const credencial = cofreMP.token();
  return credencial ? pixIntegrado.adaptadorMercadoPago(credencial,globalThis.fetch,caixaPresencial()) : null;
};
const servicoPix = pixIntegrado.criarServicoPix({ estado: () => db.state, salvar: salvarEstado, integracao: mercadoPago });
const gestaoEstoque = require('./gestao-estoque');
const carrinhosLoja = require('./carrinhos-loja');
const seriesLoja = require('./series-loja');
const custoEstoque = require('./custo-estoque');
const crediarioLoja = require('./crediario-loja');
const operacoesEstoque = new Map([
  ['/api/loja/inventario/aplicar', gestaoEstoque.contagem],
  ['/api/loja/fornecedor', gestaoEstoque.salvarFornecedor],
  ['/api/loja/fornecedor/precos', gestaoEstoque.salvarPrecosFornecedor],
  ['/api/loja/compras/faltas', gestaoEstoque.salvarFalta],
  ['/api/loja/compras/criar', gestaoEstoque.criarPedido],
  ['/api/loja/compras/receber', gestaoEstoque.receberPedido],
  ['/api/loja/compras/cancelar', gestaoEstoque.cancelarPedido],
  ['/api/loja/compras/devolver', gestaoEstoque.devolverFornecedor],
  ['/api/loja/compras/credito', gestaoEstoque.baixarCreditoFornecedor],
]);
const atendimentoPublico = require('./portal-os').criarAtendimento({ estado: () => db.state, salvar: salvarEstado, lerCorpo,
  lerFoto: nome => fs.promises.readFile(path.join(FOTOS_OS, nome)) });
const PORTAL_LAN = LAN_MICROSCOPIO || process.env.ZOOM_PORTAL_LAN === '1';
const PORTAL_URL = (() => {
  try {
    const url = new URL(process.env.ZOOM_PORTAL_URL || '');
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return url.origin;
  } catch { }
  return '';
})();

async function apiOperacoesLoja(req, res, rota) {
  if (req.method !== 'POST') return enviar(res, 405, { erro: 'Método inválido.' });
  let corpo;
  const limite = rota === '/api/loja/peliculas/prever' ? 10 * 1024 * 1024 : ['/api/loja/despesas/comprovante', '/api/loja/pix/anexar'].includes(rota) ? 6 * 1024 * 1024 : 32768;
  try { corpo = JSON.parse(await lerCorpo(req, limite)); } catch { return enviar(res, 400, { erro: 'Pedido inválido.' }); }
  try {
    if (corpo?.bancoId !== cfg.bancoId) return enviar(res, 412, { erro: 'O banco mudou. Reabra o aplicativo.' });
    const sessao = req.headers['x-zoom-sessao'], aparelho = req.headers['x-aparelho'];
    if (rota === '/api/loja/sessao/iniciar') return enviar(res, 200, controle.iniciar(db.state, corpo.operadorId, corpo.pin, aparelho));
    if (rota === '/api/loja/sessao/sair') { controle.sair(sessao); return enviar(res, 200, { ok: true }); }
    const gerenciado = permissoes.ativa(db.state);
    const operador = gerenciado ? controle.sessao(db.state, sessao, aparelho) :
      permissoes.encontrarOperador(db.state, corpo.operadorId, corpo.pinOperador ?? corpo.pin);
    if (rota === '/api/loja/ajuda') {
      if (process.env.ZOOM_CHAT_CODEX !== '1') return enviar(res,503,{erro:'O responsável precisa ativar ZOOM_CHAT_CODEX no servidor.'});
      if (!operador || !['admin','vendedor','tecnico'].includes(operador.papel)) return enviar(res,403,{erro:'Entre no PDV.'});
      try { return enviar(res,200,{texto:await require('./chat.cjs')(corpo.pergunta)}); }
      catch(e){return enviar(res,503,{erro:e.message});}
    }
    if (rota === '/api/loja/pix/credencial') {
      if (!ehLocal(req) || req.headers.forwarded || req.headers.origin !== 'http://' + req.headers.host || operador.papel !== 'admin')
        return enviar(res,403,{erro:'Use o acesso de administrador no PC principal.'});
      if (['listarQR','vincularQR','criarQR','desligarQR'].includes(corpo.acao)) {
        const token=cofreMP.token();
        if (!token || process.env.ZOOM_MP_POS_ID) return enviar(res,409,{erro:'Confira a configuração do servidor.'});
        const arquivo=arquivoCaixa(token);
        if (corpo.acao==='desligarQR') fs.rmSync(arquivo,{force:true});
        else {
          const r=await pixIntegrado.caixaBalcao(token,corpo.acao,corpo.id);
          if (corpo.acao==='listarQR') return enviar(res,200,r);
          if (token!==cofreMP.token()) return enviar(res,409,{erro:'A conta mudou. Confira a configuração.'});
          const tmp=arquivo+'.'+crypto.randomUUID();
          fs.writeFileSync(tmp,r.id,{flag:'wx',mode:0o600});
          fs.renameSync(tmp,arquivo);
        }
        return enviar(res,200,{ok:true});
      }
      const resultado = corpo.acao === 'info' ? cofreMP.info() : await cofreMP.alterar(corpo.acao,corpo.token);
      if (!resultado.erro) Object.assign(resultado,{caixaQR:caixaPresencial(),fixoQR:!!process.env.ZOOM_MP_POS_ID});
      return enviar(res,resultado.erro ? 400 : 200,resultado);
    }
    if (rota.startsWith('/api/loja/peliculas/')) {
      try { return enviar(res,200,peliculas(rota.split('/').at(-1),corpo,operador)); }
      catch (e) { if (e.status === 422) return enviar(res,422,{erro:e.message}); throw e; }
    }
    if (gerenciado && operador.papel === 'estoque' &&
        (rota.startsWith('/api/loja/carrinhos/') || rota.startsWith('/api/loja/pix/'))) {
      return enviar(res, 403, { erro: 'Seu perfil não tem acesso ao atendimento do caixa.' });
    }
    if (rota === '/api/loja/os-foto/microscopio') {
      if (!['admin', 'tecnico'].includes(operador.papel)) return enviar(res, 403, { erro: 'Acesso reservado à assistência técnica.' });
      const { osId, fase, nome } = corpo;
      if (!['entrada', 'saida'].includes(fase) || typeof nome !== 'string' || !FOTO_NOME.test(nome) ||
          !fs.existsSync(path.join(FOTOS_OS, nome))) return enviar(res, 422, { erro: 'Foto ou etapa inválida.' });
      const novo = structuredClone(db.state);
      const os = (novo.os || []).find(o => o.id === osId);
      if (!os || ['Entregue', 'Cancelada'].includes(os.status)) return enviar(res, 409, { erro: 'A OS não está aberta para receber fotos.' });
      os.fotos ||= {};
      const fotos = os.fotos[fase] ||= [];
      if (fotos.some(f => f.nome === nome)) return enviar(res, 200, { rev: db.rev });
      if (fotos.length >= 8) return enviar(res, 409, { erro: 'O limite desta etapa é de oito fotos.' });
      if (novo.os.some(o => ['entrada', 'saida'].some(etapa => o.fotos?.[etapa]?.some(f => f.nome === nome)))) {
        return enviar(res, 409, { erro: 'Esta foto já foi anexada a uma ordem.' });
      }
      const em = new Date().toISOString();
      fotos.push({ nome, em, fonte: 'microscopio', nota: typeof corpo.nota === 'string' ? corpo.nota.trim().slice(0, 240) : '' });
      salvarEstado(novo);
      return enviar(res, 200, { rev: db.rev });
    }
    if (rota === '/api/loja/os-senha/revelar') {
      if (!['admin', 'tecnico'].includes(operador.papel)) {
        return enviar(res, 403, { erro: 'A senha do aparelho está disponível para administração e assistência técnica.' });
      }
      const os = db.state?.os?.find(o => o.id === corpo.osId);
      const senha = segredosOS.acesso(os);
      if (!senha) return enviar(res, 404, { erro: 'A senha desta OS expirou, foi removida ou não foi registrada.' });
      const novo = structuredClone(db.state);
      operacoesLoja.registrarAuditoria(novo, 'Consulta de senha de aparelho', 'OS nº ' + os.num, operador, new Date().toISOString(), null, null);
      salvarEstado(novo);
      return enviar(res, 200, { senha });
    }
    if (rota === '/api/loja/autorizar') return enviar(res, 200, {
      autorizacao: controle.autorizar(db.state, operador, corpo.responsavelId, corpo.pinResponsavel, corpo.acao),
    });
    if (rota === '/api/loja/preco-minimo') {
      if (!['admin', 'vendedor', 'tecnico'].includes(operador.papel)) return enviar(res, 403, { erro: 'Seu perfil não pode consultar a venda.' });
      if (!/^[a-f0-9]{32}$/.test(corpo.checkoutId || '')) return enviar(res, 422, { erro: 'Carrinho inválido.' });
      const resultado = permissoes.precoMinimoVenda(db.state, corpo);
      if (!resultado) return enviar(res, 200, { ativo: false });
      const { descontoDisponivel, precisaAutorizar } = resultado;
      return enviar(res, 200, { ativo: true, descontoDisponivel, precisaAutorizar,
        acao: precisaAutorizar ? permissoes.acaoPisoVenda(corpo) : null,
        ...(operador.papel === 'admin' ? { detalhes: resultado } : {}) });
    }
    if (rota.startsWith('/api/loja/pix/')) {
      if (rota === '/api/loja/pix/listar') return enviar(res, 200, { cobrancas: servicoPix.listar(operador) });
      if (rota === '/api/loja/pix/criar') return enviar(res, 200, await servicoPix.criar(corpo, operador));
      if (rota === '/api/loja/pix/status') return enviar(res, 200, await servicoPix.status(corpo.id, operador, corpo));
      if (rota === '/api/loja/pix/anexar' || rota === '/api/loja/pix/baixar-comprovante') {
        const venda = db.state?.vendas?.find(v => v.id === corpo.vendaId);
        const indice = corpo.indice;
        if (!Number.isSafeInteger(indice) || indice < 0 || venda?.pagamentos?.[indice]?.forma !== 'pix') {
          return enviar(res, 404, { erro: 'Pagamento Pix não encontrado.' });
        }
        if (operador.papel !== 'admin' && (operador.papel === 'estoque' || venda.userId !== operador.id)) {
          return enviar(res, 403, { erro: 'Somente o operador da venda ou um administrador pode acessar este comprovante.' });
        }
        const id = String(venda.id) + ':' + indice;
        const anterior = db.state.comprovantesPix?.find(p => p.id === id);
        if (rota === '/api/loja/pix/baixar-comprovante') return enviarComprovante(res, anterior, 'comprovante-pix');
        if (venda.status !== 'ok') return enviar(res, 422, { erro: 'O comprovante só pode ser anexado a uma venda concluída.' });
        const comprovante = guardarComprovante(corpo.arquivo, arquivo => {
          const novo = structuredClone(db.state);
          const registros = (novo.comprovantesPix || []).filter(p => p.id !== id);
          registros.push({ ...arquivo, id, vendaId: venda.id, indice });
          novo.comprovantesPix = registros;
          operacoesLoja.registrarAuditoria(novo, 'Comprovante de Pix', 'Venda nº ' + venda.num, operador, arquivo.data,
            { anexado: Boolean(anterior) }, { anexado: true });
          salvarEstado(novo);
        });
        return enviar(res, 200, { rev: db.rev, comprovante });
      }
      return enviar(res, 404, { erro: 'Operação Pix não encontrada.' });
    }
    if (rota.startsWith('/api/loja/carrinhos/')) {
      const data = new Date().toISOString();
      if (rota === '/api/loja/carrinhos/listar') return enviar(res, 200, {
        registros: permissoes.custosOperacionais(db.state, operador, carrinhosLoja.carrinhosVisiveis(db.state, data)) });
      const novo = structuredClone(db.state);
      const contexto = { operador, data, aba: req.headers['x-zoom-aba'] };
      let registro;
      if (rota === '/api/loja/carrinhos/guardar') registro = carrinhosLoja.guardarCarrinho(novo, permissoes.custosOperacionais(db.state, operador, corpo), contexto);
      else if (rota === '/api/loja/carrinhos/retomar') registro = carrinhosLoja.retomarCarrinho(novo, corpo.id, contexto);
      else if (rota === '/api/loja/carrinhos/descartar') registro = carrinhosLoja.descartarCarrinho(novo, corpo.id, contexto);
      else return enviar(res, 404, { erro: 'Operação de carrinho não encontrada.' });
      salvarEstado(novo);
      return enviar(res, 200, { registro: permissoes.custosOperacionais(db.state, operador, registro), rev: db.rev });
    }
    const eDevolucao = /^\/api\/loja\/devolucao(?:\/(?:itens|previa))?$/.test(rota);
    if (operador.papel !== 'admin' && !(gerenciado && eDevolucao)) {
      return enviar(res, 403, { erro: 'Esta operação precisa de um administrador.' });
    }
    if (rota === '/api/loja/despesas/comprovante') {
      const despesa = db.state?.despesas?.find(d => d.id === corpo.despesaId);
      if (!despesa?.pago) return enviar(res, 422, { erro: 'Marque a conta como paga antes de anexar o comprovante.' });
      const comprovante = guardarComprovante(corpo.arquivo, arquivo => {
        const novo = structuredClone(db.state);
        const d = novo.despesas.find(d => d.id === despesa.id);
        d.comprovante = arquivo;
        operacoesLoja.registrarAuditoria(novo, 'Comprovante de despesa', d.desc, operador, arquivo.data,
          { anexado: !!despesa.comprovante }, { anexado: true });
        salvarEstado(novo);
      });
      return enviar(res, 200, { rev: db.rev, comprovante });
    }
    if (rota === '/api/loja/despesas/baixar-comprovante') {
      const comprovante = db.state?.despesas?.find(d => d.id === corpo.despesaId)?.comprovante;
      return enviarComprovante(res, comprovante);
    }
    if (rota.startsWith('/api/loja/fiscal/')) {
      const acao = rota.split('/').pop();
      if (!['situacao', 'consultar', 'emitir', 'xml', 'danfce'].includes(acao)) return enviar(res, 404, { erro: 'Operação fiscal não encontrada.' });
      const resposta = await fiscalLoja(acao, corpo.vendaId);
      if (!resposta.arquivo) {
        if (['xml', 'danfce'].includes(acao)) return enviar(res, 404, { erro: 'Documento fiscal não encontrado.' });
        return enviar(res, 200, resposta);
      }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': resposta.arquivo.length,
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'attachment; filename="' + resposta.nome + '"' });
      return res.end(resposta.arquivo);
    }
    if (rota === '/api/loja/permissoes') {
      const antes = permissoes.ativa(db.state);
      const novo = structuredClone(db.state);
      const politica = permissoes.salvarPolitica(novo, corpo, operador);
      salvarEstado(novo);
      if (antes !== politica.ativo) {
        const atual = politica.ativo && controle.sessao(novo, sessao, aparelho, false)?.id === operador.id ? sessao : undefined;
        controle.revogarTodas(atual);
      }
      return enviar(res, 200, { politica, rev: db.rev });
    }
    if (rota === '/api/loja/operador') {
      const anterior = db.state.users.find(u => u.id === corpo.id);
      const novo = structuredClone(db.state);
      const id = permissoes.editarUsuario(novo, corpo, operador);
      const atual = novo.users.find(u => u.id === id);
      const mudouAcesso = anterior && (anterior.pin !== atual.pin || anterior.papel !== atual.papel ||
        (anterior.ativo !== false) !== (atual.ativo !== false));
      const resumo = u => u ? { nome: u.nome, perfil: u.papel, ativo: u.ativo !== false } : null;
      operacoesLoja.registrarAuditoria(novo, mudouAcesso ? 'Permissão de operador alterada' : 'Cadastro de operador',
        'Operador nº ' + id, operador, new Date().toISOString(), resumo(anterior), resumo(atual));
      salvarEstado(novo);
      if (mudouAcesso) controle.revogarUsuario(id);
      return enviar(res, 200, { id, rev: db.rev });
    }
    if (rota === '/api/loja/auditoria') {
      const eventos = db.state.auditoria || [];
      const pagina = Number.isSafeInteger(corpo.pagina) ? Math.max(0, corpo.pagina) : 0;
      const fim = Math.max(0, eventos.length - pagina * 50);
      return enviar(res, 200, { eventos: eventos.slice(Math.max(0, fim - 50), fim).reverse(), anterior: pagina > 0, seguinte: fim > 50 });
    }
    if (rota === '/api/loja/devolucao/itens') {
      const { itens, anteriores } = operacoesLoja.modeloVenda(db.state, corpo.vendaId);
      return enviar(res, 200, permissoes.custosOperacionais(db.state, operador, { itens, anteriores }));
    }
    if (rota === '/api/loja/devolucao/previa') {
      const { total, pagamentos } = operacoesLoja.calcularDevolucao(db.state, corpo.vendaId, corpo.itens);
      return enviar(res, 200, { total, pagamentos });
    }
    const data = new Date().toISOString();
    if (rota === '/api/loja/inventario/catalogo') {
      return enviar(res, 200, { catalogo: gestaoEstoque.catalogoContagem(db.state), inventarios: (db.state.inventarios || []).slice(-30).reverse() });
    }
    const novo = structuredClone(db.state);
    if (rota === '/api/loja/series/importar-3utools' || rota === '/api/loja/series/cadastrar-seminovo') {
      if (Array.isArray(corpo.ficha?.fotos) && corpo.ficha.fotos.some(f => typeof f !== 'string' || !FOTO_NOME.test(f) || !fs.existsSync(path.join(FOTOS, f)))) {
        return enviar(res, 422, { erro: 'Uma foto da unidade está indisponível.' });
      }
      const registro = seriesLoja.importarRelatorio(novo, corpo, operador, data);
      salvarEstado(novo);
      return enviar(res, 200, { ...registro, rev: db.rev });
    }
    if (rota === '/api/loja/series/cadastrar') {
      const registros = seriesLoja.cadastrar(novo, corpo, operador, data);
      salvarEstado(novo);
      return enviar(res, 200, { registros, rev: db.rev });
    }
    if (rota === '/api/loja/series/perda') {
      const registro = seriesLoja.perda(novo, corpo, operador, data);
      const p = novo.produtos.find(p => p.id === registro.prodId);
      if (!p || p.estoque < 1) throw new operacoesLoja.ErroOperacao(409, 'Estoque insuficiente para baixar esta unidade.');
      const antes = p.estoque;
      custoEstoque.movimentar(p, -1);
      carrinhosLoja.conferirReservas(novo, data);
      (novo.mov ||= []).push({ id: operacoesLoja.proximo(novo, 'mov'), data, tipo: 'perda',
        prodId: p.id, nome: p.nome, qtd: -1, saldo: p.estoque, obs: registro.motivo, ref: registro.id, userId: operador.id });
      operacoesLoja.registrarAuditoria(novo, 'Baixa de unidade serializada', p.nome, operador, data,
        { estoque: antes }, { estoque: p.estoque, motivo: registro.motivo });
      salvarEstado(novo);
      return enviar(res, 200, { registro, rev: db.rev });
    }
    if (rota === '/api/loja/reserva/os') {
      const registro = carrinhosLoja.reservaOS(novo, corpo.osId, corpo.liberar === true, { operador, data });
      salvarEstado(novo);
      return enviar(res, 200, { registro, rev: db.rev });
    }
    const operacaoEstoque = operacoesEstoque.get(rota);
    if (operacaoEstoque) {
      const { registro, mudou } = operacaoEstoque(novo, corpo, { operador, data });
      if (mudou) {
        carrinhosLoja.conferirReservas(novo, data);
        seriesLoja.aplicarVendas(db.state, novo, data);
        salvarEstado(novo);
      }
      return enviar(res, 200, { registro, rev: db.rev });
    }
    if (rota === '/api/loja/devolucao') {
      const anterior = (novo.devolucoes || []).find(d => d.id === corpo.id);
      let prova;
      if (!anterior) {
        const previa = operacoesLoja.calcularDevolucao(novo, corpo.vendaId, corpo.itens);
        prova = controle.verificar(novo, operador, { tipo: 'devolucao', ref: String(corpo.vendaId) + '/' + corpo.id,
          valor: previa.total }, corpo.autorizacao);
      }
      const { registro, repetido } = operacoesLoja.registrarDevolucao(novo, corpo, operador, data);
      if (!repetido) {
        if (prova) registro.aprovadoPor = prova.responsavel.id;
        seriesLoja.aplicarDevolucao(novo, registro);
        salvarEstado(novo);
        controle.consumir([prova]);
      }
      return enviar(res, 200, { registro: permissoes.custosOperacionais(db.state, operador, registro), rev: db.rev });
    }
    if (rota === '/api/loja/os-link') {
      const token = operacoesLoja.criarPortal(novo, corpo.osId, operador, data);
      salvarEstado(novo);
      const ip = PORTAL_LAN && ipsDaRede().find(a => ipDaLan(a.ip) && !/tailscale|warp|wireguard|vpn|tunnel/i.test(a.rede))?.ip;
      const origem = PORTAL_URL || (ip ? `http://${ip}:${PORTA}` : `http://127.0.0.1:${PORTA}`);
      return enviar(res, 200, { url: origem + '/acompanhar/' + token, acesso: PORTAL_URL ? 'internet' : ip ? 'rede local' : 'somente neste PC', rev: db.rev });
    }
    if (rota === '/api/loja/os-link/revogar') {
      novo.portaisOS = (novo.portaisOS || []).filter(p => p.osId !== corpo.osId);
      salvarEstado(novo);
      return enviar(res, 200, { rev: db.rev });
    }
    return enviar(res, 404, { erro: 'Operação não encontrada.' });
  } catch (e) {
    if (e instanceof permissoes.AprovacaoNecessaria) return enviar(res, e.status, { erro: e.message, acao: e.acao });
    if (e instanceof operacoesLoja.ErroOperacao) return enviar(res, e.status, { erro: e.message });
    console.error('Operação de loja:', e.message);
    return enviar(res, 500, { erro: 'Não foi possível registrar a operação.' });
  }
}

async function api(req, res, rota) {
  const local = ehLocal(req);
  // usados pela página aberta direto do arquivo (file://) para achar o servidor e trazer os dados antigos
  if (rota === '/api/ping') return enviar(res, 200, { app: 'zoom-pdv', local, temDados: !!db.state }, CORS);
  if (rota === '/api/migrar' && req.method === 'OPTIONS') { res.writeHead(204, { ...CORS, 'Access-Control-Allow-Methods': 'POST' }); return res.end(); }
  if (rota === '/api/migrar' && req.method === 'POST') {
    if (!local || req.headers['x-zoom'] !== '1') return enviar(res, 403, { erro: 'só no computador' });
    const txt = await lerCorpo(req);
    if (db.state) return enviar(res, 200, { migrado: false }, CORS);
    let st; try { st = JSON.parse(txt); } catch (e) { return enviar(res, 400, { erro: 'json' }, CORS); }
    if (!st || !Array.isArray(st.produtos)) return enviar(res, 400, { erro: 'formato' }, CORS);
    try { salvarEstado(st); } catch (e) { return enviar(res, 500, { erro: 'gravar' }, CORS); }
    console.log('Dados do navegador trazidos para o servidor.');
    return enviar(res, 200, { migrado: true, rev: db.rev }, CORS);
  }

  if (!autorizado(req)) return enviar(res, 401, { erro: 'acesso negado' });
  // pedidos que mudam algo precisam do cabeçalho x-zoom (impede que outros sites mexam no PDV)
  if (req.method !== 'GET' && req.headers['x-zoom'] !== '1') return enviar(res, 403, { erro: 'cabeçalho' });
  registrarAparelho(req);
  if (rota.startsWith('/api/loja/')) return apiOperacoesLoja(req, res, rota);
  if (rota === '/api/os-chave' && req.method === 'GET') return enviar(res, 200, { chave: segredosOS.chavePublica() });
  if (rota === '/api/sistema-atualizacao' && req.method === 'GET') {
    return enviar(res, 200, require('./estado-atualizador')(local, req.headers['x-zoom-historico'] === '1'));
  }

  if (rota === '/api/pix-config' && req.method === 'GET') {
    const config = db.state?.config;
    return enviar(res, 200, { pix: config?.pix || {}, loja: { nome: config?.loja?.nome, cidade: config?.loja?.cidade }, integrado: Boolean(mercadoPago()), presencial: Boolean(caixaPresencial()) });
  }
  if (rota === '/api/rev' && req.method === 'GET') return enviar(res, 200, { rev: db.rev });
  if (rota === '/api/estado' && req.method === 'GET') {
    const operador = permissoes.ativa(db.state)
      ? controle.sessao(db.state, req.headers['x-zoom-sessao'], req.headers['x-aparelho'], false) : null;
    const escopo = permissoes.escopoEstado(db.state, operador);
    const etag = `"${cfg.bancoId}:${db.rev}:${escopo}:${operador?.id ?? ''}:2"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { 'Cache-Control': 'no-store', ETag: etag }); return res.end();
    }
    return enviar(res, 200, respostaEstado(operador), { ETag: etag });
  }
  if (rota === '/api/estado' && req.method === 'PUT') {
    let corpo; try { corpo = JSON.parse(await lerCorpo(req)); } catch (e) { return enviar(res, 400, { erro: 'json' }); }
    if (!corpo || !corpo.state || !Array.isArray(corpo.state.produtos)) return enviar(res, 400, { erro: 'formato' });
    if (corpo.bancoId != null && corpo.bancoId !== cfg.bancoId) return enviar(res, 412, { erro: 'banco diferente' });
    const ativo = permissoes.ativa(db.state);
    const operador = ativo ? controle.sessao(db.state, req.headers['x-zoom-sessao'], req.headers['x-aparelho'], false) : null;
    if (ativo && !operador) return enviar(res, 401, { erro: 'Entre novamente com o PIN para sincronizar.' });
    if (ativo && corpo.operadorId != null && corpo.operadorId !== operador.id) {
      return enviar(res, 403, { erro: 'As alterações pendentes pertencem a outro operador.' });
    }
    const ordensComSenha = Array.isArray(corpo.state.os) ? corpo.state.os.filter(o => {
      const a = o?.aparelho;
      return a && (a.senhaEnvelope || a.senhaRemover || a.senha || a.senhaPadrao?.length || a.senhaGuardada);
    }).map(o => o.id) : [];
    const senhasConfirmadas = () => {
      if (!ordensComSenha.length) return [];
      const ids = new Set(ordensComSenha);
      return (db.state?.os || []).filter(o => ids.has(o.id)).map(o => ({
        id: o.id, guardada: Boolean(o.aparelho?.senhaPrivada?.expira > Date.now()),
      }));
    };
    let operacao;
    if (corpo.operacao != null) {
      if (typeof corpo.operacao !== 'string' || !/^[a-f0-9]{32}$/.test(corpo.operacao)) return enviar(res, 400, { erro: 'operação inválida' });
      const hash = crypto.createHash('sha256').update(JSON.stringify(corpo)).digest('hex');
      const anterior = db.operacao(corpo.operacao);
      if (anterior) return anterior.hash === hash
        ? enviar(res, 200, { rev: anterior.rev, estoqueConfirmado: anterior.rev === db.rev ? estoqueConfirmado(operador) : undefined,
          senhasConfirmadas: anterior.rev === db.rev && operador?.papel !== 'estoque' ? senhasConfirmadas() : undefined })
        : enviar(res, 422, { erro: 'operação reutilizada' });
      operacao = { id: corpo.operacao, hash };
    }
    if (!corpo.forcar && corpo.baseRev !== db.rev) return enviar(res, 409, respostaEstado(operador));
    try {
      if (ativo && corpo.forcar && operador.papel !== 'admin') return enviar(res, 403, { erro: 'Somente um administrador pode restaurar um estado do banco.' });
      if (!ativo && corpo.state.config) corpo.state.config.controleOperadores = db.state?.config?.controleOperadores;
      const aprovacoes = permissoes.validarMudancas(db.state, corpo.state, operador, controle, corpo.aprovacoes);
      try {
        for (const caixa of corpo.state.caixas || []) {
          for (const forma of ['credito', 'debito']) {
            const registro = caixa.conciliacao?.[forma];
            if (registro && Object.hasOwn(registro, 'agenda')) validarAgendaCartao(registro.pendente, registro.agenda);
          }
        }
      } catch (e) {
        if (e instanceof RangeError) return enviar(res, 422, { erro: e.message });
        throw e;
      }
      const data = new Date().toISOString();
      if (corpo.forcar !== true) operacoesLoja.preservarRespostasPortal(db.state, corpo.state);
      operacoesLoja.aplicarAuditoria(db.state, corpo.state, operador?.id ?? corpo.operadorId, data);
      carrinhosLoja.aplicarVendas(db.state, corpo.state, { data, aba: req.headers['x-zoom-aba'] });
      seriesLoja.aplicarVendas(db.state, corpo.state, data);
      try { crediarioLoja.validarLimites(db.state, corpo.state, corpo.forcar === true); }
      catch (e) {
        if (e instanceof RangeError) return enviar(res, 422, { erro: e.message });
        throw e;
      }
      pixIntegrado.vincularPix(db.state, corpo.state);
      if (!corpo.forcar && Array.isArray(corpo.state.despesas)) {
        const anexos = new Map((db.state?.despesas || []).map(d => [d.id, d.comprovante]));
        for (const d of corpo.state.despesas) d.comprovante = anexos.get(d.id);
      }
      if (!corpo.forcar) corpo.state.documentosFiscais = db.state?.documentosFiscais;
      for (const a of aprovacoes) operacoesLoja.registrarAuditoria(corpo.state, 'Autorização de ' + a.acao.tipo,
        a.acao.ref, a.responsavel, data, { operador: operador.nome }, { total: a.acao.valor });
      salvarEstado(corpo.state, operacao, operador);
      controle.consumir(aprovacoes);
    } catch (e) {
      if (e instanceof permissoes.AprovacaoNecessaria) return enviar(res, e.status, { erro: e.message, acao: e.acao });
      if (e instanceof operacoesLoja.ErroOperacao) return enviar(res, e.status, { erro: e.message });
      console.error('Erro ao gravar no banco:', e.message);
      return enviar(res, 500, { erro: 'gravar' });
    }
    return enviar(res, 200, { rev: db.rev, estoqueConfirmado: estoqueConfirmado(operador),
      senhasConfirmadas: operador?.papel === 'estoque' ? [] : senhasConfirmadas() });
  }
  if ((rota === '/api/os-foto' || rota.startsWith('/api/os-foto/')) && permissoes.ativa(db.state)) {
    const operador = controle.sessao(db.state, req.headers['x-zoom-sessao'], req.headers['x-aparelho'], false);
    if (!operador) return enviar(res, 401, { erro: 'Entre como operador para acessar as fotos da assistência.' });
    if (!['admin', 'vendedor', 'tecnico'].includes(operador.papel)) {
      return enviar(res, 403, { erro: 'Seu perfil não tem acesso às fotos da assistência.' });
    }
  }
  // foto de produto (vale também pelo celular): o app já manda a imagem reduzida
  if (rota === '/api/foto' && req.method === 'POST') {
    let buf; try { buf = await lerBuffer(req, 4 * 1024 * 1024); } catch (e) { return enviar(res, 413, { erro: 'Foto grande demais' }); }
    const ext = tipoFoto(buf);
    if (!ext) return enviar(res, 400, { erro: 'Arquivo não é uma foto (use JPG, PNG ou WEBP)' });
    const nome = crypto.randomBytes(12).toString('hex') + '.' + ext;
    try { fs.writeFileSync(path.join(FOTOS, nome), buf); } catch (e) { return enviar(res, 500, { erro: 'Não foi possível gravar a foto' }); }
    return enviar(res, 200, { nome });
  }
  if (rota === '/api/os-foto' && req.method === 'POST') {
    const limite = 3 * 1024 * 1024;
    if (Number(req.headers['content-length']) > limite) return enviar(res, 413, { erro: 'A foto excede 3 MB.' });
    let buf; try { buf = await lerBuffer(req, limite); } catch (e) { return enviar(res, 413, { erro: 'A foto excede 3 MB.' }); }
    const ext = tipoFoto(buf), mime = { webp: 'image/webp', jpg: 'image/jpeg' }[ext];
    const completo = ext === 'webp' ? buf.length > 20 && buf.readUInt32LE(4) === buf.length - 8 :
      ext === 'jpg' && buf.length > 64 && buf.at(-2) === 0xFF && buf.at(-1) === 0xD9;
    if (!mime || mime !== req.headers['content-type'] || !completo) return enviar(res, 400, { erro: 'Envie uma foto JPEG ou WebP válida.' });
    const nome = crypto.randomBytes(12).toString('hex') + '.' + ext;
    try { fs.writeFileSync(path.join(FOTOS_OS, nome), buf, { flag: 'wx' }); }
    catch (e) { return enviar(res, 500, { erro: 'Não foi possível guardar a foto no computador da loja.' }); }
    return enviar(res, 201, { nome, em: new Date().toISOString() });
  }
  if (rota.startsWith('/api/os-foto/') && req.method === 'GET') {
    const nome = rota.slice('/api/os-foto/'.length);
    if (!FOTO_NOME.test(nome)) return enviar(res, 404, { erro: 'Foto não encontrada.' });
    let data;
    try { data = await fs.promises.readFile(path.join(FOTOS_OS, nome)); }
    catch (e) { return enviar(res, 404, { erro: 'Foto não encontrada.' }); }
    res.writeHead(200, {
      'Content-Type': { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }[nome.split('.').at(-1)],
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    return res.end(data);
  }

  // daqui para baixo, só no próprio computador da loja
  if (!local) return enviar(res, 403, { erro: 'só no computador da loja' });
  if (permissoes.ativa(db.state) && (rota === '/api/protecao' || rota.startsWith('/api/protecao/'))) {
    const operador = controle.sessao(db.state, req.headers['x-zoom-sessao'], req.headers['x-aparelho'], false);
    if (!operador) return enviar(res, 401, { erro: 'Entre como administrador para gerenciar a proteção do banco.' });
    if (operador.papel !== 'admin') return enviar(res, 403, { erro: 'A proteção do banco é restrita a administradores.' });
  }
  if (rota === '/api/info' && req.method === 'GET') {
    const agora = Date.now();
    for (const [k, a] of aparelhos) if (agora - a.visto > 30 * 60e3) aparelhos.delete(k);
    return enviar(res, 200, {
      chave: cfg.chave, porta: PORTA, ips: ipsDaRede(), nomePC: os.hostname(),
      aparelhos: [...aparelhos.values()].sort((a, b) => b.visto - a.visto).map(a => ({ ...a, haSeg: Math.round((agora - a.visto) / 1000) })),
      pasta: DADOS,
    });
  }
  if (rota === '/api/banco' && req.method === 'GET') return enviar(res, 200, db.info());
  if (rota === '/api/protecao' && req.method === 'GET') return enviar(res, 200, { ...await protecao.info(), restauro: local ? restauro.info() : null, drive: driveBackup.info() });
  if (rota.startsWith('/api/protecao/') && req.method === 'POST') {
    let c = {}; try { c = JSON.parse(await lerCorpo(req, 64 * 1024) || '{}'); } catch (e) { return enviar(res, 400, { erro: 'json' }); }
    if (rota === '/api/protecao/pasta') return enviar(res, 200, protecao.definirPasta(c.pasta));
    if (rota === '/api/protecao/copiar') return enviar(res, 200, protecao.copiar(true));
    if (rota === '/api/protecao/restauro' && local) return enviar(res, 200, c.testar ? restauro.testar() : restauro.copiar());
    if (rota === '/api/protecao/inicio') return enviar(res, 200, protecao.definirInicio(!!c.ligar));
    if (rota.startsWith('/api/protecao/drive/')) {
      if (req.headers['x-zoom'] !== '1') return enviar(res, 403, { erro: 'cabeçalho' });
      try {
        if (rota.endsWith('/conectar')) return enviar(res, 200, { ok: true, url: driveBackup.conectar(c.installed) });
        if (rota.endsWith('/copiar')) return enviar(res, 200, await driveBackup.copiar(true));
        if (rota.endsWith('/desligar')) return enviar(res, 200, driveBackup.desligar());
      } catch (e) { return enviar(res, 400, { ok: false, erro: e.message }); }
    }
    return enviar(res, 404, { erro: 'rota' });
  }
  if (rota === '/api/reparos/guias' && req.method === 'GET') {
    const query = new URL(req.url, 'http://x').searchParams.get('q') || '';
    if (req.headers['x-zoom'] !== '1') return enviar(res, 403, { erro: 'cabeçalho' });
    if (!/^[\p{L}\p{N} +(),.\-/_]{2,100}$/u.test(query) || /\d{12,}/.test(query))
      return enviar(res, 400, { erro: 'Use a marca, o modelo ou o código comercial do aparelho.' });
    try { return enviar(res, 200, { guias: await buscarGuiasReparo(query) }); }
    catch { return enviar(res, 503, { erro: 'A busca da iFixit está indisponível. Os manuais da biblioteca e os atalhos de pesquisa continuam disponíveis.' }); }
  }
  if (rota === '/api/iphone/usb' && req.method === 'POST') {
    if (!local) return enviar(res, 403, { erro: 'A leitura USB está disponível no computador da loja.' });
    try {
      const c = JSON.parse(await lerCorpo(req, 2048));
      if (c?.acao === 'listar') return enviar(res, 200, await iphone.listar());
      if (c?.acao === 'identificar') return enviar(res, 200, await iphone.identificar(c.id));
      return enviar(res, 400, { erro: 'Operação USB inválida.' });
    } catch (e) {
      return enviar(res, 400, { erro: e instanceof SyntaxError ? 'Dados da leitura USB inválidos.' : e.message });
    }
  }
  if (rota.startsWith('/api/diag/')) {
    let c = {};
    if (req.method === 'POST') { try { c = JSON.parse(await lerCorpo(req, 1024 * 1024) || '{}'); } catch (e) { return enviar(res, 400, { erro: 'json' }); } }
    try {
      if (rota === '/api/diag/status') return enviar(res, 200, await diag.status());
      if (rota === '/api/diag/instalar-adb' && req.method === 'POST') { diag.instalarAdb(); return enviar(res, 200, { ok: true }); }
      if (rota === '/api/diag/coletar' && req.method === 'POST') return enviar(res, 200, await diag.coletar(c.serial));
      if (rota === '/api/diag/acao' && req.method === 'POST') return enviar(res, 200, await diag.acao(c.serial, c.acao, c.params || {}));
      if (rota === '/api/diag/job') { const id = new URL(req.url, 'http://x').searchParams.get('id'); return enviar(res, 200, diag.job(id) || { status: 'desconhecido' }); }
      if (rota === '/api/diag/botoes') { const q = new URL(req.url, 'http://x').searchParams; return enviar(res, 200, diag.lerBotoes(q.get('serial'), q.get('transporte'))); }
      if (rota === '/api/diag/testes') { const t = new URL(req.url, 'http://x').searchParams.get('t'); const s = diag.sessao(t); return enviar(res, 200, s ? { resultados: s.resultados } : { resultados: null }); }
    } catch (e) { return enviar(res, 400, { erro: e.message }); }
    return enviar(res, 404, { erro: 'rota' });
  }
  if (rota === '/api/nova-chave' && req.method === 'POST') {
    cfg.chave = crypto.randomBytes(16).toString('hex'); gravar(ARQ_CFG, JSON.stringify(cfg, null, 2));
    aparelhos.clear();
    return enviar(res, 200, { chave: cfg.chave });
  }
  return enviar(res, 404, { erro: 'rota' });
}

const servidor = http.createServer(async (req, res) => {
  try {
    const rota = decodeURIComponent(String(req.url || '/').split('?')[0]);
    if (rota.startsWith('/acompanhar/')) return await atendimentoPublico(req, res, rota);
    if (rota === MICRO_ROTA) return await microAoVivo(req, res);
    const visorNaRede = LAN_MICROSCOPIO && req.method === 'GET' &&
      ['/microscopio/ao-vivo', '/microscopio-ao-vivo.js', '/app.css'].includes(rota);
    if (!ehLocal(req) && !visorNaRede) return enviar(res, 403, { erro: 'O painel fica no computador que executa o Zoom PDV.' });
    if (rota === '/google-drive/retorno' && req.method === 'GET') {
      const ok = await driveBackup.retorno(new URL(req.url, 'http://127.0.0.1').searchParams);
      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' });
      return res.end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Zoom PDV</title><p>${ok ? 'Google Drive conectado.' : 'A autorização do Google Drive não foi concluída.'}</p><a href="/">Voltar ao Zoom PDV</a></html>`);
    }
    if (rota.startsWith('/api/')) return await api(req, res, rota);
    // fotos dos produtos: abertas sem a chave (a tag <img> não manda cabeçalhos); o nome aleatório não dá para adivinhar
    if (rota.startsWith('/fotos/') && req.method === 'GET') {
      const n = rota.slice(7);
      if (!FOTO_NOME.test(n)) { res.writeHead(404); return res.end(); }
      return fs.readFile(path.join(FOTOS, n), (e, dados) => {
        if (e) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' }[n.split('.').pop()], 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
        res.end(dados);
      });
    }
    const est = ESTATICOS[rota];
    if (!est || req.method !== 'GET') { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
    fs.readFile(path.join(RAIZ, est[0]), (e, dados) => {
      if (e) { res.writeHead(404); return res.end(); }
      const seguranca = rota === '/microscopio/ao-vivo' ? {
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      } : {};
      res.writeHead(200, { 'Content-Type': est[1], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...seguranca });
      res.end(dados);
    });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) enviar(res, 500, { erro: 'interno' }); else res.end();
  }
});
// ---------- página de testes no celular do cliente (porta separada, só pelo cabo) ----------
const servidorTeste = http.createServer(async (req, res) => {
  try {
    const rota = String(req.url || '/').split('?')[0];
    if (rota === '/teste' && req.method === 'GET') {
      return fs.readFile(path.join(RAIZ, 'teste.html'), (e, d) => {
        if (e) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(self), microphone=(self)' });
        res.end(d);
      });
    }
    if (rota === '/teste/resultado' && req.method === 'POST') {
      let c; try { c = JSON.parse(await lerCorpo(req, 16 * 1024)); } catch (e) { return enviar(res, 400, { erro: 'json' }); }
      if (!c || !diag.sessao(c.t)) return enviar(res, 410, { erro: 'Sessão encerrada ou expirada.' });
      return enviar(res, diag.registrarTeste(c.t, c.item, c.ok, c.detalhe) ? 200 : 400, {});
    }
    if (rota === '/teste/loja' && req.method === 'GET') {
      const token = new URL(req.url, 'http://x').searchParams.get('t');
      const sessao = diag.sessao(token);
      if (!sessao) return enviar(res, 410, { erro: 'Sessão encerrada ou expirada.' });
      const loja = db.state && db.state.config && db.state.config.loja ? db.state.config.loja.nome : 'Assistência técnica';
      return enviar(res, 200, { loja, resultados: sessao.resultados });
    }
    res.writeHead(404); res.end();
  } catch (e) { if (!res.headersSent) enviar(res, 500, {}); else res.end(); }
});
servidorTeste.on('error', e => console.error('Página de testes do celular indisponível:', e.message));
servidorTeste.listen(PORTA_TESTE, '127.0.0.1');

// Um proxy público pode apontar só para este listener, sem acesso ao caixa ou à API do PDV.
const portaPortal = Number(process.env.ZOOM_PORTAL_PORTA || 0);
const servidorPortal = Number.isInteger(portaPortal) && portaPortal >= 1024 && portaPortal <= 65535 &&
  portaPortal !== PORTA && portaPortal !== PORTA_TESTE ? http.createServer(async (req, res) => {
    const rota = String(req.url || '/').split('?')[0];
    await atendimentoPublico(req, res, rota);
  }) : null;
if (servidorPortal) {
  servidorPortal.on('error', e => console.error('Portal da assistência indisponível:', e.message));
  servidorPortal.listen(portaPortal, '127.0.0.1');
}

servidor.on('error', e => {
  if (e.code === 'EADDRINUSE') console.log(`A porta ${PORTA} já está em uso. O Zoom PDV provavelmente já está aberto em outra janela.`);
  else console.error(e);
  setTimeout(() => process.exit(1), 4000);
});
servidor.listen(PORTA, PORTAL_LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('==============================================');
  console.log('  ZOOM PDV - servidor ligado');
  console.log('  NÃO FECHE esta janela enquanto usar o sistema.');
  console.log('==============================================');
  console.log(`  Neste computador: http://localhost:${PORTA}/`);
  if (LAN_MICROSCOPIO) ipsDaRede().forEach(i => console.log(`  No Wi-Fi da loja:  http://${i.ip}:${PORTA}/  (${i.rede})`));
  console.log(`  Dados salvos em:  ${DADOS}`);
  if (LIGAR_WHATS_IA) whatsIA.iniciar().catch(e => console.error('WhatsApp IA não ligou:', e.message));
});

if (process.env.ZOOM_LAUNCHER) {
  process.stdin.once('end', () => {
    let abertas = 2;
    const fechou = () => { if (--abertas === 0) process.exit(0); };
    for (const http of [servidor, servidorTeste]) {
      http.close(fechou);
      http.closeIdleConnections();
    }
  });
  process.stdin.resume();
}
