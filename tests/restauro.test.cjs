const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: esperar } = require('node:timers/promises');

test('copia todos os anexos antes de exportar e restaura o conjunto em outro servidor', { timeout: 25000 }, async () => {
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), 'zoom-restauro-integracao-'));
  const origem = path.join(pasta, 'origem'), externa = path.join(pasta, 'externa'), restaurado = path.join(pasta, 'restaurado');
  const prod = 'aa'.repeat(12) + '.png';
  const entrada = 'bb'.repeat(12) + '.png';
  const saida = 'cc'.repeat(12) + '.png';
  const comprovante = 'dd'.repeat(12) + '.pdf';
  const comprovantePix = 'ff'.repeat(12) + '.pdf';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+y1ioAAAAASUVORK5CYII=', 'base64');
  const pdf = Buffer.from('%PDF-1.4\n%%EOF\n');
  const anexos = new Map([['fotos/' + prod, png], ['os-fotos/' + entrada, png], ['os-fotos/' + saida, png],
    ['comprovantes/' + comprovante, pdf], ['comprovantes/' + comprovantePix, pdf]]);
  const filhos = [];
  const chamar = (porta, rota, corpo, method = corpo === undefined ? 'GET' : 'POST') => fetch('http://127.0.0.1:' + porta + rota, {
    method, body: corpo === undefined ? undefined : JSON.stringify(corpo),
    headers: { 'x-zoom': '1', 'content-type': 'application/json' }, signal: AbortSignal.timeout(3500),
  });
  async function iniciar(dados, porta) {
    const filho = spawn(process.execPath, [process.env.ZOOM_TEST_ENTRY || 'zoom-pdv/server.js'], {
      env: { ...process.env, ZOOM_DADOS: dados, ZOOM_PORTA: porta, ZOOM_MICRO_LAN: '0',
        ZOOM_WHATSAPP_IA: '0', ZOOM_PORTAL_PORTA: '0' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    filho.stderr.on('data', d => { stderr += d; });
    filhos.push({ filho, fim: once(filho, 'exit') });
    for (let n = 0; n < 45; n++) {
      assert.equal(filho.exitCode, null, stderr);
      try { if ((await chamar(porta, '/api/ping')).ok) return; } catch { await esperar(70); }
    }
    assert.fail('Servidor de teste não respondeu: ' + stderr);
  }
  try {
    for (const destino of [origem, externa, restaurado]) await fs.mkdir(destino);
    for (const [nome, bytes] of anexos) {
      const arquivo = path.join(origem, nome);
      await fs.mkdir(path.dirname(arquivo), { recursive: true });
      await fs.writeFile(arquivo, bytes);
    }
    const origemPorta = '57375', destinoPorta = '57389';
    await iniciar(origem, origemPorta);
    const fixture = { config: { loja: { nome: 'Loja fictícia de restauração' } }, seq: {},
      users: [{ id: 1, nome: 'Administrador fictício', papel: 'admin', pin: '7274' }],
      clientes: [{ id: 1, nome: 'Cliente de restauração' }],
      produtos: [{ id: 1, nome: 'Produto restaurado', foto: prod, estoque: 2 }],
      os: [{ id: 1, num: 1, status: 'Entregue', fotos: { entrada: [{ nome: entrada }], saida: [{ nome: saida }] } }],
      despesas: [{ id: 1, desc: 'Despesa restaurada', pago: true, comprovante: { nome: comprovante } }],
      vendas: [{ id: 1, num: 1, userId: 1, status: 'ok', pagamentos: [{ forma: 'pix', valor: 5000 }], itens: [] }],
      comprovantesPix: [{ id: '1:0', vendaId: 1, indice: 0, nome: comprovantePix }] };
    assert.equal((await chamar(origemPorta, '/api/migrar', fixture)).status, 200);
    const copia = await (await chamar(origemPorta, '/api/protecao/pasta', { pasta: externa })).json();
    assert.equal(copia.ok, true, copia.erro);
    const diario = path.dirname(copia.arquivo);
    for (const [nome, bytes] of anexos) assert.deepEqual(await fs.readFile(path.join(diario, nome)), bytes);
    const verificavel = await (await chamar(origemPorta, '/api/protecao/restauro', {})).json();
    assert.equal(verificavel.ok, true, verificavel.erro);
    assert.equal(verificavel.fotos, 3);
    assert.equal(verificavel.comprovantes, 2);
    const { restauro } = await (await chamar(origemPorta, '/api/protecao')).json();
    const conjunto = path.join(diario, 'restauraveis', restauro.pasta);
    const dbOriginal = await fs.readFile(copia.arquivo);
    const atual = await (await chamar(origemPorta, '/api/estado')).json();
    atual.state.produtos[0].foto = 'ee'.repeat(12) + '.png';
    assert.equal((await chamar(origemPorta, '/api/estado', { baseRev: atual.rev, bancoId: atual.bancoId, state: atual.state }, 'PUT')).status, 200);
    const depois = await (await chamar(origemPorta, '/api/protecao/copiar', {})).json();
    assert.equal(depois.ok, false);
    assert.deepEqual(await fs.readFile(copia.arquivo), dbOriginal);
    await fs.copyFile(path.join(conjunto, 'zoom-pdv.db'), path.join(restaurado, 'zoom-pdv.db'));
    for (const subpasta of ['fotos', 'os-fotos', 'comprovantes']) {
      await fs.cp(path.join(conjunto, subpasta), path.join(restaurado, subpasta), { recursive: true });
    }
    await iniciar(restaurado, destinoPorta);
    const novo = await (await chamar(destinoPorta, '/api/estado')).json();
    assert.notEqual(novo.bancoId, atual.bancoId);
    assert.equal(novo.state.clientes[0].nome, fixture.clientes[0].nome);
    assert.equal(novo.state.produtos[0].foto, prod);
    for (const [rota, bytes] of [['/fotos/' + prod, png], ['/api/os-foto/' + entrada, png], ['/api/os-foto/' + saida, png]]) {
      const resposta = await chamar(destinoPorta, rota);
      assert.equal(resposta.status, 200, rota);
      assert.deepEqual(Buffer.from(await resposta.arrayBuffer()), bytes);
    }
    const anexo = await chamar(destinoPorta, '/api/loja/despesas/baixar-comprovante',
      { bancoId: novo.bancoId, operadorId: 1, pin: '7274', despesaId: 1 });
    assert.equal(anexo.status, 200);
    assert.deepEqual(Buffer.from(await anexo.arrayBuffer()), pdf);
    const anexoPix = await chamar(destinoPorta, '/api/loja/pix/baixar-comprovante',
      { bancoId: novo.bancoId, operadorId: 1, pin: '7274', vendaId: 1, indice: 0 });
    assert.equal(anexoPix.status, 200);
    assert.deepEqual(Buffer.from(await anexoPix.arrayBuffer()), pdf);
  } finally {
    for (const { filho } of filhos) if (filho.exitCode == null && !filho.signalCode) filho.kill();
    await Promise.all(filhos.map(({ fim }) => fim));
    await fs.rm(pasta, { recursive: true, force: true });
  }
});
