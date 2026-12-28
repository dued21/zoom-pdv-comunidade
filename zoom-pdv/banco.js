// Zoom PDV - banco de dados (SQLite, já vem dentro do Node.js 22.5 ou mais novo)
// Cada lista do sistema (vendas, produtos, clientes, os...) vira uma tabela, com uma linha por registro.
// Ao salvar, só as linhas que mudaram são gravadas, tudo numa transação: se o PC desligar no meio,
// o banco volta sozinho para o último estado completo.
// Se o Node.js for antigo e não tiver SQLite, continua usando o arquivo estado.json como antes.
'use strict';
const fs = require('fs');
const path = require('path');

const NOME_BANCO = 'zoom-pdv.db';
const NOME_TABELA = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const RESERVADAS = new Set(['meta', 'valores', 'colecoes', 'sync_operacoes', 'sqlite_sequence']);
const PASSO = 1024;

function carregarSqlite() {
  // o Node avisa que o SQLite é "experimental"; o aviso só confunde quem olha a janela do servidor
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...r) { if (/sqlite/i.test(String(w && w.message || w))) return; return orig.call(process, w, ...r); };
  try { return require('node:sqlite').DatabaseSync; } catch (e) { return null; } finally { process.emitWarning = orig; }
}

const lerJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
function gravarArq(f, texto) {
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, texto);
  try { fs.renameSync(tmp, f); } catch (e) { fs.writeFileSync(f, texto); try { fs.unlinkSync(tmp); } catch (_) { } }
}
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function limparBackups(pasta, re, manter = 60) {
  try { fs.readdirSync(pasta).filter(n => re.test(n)).sort().slice(0, -manter).forEach(n => fs.unlinkSync(path.join(pasta, n))); } catch (e) { }
}

// lista que vira tabela: só objetos, todos com id, sem id repetido
function ehColecao(v) {
  if (!Array.isArray(v)) return false;
  const vistos = new Set();
  for (const x of v) {
    if (!x || typeof x !== 'object' || Array.isArray(x) || x.id == null || x.id === '') return false;
    const k = String(x.id); if (vistos.has(k)) return false; vistos.add(k);
  }
  return true;
}

// Posição de cada registro, sem renumerar a tabela inteira quando entra um item no começo ou no fim.
// antigos: Map id -> ordem; ids: nova sequência. Devolve Map id -> ordem, ou null se precisar renumerar tudo.
function calcularOrdem(antigos, ids) {
  const res = new Map();
  let ult = -Infinity;
  for (const id of ids) if (antigos.has(id)) { const o = antigos.get(id); if (o <= ult) return null; ult = o; }
  let i = 0;
  while (i < ids.length) {
    if (antigos.has(ids[i])) { res.set(ids[i], antigos.get(ids[i])); i++; continue; }
    let j = i; while (j < ids.length && !antigos.has(ids[j])) j++;
    const k = j - i;
    const a = i > 0 ? res.get(ids[i - 1]) : null, b = j < ids.length ? antigos.get(ids[j]) : null;
    for (let n = 0; n < k; n++) {
      let o;
      if (a == null && b == null) o = (n + 1) * PASSO;
      else if (a == null) o = b - (k - n) * PASSO;
      else if (b == null) o = a + (n + 1) * PASSO;
      else { if (b - a - 1 < k) return null; o = a + Math.floor((b - a) * (n + 1) / (k + 1)); }
      if (!Number.isSafeInteger(o)) return null;
      res.set(ids[i + n], o);
    }
    i = j;
  }
  return res;
}

function criarSqlite(DatabaseSync, DADOS, BACKUPS) {
  const ARQ = path.join(DADOS, NOME_BANCO);
  const db = new DatabaseSync(ARQ);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT);
    CREATE TABLE IF NOT EXISTS valores (chave TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS colecoes (nome TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS sync_operacoes (id TEXT PRIMARY KEY, hash TEXT NOT NULL, rev INTEGER NOT NULL);`);
  const ok = db.prepare('PRAGMA quick_check').get();
  if (ok && Object.values(ok)[0] !== 'ok') console.error('ATENÇÃO: o banco de dados pode estar danificado. Use um backup da pasta dados\\backups.');

  const q = n => `"${n}"`;
  const getMeta = k => { const r = db.prepare('SELECT valor FROM meta WHERE chave = ?').get(k); return r ? r.valor : null; };
  const setMeta = db.prepare('INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor');
  const setValor = db.prepare('INSERT INTO valores (chave, json) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET json = excluded.json');
  const delValor = db.prepare('DELETE FROM valores WHERE chave = ?');
  const addColecao = db.prepare('INSERT OR IGNORE INTO colecoes (nome) VALUES (?)');
  const delColecao = db.prepare('DELETE FROM colecoes WHERE nome = ?');
  const consultarOperacao = db.prepare('SELECT hash, rev FROM sync_operacoes WHERE id = ?');
  const gravarOperacao = db.prepare('INSERT INTO sync_operacoes (id, hash, rev) VALUES (?, ?, ?)');
  const stmts = new Map(); // comandos preparados por tabela
  function tabela(nome) {
    if (!stmts.has(nome)) {
      db.exec(`CREATE TABLE IF NOT EXISTS ${q(nome)} (id TEXT PRIMARY KEY, ordem INTEGER NOT NULL, dados TEXT NOT NULL, alterado TEXT NOT NULL)`);
      if (nome === 'produtos') db.exec(`
        CREATE INDEX IF NOT EXISTS _zp_produto ON produtos(json_extract(dados,'$.pelicula.sku')) WHERE json_extract(dados,'$.pelicula') IS NOT NULL;
        CREATE VIEW IF NOT EXISTS _zp_variantes AS SELECT id AS produto_id, json_extract(dados,'$.codigo') AS codigo,
          json_extract(dados,'$.pelicula.sku') AS referencia, json_extract(dados,'$.pelicula.tipo') AS tipo,
          json_extract(dados,'$.pelicula.local') AS local FROM produtos WHERE json_extract(dados,'$.pelicula') IS NOT NULL;`);
      if (nome === 'mov') db.exec("CREATE INDEX IF NOT EXISTS _zp_mov ON mov(json_extract(dados,'$.prodId'))");
      if (nome === 'pelTestes') db.exec("CREATE INDEX IF NOT EXISTS _zp_testes ON pelTestes(json_extract(dados,'$.variante'),json_extract(dados,'$.modelo'))");
      stmts.set(nome, {
        grava: db.prepare(`INSERT INTO ${q(nome)} (id, ordem, dados, alterado) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET ordem = excluded.ordem, dados = excluded.dados, alterado = excluded.alterado`),
        ordem: db.prepare(`UPDATE ${q(nome)} SET ordem = ? WHERE id = ?`),
        apaga: db.prepare(`DELETE FROM ${q(nome)} WHERE id = ?`),
        tudo: db.prepare(`SELECT id, ordem, dados FROM ${q(nome)} ORDER BY ordem`),
        limpa: db.prepare(`DELETE FROM ${q(nome)}`),
      });
    }
    return stmts.get(nome);
  }

  // ---------- carregar para a memória ----------
  // cache: nome -> Map(id -> { ordem, dados }) para saber o que mudou
  let cache = new Map(), valores = new Map(), chaves = [], rev = 0, state = null, json = 'null', salvoEm = '';
  function carregar() {
    cache = new Map(); valores = new Map();
    rev = +(getMeta('rev') || 0); salvoEm = getMeta('salvoEm') || '';
    chaves = JSON.parse(getMeta('chaves') || '[]');
    if (!getMeta('temEstado')) { state = null; json = 'null'; return; }
    for (const r of db.prepare('SELECT chave, json FROM valores').all()) valores.set(r.chave, r.json);
    const partes = [];
    const cols = db.prepare('SELECT nome FROM colecoes').all().map(r => r.nome);
    const montado = {};
    for (const nome of cols) {
      const m = new Map(); const linhas = [];
      for (const r of tabela(nome).tudo.all()) { m.set(r.id, { ordem: r.ordem, dados: r.dados }); linhas.push(r.dados); }
      cache.set(nome, m); montado[nome] = '[' + linhas.join(',') + ']';
    }
    for (const [k, v] of valores) montado[k] = v;
    const ordemChaves = chaves.filter(k => k in montado).concat(Object.keys(montado).filter(k => !chaves.includes(k)));
    for (const k of ordemChaves) partes.push(JSON.stringify(k) + ':' + montado[k]);
    json = '{' + partes.join(',') + '}';
    state = JSON.parse(json);
  }
  carregar();

  // ---------- salvar (só o que mudou, numa transação) ----------
  function salvar(novo, operacao, complemento) {
    const agora = new Date().toISOString();
    const novoCache = new Map(cache), novosValores = new Map(valores);
    const chavesNovas = Object.keys(novo);
    db.exec('BEGIN IMMEDIATE');
    try {
      const colecoesAtuais = new Set(cache.keys());
      for (const k of chavesNovas) {
        const v = novo[k];
        const podeTabela = NOME_TABELA.test(k) && !RESERVADAS.has(k.toLowerCase());
        const vira = podeTabela && ehColecao(v) && (colecoesAtuais.has(k) || v.length > 0);
        if (vira) {
          const T = tabela(k);
          if (!colecoesAtuais.has(k)) { addColecao.run(k); if (novosValores.has(k)) { delValor.run(k); novosValores.delete(k); } }
          const velho = cache.get(k) || new Map();
          const ids = v.map(x => String(x.id));
          const antigos = new Map(); for (const [id, r] of velho) antigos.set(id, r.ordem);
          let ordens = calcularOrdem(new Map(ids.filter(id => antigos.has(id)).map(id => [id, antigos.get(id)])), ids);
          const renumerar = !ordens;
          if (renumerar) ordens = new Map(ids.map((id, i) => [id, (i + 1) * PASSO]));
          const m = new Map();
          v.forEach((x, i) => {
            const id = ids[i], dados = JSON.stringify(x), o = ordens.get(id), r = velho.get(id);
            if (!r || r.dados !== dados) T.grava.run(id, o, dados, agora);
            else if (r.ordem !== o) T.ordem.run(o, id);
            m.set(id, { ordem: o, dados });
          });
          for (const id of velho.keys()) if (!m.has(id)) T.apaga.run(id);
          novoCache.set(k, m);
        } else {
          if (colecoesAtuais.has(k)) { tabela(k).limpa.run(); delColecao.run(k); novoCache.delete(k); }
          const s = JSON.stringify(v === undefined ? null : v);
          if (novosValores.get(k) !== s) { setValor.run(k, s); novosValores.set(k, s); }
        }
      }
      // listas que sumiram do estado
      for (const k of colecoesAtuais) if (!(k in novo)) { tabela(k).limpa.run(); delColecao.run(k); novoCache.delete(k); }
      for (const k of [...novosValores.keys()]) if (!(k in novo)) { delValor.run(k); novosValores.delete(k); }
      setMeta.run('rev', String(rev + 1)); setMeta.run('salvoEm', agora);
      setMeta.run('chaves', JSON.stringify(chavesNovas)); setMeta.run('temEstado', '1');
      if (operacao) gravarOperacao.run(operacao.id, operacao.hash, rev + 1);
      if (complemento) complemento(db);
      db.exec('COMMIT');
    } catch (e) {
      stmts.clear();
      try { db.exec('ROLLBACK'); } catch (_) { }
      throw e;
    }
    cache = novoCache; valores = novosValores; chaves = chavesNovas;
    rev += 1; salvoEm = agora; state = novo; json = JSON.stringify(novo);
    backupDiario();
  }

  // ---------- cópia por dia (guarda 60 dias) ----------
  function backupDiario() {
    const f = path.join(BACKUPS, `banco-${hoje()}.db`);
    if (fs.existsSync(f)) return;
    try {
      db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
      limparBackups(BACKUPS, /^banco-\d{4}-\d\d-\d\d\.db$/);
    } catch (e) { console.error('Backup diário falhou:', e.message); }
  }

  // ---------- trazer o estado.json antigo (uma vez) ----------
  const ARQ_ANTIGO = path.join(DADOS, 'estado.json');
  if (!getMeta('temEstado') && fs.existsSync(ARQ_ANTIGO)) {
    const antigo = lerJSON(ARQ_ANTIGO);
    if (antigo && antigo.state) {
      rev = +antigo.rev || 0;
      salvar(antigo.state);
      try { fs.renameSync(ARQ_ANTIGO, path.join(DADOS, 'estado.json.migrado')); } catch (e) { }
      console.log('Dados do arquivo estado.json trazidos para o banco de dados.');
    }
  }

  function info() {
    let tamanho = 0; for (const s of ['', '-wal']) try { tamanho += fs.statSync(ARQ + s).size; } catch (e) { }
    const tabelas = [...cache.entries()].map(([nome, m]) => ({ nome, linhas: m.size })).sort((a, b) => b.linhas - a.linhas);
    const backups = (() => { try { return fs.readdirSync(BACKUPS).filter(n => /^banco-.*\.db$/.test(n)).sort(); } catch (e) { return []; } })();
    return { tipo: 'sqlite', arquivo: ARQ, tamanho, tabelas, registros: tabelas.reduce((s, t) => s + t.linhas, 0), ultimoBackup: backups[backups.length - 1] || '', backups: backups.length, salvoEm };
  }
  // cópia completa e consistente do banco num arquivo (usada no backup da nuvem)
  function exportar(destino) {
    const tmp = destino + '.tmp';
    try { fs.unlinkSync(tmp); } catch (e) { }
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    try { fs.renameSync(tmp, destino); } catch (e) { fs.copyFileSync(tmp, destino); try { fs.unlinkSync(tmp); } catch (_) { } }
  }
  // fecha direito ao sair (junta o arquivo -wal ao banco)
  process.on('exit', () => { try { db.close(); } catch (e) { } });

  return {
    get rev() { return rev; }, get state() { return state; }, get json() { return json; },
    salvar, operacao: id => consultarOperacao.get(id), info, exportar, extensao: '.db', _db: db, _recarregar: carregar,
  };
}

// Node.js antigo, sem SQLite: o mesmo jeito de antes (um arquivo JSON)
function criarArquivo(DADOS, BACKUPS) {
  const ARQ = path.join(DADOS, 'estado.json');
  let d = lerJSON(ARQ) || { rev: 0, state: null }; let json = JSON.stringify(d.state);
  function salvar(state, operacao) {
    const rev = d.rev + 1;
    const operacoes = operacao ? { ...d.operacoes, [operacao.id]: { hash: operacao.hash, rev } } : d.operacoes;
    const novo = { rev, salvoEm: new Date().toISOString(), state, operacoes };
    gravarArq(ARQ, JSON.stringify(novo));
    d = novo; json = JSON.stringify(state);
    const bk = path.join(BACKUPS, `estado-${hoje()}.json`);
    if (!fs.existsSync(bk)) { try { fs.copyFileSync(ARQ, bk); limparBackups(BACKUPS, /^estado-\d{4}-\d\d-\d\d\.json$/); } catch (e) { console.error('Backup diário falhou:', e.message); } }
  }
  return {
    get rev() { return d.rev; }, get state() { return d.state; }, get json() { return json; }, salvar,
    operacao: id => d.operacoes?.[id],
    extensao: '.json', exportar(destino) { fs.copyFileSync(ARQ, destino); },
    info() { let tamanho = 0; try { tamanho = fs.statSync(ARQ).size; } catch (e) { } return { tipo: 'arquivo', arquivo: ARQ, tamanho, tabelas: [], registros: 0, salvoEm: d.salvoEm || '' }; },
  };
}

function criar({ dados, backups }) {
  fs.mkdirSync(backups, { recursive: true });
  const DatabaseSync = carregarSqlite();
  if (DatabaseSync) return criarSqlite(DatabaseSync, dados, backups);
  console.log('Aviso: este Node.js não tem SQLite (precisa da versão 22.5 ou mais nova). Usando o arquivo estado.json.');
  return criarArquivo(dados, backups);
}

module.exports = { criar, _teste: { calcularOrdem, ehColecao } };
