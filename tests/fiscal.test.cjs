const test = require('node:test');
const assert = require('node:assert/strict');
const { criar, preparar } = require('../zoom-pdv/fiscal-loja');

test('NFC-e de homologação consulta antes de emitir e confere descontos e pagamentos', async () => {
  const item = { prodId: 1, nome: 'Cabo fictício', preco: 1500, qtd: 1, desc: 50 };
  const venda = { id: 1, data: '2028-02-01T10:00:00Z', status: 'ok', itens: [item, { ...item, desc: 0 }],
    desconto: 101, total: 2849, troco: 151, pagamentos: [{ forma: 'dinheiro', valor: 3000 }] };
  const perfil = { cnpj: '12345678000123', produtos: { 1: {
    codigo_ncm: '85444200', cfop: '5102', icms_origem: '0', icms_situacao_tributaria: '102',
    pis_situacao_tributaria: '49', cofins_situacao_tributaria: '49', unidade_comercial: 'UN',
  } } };
  let estado = { vendas: [venda] }, remoto;
  const chamadas = [];
  const emitir = criar({ bancoId: 'ficticio', token: 'so-teste', lerPerfil: () => perfil, lerEstado: () => estado,
    salvarEstado: novo => { estado = novo; }, async requisitar(url, options) {
      chamadas.push(options.method);
      const uri = new URL(url);
      assert.equal(uri.hostname, 'homologacao.focusnfe.com.br');
      assert.equal(options.headers.authorization, 'Basic ' + Buffer.from('so-teste:').toString('base64'));
      if (options.method === 'GET') return Response.json(remoto || { code: 'não encontrado' }, { status: remoto ? 200 : 404 });
      const corpo = JSON.parse(options.body);
      assert.deepEqual(corpo.items.map(l => l.valor_desconto), ['1.00', '0.51']);
      assert.equal(corpo.valor_troco, '1.51');
      assert.deepEqual(corpo.formas_pagamento, [{ forma_pagamento: '01', valor_pagamento: '30.00' }]);
      remoto = { ref: uri.searchParams.get('ref'), status: 'autorizado', chave_nfe: '1'.repeat(44) };
      return Response.json(remoto, { status: 201 });
    } });
  assert.equal((await emitir('situacao', 1)).configurado, true);
  assert.equal((await emitir('emitir', 1)).registro.status, 'autorizado');
  assert.equal((await emitir('emitir', 1)).registro.chave.length, 44);
  assert.deepEqual(chamadas, ['GET', 'POST', 'GET']);
  assert.equal(estado.documentosFiscais.length, 1);
  assert.throws(() => preparar({ ...venda, total: 2850 }, perfil, venda.data), /total da venda/);
  assert.throws(() => preparar(venda, { ...perfil, produtos: {} }, venda.data), /perfil fiscal do item/);
});
