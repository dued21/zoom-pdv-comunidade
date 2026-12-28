'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../zoom-pdv/peliculas');
const B = require('../zoom-pdv/peliculas-db');
const refs = ['Moto G22', 'Poco F3', 'Galaxy A15'].map((modelo, i) => ({
  sku: 'ZP000' + i,
  modelo,
  nome: 'Teste ' + i,
  tipo: '',
  lista: 'Teste',
  pagina: 1,
  rel: i === 0 ? [['Poco F3', 'Ficha', 'Parcial']] : [],
}));
const p = {
  id: 1,
  codigo: 'V1',
  modelo: 'Moto G22',
  nome: 'Vidro',
  estoque: 2,
  estoqueMin: 2,
  ativo: true,
  pelicula: { sku: refs[0].sku, tipo: 'Vidro comum', local: 'A' },
};
function base() {
  const sql = new DatabaseSync(':memory:');
  try {
    B.substituir(sql, { hash: 'teste', refs });
    return P.indexar(B.compactar(sql, 'teste'));
  } finally {
    sql.close();
  }
}
test('Siglas preservam as versões comerciais', () => {
  for (const [a, b] of Object.entries({
    IP15: 'iPhone 15',
    'IP 13 PM': 'iPhone 13 Pro Max',
    RN13: 'Redmi Note 13',
    'RM NOTE 13': 'Redmi Note 13',
    G22: 'Motorola Moto G22',
    A15: 'Samsung Galaxy A15',
    'PC F3': 'Poco F3',
  }))
    assert.equal(P.chave(a), P.chave(b));
  assert.equal(
    new Set(['', '4G', '5G', 'Pro', 'Plus', 'Ultra', 'Pro Max'].map((s) => P.chave('RN13 ' + s))).size,
    7
  );
});
test('Vínculo em uma direção e decisão persistente por variante', () => {
  const b = base(),
    outro = { ...p, id: 2, modelo: 'Poco F3', pelicula: { ...p.pelicula, sku: refs[1].sku } };
  assert.equal(P.avaliar(outro, 'G22', b, new Map()).nivel, 'sem');
  const s = { produtos: [p], pelTestes: [] };
  assert.equal(P.buscar(s, 'G22', b)[0].nivel, 'original');
  assert.equal(P.buscar(s, 'PC F3', b)[0].nivel, 'base');
  for (const nivel of ['sim', 'talvez', 'nao', 'sem']) {
    s.pelTestes.push({ variante: P.id(p), modelo: 'Poco F3', nivel });
    const item = P.buscar(s, 'PC F3', base())[0];
    assert.equal(item.nivel, nivel);
    assert.equal(item.ok, ['sim', 'talvez'].includes(nivel));
    assert.equal(
      P.avaliar({ ...p, pelicula: { ...p.pelicula, tipo: 'Fosca' } }, 'PC F3', b, P.decisoes(s)).nivel,
      'base'
    );
  }
});
test('Sete relatórios descontam devoluções, ignoram canceladas e consolidam siglas', () => {
  const itens = [{ prodId: 1, qtd: 3 }];
  const r = P.relatorios(
    {
      produtos: [p],
      vendas: [
        { status: 'ok', itens },
        { status: 'cancelada', itens },
      ],
      devolucoes: [{ itens: [{ prodId: 1, qtd: 1 }] }],
      pelBuscas: [{ modelo: 'PC F3' }, { modelo: 'Poco F3' }],
      pelTestes: [
        { modelo: 'A15', variante: P.id(p), nivel: 'nao' },
        { modelo: 'PC F3', variante: P.id(p), nivel: 'sim' },
      ],
    },
    base()
  );
  assert.equal(r.length, 7);
  assert.deepEqual(
    r.map((x) => x[2].length),
    [1, 1, 0, 1, 1, 1, 1]
  );
  assert.equal(r[0][2][0][3], 2);
  assert.deepEqual(r[1][2], [['Poco F3', 2]]);
  assert.deepEqual(r[6][2][0].slice(-2), [2, 0]);
});
test('Falha de gravação reverte catálogo e saldo juntos. Reversão mantém produtos', (t) => {
  const dados = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pel-test-'));
  const backups = path.join(dados, 'backups');
  const db = require('../zoom-pdv/banco').criar({ dados, backups }),
    sql = db._db;
  t.after(() => {
    sql.close();
    fs.rmSync(dados, { recursive: true, force: true });
  });
  const estado = { produtos: [p], vendas: [] };
  db.salvar(estado, null, (c) => B.substituir(c, { hash: 'um', refs }));
  const executar = B.criar(db, backups, () => assert.fail());
  assert.throws(() => executar('prever', {}, { papel: 'vendedor' }), /administrador/);
  assert.throws(() => executar('prever', { pdf: '', zip: '', catalogo: '' }, { papel: 'admin' }), /PDF/);
  assert.throws(
    () =>
      db.salvar({ produtos: [{ ...p, estoque: 0 }] }, null, (c) =>
        B.substituir(c, { hash: 'dois', refs: [...refs, refs[0]] })
      ),
    /UNIQUE/
  );
  assert.equal(sql.prepare('SELECT hash FROM _zp_meta').get().hash, 'um');
  assert.equal(sql.prepare("SELECT json_extract(dados,'$.estoque') AS n FROM produtos").get().n, 2);
  const reverter = require('../installer/ReverterPeliculas.cjs');
  const origem = path.join(dados, 'zoom-pdv.db');
  const destino = path.join(dados, 'reversao.db');
  reverter(origem, destino);
  assert.throws(() => reverter(origem, destino), /novo/);
  const copia = new DatabaseSync(destino, { readOnly: true });
  try {
    assert.equal(copia.prepare('SELECT count(*) AS n FROM produtos').get().n, 1);
    assert.equal(copia.prepare("SELECT 1 FROM sqlite_master WHERE name='_zp_meta'").get(), undefined);
    assert.equal(sql.prepare('SELECT hash FROM _zp_meta').get().hash, 'um');
  } finally {
    copia.close();
  }
  sql.exec(B.descer);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM produtos').get().n, 1);
  B.substituir(sql, { hash: 'tres', refs });
  assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
});

test('A3 exige relação direcionada e preserva alertas e testes da loja', () => {
  const b = base();
  const k = P.chave('PC F3');
  const link = b.rel.get(k).get(p.pelicula.sku);
  link[1] = 'Contagem confere';
  const nivel = () => P.avaliar(p, 'PC F3', b, new Map()).nivel;
  assert.equal(nivel(), 'base');
  b.grupos.set(P.chave('G22'), { bloco: 1, pagina: 1 });
  b.grupos.set(k, { bloco: 1, pagina: 1 });
  assert.equal(nivel(), 'grupo');
  assert.equal(P.classificar(b.refs.get('ZP0001'), P.chave('G22'), b), 'sem');
  b.grupos.set(k, { bloco: 2, pagina: 2 });
  assert.equal(nivel(), 'alternativa');
  for (const status of ['Busca ambígua', 'Lista parcial']) {
    link[1] = status;
    assert.equal(nivel(), 'base');
  }
  link[1] = 'Confirmada pela loja';
  assert.equal(nivel(), 'sim');
  const manual = P.decisoes({ pelTestes: [{ variante: P.id(p), modelo: 'Poco F3', nivel: 'nao' }] });
  assert.equal(P.avaliar(p, 'PC F3', b, manual).nivel, 'nao');
});

test('Lista parcial mantém o XR no grupo do iPhone 11 e respeita rejeições', () => {
  const b = P.indexar({
    modelos: ['iPhone 11', 'iPhone XR', 'iPhone 12'],
    refs: [{ sku: 'A', principal: 1 }, { sku: 'B', principal: 2 }, { sku: 'C', principal: 3 }],
    pares: [1, 0, 0, 0, 1, 0, 2, 0, 0],
    notas: [['Ficha', 'Lista parcial']],
    grupos: ['iPhone 11', 'iPhone XR', 'iPhone 12'].map((modelo, i) => ({ modelo, bloco: i < 2 ? 1 : 2, pagina: 1 })),
  });
  assert.equal(P.classificar(b.refs.get('A'), P.chave('IP XR'), b), 'grupo');
  assert.equal(P.classificar(b.refs.get('C'), P.chave('IP11'), b), 'base');
  assert.equal(P.classificar(b.refs.get('B'), P.chave('IP11 Pro'), b), 'sem');
  const xr = { ...p, modelo: 'iPhone XR', pelicula: { sku: 'B', tipo: 'Vidro comum' } };
  const s = { produtos: [xr] };
  const [item] = P.buscar(s, 'IP11', b);
  assert.equal(item.nivel, 'grupo');
  assert.match(item.nota, /Lista parcial/);
  assert.equal(item.ok, true);
  s.pelTestes = [{ variante: P.id(xr), modelo: 'iPhone 11', nivel: 'nao' }];
  assert.equal(P.buscar(s, 'IP11', b)[0].ok, false);
});

test('Complemento exige teste por variante e não inverte a indicação', () => {
  const b = P.indexar({
    modelos: ['Moto G22'], refs: [], pares: [],
    complemento: [
      { modelo: 'Moto G23', nivel: 'CATÁLOGO', opcoes: ['Moto G22'], origem: 'Teste', nota: 'Somente cerâmica' },
      { modelo: 'Galaxy A55', nivel: 'PENDENTE', opcoes: ['Moto G22'] },
    ],
  });
  assert.equal(b.nomes.size, 3);
  const s = { produtos: [p] };
  const [item] = P.buscar(s, 'G23', b);
  assert.equal(item.conferir, true);
  assert.equal(item.ok, false);
  assert.equal(P.buscar(s, 'A55', b)[0].nivel, 'sem');
  assert.equal(P.avaliar({ ...p, modelo: 'Moto G23' }, 'G22', b, new Map()).nivel, 'sem');
  s.pelTestes = [{ variante: P.id(p), modelo: 'Moto G23', nivel: 'sim' }];
  assert.equal(P.buscar(s, 'G23', b)[0].ok, true);
  s.pelTestes.push({ variante: P.id(p), modelo: 'Moto G23', nivel: 'nao' });
  assert.equal(P.buscar(s, 'G23', b)[0].ok, false);
});
