const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: esperar } = require('node:timers/promises');
const { test } = require('node:test');

const url = 'http://127.0.0.1:57383';
const publico = 'http://127.0.0.1:57385';
const headers = { 'content-type': 'application/json', 'x-zoom': '1' };

test('devolução atômica, auditoria e portal isolado com SQLite', { timeout: 25000 }, async () => {
  const dados = await fs.mkdtemp(path.join(os.tmpdir(), 'zoom-operacoes-'));
  const processo = spawn(process.execPath, [process.env.ZOOM_TEST_ENTRY || 'zoom-pdv/server.js'], {
    env: { ...process.env, ZOOM_DADOS: dados, ZOOM_PORTA: '57383', ZOOM_PORTAL_PORTA: '57385',
      ZOOM_PORTAL_URL: 'https://assistencia.example', ZOOM_MICRO_LAN: '0', ZOOM_PORTAL_LAN: '0', ZOOM_WHATSAPP_IA: '0' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const saida = once(processo, 'exit');
  const fetchComLimite = (url, init = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(2500) });
  const snapshot = () => fetchComLimite(url + '/api/estado').then(r => r.json());
  const post = (rota, body, method = 'POST') => fetchComLimite(url + rota, { headers, method, body: JSON.stringify(body) });
  try {
    let conectado = false;
    for (let i = 0; i < 50 && !conectado; i++) {
      assert.equal(processo.exitCode, null);
      try { conectado = (await fetchComLimite(url + '/api/ping')).ok; } catch { await esperar(80); }
    }
    assert.equal(conectado, true);
    const data = new Date().toISOString();
    const tokenExpirado = 'd7'.repeat(24);
    const fixture = {
      config: { loja: { nome: 'Loja <b>Teste</b>' } }, seq: {},
      users: [{ id: 1, nome: 'Operadora Teste', pin: '8574', papel: 'admin' }, { id: 2, nome: 'Balcão', pin: '9852', papel: 'vendedor' }],
      produtos: [{ id: 1, nome: 'Produto exemplo', estoque: 10, preco: 1000, custo: 500 }],
      vendas: [{ id: 1, num: 1, data, caixaId: 1, status: 'ok', subtotal: 3000, total: 2999, descItens: 0, desconto: 1,
        itens: [{ prodId: 1, nome: 'Produto exemplo', qtd: 3, preco: 1000, custo: 500 }],
        pagamentos: [{ forma: 'pix', valor: 1500 }, { forma: 'dinheiro', valor: 2000 }], troco: 501 }],
      caixas: [{ id: 1, status: 'aberto', abertura: data, fundo: 5000, movs: [] }],
      os: [{ id: 2, num: 2, status: 'Aguardando aprovação', aparelho: { marca: 'Exemplo', modelo: '12', senha: 'SenhaPrivada', imei: '123456789022222' },
        servicos: [{ desc: 'Troca de tela', valor: 10000 }], pecas: [{ desc: 'Tela <teste>', valor: 5000, custo: 2000, qtd: 1 }], desconto: 1000,
        clienteId: 1, laudo: 'Laudo confidencial', historico: [] }],
      clientes: [{ id: 1, nome: 'Nome confidencial', telefone: '11988887777' }],
      portaisOS: [{ id: createHash('sha256').update(tokenExpirado).digest('hex'), osId: 2,
        userId: 1, criado: '2025-01-01T00:00:00.000Z', expira: '2025-01-31T00:00:00.000Z' }],
    };
    assert.equal((await post('/api/migrar', fixture)).status, 200);
    let base = await snapshot();
    const admin = { operadorId: 1, pin: '8574', bancoId: base.bancoId };
    const loja = (rota, body) => post('/api/loja/' + rota, { ...admin, ...body });
    assert.equal((await loja('auditoria', { operadorId: 2, pin: '9852' })).status, 403);

    base.state.produtos[0].preco = 1300;
    base.state.produtos[0].custo = 550;
    base.state.produtos[0].estoque = 11;
    base.state.mov = [{ id: 1, tipo: 'ajuste', prodId: 1, qtd: 1, saldo: 11 }];
    assert.equal((await post('/api/estado', { baseRev: base.rev, bancoId: base.bancoId, operadorId: 1, state: base.state }, 'PUT')).status, 200);
    const itens = [{ indice: 0, qtd: 1, repor: true }];
    const previa = await loja('devolucao/previa', { vendaId: 1, itens }).then(r => r.json());
    assert.equal(previa.total, 1000);
    assert.equal(previa.pagamentos.reduce((s, p) => s + p.valor, 0), 1000);
    const pedido = { id: 'ab'.repeat(16), vendaId: 1, tipo: 'troca', itens, motivo: 'Produto devolvido',
      totalConfirmado: previa.total, formasConfirmadas: previa.pagamentos };
    const tentativas = await Promise.all([loja('devolucao', pedido), loja('devolucao', pedido)]);
    assert.deepEqual(tentativas.map(r => r.status), [200, 200]);
    base = await snapshot();
    assert.equal(base.state.devolucoes.length, 1);
    assert.equal(base.state.produtos[0].estoque, 12);
    assert.equal(base.state.vendas[0].status, 'ok');
    assert.equal(base.state.devolucoes[0].itens[0].custo, 500);
    assert.equal((await loja('devolucao/previa', { vendaId: 1, itens: [{ indice: 0, qtd: 3, repor: true }] })).status, 409);
    base.state.vendas[0].status = 'cancelada';
    assert.equal((await post('/api/estado', { baseRev: base.rev, bancoId: base.bancoId, operadorId: 1, state: base.state }, 'PUT')).status, 422);
    const logs = await loja('auditoria', {}).then(r => r.json());
    assert.ok(logs.eventos.some(e => e.acao === 'Alteração de produto' && e.operador === 'Operadora Teste'
      && e.antes.custo === 500 && e.depois.custo === 550 && e.depois.estoque === 11));
    assert.ok(logs.eventos.some(e => e.acao === 'Retorno para troca'));

    const expirado = publico + '/acompanhar/' + tokenExpirado;
    assert.equal((await snapshot()).state.portaisOS.length, 1);
    for (const req of [{}, { method: 'POST', body: new URLSearchParams({ decisao: 'aprovar', versao: '0'.repeat(64) }) }]) {
      const resposta = await fetchComLimite(expirado, req);
      assert.equal(resposta.status, 404);
      assert.match(await resposta.text(), /Link indisponível ou expirado/);
    }
    assert.equal((await snapshot()).state.os[0].status, 'Aguardando aprovação');
    const anterior = await loja('os-link', { osId: 2 }).then(r => r.json());
    assert.equal((await fetchComLimite(publico + new URL(anterior.url).pathname)).status, 200);
    const link = await loja('os-link', { osId: 2 }).then(r => r.json());
    assert.equal((await fetchComLimite(publico + new URL(anterior.url).pathname)).status, 404);
    assert.equal(new URL(link.url).origin, 'https://assistencia.example');
    const rota = new URL(link.url).pathname;
    assert.equal((await fetchComLimite(publico + '/api/estado')).status, 404);
    const pagina = await fetchComLimite(publico + rota);
    assert.equal(pagina.status, 200);
    assert.equal(pagina.headers.get('cache-control'), 'no-store');
    const tela = await pagina.text();
    assert.match(tela, /140,00/);
    assert.match(tela, /Tela &lt;teste&gt;/);
    assert.doesNotMatch(tela, /SenhaPrivada|123456789022222|Laudo confidencial|Nome confidencial|11988887777|20,00/);
    const versao = tela.match(/name="versao" value="([a-f0-9]+)"/)[1];
    const responder = (versao, decisao) => fetchComLimite(publico + rota, { method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ versao, decisao }) });
    assert.equal((await responder('0'.repeat(64), 'aprovar')).status, 409);
    assert.equal((await responder(versao, 'aprovar')).status, 303);
    assert.equal((await responder(versao, 'aprovar')).status, 303);
    assert.equal((await responder(versao, 'recusar')).status, 409);
    base = await snapshot();
    assert.equal(base.state.os[0].status, 'Aprovada');
    assert.equal(base.state.os[0].historico.length, 1);
    assert.equal((await loja('os-link/revogar', { osId: 2 })).status, 200);
    assert.equal((await fetchComLimite(publico + rota)).status, 404);
  } finally {
    if (processo.exitCode === null && !processo.signalCode) processo.kill();
    await saida;
    await fs.rm(dados, { recursive: true, force: true });
  }
});
