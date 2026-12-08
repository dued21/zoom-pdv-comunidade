import * as db from './db.js';
import { gerarResposta } from './ia.js';
import { enviarTexto, enviarAudio, enviarImagem, digitando } from './whatsapp.js';
import fs from 'node:fs';
import path from 'node:path';
import { vozDisponivel, gerarAudio } from './voz.js';

// Preço, telefone, endereço, link: quem ouve não guarda. Vai também por escrito.
const TEM_DADO_PARA_GUARDAR = /R\$|https?:\/\/|www\.|@|\d{4,}|\d+[.,]\d{2}\b|chave pix|\b(rua|avenida|av\.|praça|travessa)\s/i;
import { emitir } from './eventos.js';
import { contextoPdv, chaveTelefone } from './pdv.js';

// IA_SO_NUMEROS no .env (números separados por vírgula): a IA só responde esses contatos.
// Vazio = responde todo mundo.
export const NUMEROS_LIBERADOS = String(process.env.IA_SO_NUMEROS || '')
  .split(',')
  .map(chaveTelefone)
  .filter(Boolean);
export const iaLiberada = (telefone) => !NUMEROS_LIBERADOS.length || NUMEROS_LIBERADOS.includes(chaveTelefone(telefone));

// IA_SEMPRE_AUDIO: contatos que recebem resposta em áudio mesmo quando escrevem.
const NUMEROS_AUDIO = String(process.env.IA_SEMPRE_AUDIO || '')
  .split(',')
  .map(chaveTelefone)
  .filter(Boolean);
export const sempreAudio = (telefone) => !!telefone && NUMEROS_AUDIO.includes(chaveTelefone(telefone));

// IA_AUDIO_E_TEXTO: contatos que recebem toda resposta em áudio e também por escrito.
const NUMEROS_AUDIO_TEXTO = String(process.env.IA_AUDIO_E_TEXTO || '')
  .split(',')
  .map(chaveTelefone)
  .filter(Boolean);
export const audioETexto = (telefone) => !!telefone && NUMEROS_AUDIO_TEXTO.includes(chaveTelefone(telefone));

// IA_NAO_PAUSAR: contatos em que a assistente continua ativa mesmo quando alguém da loja responde pelo celular.
const NUMEROS_NAO_PAUSAR = String(process.env.IA_NAO_PAUSAR || '')
  .split(',')
  .map(chaveTelefone)
  .filter(Boolean);
export const naoPausar = (telefone) => !!telefone && NUMEROS_NAO_PAUSAR.includes(chaveTelefone(telefone));

// Clientes costumam mandar várias mensagens seguidas. Esperamos um pouco
// para responder tudo de uma vez, em vez de uma resposta por mensagem.
const ESPERA_MS = Number(process.env.ESPERA_RESPOSTA_MS || 4000);
const timers = new Map(); // conversaId -> timeout
const emAndamento = new Set(); // conversaIds sendo respondidas agora
const tentativas = new Map(); // conversaId -> quantas vezes a IA falhou seguidas

export function receberMensagem({ empresaId, jid, telefone, nome, texto, fromMe }) {
  const conversa = db.obterConversa(empresaId, jid, { telefone, nome });

  if (fromMe) {
    // Alguém da empresa respondeu direto pelo celular: registra e pausa a IA nesta conversa.
    const msg = db.salvarMensagem(conversa.id, 'humano', texto);
    // Quem da equipe respondeu deu conta das mensagens pendentes.
    const respondidas = db.marcarRespondidas(conversa.id);
    if (respondidas.length) emitir(empresaId, 'respondidas', { conversaId: conversa.id, ids: respondidas });
    if (naoPausar(conversa.telefone || telefone)) {
      // Fica ativa: só não responde em cima do que a equipe acabou de mandar.
      cancelarResposta(conversa.id);
      emitir(empresaId, 'mensagem', { conversa: db.buscarConversa(conversa.id), mensagem: msg });
      return;
    }
    const atualizada = db.definirPausa(conversa.id, true, false);
    cancelarResposta(conversa.id);
    emitir(empresaId, 'mensagem', { conversa: atualizada, mensagem: msg });
    return;
  }

  const msg = db.salvarMensagem(conversa.id, 'cliente', texto);
  emitir(empresaId, 'mensagem', { conversa: db.buscarConversa(conversa.id), mensagem: msg });
  agendarResposta(empresaId, conversa.id);
}

function cancelarResposta(conversaId) {
  clearTimeout(timers.get(conversaId));
  timers.delete(conversaId);
}

export function agendarResposta(empresaId, conversaId) {
  cancelarResposta(conversaId);
  timers.set(
    conversaId,
    setTimeout(() => {
      timers.delete(conversaId);
      responder(empresaId, conversaId).catch((e) => console.error('[bot] erro ao responder', e));
    }, ESPERA_MS)
  );
}

// Uma mensagem por parágrafo, como gente digita no WhatsApp. No máximo 4 balões:
// o que passar disso vai junto no último.
const MAX_PARTES = 4;
export function dividirMensagem(texto) {
  const partes = String(texto).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (partes.length <= MAX_PARTES) return partes;
  return [...partes.slice(0, MAX_PARTES - 1), partes.slice(MAX_PARTES - 1).join('\n\n')];
}

// Pix da loja (QR Code em PIX_IMAGEM, chave em PIX_CHAVE no .env).
const PIX_IMAGEM = path.resolve(process.env.PIX_IMAGEM || 'data/pix-qr.jpg');
const PIX_CHAVE = process.env.PIX_CHAVE || '';
const PIX_LEGENDA = `Pix da loja${PIX_CHAVE ? ' - chave (celular): ' + PIX_CHAVE : ''}\nDepois de pagar, manda o comprovante aqui.`;
const PEDIU_PIX = /(chave( do)? pix|qr ?code|qual (é )?(o )?pix|passa (o )?pix|manda (o )?pix|me (manda|passa) o pix|pagar (agora|antes|adiantado|antecipado)|pagar j[aá]|pix de voc[eê]s)/i;
const pixEnviado = new Map(); // conversaId -> quando mandou o QR (não repete em 10 min)
const podeMandarPix = (id) => fs.existsSync(PIX_IMAGEM) && Date.now() - (pixEnviado.get(id) || 0) > 10 * 60 * 1000;

// Frases que o cliente precisa ter por escrito (preço, orçamento, endereço, link, telefone).
export function soDados(texto) {
  return String(texto)
    .split(/\n+|(?<=[.!?])\s+/)
    .map((f) => f.trim())
    .filter((f) => f && TEM_DADO_PARA_GUARDAR.test(f))
    .join('\n');
}

async function enviarEmPartes(empresaId, jid, texto) {
  const partes = dividirMensagem(texto);
  for (let i = 0; i < partes.length; i++) {
    if (i > 0) {
      // "digitando..." por um tempo proporcional ao tamanho do balão (entre 0,8 e 2,5 s).
      await digitando(empresaId, jid, true);
      await new Promise((r) => setTimeout(r, Math.min(2500, 800 + partes[i].length * 20)));
    }
    await enviarTexto(empresaId, jid, partes[i]);
  }
}

// Olha as mensagens do cliente desde a última resposta (da IA ou da equipe).
// 'audio' = só mandou áudio, 'texto' = só escreveu, 'misto' = mandou os dois.
export function formatoDoCliente(historico) {
  const recentes = [];
  for (let i = historico.length - 1; i >= 0 && historico[i].origem === 'cliente'; i--) recentes.push(historico[i]);
  if (!recentes.length) {
    const ultima = [...historico].reverse().find((m) => m.origem === 'cliente');
    if (ultima) recentes.push(ultima);
  }
  const audios = recentes.filter((m) => /^\[áudio\] \S/.test(m.texto)).length;
  const textos = recentes.filter((m) => !/^\[[^\]]+\]/.test(m.texto)).length; // ignora [imagem], [áudio] sem transcrição etc.
  if (!audios) return 'texto';
  return textos ? 'misto' : 'audio';
}

async function responder(empresaId, conversaId) {
  if (emAndamento.has(conversaId)) {
    // Chegou mensagem nova enquanto a IA pensava: tenta de novo depois.
    return agendarResposta(empresaId, conversaId);
  }

  const empresa = db.buscarEmpresa(empresaId);
  const conversa = db.buscarConversa(conversaId);
  if (!empresa?.ia_ativa || !conversa || conversa.ia_pausada || !iaLiberada(conversa.telefone)) return;

  // Checklist: só responde se houver mensagem do cliente sem resposta.
  const pendentes = db.listarPendentes(conversaId);
  if (!pendentes.length) return;
  const ultimaPendente = pendentes[pendentes.length - 1].id;

  emAndamento.add(conversaId);
  let respondeu = false;
  try {
    const historico = db.listarMensagens(conversaId, 60).filter((m) => m.id <= ultimaPendente);
    // Responde do jeito que o cliente falou: só áudio → áudio; só texto → texto; misturou → os dois.
    const formato = !vozDisponivel()
      ? 'texto'
      : audioETexto(conversa.telefone)
        ? 'misto'
        : sempreAudio(conversa.telefone)
          ? 'audio'
          : formatoDoCliente(pendentes);
    const emAudio = formato !== 'texto';
    await digitando(empresaId, conversa.jid, true, emAudio ? 'recording' : 'composing');

    let resultado;
    try {
      const avisoAudio = emAudio
        ? 'Esta resposta vai ser enviada como mensagem de voz: escreva como quem fala, frases curtas, sem listas, sem emojis e sem formatação.'
        : '';
      const listaPendentes =
        pendentes.length > 1
          ? 'O cliente mandou estas mensagens que ainda não foram respondidas. Responda TODAS, na ordem, sem pular nenhuma ' +
            '(se duas forem a mesma pergunta, responda uma vez só):\n' +
            pendentes.map((m, i) => `${i + 1}. ${m.texto.replace(/^\[áudio\] /, '')}`).join('\n')
          : '';
      resultado = await gerarResposta(
        empresa,
        historico,
        [await contextoPdv(conversa.telefone), listaPendentes, avisoAudio].filter(Boolean).join('\n\n')
      );
    } catch (e) {
      console.error('[bot] falha na IA', e?.status, e?.message);
      // A IA grátis às vezes fica sobrecarregada: tenta de novo até 2 vezes antes de desistir.
      const n = (tentativas.get(conversaId) || 0) + 1;
      if (n <= 2) {
        tentativas.set(conversaId, n);
        console.warn('[bot] tentando de novo em 20 s (' + n + '/2)');
        setTimeout(() => agendarResposta(empresaId, conversaId), 20000);
        return;
      }
      tentativas.delete(conversaId);
      if (naoPausar(conversa.telefone)) return; // contato que não pausa: fica ativa e responde a próxima mensagem
      const atualizada = db.definirPausa(conversaId, true, true);
      emitir(empresaId, 'conversa', { conversa: atualizada, aviso: 'A IA falhou ao responder. Assuma o atendimento.' });
      return;
    }

    // Se a equipe assumiu enquanto a IA pensava, descarta. Se chegaram mensagens novas,
    // manda esta resposta (que cobre as anteriores) e depois responde as novas.
    if (db.buscarConversa(conversaId).ia_pausada) return;
    if (!db.listarPendentes(conversaId).some((m) => m.id <= ultimaPendente)) return; // a equipe já respondeu

    tentativas.delete(conversaId);
    if (resultado.texto) {
      let foiAudio = false;
      if (emAudio) {
        try {
          const { ogg, segundos } = await gerarAudio(resultado.texto);
          await enviarAudio(empresaId, conversa.jid, ogg, segundos);
          foiAudio = true;
        } catch (e) {
          console.error('[voz] não foi possível mandar áudio, indo por texto:', e?.status || '', e?.message);
        }
      }
      if (!foiAudio) {
        await enviarEmPartes(empresaId, conversa.jid, resultado.texto);
      } else {
        // Foi em áudio: por escrito vão só as frases com valor, orçamento, endereço ou link.
        const dados = soDados(resultado.texto);
        if (dados) await enviarTexto(empresaId, conversa.jid, dados);
      }
      const msg = db.salvarMensagem(conversaId, 'ia', foiAudio ? `[áudio] ${resultado.texto}` : resultado.texto);
      emitir(empresaId, 'mensagem', { conversa: db.buscarConversa(conversaId), mensagem: msg });
      const respondidas = db.marcarRespondidas(conversaId, ultimaPendente);
      if (respondidas.length) emitir(empresaId, 'respondidas', { conversaId, ids: respondidas });
      respondeu = true;
    }

    // Cliente quer pagar por Pix: manda o QR Code da loja com a chave escrita.
    const pediuPix = resultado.pix || pendentes.some((m) => PEDIU_PIX.test(m.texto));
    if (pediuPix && podeMandarPix(conversaId)) {
      try {
        await enviarImagem(empresaId, conversa.jid, fs.readFileSync(PIX_IMAGEM), PIX_LEGENDA);
        pixEnviado.set(conversaId, Date.now());
        const msg = db.salvarMensagem(conversaId, 'ia', '[imagem] QR Code do Pix da loja\n' + PIX_LEGENDA);
        emitir(empresaId, 'mensagem', { conversa: db.buscarConversa(conversaId), mensagem: msg });
      } catch (e) {
        console.error('[pix] não foi possível mandar o QR Code:', e?.message);
      }
    }

    if (resultado.pedido) {
      // Venda fechada pela assistente: fica registrada e aparece no painel.
      db.salvarPedido(conversaId, resultado.pedido);
      console.log('[venda] ' + (conversa.nome || conversa.telefone || '') + ': ' + resultado.pedido);
      emitir(empresaId, 'conversa', {
        conversa: db.buscarConversa(conversaId),
        aviso: `Venda fechada pela assistente com ${conversa.nome || conversa.telefone || 'cliente'}: ${resultado.pedido}. Separe o produto.`,
      });
    }

    if (resultado.transferir) {
      // Contato que não pausa: marca "Precisa de você" no painel, mas a assistente continua ativa.
      const atualizada = db.definirPausa(conversaId, !naoPausar(conversa.telefone), true);
      emitir(empresaId, 'conversa', {
        conversa: atualizada,
        aviso: `Cliente ${conversa.nome || conversa.telefone || ''} precisa de atendimento humano: ${resultado.motivo}`,
      });
    }
  } finally {
    emAndamento.delete(conversaId);
    await digitando(empresaId, conversa.jid, false);
    // Chegaram mensagens enquanto respondia: responde elas também, na sequência.
    if (respondeu && db.listarPendentes(conversaId).length && !db.buscarConversa(conversaId)?.ia_pausada) agendarResposta(empresaId, conversaId);
  }
}
