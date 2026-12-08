const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ratear, taxasPorVenda, validarAgendaCartao, recebiveisCartao } = require('../zoom-pdv/resultado-loja');

test('rateio preserva centavos e segue os pagamentos da conciliação', () => {
  const caixas = [{ id: 1, movs: [{ tipo: 'recebimento', forma: 'pix', valor: 1000 }],
    conciliacao: {
      pix: { esperado: 2700, recebido: 2599, taxas: 101, pendente: 0 },
      credito: { esperado: 1200, recebido: 1120, taxas: 80, pendente: 0 },
    } }];
  const vendas = [
    { id: 1, caixaId: 1, status: 'ok', pagamentos: [
      { forma: 'pix', valor: 1000 }, { forma: 'credito', valor: 1000, cobrado: 1200 },
    ] },
    { id: 2, caixaId: 1, status: 'ok', pagamentos: [{ forma: 'pix', valor: 1000 }, { forma: 'dinheiro', valor: 1000 }] },
    { id: 3, caixaId: 1, status: 'cancelada', pagamentos: [{ forma: 'pix', valor: 100 }] },
    { id: 4, caixaId: 2, status: 'ok', pagamentos: [{ forma: 'debito', valor: 100 }] },
  ];
  const devolucoes = [{ caixaId: 1, pagamentos: [{ forma: 'pix', valor: 300 }] }];
  const taxas = taxasPorVenda(caixas, vendas, devolucoes);
  assert.deepEqual(taxas.get(1), { valor: 114, pendente: false });
  assert.deepEqual(taxas.get(2), { valor: 33, pendente: false });
  assert.equal(taxas.has(3), false);
  assert.deepEqual(taxas.get(4), { valor: 0, pendente: true });
  // Os R$ 0,34 restantes do Pix correspondem à baixa de crediário.
  assert.deepEqual(ratear(114, [667, 333, 1000]), [38, 19, 57]);
  assert.deepEqual(ratear(101, [1000, 1000, 1000]), [34, 33, 34]);
  const grande = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(ratear(grande, [grande, grande]), [4503599627370496, 4503599627370495]);
});

test('conciliação antiga ou incompleta não define taxa zero para a venda', () => {
  const caixa = { id: 1, conciliacao: {
    pix: { esperado: 1000, recebido: 0, taxas: 50, pendente: 950 },
    credito: { esperado: 900, recebido: 800, taxas: 100, pendente: 0 },
  } };
  const venda = { id: 1, caixaId: 1, status: 'ok', pagamentos: [
    { forma: 'pix', valor: 1000 }, { forma: 'credito', valor: 1000 },
  ] };
  assert.deepEqual(taxasPorVenda([caixa], [venda], []).get(1), { valor: 0, pendente: true });
  caixa.conciliacao.credito = { esperado: 1000, recebido: 900, taxas: 100, pendente: 0 };
  assert.deepEqual(taxasPorVenda([caixa], [venda], []).get(1), { valor: 100, pendente: true });
});

test('repasse de cartão diferencia valor agendado, sem data e em revisão', () => {
  const caixas = [{ id: 1, conciliacao: {
    credito: { esperado: 12000, recebido: 3000, taxas: 300, pendente: 8700,
      agenda: [{ data: '2028-02-29', valor: 5000 }] },
    debito: { esperado: 2500, recebido: 1400, taxas: 100, pendente: 900,
      agenda: [{ data: '2028-03-03', valor: 900 }] },
  } }, { id: 2, conciliacao: { credito: { esperado: 500, recebido: 0, taxas: 0, pendente: 500 } } }];
  assert.deepEqual(recebiveisCartao(caixas), {
    agenda: [{ data: '2028-02-29', valor: 5000, caixaId: 1, forma: 'credito' }], semData: 4200, emRevisao: 900,
  });
  assert.throws(() => validarAgendaCartao(100, [{ data: '2028-02-30', valor: 50 }]), /data de repasse/);
  assert.throws(() => validarAgendaCartao(100, [{ data: '2028-02-29', valor: 101 }]), /supera o saldo/);
  assert.throws(() => validarAgendaCartao(100, [{ data: '2028-02-29', valor: -1 }]), /valor positivo/);
  assert.equal(validarAgendaCartao(100, [{ data: '2028-02-29', valor: 40 }, { data: '2028-03-05', valor: 60 }]), 100);
});
