import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers,
  downloadMediaMessage,
} from 'baileys';
import { transcreverAudio, transcricaoDisponivel } from './audio.js';
import QRCode from 'qrcode';
import pino from 'pino';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './db.js';
import { emitir } from './eventos.js';

const PASTA_SESSOES = path.join(DATA_DIR, 'sessoes');
fs.mkdirSync(PASTA_SESSOES, { recursive: true });

const logger = pino({ level: process.env.LOG_BAILEYS || 'silent' });

// empresaId -> { sock, status, qr, numero, idsEnviados:Set }
const sessoes = new Map();
let aoReceberMensagem = () => {};

export function definirHandlerMensagens(fn) {
  aoReceberMensagem = fn;
}

export function statusWhatsapp(empresaId) {
  const s = sessoes.get(empresaId);
  return { status: s?.status || 'desconectado', qr: s?.qr || null, numero: s?.numero || null };
}

function atualizar(empresaId, mudancas) {
  const s = sessoes.get(empresaId);
  if (!s) return;
  Object.assign(s, mudancas);
  emitir(empresaId, 'whatsapp', statusWhatsapp(empresaId));
}

function pastaDa(empresaId) {
  return path.join(PASTA_SESSOES, String(empresaId));
}

export async function conectar(empresaId) {
  const atual = sessoes.get(empresaId);
  if (atual && ['conectando', 'qr', 'conectado'].includes(atual.status)) return statusWhatsapp(empresaId);

  const sessao = atual || { idsEnviados: new Set(), filas: new Map() };
  sessao.status = 'conectando';
  sessao.qr = null;
  sessoes.set(empresaId, sessao);
  emitir(empresaId, 'whatsapp', statusWhatsapp(empresaId));

  const { state, saveCreds } = await useMultiFileAuthState(pastaDa(empresaId));
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({
    version,
    logger,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    browser: Browsers.ubuntu('AtendeIA'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  sessao.sock = sock;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (sessoes.get(empresaId) !== sessao || sessao.sock !== sock) return; // socket antigo

    if (qr) {
      const imagem = await QRCode.toDataURL(qr, { margin: 1, width: 300 });
      atualizar(empresaId, { status: 'qr', qr: imagem });
    }

    if (connection === 'open') {
      const numero = sock.user?.id?.split(':')[0]?.split('@')[0] || null;
      atualizar(empresaId, { status: 'conectado', qr: null, numero });
      console.log(`[whatsapp] empresa ${empresaId} conectada (${numero})`);
    }

    if (connection === 'close') {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      const jaPareado = !!state.creds.me;

      if (sessao.encerrando || codigo === DisconnectReason.loggedOut) {
        // Desconectado de vez: apaga as credenciais para gerar um QR novo da próxima vez.
        fs.rmSync(pastaDa(empresaId), { recursive: true, force: true });
        atualizar(empresaId, { status: 'desconectado', qr: null, numero: null, sock: null, encerrando: false });
        return;
      }
      if (!jaPareado && codigo === DisconnectReason.timedOut) {
        // QR expirou sem ninguém escanear: para e espera o usuário clicar em conectar de novo.
        atualizar(empresaId, { status: 'desconectado', qr: null, sock: null });
        return;
      }
      // Queda temporária (ou reinício pedido pelo WhatsApp após parear): reconecta.
      atualizar(empresaId, { status: 'reconectando', qr: null, sock: null });
      setTimeout(() => {
        sessao.status = 'desconectado';
        conectar(empresaId).catch((e) => console.error('[whatsapp] erro ao reconectar', e));
      }, 3000);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      // Uma fila por contato: um áudio sendo transcrito não deixa a mensagem seguinte passar na frente.
      const jid = msg.key?.remoteJid || '';
      const anterior = sessao.filas.get(jid) || Promise.resolve();
      const atual = anterior
        .then(() => tratarMensagemBruta(empresaId, sessao, msg))
        .catch((e) => console.error('[whatsapp] erro ao tratar mensagem', e))
        .finally(() => {
          if (sessao.filas.get(jid) === atual) sessao.filas.delete(jid);
        });
      sessao.filas.set(jid, atual);
    }
  });

  return statusWhatsapp(empresaId);
}

async function tratarMensagemBruta(empresaId, sessao, msg) {
  const jid = msg.key?.remoteJid;
  if (!jid || !msg.message) return;
  if (jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return;

  let texto = extrairTexto(msg.message);
  if (texto === null) return; // mensagens de sistema, reações etc.

  // Conversa com o próprio número ("você" no WhatsApp): serve de teste, quem escreve ali faz papel de cliente.
  const comigo = ehMeuNumero(sessao, jid) || ehMeuNumero(sessao, msg.key.remoteJidAlt);
  if (comigo && msg.key.fromMe) await new Promise((r) => setTimeout(r, 1500)); // dá tempo do envio da IA registrar o id

  let fromMe = !!msg.key.fromMe;
  if (fromMe && sessao.idsEnviados.has(msg.key.id)) {
    sessao.idsEnviados.delete(msg.key.id);
    return; // eco de uma mensagem que o próprio sistema enviou
  }
  if (comigo) fromMe = false;
  if (texto === '[áudio]') texto = await textoDoAudio(sessao, msg);

  // Em contas com LID, o número real vem em remoteJidAlt.
  const jidTelefone = jid.endsWith('@s.whatsapp.net') ? jid : msg.key.remoteJidAlt || '';
  const telefone = jidTelefone.endsWith('@s.whatsapp.net') ? jidTelefone.split('@')[0] : comigo ? sessao.numero : null;

  if (!fromMe) sessao.sock?.readMessages([msg.key]).catch(() => {});

  aoReceberMensagem({
    empresaId,
    jid,
    telefone,
    nome: fromMe ? null : msg.pushName || null,
    texto,
    fromMe,
  });
}

function ehMeuNumero(sessao, jid) {
  if (!jid) return false;
  const usuario = (j) => String(j || '').split('@')[0].split(':')[0];
  const meus = [sessao.sock?.user?.id, sessao.sock?.user?.lid].filter(Boolean).map(usuario);
  return meus.includes(usuario(jid));
}

// "[áudio] o que foi falado" quando consegue transcrever; senão só "[áudio]".
async function textoDoAudio(sessao, msg) {
  if (!transcricaoDisponivel()) return '[áudio]';
  try {
    const ogg = await downloadMediaMessage(msg, 'buffer', {}, { logger, reuploadRequest: sessao.sock?.updateMediaMessage });
    const r = await transcreverAudio(ogg);
    if (!r) return '[áudio]';
    return `[áudio] ${r.texto}${r.cortado ? ' (áudio longo: só os 2 primeiros minutos foram transcritos)' : ''}`;
  } catch (e) {
    console.error('[audio] não foi possível transcrever:', e?.status || '', e?.message);
    return '[áudio]';
  }
}

function extrairTexto(m) {
  const conteudo = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m;
  if (conteudo.conversation) return conteudo.conversation;
  if (conteudo.extendedTextMessage?.text) return conteudo.extendedTextMessage.text;
  if (conteudo.imageMessage) return `[imagem]${conteudo.imageMessage.caption ? ' ' + conteudo.imageMessage.caption : ''}`;
  if (conteudo.videoMessage) return `[vídeo]${conteudo.videoMessage.caption ? ' ' + conteudo.videoMessage.caption : ''}`;
  if (conteudo.audioMessage) return '[áudio]';
  if (conteudo.documentMessage) return `[arquivo] ${conteudo.documentMessage.fileName || ''}`.trim();
  if (conteudo.stickerMessage) return '[figurinha]';
  if (conteudo.locationMessage) return '[localização]';
  if (conteudo.contactMessage) return '[contato]';
  if (conteudo.buttonsResponseMessage?.selectedDisplayText) return conteudo.buttonsResponseMessage.selectedDisplayText;
  if (conteudo.listResponseMessage?.title) return conteudo.listResponseMessage.title;
  return null;
}

export async function enviarTexto(empresaId, jid, texto) {
  const s = sessoes.get(empresaId);
  if (!s?.sock || s.status !== 'conectado') throw new Error('WhatsApp não está conectado.');
  const enviada = await s.sock.sendMessage(jid, { text: texto });
  if (enviada?.key?.id) s.idsEnviados.add(enviada.key.id);
}

// Envia como mensagem de voz (o "microfone" do WhatsApp), não como arquivo de áudio.
export async function enviarAudio(empresaId, jid, ogg, segundos) {
  const s = sessoes.get(empresaId);
  if (!s?.sock || s.status !== 'conectado') throw new Error('WhatsApp não está conectado.');
  const enviada = await s.sock.sendMessage(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: segundos });
  if (enviada?.key?.id) s.idsEnviados.add(enviada.key.id);
}

export async function enviarImagem(empresaId, jid, imagem, legenda = '') {
  const s = sessoes.get(empresaId);
  if (!s?.sock || s.status !== 'conectado') throw new Error('WhatsApp não está conectado.');
  const enviada = await s.sock.sendMessage(jid, { image: imagem, caption: legenda, mimetype: 'image/jpeg' });
  if (enviada?.key?.id) s.idsEnviados.add(enviada.key.id);
}

// tipo: 'composing' (digitando), 'recording' (gravando áudio) ou 'paused'.
export async function digitando(empresaId, jid, ativo, tipo = 'composing') {
  const s = sessoes.get(empresaId);
  if (s?.sock && s.status === 'conectado') {
    await s.sock.sendPresenceUpdate(ativo ? tipo : 'paused', jid).catch(() => {});
  }
}

export async function desconectar(empresaId) {
  const s = sessoes.get(empresaId);
  if (s?.sock) {
    s.encerrando = true;
    await s.sock.logout().catch(() => s.sock?.end(undefined));
  }
  fs.rmSync(pastaDa(empresaId), { recursive: true, force: true });
  if (s) atualizar(empresaId, { status: 'desconectado', qr: null, numero: null, sock: null });
}

// Ao subir o servidor, reconecta todas as empresas que já tinham pareado o WhatsApp.
export function restaurarSessoes() {
  for (const pasta of fs.readdirSync(PASTA_SESSOES)) {
    const id = Number(pasta);
    if (id && fs.existsSync(path.join(PASTA_SESSOES, pasta, 'creds.json'))) {
      conectar(id).catch((e) => console.error(`[whatsapp] falha ao restaurar empresa ${id}`, e));
    }
  }
}
