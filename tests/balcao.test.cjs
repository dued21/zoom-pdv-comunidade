const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: esperar } = require('node:timers/promises');
const crediario = require('../zoom-pdv/crediario-loja');

test('carrinho em espera, reserva de peças e série passam por transações do servidor', { timeout: 20000 }, async () => {
  const dados = await fs.mkdtemp(path.join(os.tmpdir(), 'zoom-balcao-'));
  const base = 'http://127.0.0.1:57397';
  const proc = spawn(process.execPath, [process.env.ZOOM_TEST_ENTRY || 'zoom-pdv/server.js'], {
    env: { ...process.env, ZOOM_DADOS: dados, ZOOM_PORTA: '57397', ZOOM_MICRO_LAN: '0', ZOOM_WHATSAPP_IA: '0', ZOOM_PORTAL_PORTA: '0' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const fim = once(proc, 'exit');
  const abaA = 'srvcache-' + 'a0'.repeat(16), abaB = 'srvcache-' + 'b0'.repeat(16);
  const requisicao = (rota, corpo, aba = abaA, method = 'POST') => fetch(base + rota, {
    method, headers: { 'x-zoom': '1', 'content-type': 'application/json', 'x-zoom-aba': aba },
    body: corpo == null ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(3500),
  });
  const snap = () => requisicao('/api/estado', null, abaA, 'GET').then(r => r.json());
  const linha = (prodId, qtd, imei = '') => ({ prodId, qtd, nome: prodId === 1 ? 'Cabo' : 'Celular',
    preco: 2500, desc: 0, custo: 1000, imei });
  try {
    let online = false;
    for (let n = 0; n < 50 && !online; n++) {
      assert.equal(proc.exitCode, null);
      try { online = (await requisicao('/api/ping', null, abaA, 'GET')).ok; } catch { await esperar(60); }
    }
    assert.equal(online, true);
    const data = new Date().toISOString();
    const fixture = { config: { loja: { nome: 'Loja fictícia' } }, seq: {}, produtos: [
      { id: 1, nome: 'Cabo', variacao: { cor: 'Azul' }, estoque: 3, preco: 2500, custo: 1000 },
      { id: 2, nome: 'Celular', imei: true, estoque: 2, preco: 2500, custo: 1000 },
    ], usuarios: [], users: [{ id: 1, papel: 'admin', nome: 'Teste', pin: '5847' }],
    clientes: [{ id: 1, nome: 'Cliente de teste', limiteCrediario: 2400 }],
    fiado: [],
    despesas: [{ id: 1, desc: 'Conta fictícia', pago: true }],
    os: [{ id: 1, status: 'Em reparo', pecas: [{ prodId: 1, qtd: 1 }] }],
    caixas: [{ id: 1, status: 'aberto', abertura: data, movs: [] }], vendas: [], mov: [] };
    assert.equal((await requisicao('/api/migrar', fixture)).status, 200);
    const { bancoId } = await snap();
    const loja = (rota, corpo, aba = abaA) => requisicao('/api/loja/' + rota, { bancoId, operadorId: 1, pin: '5847', ...corpo }, aba);
    assert.equal((await loja('reserva/os', { osId: 1 })).status, 200);
    const checkout = '21'.repeat(16);
    const carrinho = { checkoutId: checkout, desconto: 0, itens: [linha(1, 2)] };
    assert.equal((await loja('carrinhos/guardar', { carrinho, nome: 'Cliente teste', reservar: true })).status, 200);
    assert.equal((await loja('carrinhos/guardar', { carrinho: { ...carrinho, checkoutId: '22'.repeat(16) }, reservar: true }, abaB)).status, 409);
    const lista = await loja('carrinhos/listar', {}).then(r => r.json());
    assert.equal(lista.registros[0].reservado, true);
    const retomado = await loja('carrinhos/retomar', { id: checkout }).then(r => r.json());
    assert.equal(retomado.registro.carrinho.itens[0].nome, 'Cabo · Azul');
    assert.equal((await loja('carrinhos/retomar', { id: checkout }, abaB)).status, 409);
    assert.equal((await loja('series/cadastrar', { prodId: 2, numeros: ['serie-001', 'serie-002'] })).status, 200);
    assert.equal((await loja('series/cadastrar', { prodId: 2, numeros: ['serie-extra'] })).status, 409);
    async function vender(id, checkoutId, item, aba, novosDados = {}) {
      const atual = await snap();
      const total = item.preco * item.qtd;
      const p = atual.state.produtos.find(p => p.id === item.prodId);
      p.estoque -= item.qtd;
      atual.state.vendas.push({ id, num: id, userId: 1, checkoutId, status: 'ok', caixaId: 1, data,
        itens: [item], total, subtotal: total, desconto: 0, descItens: 0,
        pagamentos: [{ forma: 'dinheiro', valor: total }], ...novosDados });
      return requisicao('/api/estado', { bancoId, baseRev: atual.rev, operadorId: 1, state: atual.state }, aba, 'PUT');
    }
    assert.equal((await vender(1, '23'.repeat(16), linha(1, 1), abaB)).status, 422);
    assert.equal((await vender(1, checkout, linha(1, 2), abaB)).status, 422);
    assert.equal((await vender(1, checkout, linha(1, 2), abaA)).status, 200);
    assert.equal((await snap()).state.carrinhos[0].status, 'vendido');
    assert.equal((await vender(2, checkout, linha(1, 1), abaA)).status, 422);
    assert.equal((await vender(2, '24'.repeat(16), linha(1, 1), abaA, { osId: 1 })).status, 200);
    const repetidaOS = await vender(3, '29'.repeat(16), linha(2, 1, 'serie-001'), abaB, { osId: 1 });
    assert.equal(repetidaOS.status, 422);
    assert.match((await repetidaOS.json()).erro, /ordem de serviço já tem uma venda/i);
    assert.equal((await vender(3, '25'.repeat(16), linha(2, 1, 'serie-001'), abaA, { orcId: 1 })).status, 200);
    const repetidoOrcamento = await vender(4, '30'.repeat(16), linha(2, 1, 'serie-002'), abaB, { orcId: 1 });
    assert.equal(repetidoOrcamento.status, 422);
    assert.match((await repetidoOrcamento.json()).erro, /orçamento já tem uma venda/i);
    assert.deepEqual((await snap()).state.unidadesSeriais.map(u => [u.id, u.status]),
      [['SERIE-001', 'vendida'], ['SERIE-002', 'em estoque']]);
    assert.equal((await vender(4, '26'.repeat(16), linha(2, 1, 'SERIE-001'), abaA)).status, 422);
    const itens = [{ indice: 0, qtd: 1, repor: true }];
    const previa = await loja('devolucao/previa', { vendaId: 3, itens }).then(r => r.json());
    assert.equal((await loja('devolucao', { vendaId: 3, id: '27'.repeat(16), itens, motivo: 'Retorno fictício',
      totalConfirmado: previa.total, formasConfirmadas: previa.pagamentos })).status, 200);
    assert.equal((await snap()).state.unidadesSeriais.find(u => u.id === 'SERIE-001').status, 'em estoque');
    assert.equal((await loja('series/perda', { numero: 'serie-001', motivo: 'Avaria no transporte' })).status, 200);
    assert.equal((await loja('series/perda', { numero: 'serie-001', motivo: 'Avaria no transporte' })).status, 409);
    const st = (await snap()).state;
    assert.equal(st.produtos[1].estoque, 1);
    assert.ok(st.mov.some(m => m.tipo === 'perda' && m.ref === 'SERIE-001' && m.obs === 'Avaria no transporte'));

    const plano = crediario.parcelas(2500, 3, '2028-01-31');
    assert.deepEqual(plano.map(p => [p.vencimento, p.valor]), [['2028-01-31', 834], ['2028-02-29', 833], ['2028-03-31', 833]]);
    const salvar = atual => requisicao('/api/estado', {
      bancoId, baseRev: atual.rev, operadorId: 1, state: atual.state,
    }, abaA, 'PUT');
    const aPrazo = await snap();
    aPrazo.state.produtos[1].estoque--;
    aPrazo.state.vendas.push({ id: 4, num: 4, userId: 1, clienteId: 1, checkoutId: '28'.repeat(16), status: 'ok', caixaId: 1, data,
      itens: [{ ...linha(2, 1, 'serie-002'), garantiaDias: 30 }], total: 2500, subtotal: 2500, desconto: 0, descItens: 0,
      pagamentos: [{ forma: 'crediario', valor: 2500 }] });
    aPrazo.state.fiado.push({ id: 1, clienteId: 1, vendaId: 4, tipo: 'debito', valor: 2500, parcelas: plano, data });
    const bloqueado = await salvar(aPrazo);
    assert.equal(bloqueado.status, 422);
    assert.match((await bloqueado.json()).erro, /Limite de crediário/);
    aPrazo.state.clientes[0].limiteCrediario = 2500;
    assert.equal((await salvar(aPrazo)).status, 200);
    const baixa = await snap();
    baixa.state.fiado.push({ id: 2, clienteId: 1, fiadoId: 1, parcela: 2, tipo: 'pagamento', valor: 800, data });
    assert.equal((await salvar(baixa)).status, 200);
    const segunda = await snap();
    assert.deepEqual(crediario.pendencias(segunda.state.fiado, 1).map(p => p.saldo), [834, 33, 833]);
    segunda.state.fiado.push({ id: 3, clienteId: 1, fiadoId: 1, parcela: 2, tipo: 'pagamento', valor: 34, data });
    assert.equal((await salvar(segunda)).status, 422);

    const garantia = await snap();
    const ordem = { id: 2, num: 2, clienteId: 1, data, status: 'Aberta',
      garantiaOrigem: { vendaId: 4, indice: 0, numero: 4 } };
    garantia.state.os.push(ordem);
    assert.equal((await salvar(garantia)).status, 200);
    const outra = await snap();
    outra.state.os.push({ ...ordem, id: 3, num: 3 });
    assert.match((await (await salvar(outra)).json()).erro, /em andamento/);
    const alterada = await snap();
    alterada.state.os[1].garantiaOrigem.vendaId = 3;
    assert.match((await (await salvar(alterada)).json()).erro, /não pode ser alterada/);

    const pdf = Buffer.from('%PDF-1.4\n%%EOF\n');
    const anexado = await loja('despesas/comprovante', { despesaId: 1, arquivo: pdf.toString('base64') });
    assert.equal(anexado.status, 200);
    const download = await loja('despesas/baixar-comprovante', { despesaId: 1 });
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition'), /^attachment/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdf);
    const copia = await requisicao('/api/protecao/restauro', {}).then(r => r.json());
    assert.equal(copia.ok, true, copia.erro);
    assert.equal(copia.comprovantes, 1);
    const testeCopia = await requisicao('/api/protecao/restauro', { testar: true }).then(r => r.json());
    assert.equal(testeCopia.ok, true, testeCopia.erro);
    assert.equal(testeCopia.comprovantes, 1);
  } finally {
    if (proc.exitCode == null && !proc.signalCode) proc.kill();
    await fim;
    await fs.rm(dados, { recursive: true, force: true });
  }
});
