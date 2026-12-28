'use strict';
const path = require('node:path');
const { analisar, exigir } = require('./peliculas-importar');
const { randomUUID } = require('node:crypto');
const subir = `
  CREATE TABLE IF NOT EXISTS _zp_meta(hash TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS _zp_aparelho(id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS _zp_referencia(sku TEXT PRIMARY KEY, nome TEXT NOT NULL, principal INTEGER NOT NULL REFERENCES _zp_aparelho(id), lista TEXT, pagina INTEGER, tipo TEXT);
  CREATE TABLE IF NOT EXISTS _zp_relacao(sku TEXT NOT NULL REFERENCES _zp_referencia(sku), alvo INTEGER NOT NULL REFERENCES _zp_aparelho(id), origem TEXT, situacao TEXT, PRIMARY KEY(sku,alvo)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS _zp_alvo ON _zp_relacao(alvo,sku);
  CREATE INDEX IF NOT EXISTS _zp_principal ON _zp_referencia(principal);
`;
const descer = `
  DROP TABLE IF EXISTS _zp_complemento;
  DROP TABLE IF EXISTS _zp_grupo_a3;
  DROP TABLE IF EXISTS _zp_meta;
  DROP VIEW IF EXISTS _zp_variantes;
  DROP INDEX IF EXISTS _zp_produto;
  DROP INDEX IF EXISTS _zp_mov;
  DROP INDEX IF EXISTS _zp_testes;
  DROP TABLE IF EXISTS _zp_relacao;
  DROP TABLE IF EXISTS _zp_referencia;
  DROP TABLE IF EXISTS _zp_aparelho;`;
function substituir(sql, base) {
  sql.exec(subir);
  sql.exec('DELETE FROM _zp_relacao; DELETE FROM _zp_referencia; DELETE FROM _zp_aparelho;');
  sql.exec('DELETE FROM _zp_meta');
  sql.prepare('INSERT INTO _zp_meta VALUES (?)').run(base.hash);
  const aparelhos = new Map();
  const incluir = sql.prepare('INSERT INTO _zp_aparelho VALUES (?,?)');
  const ficha = sql.prepare('INSERT INTO _zp_referencia VALUES (?,?,?,?,?,?)');
  const ligar = sql.prepare('INSERT INTO _zp_relacao VALUES (?,?,?,?)');
  for (const r of base.refs) {
    if (!aparelhos.has(r.modelo)) {
      aparelhos.set(r.modelo, aparelhos.size + 1);
      incluir.run(aparelhos.size, r.modelo);
    }
    ficha.run(r.sku, r.nome, aparelhos.get(r.modelo), r.lista, r.pagina, r.tipo);
  }
  for (const r of base.refs)
    for (const [modelo, origem, status] of r.rel) ligar.run(r.sku, aparelhos.get(modelo), origem, status);
}
function compactar(sql, hash) {
  const modelos = sql
    .prepare('SELECT id,nome FROM _zp_aparelho ORDER BY id')
    .all()
    .map((a) => a.nome);
  const refs = sql.prepare('SELECT sku,nome,principal,lista,pagina,tipo FROM _zp_referencia ORDER BY sku').all();
  const pares = [],
    notas = [],
    codigos = new Map();
  const skus = new Map(refs.map((r, i) => [r.sku, i]));
  for (const l of sql.prepare('SELECT * FROM _zp_relacao').iterate()) {
    const k = l.origem + '|' + l.situacao;
    if (!codigos.has(k)) codigos.set(k, notas.push([l.origem, l.situacao]) - 1);
    pares.push(skus.get(l.sku), l.alvo - 1, codigos.get(k));
  }
  const grupos = sql.prepare("SELECT 1 FROM sqlite_master WHERE name='_zp_grupo_a3'").get()
    ? sql.prepare('SELECT modelo,bloco,pagina FROM _zp_grupo_a3 WHERE hash=?').all(hash)
    : [];
  const complemento = sql.prepare("SELECT 1 FROM sqlite_master WHERE name='_zp_complemento'").get()
    ? sql
        .prepare('SELECT dados FROM _zp_complemento ORDER BY modelo')
        .all()
        .map((r) => JSON.parse(r.dados))
    : [];
  return { hash, modelos, refs, notas, pares, grupos, complemento };
}
function criar(db, backups, salvarEstado) {
  let previa, cache;
  return function executar(acao, corpo, op) {
    const sql = db._db;
    exigir(sql, 'Execute o servidor com SQLite e Node 22.13 ou superior.');
    const hashLocal = sql.prepare("SELECT 1 FROM sqlite_master WHERE name='_zp_meta'").get()
      ? sql.prepare('SELECT hash FROM _zp_meta').get()?.hash
      : null;
    if (acao === 'base') {
      const hash = db.state.pelHash;
      if (!hash || hashLocal !== hash) return { refs: [], modelos: [], pares: [], notas: [] };
      if (cache?.hash !== hash) cache = compactar(sql, hash);
      return cache;
    }
    exigir(op.papel === 'admin', 'Somente um administrador pode importar a base.');
    if (acao === 'prever') {
      try {
        previa = analisar(corpo);
      } catch (e) {
        exigir(false, e.status ? e.message : 'Verifique os arquivos ZIP, PDF e CSV.');
      }
      return {
        hash: previa.hash,
        total: previa.total,
        paginas: previa.paginas,
        refs: previa.refs.map(({ rel, ...r }) => ({ ...r, quantidadeRelacoes: rel.length })),
      };
    }
    exigir(acao === 'importar' && previa && previa.hash === corpo.hash, 'Atualize a prévia.');
    exigir(Array.isArray(corpo.skus) && corpo.skus.length <= previa.refs.length, 'Seleção inválida.');
    const novo = structuredClone(db.state);
    const usados = new Set(
      novo.produtos
        .flatMap((p) => [p.codigo, p.barras, p.pelicula?.sku])
        .filter(Boolean)
        .map((x) => String(x).trim().toUpperCase())
    );
    const novos = [],
      ignorados = [];
    const refs = new Map(previa.refs.map((r) => [r.sku, r]));
    const data = new Date().toISOString();
    novo.seq ||= {};
    const seqAtual = novo.seq.produtos || 0;
    let seq = novo.produtos.reduce((n, p) => Math.max(n, p.id), seqAtual);
    for (const sku of new Set(corpo.skus)) {
      const r = refs.get(sku);
      exigir(r, 'Referência inválida.');
      if (usados.has(sku) || novo.produtos.some((p) => p.nome.trim().toLowerCase() === r.nome.toLowerCase())) {
        ignorados.push(sku);
        continue;
      }
      const tipo = r.tipo || String(corpo.tipo || '').trim();
      exigir(tipo && tipo.length <= 70, 'Escolha um tipo para os produtos selecionados.');
      const p = {
        id: ++seq,
        codigo: sku,
        barras: '',
        categoria: 'Películas',
        nome: r.nome,
        marca: '',
        modelo: r.modelo,
        estoque: 0,
        estoqueMin: 0,
        custo: 0,
        custoInformado: false,
        preco: 0,
        ativo: false,
        criado: data,
        imei: false,
        obs: 'Conferir encaixe antes da aplicação.',
        pelicula: { sku, tipo, local: '', pendente: true },
      };
      novos.push(p);
      usados.add(sku);
    }
    const mudou = novo.pelHash !== previa.hash || hashLocal !== previa.hash;
    if (!mudou && !novos.length) return { rev: db.rev, criados: 0, ignorados };
    const arquivo = 'antes-peliculas-' + Date.now() + '.db';
    db.exportar(path.join(backups, arquivo));
    novo.pelHash = previa.hash;
    if (novos.length) {
      novo.seq.produtos = seq;
      novo.categorias ||= [...new Set(novo.produtos.map((p) => p.categoria).filter(Boolean))];
      if (!novo.categorias.includes('Películas')) novo.categorias.push('Películas');
      novo.produtos.push(...novos);
      for (const p of novos)
        (novo.pelHistorico ||= []).push({
          id: randomUUID(),
          data,
          usuario: op.nome,
          prodId: p.id,
          acao: 'Cadastro por importação',
          resumo: p.codigo + ' · ' + p.pelicula.tipo,
        });
    }
    (novo.pelHistorico ||= []).push({
      id: randomUUID(),
      data,
      usuario: op.nome,
      acao: 'Importação',
      quantidade: novos.length,
      hash: previa.hash,
    });
    salvarEstado(novo, null, op, mudou ? (sql) => substituir(sql, previa) : null);
    cache = null;
    return { rev: db.rev, criados: novos.length, ignorados, arquivo };
  };
}
module.exports = { criar, subir, descer, substituir, compactar };
