'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { criarPedido, receberPedido, devolverFornecedor } = require('../zoom-pdv/gestao-estoque');

const ctx = { operador: { id: 1, nome: 'Teste' }, data: '2026-01-01T10:00:00Z' };
const novo = () => ({ fornecedores: [{ id: 'f' }], produtos: [], mov: [], seq: {} });
const pedido = { id: 'a'.repeat(32), fornecedorId: 'f', linhas: [
  { avulsoId: 'b'.repeat(32), nome: ' Tela de teste ', qtd: 2, custo: 1000 },
  { avulsoId: 'c'.repeat(32), nome: 'Flex', qtd: 1, custo: 500 }
] };

test('avulsos preservam identidade, custos e saldos sem alterar o catálogo', () => {
  const e = novo();
  const p = criarPedido(e, pedido, ctx).registro;
  assert.equal(criarPedido(e, pedido, ctx).mudou, false);
  assert.equal(p.linhas[0].nome, 'Tela de teste');
  const entrega = { id: 'd'.repeat(32), pedidoId: p.id, frete: 150,
    linhas: pedido.linhas.map(l => ({ ...l, nome: 'ignorar', qtd: 1 })) };
  receberPedido(e, entrega, ctx);
  assert.equal(p.status, 'Parcial');
  assert.equal(receberPedido(e, entrega, ctx).mudou, false);
  assert.deepEqual(p.entregas[0].linhas.map(l => [l.nome, l.custoTotal]), [['Tela de teste', 1100], ['Flex', 550]]);
  assert.throws(() => receberPedido(e, { ...entrega, id: 'e'.repeat(32) }, ctx));
  receberPedido(e, { id: 'f'.repeat(32), pedidoId: p.id, linhas: [entrega.linhas[0]] }, ctx);
  assert.equal(p.status, 'Recebido');
  const dev = { id: '1'.repeat(32), pedidoId: p.id, motivo: 'Teste', linhas: [entrega.linhas[1]] };
  devolverFornecedor(e, dev, ctx);
  assert.equal(p.devolucoesFornecedor[0].credito, 500);
  assert.throws(() => devolverFornecedor(e, { ...dev, id: '2'.repeat(32) }, ctx));
  assert.deepEqual(e.produtos, []);
  assert.deepEqual(e.mov, []);
});

test('avulsos rejeitam nome vazio, custo inválido, referência ambígua e duplicação', () => {
  const l = pedido.linhas[0];
  for (const patch of [{ nome: ' ' }, { nome: 'x'.repeat(161) }, { custo: -1 }, { qtd: 0 },
    { avulsoId: 'abc' }, { prodId: 1 }, { brinde: true }]) {
    assert.throws(() => criarPedido(novo(), { ...pedido, linhas: [{ ...l, ...patch }] }, ctx));
  }
  assert.throws(() => criarPedido(novo(), { ...pedido, linhas: [l, l] }, ctx));
});
