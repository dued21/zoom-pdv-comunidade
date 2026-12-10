'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');

const FOTO = /^[a-f0-9]{24}\.(jpg|png|webp)$/;
const COMPROVANTE = /^[a-f0-9]{24}\.(jpg|png|webp|pdf)$/;
const PASTA = /^copia-\d{17}-[a-f0-9-]{36}$/;
function digest(f) {
  const fd = fs.openSync(f, 'r');
  try {
    const hash = createHash('sha256'), buf = Buffer.alloc(128 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf)) > 0) hash.update(buf.subarray(0, n));
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}
function arquivosDoEstado(state) {
  const files = new Set();
  const add = (dir, nome) => {
    if (!nome) return;
    if (!(dir === 'comprovantes' ? COMPROVANTE : FOTO).test(nome)) throw new Error('O banco contém uma referência de anexo inválida.');
    files.add(dir + '/' + nome);
  };
  for (const p of state.produtos || []) add('fotos', p.foto);
  for (const u of state.unidadesSeriais || []) for (const foto of u.fichaSeminovo?.fotos || []) add('fotos', foto);
  for (const o of state.os || []) for (const fase of ['entrada','saida'])
    for (const f of o.fotos?.[fase] || []) add('os-fotos', f.nome);
  for (const d of state.despesas || []) add('comprovantes', d.comprovante?.nome);
  for (const p of state.comprovantesPix || []) add('comprovantes', p.nome);
  return [...files].sort();
}
function lerBanco(f, ext) {
  if (ext === '.json') return JSON.parse(fs.readFileSync(f, 'utf8')).state;
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(f, { readOnly:true });
  try {
    if (!db.prepare('PRAGMA integrity_check').all().every(r => r.integrity_check === 'ok'))
      throw new Error('O banco da cópia não passou na verificação de integridade.');
    const state = {};
    for (const {chave,json} of db.prepare('SELECT chave,json FROM valores').all()) state[chave] = JSON.parse(json);
    for (const {nome} of db.prepare('SELECT nome FROM colecoes').all()) {
      if (!/^[a-zA-Z0-9_]+$/.test(nome)) throw new Error('Tabela inválida na cópia.');
      state[nome] = db.prepare('SELECT dados FROM "' + nome + '" ORDER BY ordem').all().map(r => JSON.parse(r.dados));
    }
    return state;
  } finally { db.close(); }
}
function verificar(origem) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'zoom-restauro-'));
  try {
    const m = JSON.parse(fs.readFileSync(path.join(origem,'manifesto.json'),'utf8'));
    if (m.formato !== 1 || !['.db','.json'].includes(m.ext) || !Array.isArray(m.arquivos))
      throw new Error('Formato de cópia inválido.');
    const copiados = new Set(), banco = 'zoom-pdv' + m.ext;
    for (const a of m.arquivos) {
      if (a.nome !== banco && a.nome !== 'preferencias-servidor.json' &&
          !/^(fotos|os-fotos)\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(a.nome) &&
          !/^comprovantes\/[a-f0-9]{24}\.(jpg|png|webp|pdf)$/.test(a.nome)) throw new Error('Caminho inválido na cópia.');
      if (copiados.has(a.nome)) throw new Error('Arquivo repetido na cópia.');
      const fonte = path.join(origem, a.nome), destino = path.join(pasta, a.nome);
      fs.mkdirSync(path.dirname(destino), {recursive:true});
      fs.copyFileSync(fonte,destino);
      if (digest(destino) !== a.sha256) throw new Error('Arquivo alterado na cópia: ' + a.nome);
      copiados.add(a.nome);
    }
    if (!copiados.has(banco) || !copiados.has('preferencias-servidor.json')) throw new Error('Banco ou configurações ausentes.');
    const s = lerBanco(path.join(pasta,banco), m.ext);
    const prefs = JSON.parse(fs.readFileSync(path.join(pasta,'preferencias-servidor.json'),'utf8'));
    if (!s?.config?.loja || !Array.isArray(s.os) || !Array.isArray(s.produtos) || typeof prefs.pastaBackup !== 'string')
      throw new Error('O banco ou as configurações estão incompletos.');
    const fotos = arquivosDoEstado(s);
    if (fotos.some(n => !copiados.has(n))) throw new Error('Um anexo usado pelo banco está ausente da cópia.');
    return { criada:m.criada, testada:new Date().toISOString(), fotos:fotos.filter(n=>!n.startsWith('comprovantes/')).length,
      comprovantes:fotos.filter(n=>n.startsWith('comprovantes/')).length, ordens:s.os.length };
  } finally { fs.rmSync(pasta,{recursive:true,force:true}); }
}
function criar({ backups, db, fotos, fotosOs, comprovantes, cfg, salvarCfg }) {
  const origens = { fotos, 'os-fotos': fotosOs, comprovantes };
  const raiz = externa => externa ? path.join(externa,'Zoom PDV - backups','restauraveis') : path.join(backups,'restauraveis');
  function testar() {
    const ultima = cfg.restauro?.pasta;
    if (!ultima || !PASTA.test(ultima)) return {ok:false,erro:'Crie uma cópia verificável primeiro.'};
    try {
      const externa = cfg.restauro.externa || '';
      const resultado = verificar(path.join(raiz(externa),ultima));
      cfg.restauro = { ...resultado, pasta:ultima, externa, valido:true };
      salvarCfg();
      return {ok:true,...resultado};
    } catch (e) {
      cfg.restauro = {...cfg.restauro,valido:false,erro:e.message};
      salvarCfg();
      return {ok:false,erro:e.message};
    }
  }
  function copiar() {
    if (!db.state) return {ok:false,erro:'O banco ainda não tem dados.'};
    const id = 'copia-' + new Date().toISOString().replace(/\D/g,'') + '-' + randomUUID();
    const externa = cfg.nuvem?.pasta || '';
    const destino = path.join(raiz(externa),id), tmp = destino + '.tmp';
    try {
      if (externa && !fs.statSync(externa).isDirectory()) throw new Error('A pasta externa de backup está indisponível.');
      fs.mkdirSync(tmp,{recursive:true});
      const resultado = preparar(tmp);
      fs.renameSync(tmp,destino);
      cfg.restauro = {...resultado, pasta:id,externa,valido:true};
      salvarCfg();
      return {ok:true,...resultado};
    } catch (e) { return {ok:false,erro:e.message}; }
    finally { if (fs.existsSync(tmp)) fs.rmSync(tmp,{recursive:true,force:true}); }
  }
  function preparar(tmp) {
    if (!db.state) throw new Error('O banco ainda não tem dados.');
    const banco = 'zoom-pdv'+db.extensao;
    db.exportar(path.join(tmp,banco));
    const lista = arquivosDoEstado(db.state);
    for (const nome of lista) {
      const [dir,base] = nome.split('/');
      fs.mkdirSync(path.join(tmp,dir),{recursive:true});
      fs.copyFileSync(path.join(origens[dir],base), path.join(tmp,nome));
    }
    fs.writeFileSync(path.join(tmp,'preferencias-servidor.json'),JSON.stringify({pastaBackup:cfg.nuvem?.pasta || ''}));
    const arquivos = [banco,'preferencias-servidor.json',...lista].map(nome => ({nome,sha256:digest(path.join(tmp,nome))}));
    fs.writeFileSync(path.join(tmp,'manifesto.json'),JSON.stringify({formato:1,ext:db.extensao,criada:new Date().toISOString(),arquivos}));
    return verificar(tmp);
  }
  return { copiar,testar,preparar,info:()=>cfg.restauro || null };
}
module.exports = { criar, arquivosDoEstado };
