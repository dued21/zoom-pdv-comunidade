'use strict';
const fs = require('node:fs');
const {
  constants, createPrivateKey, createPublicKey, generateKeyPairSync, privateDecrypt, publicEncrypt,
} = require('node:crypto');
const { ErroOperacao } = require('./operacoes-loja');

const CAMPOS = ['senhaTipo', 'senha', 'senhaPadrao', 'senhaEnvelope', 'senhaRemover', 'senhaGuardada', 'senhaPrivada'];
const DURACAO = 30 * 24 * 60 * 60 * 1000;
const encerrada = o => ['Entregue', 'Cancelada'].includes(o.status);

function validar(valor) {
  if (valor?.tipo === 'padrao' && Array.isArray(valor.pontos) && valor.pontos.length >= 4 && valor.pontos.length <= 9 &&
    new Set(valor.pontos).size === valor.pontos.length && valor.pontos.every(p => Number.isInteger(p) && p >= 1 && p <= 9)) {
    return { tipo: 'padrao', pontos: valor.pontos };
  }
  if (['pin', 'senha'].includes(valor?.tipo) && typeof valor.texto === 'string' && valor.texto.length &&
      Buffer.byteLength(valor.texto) <= 128) {
    return { tipo: valor.tipo, texto: valor.texto };
  }
  throw new ErroOperacao(422, 'Senha ou padrão fora do formato permitido.');
}

function criar(arquivoChave) {
  let privada, publica;
  function chaves() {
    if (privada) return;
    let pem;
    try { pem = fs.readFileSync(arquivoChave); }
    catch (e) {
      if (e.code !== 'ENOENT') throw e;
      pem = generateKeyPairSync('rsa', { modulusLength: 3072, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey;
      try { fs.writeFileSync(arquivoChave, pem, { mode: 0o600, flag: 'wx' }); }
      catch (err) { if (err.code !== 'EEXIST') throw err; pem = fs.readFileSync(arquivoChave); }
    }
    privada = createPrivateKey(pem);
    publica = createPublicKey(privada);
  }
  function cifrar(valor) {
    chaves();
    return publicEncrypt({ key: publica, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(JSON.stringify(validar(valor)))).toString('base64');
  }
  function abrir(envelope) {
    if (typeof envelope !== 'string' || !/^[A-Za-z0-9+/]{512}$/.test(envelope)) throw new ErroOperacao(422, 'Senha protegida inválida.');
    chaves();
    try {
      const bytes = privateDecrypt({ key: privada, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        Buffer.from(envelope, 'base64'));
      return validar(JSON.parse(bytes.toString('utf8')));
    } catch { throw new ErroOperacao(422, 'Não foi possível abrir a senha protegida deste servidor.'); }
  }
  function legado(o) {
    const a = o.aparelho;
    if (a?.senhaPadrao?.length) return { tipo: 'padrao', pontos: a.senhaPadrao };
    if (a?.senha) return { tipo: a.senhaTipo === 'pin' ? 'pin' : 'senha', texto: a.senha };
    return null;
  }
  function estadoPublico(estado, agora = Date.now()) {
    if (!estado?.os) return estado;
    return { ...estado, os: estado.os.map(o => {
      if (!o.aparelho) return o;
      const aparelho = { ...o.aparelho };
      for (const campo of CAMPOS) delete aparelho[campo];
      aparelho.senhaGuardada = !encerrada(o) && o.aparelho.senhaPrivada?.expira > agora;
      return { ...o, aparelho };
    }) };
  }
  function proteger(estado, anterior, operador, agora = Date.now()) {
    if (!estado?.os) return;
    const antigas = new Map((anterior?.os || []).map(o => [o.id, o.aparelho?.senhaPrivada]));
    for (const o of estado.os) {
      const a = o.aparelho;
      if (!a) continue;
      const antiga = antigas.get(o.id);
      const nova = a.senhaEnvelope;
      const velha = legado(o);
      const remover = a.senhaRemover === true;
      for (const campo of CAMPOS) delete a[campo];
      if (encerrada(o)) continue;
      if ((nova || velha || remover) && operador?.papel === 'estoque') {
        throw new ErroOperacao(403, 'Seu perfil não pode alterar a senha do aparelho.');
      }
      if (remover) continue;
      if (nova && nova === antiga?.envelope) {
        if (antiga.expira > agora) a.senhaPrivada = antiga;
      } else if (nova || velha) {
        if (nova) abrir(nova);
        const envelope = nova || cifrar(velha);
        a.senhaPrivada = { envelope, expira: agora + DURACAO };
      } else if (antiga?.expira > agora) a.senhaPrivada = antiga;
    }
  }
  return {
    proteger, estadoPublico,
    chavePublica() { chaves(); return publica.export({ format: 'jwk' }); },
    acesso(o) {
      const registro = o?.aparelho?.senhaPrivada;
      return !o || encerrada(o) || !registro || registro.expira <= Date.now() ? null : abrir(registro.envelope);
    },
    precisaLimpar: (estado, agora = Date.now()) => (estado?.os || []).some(o => {
      const a = o.aparelho;
      return a && (legado(o) || (a.senhaPrivada && (encerrada(o) || a.senhaPrivada.expira <= agora)));
    }),
  };
}

module.exports = { criar };
