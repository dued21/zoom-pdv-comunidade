const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: esperar } = require('node:timers/promises');
const { saldo, custoSaida, movimentar } = require('../zoom-pdv/custo-estoque');
const { validarProvedor } = require('../zoom-pdv/pix-integrado');
const semCustosInternos = resposta => assert.doesNotMatch(JSON.stringify(resposta),
  /"(?:custo(?:Total|Informado|Trabalho(?:OS)?|UnitarioEntrada|TotalEntrada)?|valorEstoque|lucro|margem)":/);

test('custo usa o saldo em centavos sem perder o arredondamento', () => {
  const p = { estoque: 10, custo: 1000 };
  movimentar(p, 5, 2000);
  assert.equal(p.custo, 1333);
  assert.equal(saldo(p).total, 20000);
  assert.equal(custoSaida(p, 5), 6667);
  movimentar(p, -5);
  assert.equal(saldo(p).total, 13333);
  const unidade = custoSaida(p, 1);
  movimentar(p, -1);
  movimentar(p, 1, null, unidade);
  assert.equal(saldo(p).total, 13333);
  movimentar(p, -10);
  movimentar(p, 3, 2000);
  assert.equal(saldo(p).total, 6000);
  const legado = { estoque: 2, custo: 0 };
  movimentar(legado, 2, 500);
  assert.equal(custoSaida(legado, 4), null);
});

test('confirmação de Pix exige valor, moeda, estado e referência corretos', () => {
  const c = { id: 'abc', valor: 100, provedorId: '1' };
  const resposta = { id: 1, external_reference: 'abc', payment_method_id: 'pix',
    currency_id: 'BRL', status: 'approved', transaction_amount: 1 };
  assert.equal(validarProvedor(c, resposta).status, 'approved');
  for (const alteracao of [{ transaction_amount: 1.01 }, { currency_id: 'USD' }, { external_reference: 'xyz' }, { id: 2 }]) {
    assert.throws(() => validarProvedor(c, { ...resposta, ...alteracao }), { status: 502 });
  }
});

test('compras, inventário, limites e Pix integrado passam pelo SQLite', { timeout: 30000 }, async () => {
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), 'zoom-seis-'));
  const base = 'http://127.0.0.1:57391';
  const mock = path.join(__dirname, 'mercado-pago-ficticio.cjs');
  const processo = spawn(process.execPath, ['--require', mock, process.env.ZOOM_TEST_ENTRY || 'zoom-pdv/server.js'], {
    env: { ...process.env, ZOOM_DADOS: pasta, ZOOM_PORTA: '57391', ZOOM_MICRO_LAN: '0',
      ZOOM_WHATSAPP_IA: '0', ZOOM_MP_ACCESS_TOKEN: 'teste-mercado-pago', ZOOM_PORTAL_PORTA: '0' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const terminou = once(processo, 'exit');
  const headers = { 'content-type': 'application/json', 'x-zoom': '1', 'x-aparelho': '1234567890abcdef' };
  function api(rota, corpo, sessao, method = 'POST', aparelho = headers['x-aparelho']) {
    return fetch(base + rota, { method, headers: { ...headers, 'x-aparelho': aparelho, ...(sessao ? { 'x-zoom-sessao': sessao } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(4000) });
  }
  let sessaoLeitura;
  const get = (rota, sessao = sessaoLeitura) => api(rota, undefined, sessao, 'GET').then(r => r.json());
  try {
    let ping;
    for (let i = 0; i < 35 && !ping; i++) {
      assert.equal(processo.exitCode, null);
      try { ping = await get('/api/ping'); } catch { await esperar(70); }
    }
    assert.equal(ping?.app, 'zoom-pdv');
    const fixture = { config: { loja: { nome: 'Teste' } }, seq: {},
      users: [{ id: 1, nome: 'Admin teste', papel: 'admin', pin: '3875' },
        { id: 2, nome: 'Balcão teste', papel: 'vendedor', pin: '5832' },
        { id: 3, nome: 'Estoque teste', papel: 'estoque', pin: '6724' },
        { id: 4, nome: 'Técnico teste', papel: 'tecnico', pin: '3296' }],
      produtos: [{ id: 1, nome: 'Cabo fictício', custo: 1000, preco: 4000, estoque: 10, barras: '7891234512344' }],
      clientes: [{ id: 1, nome: 'Cliente fictício', telefone: '11900000001' }],
      despesas: [{ id: 1, desc: 'Despesa fictícia reservada', valor: 1234 }],
      vendas: [], mov: [], caixas: [{ id: 1, status: 'aberto', abertura: new Date().toISOString(), movs: [] }] };
    assert.equal((await api('/api/migrar', fixture)).status, 200);
    let snap = await get('/api/estado');
    const bancoId = snap.bancoId;
    const admin = { bancoId, operadorId: 1, pin: '3875' };
    const loja = (rota, c, sessao, credencial = admin) => api('/api/loja/' + rota, { ...credencial, ...c }, sessao);
    const entrar = (operadorId, pin) => loja('sessao/iniciar', { operadorId, pin }).then(r => r.json());
    const fornecedor = (await loja('fornecedor', { nome: 'Distribuidora exemplo', contato: 'Compras', condicoes: '30 dias' }).then(r => r.json())).registro;
    const pedidoId = '01'.repeat(16);
    assert.equal((await loja('compras/criar', { id: pedidoId, fornecedorId: fornecedor.id, linhas: [{ prodId: 1, qtd: 10, custo: 2000 }] })).status, 200);
    const entrega = { id: '02'.repeat(16), pedidoId, linhas: [{ prodId: 1, qtd: 5, custo: 2000 }], nota: 'NF fictícia' };
    assert.equal((await loja('compras/receber', entrega)).status, 200);
    assert.equal((await loja('compras/receber', entrega)).status, 200);
    assert.equal((await loja('compras/receber', { ...entrega, id: '09'.repeat(16), linhas: [{ prodId: 1, qtd: 6, custo: 2000 }] })).status, 409);
    snap = await get('/api/estado');
    assert.equal(snap.state.produtos[0].estoque, 15);
    assert.equal(snap.state.produtos[0].valorEstoque.total, 20000);
    assert.equal(snap.state.pedidosCompra[0].status, 'Parcial');
    assert.equal(snap.state.pedidosCompra[0].entregas.length, 1);
    const catalogo = (await loja('inventario/catalogo', {}).then(r => r.json())).catalogo;
    const contagem = { id: '03'.repeat(16), linhas: [{ prodId: 1, esperado: 15, contado: 14,
      movimento: catalogo[0].movimento }], obs: 'Contagem fictícia' };
    assert.equal((await loja('inventario/aplicar', contagem)).status, 200);
    assert.equal((await loja('inventario/aplicar', { ...contagem, id: '04'.repeat(16) })).status, 409);
    const final = await loja('compras/receber', { ...entrega, id: '05'.repeat(16), frete: 101, despesas: 19,
      linhas: [{ prodId: 1, qtd: 5, custo: 2100 }] }).then(r => r.json());
    assert.equal(final.registro.status, 'Recebido');
    assert.equal(final.registro.linhas[0].recebido, 10);
    assert.equal(final.registro.entregas[1].linhas[0].diferenca, 500);
    assert.equal(final.registro.entregas[1].linhas[0].custoTotal, 10620);
    const retornoCompra = { id: '11'.repeat(16), pedidoId, linhas: [{ prodId: 1, qtd: 1 }], motivo: 'Peça divergente' };
    assert.equal((await loja('compras/devolver', retornoCompra)).status, 200);
    assert.equal((await loja('compras/devolver', retornoCompra)).status, 200);
    let devolucoesCompra = (await get('/api/estado')).state.pedidosCompra[0].devolucoesFornecedor;
    assert.equal(devolucoesCompra.length, 1);
    assert.equal(devolucoesCompra[0].credito, 2000);
    assert.equal((await loja('compras/credito', { pedidoId, id: retornoCompra.id, ref: 'Crédito de teste' })).status, 200);
    devolucoesCompra = (await get('/api/estado')).state.pedidosCompra[0].devolucoesFornecedor;
    assert.equal(devolucoesCompra[0].status, 'Compensado');

    const regra = { preco: false, estoque: false, cancelar: false, desconto: 100, devolucao: 500 };
    assert.equal((await loja('permissoes', { ativo: true, regras: { vendedor: regra,
      tecnico: { ...regra, desconto: 0 }, estoque: { ...regra, estoque: true } } })).status, 200);
    const entrada = await get('/api/estado');
    assert.equal(entrada.escopo, 'entrada');
    assert.deepEqual(Object.keys(entrada.state).sort(), ['config', 'users']);
    assert.ok(entrada.state.users.every(u => !Object.hasOwn(u, 'pin')));
    sessaoLeitura = (await entrar(1, '3875')).sessao;
    const respostaAdmin = await api('/api/estado', undefined, sessaoLeitura, 'GET');
    const etagAdmin = respostaAdmin.headers.get('etag');
    snap = await respostaAdmin.json();
    assert.equal(snap.escopo, 'admin');
    assert.ok(snap.state.users.every(u => !Object.hasOwn(u, 'pin')));
    const vendedor = (await entrar(2, '5832')).sessao;
    assert.ok(vendedor);
    const estoque = (await entrar(3, '6724')).sessao;
    const restrito = await get('/api/estado', estoque);
    assert.equal(restrito.escopo, 'estoque');
    assert.ok(restrito.state.produtos.length);
    semCustosInternos(restrito);
    assert.ok(Number.isSafeInteger(snap.state.produtos[0].custo));
    for (const campo of ['clientes', 'os', 'vendas', 'despesas', 'pedidosCompra', 'carrinhos']) {
      assert.equal(Object.hasOwn(restrito.state, campo), false, campo);
    }
    const revisaoMesmoBanco = await fetch(base + '/api/estado', {
      headers: { ...headers, 'if-none-match': etagAdmin, 'x-zoom-sessao': estoque },
    });
    assert.equal(revisaoMesmoBanco.status, 200);
    assert.equal((await revisaoMesmoBanco.json()).escopo, 'estoque');
    const balcao = await get('/api/estado', vendedor);
    assert.equal(balcao.escopo, 'atendimento');
    assert.equal(balcao.state.clientes[0].nome, 'Cliente fictício');
    assert.equal(Object.hasOwn(balcao.state, 'despesas'), false);
    semCustosInternos(balcao);
    const conflito = await api('/api/estado', { bancoId, baseRev: restrito.rev - 1, state: restrito.state }, estoque, 'PUT');
    assert.equal(conflito.status, 409);
    const respostaConflito = await conflito.json();
    assert.equal(Object.hasOwn(respostaConflito.state, 'clientes'), false);
    semCustosInternos(respostaConflito);
    assert.equal((await api('/api/estado', { bancoId, baseRev: restrito.rev - 1, state: restrito.state }, null, 'PUT')).status, 401);
    restrito.state.clientes = [];
    restrito.state.despesas = [{ id: 99, desc: 'Exemplo sem autorização' }];
    movimentar(restrito.state.produtos[0], 1);
    assert.equal((await api('/api/estado', { bancoId, baseRev: restrito.rev, state: restrito.state, operadorId: 3 }, estoque, 'PUT')).status, 200);
    snap = await get('/api/estado');
    assert.equal(snap.state.clientes[0].telefone, '11900000001');
    assert.equal(snap.state.despesas[0].desc, 'Despesa fictícia reservada');
    const fotoOS = '/api/os-foto/' + 'b'.repeat(24) + '.jpg';
    assert.equal((await api(fotoOS, undefined, undefined, 'GET')).status, 401);
    assert.equal((await api(fotoOS, undefined, estoque, 'GET')).status, 403);
    assert.equal((await api(fotoOS, undefined, vendedor, 'GET')).status, 404);
    const id = '06'.repeat(16), checkoutId = '07'.repeat(16);
    const itens = [{ prodId: 1, nome: 'Cabo fictício', qtd: 1, preco: 4000, custo: 1600, desc: 0 }];
    const cobranca = await loja('pix/criar', { id, checkoutId, itens, total: 3500, valor: 3500,
      email: 'teste@example.invalid', documento: '11122233396', tipoDocumento: 'CPF' }, vendedor).then(r => r.json());
    assert.equal(cobranca.status, 'pending');
    assert.equal((await loja('pix/criar', { id: 'a0'.repeat(16), checkoutId, itens, total: 3500, valor: 3500,
      email: 'teste@example.invalid', documento: '11122233396', tipoDocumento: 'CPF' }, vendedor)).status, 409);
    const salvar = (atual, aprovacoes = [], sessao = vendedor) =>
      api('/api/estado', { bancoId, baseRev: atual.rev, state: atual.state, aprovacoes }, sessao, 'PUT');
    const venda = { id: 1, num: 1, userId: 2, status: 'ok', caixaId: 1, data: new Date().toISOString(), checkoutId,
      itens, subtotal: 4000, descItens: 0, desconto: 500, total: 3500, pagamentos: [{ forma: 'pix', valor: 3500, pixIntegrado: id }] };
    snap = await get('/api/estado');
    snap.state.vendas.push(venda);
    snap.state.produtos[0].estoque--;
    const bloqueio = await salvar(snap);
    assert.equal(bloqueio.status, 428);
    const { acao } = await bloqueio.json();
    assert.deepEqual(acao, { tipo: 'desconto', ref: checkoutId, valor: 500 });
    assert.equal((await loja('autorizar', { acao, responsavelId: 1, pinResponsavel: '0000' }, vendedor)).status, 403);
    const { autorizacao } = await loja('autorizar', { acao, responsavelId: 1, pinResponsavel: '3875' }, vendedor).then(r => r.json());
    assert.equal((await salvar(snap, [autorizacao])).status, 422);
    await esperar(4200);
    assert.equal((await loja('pix/status', { id, itens, total: 3500 }, vendedor).then(r => r.json())).status, 'approved');
    snap = await get('/api/estado');
    snap.state.vendas.push(venda);
    movimentar(snap.state.produtos[0], -1);
    const custoEsperado = custoSaida((await get('/api/estado')).state.produtos[0], 1);
    snap.state.vendas[0].itens[0].custoTotal = 999999;
    const vendaConfirmada = await salvar(snap, [autorizacao]);
    assert.equal(vendaConfirmada.status, 200);
    semCustosInternos(await vendaConfirmada.json());
    const dadosPix = { vendaId: 1, indice: 0 };
    const arquivoPix = Buffer.from('%PDF-1.4\n%%EOF\n');
    const anexado = await loja('pix/anexar', { ...dadosPix, arquivo: arquivoPix.toString('base64') }, vendedor);
    assert.equal(anexado.status, 200);
    assert.match((await anexado.json()).comprovante.nome, /^[a-f0-9]{24}\.pdf$/);
    const baixarPix = await loja('pix/baixar-comprovante', dadosPix, vendedor);
    assert.equal(baixarPix.status, 200);
    assert.deepEqual(Buffer.from(await baixarPix.arrayBuffer()), arquivoPix);
    assert.match(baixarPix.headers.get('content-disposition'), /^attachment/);
    assert.equal((await loja('pix/anexar', { ...dadosPix, indice: 1, arquivo: arquivoPix.toString('base64') }, vendedor)).status, 404);
    const tecnico = (await entrar(4, '3296')).sessao;
    assert.equal((await loja('pix/baixar-comprovante', dadosPix, tecnico)).status, 403);
    const assistencia = await get('/api/estado', tecnico);
    assert.deepEqual(assistencia.state.comprovantesPix, []);
    semCustosInternos(assistencia);
    const vendedorComVenda = await get('/api/estado', vendedor);
    assert.equal(vendedorComVenda.state.comprovantesPix[0].vendaId, 1);
    semCustosInternos(vendedorComVenda);
    const persistido = await get('/api/estado');
    assert.equal(persistido.state.vendas[0].pagamentos[0].provedorId, cobranca.provedorId);
    assert.equal(persistido.state.vendas[0].itens[0].custoTotal, custoEsperado);
    assert.ok(!Object.hasOwn(persistido.state, 'cobrancasPix'));
    assert.ok(persistido.state.auditoria.some(a => a.acao === 'Autorização de desconto' && a.operador === 'Admin teste'));

    const duplicada = structuredClone(venda);
    Object.assign(duplicada, { id: 2, num: 2 });
    persistido.state.vendas.push(duplicada);
    movimentar(persistido.state.produtos[0], -1);
    const repetir = await salvar(persistido, [autorizacao]);
    assert.equal(repetir.status, 428);
    const outro = await loja('autorizar', { acao, responsavelId: 1, pinResponsavel: '3875' }, vendedor).then(r => r.json());
    assert.equal((await salvar(persistido, [outro.autorizacao])).status, 422);
    assert.equal((await api('/api/estado', { bancoId, baseRev: persistido.rev, state: persistido.state }, null, 'PUT')).status, 401);
    const itensDevolvidos = [{ indice: 0, qtd: 1, repor: true }];
    const previa = await loja('devolucao/previa', { vendaId: 1, itens: itensDevolvidos }, vendedor).then(r => r.json());
    const retorno = { id: '18'.repeat(16), vendaId: 1, itens: itensDevolvidos, motivo: 'Devolução de teste',
      totalConfirmado: previa.total, formasConfirmadas: previa.pagamentos };
    const bloqueioRetorno = await loja('devolucao', retorno, vendedor);
    assert.equal(bloqueioRetorno.status, 428);
    const { autorizacao: liberarRetorno } = await loja('autorizar', { acao: (await bloqueioRetorno.json()).acao,
      responsavelId: 1, pinResponsavel: '3875' }, vendedor).then(r => r.json());
    const efetuado = await loja('devolucao', { ...retorno, autorizacao: liberarRetorno }, vendedor);
    assert.equal(efetuado.status, 200);
    semCustosInternos(await efetuado.json());
    const reenvio = await loja('devolucao', retorno, vendedor);
    assert.equal(reenvio.status, 200);
    semCustosInternos(await reenvio.json());
    semCustosInternos(await loja('devolucao/itens', { vendaId: 1 }, vendedor).then(r => r.json()));
    const depoisDoRetorno = await get('/api/estado');
    assert.equal(depoisDoRetorno.state.devolucoes.length, 1);
    assert.equal(depoisDoRetorno.state.devolucoes[0].aprovadoPor, 1);
    assert.equal(depoisDoRetorno.state.devolucoes[0].itens[0].custoTotal, custoEsperado);

    const adminAtivo = (await entrar(1, '3875')).sessao;
    const segundoDispositivo = 'vendedor-notebook-teste';
    const segundo = await api('/api/loja/sessao/iniciar', { bancoId, operadorId: 2, pin: '5832' }, null, 'POST', segundoDispositivo).then(r => r.json());
    assert.ok(segundo.sessao);
    const lista = (sessao, aparelho) => api('/api/loja/carrinhos/listar', { bancoId }, sessao, 'POST', aparelho);
    assert.equal((await lista(segundo.sessao, segundoDispositivo)).status, 200);
    assert.equal((await api('/api/protecao', undefined, null, 'GET')).status, 401);
    assert.equal((await api('/api/protecao/restauro', { testar: true }, vendedor)).status, 403);
    assert.equal((await api('/api/protecao', undefined, adminAtivo, 'GET')).status, 200);
    assert.equal((await loja('operador', { id: 2, acao: 'desativar' }, adminAtivo)).status, 200);
    assert.equal((await lista(vendedor)).status, 401);
    assert.equal((await lista(segundo.sessao, segundoDispositivo)).status, 401);
    assert.equal((await get('/api/estado', vendedor)).escopo, 'entrada');
    assert.equal((await loja('operador', { id: 2, nome: 'Balcão teste', papel: 'vendedor', ativo: true, pin: undefined }, adminAtivo)).status, 200);
    assert.equal((await lista(vendedor)).status, 401);
    assert.equal((await lista(segundo.sessao, segundoDispositivo)).status, 401);
    const novaSessao = (await entrar(2, '5832')).sessao;
    assert.equal((await lista(novaSessao)).status, 200);
    assert.equal((await loja('operador', { id: 2, nome: 'Balcão teste', papel: 'vendedor', pin: '3285' }, adminAtivo)).status, 200);
    assert.equal((await lista(novaSessao)).status, 401);
    assert.equal((await lista((await entrar(2, '3285')).sessao)).status, 200);
  } finally {
    if (processo.exitCode === null && !processo.signalCode) processo.kill();
    await terminou;
    await fs.rm(pasta, { recursive: true, force: true });
  }
});
