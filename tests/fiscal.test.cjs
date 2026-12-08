const test = require('node:test');
const assert = require('node:assert/strict');
const { criar, preparar } = require('../zoom-pdv/fiscal-loja');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: aguardar } = require('node:timers/promises');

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
      assert.equal(options.redirect, 'error');
      if (uri.pathname === '/arquivos/teste.xml') return new Response('<nfeProc/>', { headers: { 'content-type': 'text/xml' } });
      if (uri.pathname === '/arquivos/danfce.html') return new Response('<html>Teste</html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (options.method === 'GET') return Response.json(remoto || { code: 'não encontrado' }, { status: remoto ? 200 : 404 });
      const corpo = JSON.parse(options.body);
      assert.deepEqual(corpo.items.map(l => l.valor_desconto), ['1.00', '0.51']);
      assert.equal(corpo.valor_troco, '1.51');
      assert.deepEqual(corpo.formas_pagamento, [{ forma_pagamento: '01', valor_pagamento: '30.00' }]);
      remoto = { ref: uri.searchParams.get('ref'), status: 'autorizado', chave_nfe: 'NFe' + '1'.repeat(44),
        caminho_xml_nota_fiscal: '/arquivos/teste.xml', caminho_danfe: '/arquivos/danfce.html' };
      return Response.json(remoto, { status: 201 });
    } });
  assert.equal((await emitir('situacao', 1)).configurado, true);
  assert.equal((await emitir('emitir', 1)).registro.status, 'autorizado');
  assert.equal((await emitir('emitir', 1)).registro.chave.length, 44);
  assert.deepEqual(chamadas, ['GET', 'POST', 'GET']);
  assert.equal(estado.documentosFiscais.length, 1);
  const xml = await emitir('xml', 1);
  assert.equal(xml.arquivo.toString(), '<nfeProc/>');
  assert.match(xml.nome, /^zoom-[0-9a-f]{32}-xml\.xml$/);
  const danfce = await emitir('danfce', 1);
  assert.equal(danfce.arquivo.toString(), '<html>Teste</html>');
  assert.match(danfce.nome, /^zoom-[0-9a-f]{32}-danfce\.html$/);
  remoto.caminho_xml_nota_fiscal = 'https://externo.invalid/arquivos/teste.xml';
  const feitas = chamadas.length;
  await assert.rejects(emitir('xml', 1), /caminho de arquivo inesperado/);
  assert.equal(chamadas.length, feitas + 1);
  assert.throws(() => preparar({ ...venda, total: 2850 }, perfil, venda.data), /total da venda/);
  assert.throws(() => preparar(venda, { ...perfil, produtos: {} }, venda.data), /perfil fiscal do item/);
});

test('rota fiscal entrega XML como anexo somente ao administrador', { timeout: 20000 }, async () => {
  const dados = await fs.mkdtemp(path.join(os.tmpdir(), 'zoom-fiscal-'));
  const mock = path.join(dados, 'focus-ficticio.cjs');
  await fs.writeFile(path.join(dados, 'fiscal-homologacao.json'), JSON.stringify({ cnpj: '12345678000123' }));
  await fs.writeFile(mock, [
    "global.fetch = async entrada => {",
    "  const url = new URL(entrada);",
    "  if (url.host !== 'homologacao.focusnfe.com.br') throw new Error('Host não simulado');",
    "  if (url.pathname === '/arquivos/teste.xml') return new Response('<nfeProc/>', { headers: { 'content-type': 'text/xml' } });",
    "  return Response.json({ status: 'autorizado', ref: url.pathname.split('/').pop(), caminho_xml_nota_fiscal: '/arquivos/teste.xml' });",
    "};",
  ].join('\n'));
  const porta = '57379';
  const proc = spawn(process.execPath, ['--require', mock, process.env.ZOOM_TEST_ENTRY || 'zoom-pdv/server.js'], {
    env: { ...process.env, ZOOM_DADOS: dados, ZOOM_PORTA: porta, ZOOM_MICRO_LAN: '0', ZOOM_PORTAL_PORTA: '0',
      ZOOM_WHATSAPP_IA: '0', ZOOM_FOCUS_NFE_TOKEN_HOMOLOG: 'token-ficticio' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const fim = once(proc, 'exit');
  const pedir = (rota, corpo) => fetch('http://127.0.0.1:' + porta + rota, {
    method: corpo ? 'POST' : 'GET', headers: { 'x-zoom': '1', 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(2500),
  });
  try {
    let pronto = false;
    for (let n = 0; n < 35 && !pronto; n++) {
      assert.equal(proc.exitCode, null);
      try { pronto = (await pedir('/api/ping')).ok; } catch { await aguardar(70); }
    }
    assert.equal(pronto, true);
    const fixture = { config: {}, seq: {}, produtos: [], vendas: [{ id: 1, status: 'ok', data: '2028-02-01T10:00:00Z' }],
      users: [{ id: 1, nome: 'Admin fictício', papel: 'admin', pin: '6214' },
        { id: 2, nome: 'Vendedor fictício', papel: 'vendedor', pin: '7351' }] };
    assert.equal((await pedir('/api/migrar', fixture)).status, 200);
    const { bancoId } = await (await pedir('/api/estado')).json();
    const url = '/api/loja/fiscal/xml';
    const resposta = await pedir(url, { bancoId, operadorId: 1, pin: '6214', vendaId: 1 });
    assert.equal(resposta.status, 200);
    assert.equal(resposta.headers.get('content-type'), 'application/octet-stream');
    assert.match(resposta.headers.get('content-disposition'), /^attachment; filename="zoom-[a-f0-9]{32}-xml\.xml"$/);
    assert.equal(await resposta.text(), '<nfeProc/>');
    assert.equal((await pedir(url, { bancoId, operadorId: 2, pin: '7351', vendaId: 1 })).status, 403);
  } finally {
    if (proc.exitCode == null && !proc.signalCode) proc.kill();
    await fim;
    await fs.rm(dados, { recursive: true, force: true });
  }
});
