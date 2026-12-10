'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { criarPortal, portalPublico, responderPortal, preservarRespostasPortal } = require('../zoom-pdv/operacoes-loja');
const { precoMinimoVenda, acaoPisoVenda, custosOperacionais } = require('../zoom-pdv/permissoes-loja');

test('aprovação parcial preserva a proposta e só autoriza a cobrança dos itens selecionados', () => {
  const data = '2026-12-10T12:00:00.000Z';
  const nome = 'ab'.repeat(12) + '.jpg';
  const ordem = { id: 1, num: 1, status: 'Aguardando aprovação', garantiaDias: 90, previsao: '2026-12-12',
    servicos: [{ desc: 'Tela', valor: 10000 }, { desc: 'Limpeza', valor: 3000 }],
    pecas: [{ desc: 'Peça', prodId: 3, qtd: 2, valor: 1000, custo: 400 }],
    desconto: 900, fotos: { entrada: [{ nome }] } };
  const estado = { os: [ordem], reservasEstoque: [{ tipo: 'os', origemId: 1, status: 'reservada' }] };
  const token = criarPortal(estado, 1, { id: 1 }, data);
  const antes = portalPublico(estado, token, data).publico;
  assert.deepEqual(antes.fotos, []);
  ordem.compartilharFotosPortal = true;
  assert.deepEqual(portalPublico(estado, token, data).publico.fotos, [{ nome, titulo: 'Entrada 1' }]);
  assert.throws(() => responderPortal(estado, token, 'aprovar', antes.versao, data, []), { status: 422 });
  assert.equal(responderPortal(estado, token, 'aprovar', antes.versao, data, [1, 2]), true);
  assert.deepEqual(ordem.servicos.map(s => s.desc), ['Limpeza']);
  assert.equal(ordem.desconto, 300);
  assert.equal(ordem.respostaOrcamentoPortal.total, 4700);
  assert.equal(estado.reservasEstoque[0].status, 'liberada');
  assert.equal(portalPublico(estado, token, data).publico.cotacao.total, 14100);
  assert.equal(responderPortal(estado, token, 'aprovar', antes.versao, data, [2, 1]), false);
  assert.throws(() => responderPortal(estado, token, 'aprovar', antes.versao, data, [0]), { status: 409 });
  const alterado = structuredClone(estado);
  alterado.os[0].servicos[0].valor++;
  assert.throws(() => preservarRespostasPortal(estado, alterado), { status: 409 });
  alterado.os[0].status = 'Aguardando aprovação';
  preservarRespostasPortal(estado, alterado);
  assert.equal(portalPublico(alterado, token, data).publico.decisao, null);
});

test('preço mínimo usa o custo da unidade e do brinde, desconta taxas e vincula autorização à venda', () => {
  const config = { controleOperadores: { ativo: true }, precoMinimoBalcao: true, taxaDebitoBalcao: 2,
    credito: { taxa1: 4 } };
  const estado = { config, produtos: [{ id: 1, custo: 15000, estoque: 1 }, { id: 2, custo: 1200, estoque: 6 }],
    unidadesSeriais: [{ id: 'SERIALABC', prodId: 1, fichaSeminovo: { custoAquisicao: 12500 } }] };
  const venda = { checkoutId: '12'.repeat(16), total: 15000,
    pagamentos: [{ forma: 'debito', valor: 8000 }, { forma: 'credito', valor: 7000, cobrado: 7292, parcelas: 1 }],
    itens: [{ prodId: 1, qtd: 1, preco: 15000, imei: 'SERIALABC' }, { prodId: 2, qtd: 1, preco: 2000, desc: 2000, brinde: true }] };
  const primeiro = precoMinimoVenda(estado, venda);
  assert.deepEqual(primeiro, { custoTotal: 13700, taxas: 160, totalMinimo: 13860,
    descontoDisponivel: 1140, incompleto: false, precisaAutorizar: false });
  const semRepasse = structuredClone(venda);
  semRepasse.pagamentos[1].cobrado = 9999;
  assert.equal(precoMinimoVenda(estado, semRepasse).taxas, 440);
  assert.notEqual(acaoPisoVenda(venda).ref, acaoPisoVenda(semRepasse).ref);
  const abaixo = structuredClone(venda);
  abaixo.total = 13700;
  abaixo.pagamentos[0].valor = 6700;
  assert.equal(precoMinimoVenda(estado, abaixo).precisaAutorizar, true);
  assert.equal(custosOperacionais(estado, { papel: 'vendedor' }, estado.unidadesSeriais)[0].fichaSeminovo.custoAquisicao, undefined);
});
