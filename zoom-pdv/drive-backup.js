'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const executar = promisify(execFile);

const escopo = 'https://www.googleapis.com/auth/drive.file';
const apiDrive = 'https://www.googleapis.com/drive/v3/files';
const uploadDrive = 'https://www.googleapis.com/upload/drive/v3/files';
const bytesAleatorios = () => randomBytes(32).toString('base64url');
const idValido = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,256}$/.test(v);
const dataLocal = () => new Intl.DateTimeFormat('sv-SE').format(new Date());

function criar({ dados, porta, db, restauro, requisitar = fetch }) {
  const arquivo = path.join(dados, 'google-drive-privado.json');
  const redirect = `http://127.0.0.1:${porta}/google-drive/retorno`;
  let conexao = null, pendente = null, enviando = null, erro = '', geracao = 0;
  try { conexao = JSON.parse(fs.readFileSync(arquivo, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') erro = 'Não foi possível ler a conexão salva do Google Drive.'; }

  function salvar(valor) {
    const temp = `${arquivo}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temp, JSON.stringify(valor), { mode: 0o600, flag: 'wx' });
      fs.renameSync(temp, arquivo);
    } finally { fs.rmSync(temp, { force: true }); }
    conexao = valor;
  }

  function conectar(installed) {
    if (enviando) throw new Error('Aguarde o envio atual.');
    const cliente = installed?.client_id;
    const segredo = installed?.client_secret;
    if (typeof cliente !== 'string' || !/^[\w-]+\.apps\.googleusercontent\.com$/.test(cliente) || !idValido(segredo)) {
      throw new Error('Use o JSON de um cliente OAuth do tipo Aplicativo para computador.');
    }
    const state = bytesAleatorios(), verificador = bytesAleatorios();
    pendente = { state, verificador, cliente, segredo, geracao: ++geracao, expira: Date.now() + 10 * 60e3 };
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({ client_id: cliente, redirect_uri: redirect, response_type: 'code',
      scope: escopo, access_type: 'offline', prompt: 'consent', state, code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verificador).digest('base64url') });
    return url.href;
  }

  async function token(cliente, segredo, campos) {
    const r = await requisitar('https://oauth2.googleapis.com/token', { method: 'POST', redirect: 'error',
      body: new URLSearchParams({ client_id: cliente, client_secret: segredo, ...campos }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('O Google recusou a autorização. Reconecte o Google Drive com as credenciais do projeto.');
    return r.json();
  }

  async function retorno(parametros) {
    const tentativa = pendente;
    const state = parametros.get('state') || '';
    if (!tentativa || tentativa.expira < Date.now() || !/^[\w-]{43}$/.test(state) ||
        !timingSafeEqual(Buffer.from(tentativa.state), Buffer.from(state))) return false;
    pendente = null;
    const code = parametros.get('code');
    if (!code || parametros.has('error') || enviando) return false;
    try {
      const t = await token(tentativa.cliente, tentativa.segredo, { code, redirect_uri: redirect,
        code_verifier: tentativa.verificador, grant_type: 'authorization_code' });
      if (typeof t.refresh_token !== 'string' || !String(t.scope || '').split(/\s+/).includes(escopo)) {
        throw new Error('O Google não concedeu acesso duradouro aos arquivos de backup.');
      }
      if (tentativa.geracao !== geracao || enviando) return false;
      salvar({ cliente: tentativa.cliente, segredo: tentativa.segredo, refresh: t.refresh_token,
        origem: conexao?.cliente === tentativa.cliente ? conexao.origem : randomUUID() });
      erro = '';
      return true;
    } catch (e) { erro = e.message; return false; }
  }

  async function enviar() {
    let temp;
    const hoje = dataLocal(), rev = db.rev;
    try {
      const dadosToken = await token(conexao.cliente, conexao.segredo, { refresh_token: conexao.refresh, grant_type: 'refresh_token' });
      if (typeof dadosToken.access_token !== 'string' || !dadosToken.access_token) throw new Error('Token de acesso do Drive ausente.');
      const headers = { Authorization: `Bearer ${dadosToken.access_token}` };
      const metadata = { name: `Zoom PDV - backup ${hoje}.tar.gz`, mimeType: 'application/gzip' };
      const busca = new URL(apiDrive);
      busca.search = new URLSearchParams({ fields: 'files(id)', pageSize: '2',
        q: `trashed = false and appProperties has { key='zoomBackup' and value='${conexao.origem}-${hoje}' }` });
      const resposta = await requisitar(busca.href, { headers, redirect: 'error', signal: AbortSignal.timeout(20000) });
      if (!resposta.ok) throw new Error(`Não foi possível localizar o backup no Drive (HTTP ${resposta.status}).`);
      const { files } = await resposta.json();
      const id = files?.[0]?.id;
      if (files?.length > 1 || (id && !idValido(id))) throw new Error('O Drive retornou um identificador de backup inesperado.');

      temp = fs.mkdtempSync(path.join(dados, '.backup-drive-'));
      const conteudo = path.join(temp, 'copia');
      fs.mkdirSync(conteudo);
      restauro.preparar(conteudo);
      const pacote = path.join(temp, 'backup.tar.gz');
      await executar('tar', ['-czf', pacote, '-C', conteudo, '.'], { windowsHide: true, timeout: 180000 });
      const tamanho = fs.statSync(pacote).size;
      const inicio = await requisitar(`${uploadDrive}${id ? `/${id}` : ''}?uploadType=resumable&fields=id,size`, {
        method: id ? 'PATCH' : 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { ...headers, 'Content-Type': 'application/json', 'X-Upload-Content-Type': 'application/gzip',
          'X-Upload-Content-Length': String(tamanho) },
        body: JSON.stringify(id ? metadata : { ...metadata, appProperties: { zoomBackup: `${conexao.origem}-${hoje}` } }),
      });
      const sessao = new URL(inicio.headers.get('location') || uploadDrive);
      if (!inicio.ok || !inicio.headers.has('location') || !['https://www.googleapis.com', 'https://upload.googleapis.com'].includes(sessao.origin) ||
          !sessao.pathname.startsWith('/upload/drive/v3/files') || sessao.username || sessao.password) {
        throw new Error(`O Drive não iniciou um envio válido (HTTP ${inicio.status}).`);
      }
      const envio = await requisitar(sessao.href, { method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(600000),
        headers: { ...headers, 'Content-Type': 'application/gzip', 'Content-Length': String(tamanho) },
        body: fs.createReadStream(pacote), duplex: 'half' });
      if (!envio.ok) throw new Error(`O Drive não concluiu o envio (HTTP ${envio.status}).`);
      const remoto = await envio.json();
      if (!idValido(remoto.id) || (id && remoto.id !== id) || Number(remoto.size) !== tamanho) throw new Error('O Drive não confirmou o tamanho do backup.');
      salvar({ ...conexao, hoje, rev, ultima: new Date().toISOString() });
      erro = '';
      return { ok: true };
    } catch (e) {
      erro = /^(Command failed|spawn |fetch failed|The operation)/.test(e.message) ? 'Não foi possível compactar ou enviar o backup ao Drive.' : e.message;
      return { ok: false, erro };
    } finally {
      if (temp) try { fs.rmSync(temp, { recursive: true, force: true }); }
      catch (e) { console.error('Limpeza do backup temporário do Drive:', e.code); }
    }
  }

  function copiar(forcar = false) {
    if (!conexao?.refresh || !db.state) return { ok: false, erro: 'Conecte o Google Drive e abra o banco da loja.' };
    if (enviando) return enviando;
    if (!forcar && conexao.hoje === dataLocal() && conexao.rev === db.rev) return { ok: true };
    enviando = enviar().finally(() => { enviando = null; });
    return enviando;
  }

  function desligar() {
    if (enviando) throw new Error('Aguarde o envio atual.');
    pendente = null;
    geracao++;
    fs.rmSync(arquivo, { force: true });
    conexao = null;
    erro = '';
    return { ok: true };
  }
  const tick = () => { if (conexao?.refresh && db.state) void copiar(); };
  setTimeout(tick, 15000).unref();
  setInterval(tick, 60 * 60e3).unref();
  return { conectar, retorno, copiar, desligar,
    info: () => ({ conectado: Boolean(conexao?.refresh), ultima: conexao?.ultima || '', erro, enviando: Boolean(enviando) }) };
}
module.exports = { criar };
