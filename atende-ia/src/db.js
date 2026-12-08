import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'atende-ia.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS empresas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  plano_status TEXT NOT NULL DEFAULT 'teste',
  ia_ativa INTEGER NOT NULL DEFAULT 1,
  nome_assistente TEXT NOT NULL DEFAULT 'Assistente',
  instrucoes TEXT NOT NULL DEFAULT '',
  base_conhecimento TEXT NOT NULL DEFAULT '',
  msg_transferencia TEXT NOT NULL DEFAULT 'Vou chamar um atendente da nossa equipe para continuar com você. Só um instante!',
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS conversas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  jid TEXT NOT NULL,
  telefone TEXT,
  nome TEXT,
  ia_pausada INTEGER NOT NULL DEFAULT 0,
  precisa_humano INTEGER NOT NULL DEFAULT 0,
  nao_lidas INTEGER NOT NULL DEFAULT 0,
  ultima_msg TEXT,
  ultima_msg_em TEXT,
  UNIQUE (empresa_id, jid)
);

CREATE TABLE IF NOT EXISTS mensagens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversa_id INTEGER NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
  origem TEXT NOT NULL CHECK (origem IN ('cliente', 'ia', 'humano')),
  texto TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_mensagens_conversa ON mensagens (conversa_id, id);
CREATE INDEX IF NOT EXISTS idx_conversas_empresa ON conversas (empresa_id, ultima_msg_em);
`);

// Checklist de respostas: cada mensagem do cliente guarda quando foi respondida.
if (!db.prepare('PRAGMA table_info(mensagens)').all().some((c) => c.name === 'respondida_em')) {
  db.exec(`ALTER TABLE mensagens ADD COLUMN respondida_em TEXT;
    -- Mensagens antigas que já têm resposta depois delas contam como respondidas.
    UPDATE mensagens SET respondida_em = criado_em
     WHERE origem = 'cliente' AND EXISTS (
       SELECT 1 FROM mensagens r WHERE r.conversa_id = mensagens.conversa_id AND r.id > mensagens.id AND r.origem != 'cliente');`);
}

// Vendas fechadas pela assistente (para o dono separar o produto).
db.exec(`CREATE TABLE IF NOT EXISTS pedidos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversa_id INTEGER NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
  resumo TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
)`);

export function salvarPedido(conversaId, resumo) {
  db.prepare('INSERT INTO pedidos (conversa_id, resumo) VALUES (?, ?)').run(conversaId, resumo);
}

// ---------- Empresas ----------

const CAMPOS_CONFIG = ['nome', 'ia_ativa', 'nome_assistente', 'instrucoes', 'base_conhecimento', 'msg_transferencia'];

export function criarEmpresa({ nome, email, senhaHash }) {
  const r = db
    .prepare('INSERT INTO empresas (nome, email, senha_hash) VALUES (?, ?, ?)')
    .run(nome, email, senhaHash);
  return buscarEmpresa(Number(r.lastInsertRowid));
}

export function buscarEmpresa(id) {
  return db.prepare('SELECT * FROM empresas WHERE id = ?').get(id);
}

export function buscarEmpresaPorEmail(email) {
  return db.prepare('SELECT * FROM empresas WHERE email = ?').get(email);
}

export function atualizarConfig(id, dados) {
  const campos = CAMPOS_CONFIG.filter((c) => dados[c] !== undefined);
  if (!campos.length) return buscarEmpresa(id);
  const valores = campos.map((c) => (c === 'ia_ativa' ? (dados[c] ? 1 : 0) : String(dados[c])));
  db.prepare(`UPDATE empresas SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...valores, id);
  return buscarEmpresa(id);
}

export function empresaPublica(e) {
  if (!e) return null;
  const { senha_hash, ...resto } = e;
  return { ...resto, ia_ativa: !!resto.ia_ativa };
}

// ---------- Conversas ----------

export function obterConversa(empresaId, jid, { telefone, nome } = {}) {
  let c = db.prepare('SELECT * FROM conversas WHERE empresa_id = ? AND jid = ?').get(empresaId, jid);
  if (!c) {
    const r = db
      .prepare('INSERT INTO conversas (empresa_id, jid, telefone, nome) VALUES (?, ?, ?, ?)')
      .run(empresaId, jid, telefone || null, nome || null);
    c = buscarConversa(Number(r.lastInsertRowid));
  } else if ((nome && nome !== c.nome) || (telefone && !c.telefone)) {
    db.prepare('UPDATE conversas SET nome = COALESCE(?, nome), telefone = COALESCE(telefone, ?) WHERE id = ?').run(
      nome || null,
      telefone || null,
      c.id
    );
    c = buscarConversa(c.id);
  }
  return c;
}

// Quantas mensagens do cliente ainda estão sem resposta (checklist).
const SEM_RESPOSTA = "(SELECT COUNT(*) FROM mensagens m WHERE m.conversa_id = conversas.id AND m.origem = 'cliente' AND m.respondida_em IS NULL) AS sem_resposta";

export function buscarConversa(id) {
  return db.prepare(`SELECT *, ${SEM_RESPOSTA} FROM conversas WHERE id = ?`).get(id);
}

export function listarConversas(empresaId) {
  return db
    .prepare(`SELECT *, ${SEM_RESPOSTA} FROM conversas WHERE empresa_id = ? ORDER BY ultima_msg_em DESC NULLS LAST LIMIT 300`)
    .all(empresaId);
}

export function definirPausa(conversaId, pausada, precisaHumano = 0) {
  db.prepare('UPDATE conversas SET ia_pausada = ?, precisa_humano = ? WHERE id = ?').run(
    pausada ? 1 : 0,
    precisaHumano ? 1 : 0,
    conversaId
  );
  return buscarConversa(conversaId);
}

export function zerarNaoLidas(conversaId) {
  db.prepare('UPDATE conversas SET nao_lidas = 0 WHERE id = ?').run(conversaId);
}

// ---------- Mensagens ----------

export function salvarMensagem(conversaId, origem, texto) {
  const r = db.prepare('INSERT INTO mensagens (conversa_id, origem, texto) VALUES (?, ?, ?)').run(conversaId, origem, texto);
  db.prepare(
    `UPDATE conversas SET ultima_msg = ?, ultima_msg_em = datetime('now'),
       nao_lidas = nao_lidas + ? WHERE id = ?`
  ).run(texto.slice(0, 200), origem === 'cliente' ? 1 : 0, conversaId);
  return db.prepare('SELECT * FROM mensagens WHERE id = ?').get(Number(r.lastInsertRowid));
}

// Mensagens do cliente ainda sem resposta, da mais antiga para a mais nova.
export function listarPendentes(conversaId) {
  return db
    .prepare("SELECT * FROM mensagens WHERE conversa_id = ? AND origem = 'cliente' AND respondida_em IS NULL ORDER BY id")
    .all(conversaId);
}

// Marca como respondidas as mensagens do cliente até ateId (ou todas). Devolve os ids marcados.
export function marcarRespondidas(conversaId, ateId = Number.MAX_SAFE_INTEGER) {
  return db
    .prepare(
      `UPDATE mensagens SET respondida_em = datetime('now')
        WHERE conversa_id = ? AND origem = 'cliente' AND respondida_em IS NULL AND id <= ? RETURNING id`
    )
    .all(conversaId, ateId)
    .map((r) => r.id);
}

export function listarMensagens(conversaId, limite = 200) {
  return db
    .prepare('SELECT * FROM (SELECT * FROM mensagens WHERE conversa_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC')
    .all(conversaId, limite);
}
