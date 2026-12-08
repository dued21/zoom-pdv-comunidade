'use strict';
const { randomUUID, createHash } = require('node:crypto');
const { ErroOperacao, proximo, registrarAuditoria } = require('./operacoes-loja');
const { movimentar } = require('./custo-estoque');

const operacao = /^[a-f0-9]{32}$/;
const inteiro = (valor, min = 0) => Number.isSafeInteger(valor) && valor >= min && valor <= 1_000_000;
const dinheiro = valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 100_000_000;
const texto = (valor, max = 160) => typeof valor === 'string' ? valor.trim().slice(0, max) : '';
const falha = (codigo, mensagem) => { throw new ErroOperacao(codigo, mensagem); };
const assinatura = valor => createHash('sha256').update(JSON.stringify(valor)).digest('hex');

function produtoPorId(estado, id) {
  const produto = estado.produtos.find(p => p.id === id);
  if (!produto) falha(404, 'Produto removido ou não encontrado.');
  return produto;
}
function gravarMovimento(estado, p, tipo, delta, contexto, obs, ref, custo) {
  if (!delta) return;
  movimentar(p, delta, custo);
  (estado.mov ||= []).push({ id: proximo(estado, 'mov'), data: contexto.data, prodId: p.id, nome: p.nome,
    tipo, qtd: delta, saldo: p.estoque, obs, ref, userId: contexto.operador.id,
    custoUnitarioEntrada: custo ?? null });
}
function validarLinhas(linhas, validar, maximo = 300) {
  if (!Array.isArray(linhas) || !linhas.length || linhas.length > maximo) falha(400, 'Confira os produtos selecionados.');
  const usados = new Set();
  return linhas.map(linha => {
    if (!linha || !inteiro(linha.prodId, 1) || usados.has(linha.prodId)) falha(400, 'Há um produto inválido ou repetido.');
    usados.add(linha.prodId);
    return validar(linha);
  });
}
function catalogoContagem(estado) {
  const ultimos = new Map();
  for (const m of estado.mov || []) ultimos.set(m.prodId, m.id);
  return (estado.produtos || []).filter(p => p.ativo !== false).map(p => ({
    id: p.id, nome: p.nome, barras: p.barras, codigo: p.codigo, estoque: p.estoque, movimento: ultimos.get(p.id) ?? null,
  }));
}
function contagem(estado, corpo, contexto) {
  if (!operacao.test(corpo.id || '')) falha(400, 'Identificador inválido.');
  const hash = assinatura([corpo.linhas, corpo.obs]);
  const inventarios = estado.inventarios ||= [];
  const existente = inventarios.find(i => i.id === corpo.id);
  if (existente) {
    if (existente.hash !== hash || existente.userId !== contexto.operador.id) falha(409, 'Identificador já utilizado.');
    return { registro: existente, mudou: false };
  }
  const catalogo = new Map(catalogoContagem(estado).map(p => [p.id, p]));
  const linhas = validarLinhas(corpo.linhas, linha => {
    const p = catalogo.get(linha.prodId);
    if (!inteiro(linha.contado)) falha(400, 'Informe uma quantidade contada válida.');
    if (!p || linha.esperado !== p.estoque || linha.movimento !== p.movimento) {
      falha(409, `O estoque de ${p?.nome || 'um produto'} mudou. Refaça a contagem antes de aplicar.`);
    }
    return { prodId: p.id, nome: p.nome, esperado: p.estoque, contado: linha.contado };
  }, 3000);
  const obs = texto(corpo.obs);
  const registro = { id: corpo.id, hash, obs, data: contexto.data, userId: contexto.operador.id, linhas };
  for (const linha of linhas) {
    const p = produtoPorId(estado, linha.prodId);
    const delta = linha.contado - linha.esperado;
    if (!delta) continue;
    gravarMovimento(estado, p, 'ajuste', delta, contexto, obs || 'Contagem física', 'Inventário ' + corpo.id, null);
    registrarAuditoria(estado, 'Ajuste de inventário', p.nome, contexto.operador, contexto.data,
      { estoque: linha.esperado }, { estoque: linha.contado });
  }
  inventarios.push(registro);
  return { registro, mudou: true };
}

function salvarFornecedor(estado, corpo) {
  const nome = texto(corpo.nome, 100);
  if (!nome) falha(400, 'Informe o nome do fornecedor.');
  const lista = estado.fornecedores ||= [];
  const existente = corpo.id && lista.find(f => f.id === corpo.id);
  if (corpo.id && !existente) falha(404, 'Fornecedor não encontrado.');
  if (lista.some(f => f.id !== existente?.id && f.nome.toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR'))) {
    falha(409, 'Já existe um fornecedor com esse nome.');
  }
  const registro = { id: existente?.id || randomUUID(), nome, contato: texto(corpo.contato, 120) };
  if (existente) Object.assign(existente, registro); else lista.push(registro);
  return { registro, mudou: true };
}
function criarPedido(estado, corpo, contexto) {
  if (!operacao.test(corpo.id || '')) falha(400, 'Identificador inválido.');
  const pedidos = estado.pedidosCompra ||= [];
  const hash = assinatura([corpo.fornecedorId, corpo.linhas, corpo.obs]);
  const existente = pedidos.find(p => p.id === corpo.id);
  if (existente) {
    if (existente.hash !== hash || existente.userId !== contexto.operador.id) falha(409, 'Identificador já utilizado.');
    return { registro: existente, mudou: false };
  }
  const fornecedor = (estado.fornecedores || []).find(f => f.id === corpo.fornecedorId);
  if (!fornecedor) falha(400, 'Selecione um fornecedor cadastrado.');
  const linhas = validarLinhas(corpo.linhas, l => {
    const p = produtoPorId(estado, l.prodId);
    if (!inteiro(l.qtd, 1) || !dinheiro(l.custo)) falha(400, 'Confira a quantidade e o custo unitário do pedido.');
    return { prodId: p.id, nome: p.nome, qtd: l.qtd, custo: l.custo, recebido: 0 };
  });
  const numero = pedidos.reduce((max, p) => Math.max(max, p.numero), 0) + 1;
  const registro = { id: corpo.id, numero, hash, fornecedorId: fornecedor.id, fornecedorNome: fornecedor.nome,
    userId: contexto.operador.id, data: contexto.data, status: 'Aberto', obs: texto(corpo.obs), linhas, entregas: [] };
  pedidos.push(registro);
  return { registro, mudou: true };
}
function receberPedido(estado, corpo, contexto) {
  if (!operacao.test(corpo.id || '')) falha(400, 'Identificador inválido.');
  const pedido = (estado.pedidosCompra || []).find(p => p.id === corpo.pedidoId);
  if (!pedido) falha(404, 'Pedido não encontrado.');
  const nota = texto(corpo.nota, 70);
  const hash = assinatura([corpo.linhas, nota]);
  const anterior = pedido.entregas.find(e => e.id === corpo.id);
  if (anterior) {
    if (anterior.hash !== hash || anterior.userId !== contexto.operador.id) falha(409, 'Identificador já utilizado.');
    return { registro: pedido, mudou: false };
  }
  if (!['Aberto', 'Parcial'].includes(pedido.status)) falha(409, 'Este pedido está encerrado.');
  const linhas = validarLinhas(corpo.linhas, linha => {
    const original = pedido.linhas.find(l => l.prodId === linha.prodId);
    if (!original || !inteiro(linha.qtd, 1) || !dinheiro(linha.custo)) falha(400, 'Confira os itens e custos da entrega.');
    if (linha.qtd > original.qtd - original.recebido) falha(409, `A entrega de ${original.nome} excede o saldo do pedido.`);
    produtoPorId(estado, original.prodId);
    return { prodId: original.prodId, nome: original.nome, qtd: linha.qtd, custo: linha.custo };
  });
  for (const linha of linhas) {
    const p = produtoPorId(estado, linha.prodId);
    const antes = { estoque: p.estoque, custo: p.custo };
    gravarMovimento(estado, p, 'entrada', linha.qtd, contexto, nota ? 'Nota ' + nota : 'Recebimento de pedido',
      'Pedido de compra nº ' + pedido.numero, linha.custo);
    pedido.linhas.find(l => l.prodId === linha.prodId).recebido += linha.qtd;
    registrarAuditoria(estado, 'Recebimento de compra', p.nome, contexto.operador, contexto.data,
      antes, { estoque: p.estoque, custo: p.custo });
  }
  pedido.entregas.push({ id: corpo.id, hash, nota, data: contexto.data, userId: contexto.operador.id, linhas });
  pedido.status = pedido.linhas.every(l => l.recebido === l.qtd) ? 'Recebido' : 'Parcial';
  return { registro: pedido, mudou: true };
}
function cancelarPedido(estado, corpo, contexto) {
  const p = (estado.pedidosCompra || []).find(p => p.id === corpo.id);
  if (!p) falha(404, 'Pedido não encontrado.');
  if (p.status === 'Cancelado') return { registro: p, mudou: false };
  if (p.status === 'Recebido') falha(409, 'Um pedido recebido não pode ser cancelado.');
  Object.assign(p, { status: 'Cancelado', canceladoEm: contexto.data, canceladoPor: contexto.operador.id });
  return { registro: p, mudou: true };
}

module.exports = { catalogoContagem, contagem, salvarFornecedor, criarPedido, receberPedido, cancelarPedido };
