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
function gravarMovimento(estado, p, tipo, delta, contexto, obs, ref, custo, custoTotalEntrada = null) {
  if (!delta) return;
  movimentar(p, delta, custo, custoTotalEntrada);
  (estado.mov ||= []).push({ id: proximo(estado, 'mov'), data: contexto.data, prodId: p.id, nome: p.nome,
    tipo, qtd: delta, saldo: p.estoque, obs, ref, userId: contexto.operador.id,
    custoUnitarioEntrada: custo ?? null, custoTotalEntrada });
}
const chaveCompra = l => (l.avulsoId || l.prodId) + ':' + (l.brinde === true);
const referenciaCompra = l => l.avulsoId ? { avulsoId: l.avulsoId } : { prodId: l.prodId };
function validarLinhas(linhas, validar, maximo = 300, chave = l => l.prodId) {
  if (!Array.isArray(linhas) || !linhas.length || linhas.length > maximo) falha(400, 'Confira os produtos selecionados.');
  const usados = new Set();
  return linhas.map(linha => {
    const avulso = chave === chaveCompra && linha?.avulsoId !== undefined;
    const valido = avulso ? linha.prodId == null && typeof linha.avulsoId === 'string' && operacao.test(linha.avulsoId)
      : inteiro(linha?.prodId, 1);
    if (!valido || usados.has(chave(linha))) falha(400, 'Há um produto inválido ou repetido.');
    usados.add(chave(linha));
    return validar(linha);
  });
}
function catalogoContagem(estado) {
  const ultimos = new Map();
  for (const m of estado.mov || []) ultimos.set(m.prodId, m.id);
  return (estado.produtos || []).filter(p => p.ativo !== false).map(p => ({
    id: p.id, nome: p.nome, barras: p.barras, codigo: p.codigo, estoque: p.estoque, ...(p.estoqueIndeterminado ? { estoqueIndeterminado: true } : {}), movimento: ultimos.get(p.id) ?? null,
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
    if (p.estoqueIndeterminado === true) {
      delete p.estoqueIndeterminado;
      delete p.saldoProvisorio;
    }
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
  const whatsapp = corpo.whatsapp === undefined ? existente?.whatsapp || '' : texto(corpo.whatsapp, 40);
  if (whatsapp && (!/^[\d\s()+.-]+$/.test(whatsapp) || !/^(?:55)?[1-9]\d{9,10}$/.test(whatsapp.replace(/\D/g, '')))) {
    falha(400, 'Informe um WhatsApp com DDD ou deixe o campo vazio.');
  }
  const registro = { id: existente?.id || randomUUID(), nome, contato: texto(corpo.contato, 120),
    whatsapp, condicoes: texto(corpo.condicoes, 260), prazoDias: inteiro(corpo.prazoDias) ? corpo.prazoDias : null };
  if (existente) Object.assign(existente, registro); else lista.push(registro);
  return { registro, mudou: true };
}
function salvarPrecosFornecedor(estado, corpo, contexto) {
  const fornecedor = (estado.fornecedores || []).find(f => f.id === corpo.fornecedorId);
  if (!fornecedor) falha(404, 'Fornecedor não encontrado.');
  const linhas = validarLinhas(corpo.linhas, l => {
    if (l.custo !== null) {
      produtoPorId(estado, l.prodId);
      if (!dinheiro(l.custo)) falha(400, 'Informe um preço válido para cada produto.');
    }
    return { prodId: l.prodId, custo: l.custo, atualizado: contexto.data };
  });
  const precos = new Map((fornecedor.precos || []).map(l => [l.prodId, l]));
  for (const l of linhas) {
    if (l.custo === null) precos.delete(l.prodId);
    else precos.set(l.prodId, l);
  }
  fornecedor.precos = [...precos.values()];
  registrarAuditoria(estado, 'Tabela de preços de fornecedor', fornecedor.nome, contexto.operador, contexto.data, null, { quantidade: linhas.length });
  return { registro: fornecedor, mudou: true };
}
function criarPedido(estado, corpo, contexto) {
  if (!operacao.test(corpo.id || '')) falha(400, 'Identificador inválido.');
  const pedidos = estado.pedidosCompra ||= [];
  const previsao = texto(corpo.previsao, 10);
  const hash = assinatura([corpo.fornecedorId, corpo.linhas, corpo.obs, previsao]);
  const existente = pedidos.find(p => p.id === corpo.id);
  if (existente) {
    const legado = !previsao && existente.hash === assinatura([corpo.fornecedorId, corpo.linhas, corpo.obs]);
    if ((!legado && existente.hash !== hash) || existente.userId !== contexto.operador.id) falha(409, 'Identificador já utilizado.');
    return { registro: existente, mudou: false };
  }
  const fornecedor = (estado.fornecedores || []).find(f => f.id === corpo.fornecedorId);
  if (!fornecedor) falha(400, 'Selecione um fornecedor cadastrado.');
  if (previsao && (!/^\d{4}-\d{2}-\d{2}$/.test(previsao) || !Number.isFinite(Date.parse(previsao)) ||
      new Date(previsao).toISOString().slice(0, 10) !== previsao)) {
    falha(400, 'Informe uma data prevista válida.');
  }
  const linhas = validarLinhas(corpo.linhas, l => {
    const p = l.avulsoId ? null : produtoPorId(estado, l.prodId);
    if (!p && (!texto(l.nome) || l.nome.trim().length > 160)) falha(400, 'Informe o nome do item avulso com até 160 caracteres.');
    if (l.brinde === true && l.custo !== 0) falha(400, 'O brinde deve ter custo unitário zero.');
    if (!inteiro(l.qtd, 1) || !dinheiro(l.custo)) falha(400, 'Confira a quantidade e o custo unitário do pedido.');
    const nome = !p ? texto(l.nome) : [p.nome, p.variacao?.cor, p.variacao?.tamanho, p.variacao?.capacidade].filter(Boolean).join(' · ');
    return { ...referenciaCompra(l), nome, qtd: l.qtd, custo: l.custo, recebido: 0, ...(l.brinde === true && { brinde: true }) };
  }, 300, chaveCompra);
  if (linhas.every(l => l.brinde)) falha(400, 'Inclua um produto de compra no pedido com brindes.');
  const numero = pedidos.reduce((max, p) => Math.max(max, p.numero), 0) + 1;
  const registro = { id: corpo.id, numero, hash, fornecedorId: fornecedor.id, fornecedorNome: fornecedor.nome,
    userId: contexto.operador.id, data: contexto.data, status: 'Aberto', obs: texto(corpo.obs), previsao, linhas, entregas: [] };
  pedidos.push(registro);
  return { registro, mudou: true };
}
function receberPedido(estado, corpo, contexto) {
  if (!operacao.test(corpo.id || '')) falha(400, 'Identificador inválido.');
  const pedido = (estado.pedidosCompra || []).find(p => p.id === corpo.pedidoId);
  if (!pedido) falha(404, 'Pedido não encontrado.');
  const nota = texto(corpo.nota, 70);
  const frete = corpo.frete ?? 0, despesas = corpo.despesas ?? 0;
  if (![frete, despesas].every(dinheiro)) falha(400, 'Informe valores válidos para frete e despesas.');
  const hash = assinatura([corpo.linhas, nota, frete, despesas]);
  const anterior = pedido.entregas.find(e => e.id === corpo.id);
  if (anterior) {
    const legado = !frete && !despesas && anterior.hash === assinatura([corpo.linhas, nota]);
    if ((!legado && anterior.hash !== hash) || anterior.userId !== contexto.operador.id) falha(409, 'Identificador já utilizado.');
    return { registro: pedido, mudou: false };
  }
  if (!['Aberto', 'Parcial'].includes(pedido.status)) falha(409, 'Este pedido está encerrado.');
  const linhas = validarLinhas(corpo.linhas, linha => {
    const original = pedido.linhas.find(l => chaveCompra(l) === chaveCompra(linha));
    if (!original || !inteiro(linha.qtd, 1) || !dinheiro(linha.custo)) falha(400, 'Confira os itens e custos da entrega.');
    if (original.brinde && linha.custo !== 0) falha(400, 'O brinde deve ser recebido com custo unitário zero.');
    if (linha.qtd > original.qtd - original.recebido) falha(409, `A entrega de ${original.nome} excede o saldo do pedido.`);
    if (!original.avulsoId) produtoPorId(estado, original.prodId);
    return { ...referenciaCompra(original), nome: original.nome, qtd: linha.qtd, custo: linha.custo,
      precoPedido: original.custo, diferenca: (linha.custo - original.custo) * linha.qtd, ...(original.brinde && { brinde: true }) };
  }, 300, chaveCompra);
  const totalMercadorias = linhas.reduce((s, l) => s + l.qtd * l.custo, 0);
  const baseRateio = totalMercadorias || linhas.reduce((s, l) => s + l.qtd, 0);
  if (!Number.isSafeInteger(totalMercadorias + frete + despesas)) falha(400, 'Valor total do recebimento muito alto.');
  let peso = 0, rateado = 0;
  for (const linha of linhas) {
    peso += totalMercadorias ? linha.qtd * linha.custo : linha.qtd;
    const acumulado = Math.round((frete + despesas) * (peso / baseRateio));
    linha.rateio = acumulado - rateado;
    rateado = acumulado;
    linha.custoTotal = linha.qtd * linha.custo + linha.rateio;
    pedido.linhas.find(l => chaveCompra(l) === chaveCompra(linha)).recebido += linha.qtd;
    if (linha.avulsoId) {
      registrarAuditoria(estado, 'Recebimento avulso', linha.nome, contexto.operador, contexto.data,
        null, { pedido: pedido.numero, qtd: linha.qtd, custoTotal: linha.custoTotal });
      continue;
    }
    const p = produtoPorId(estado, linha.prodId);
    const antes = { estoque: p.estoque, custo: p.custo };
    gravarMovimento(estado, p, 'entrada', linha.qtd, contexto, nota ? 'Nota ' + nota : 'Recebimento de pedido',
      'Pedido de compra nº ' + pedido.numero + (linha.brinde ? ' · Brinde' : ''), linha.custo, linha.custoTotal);
    registrarAuditoria(estado, 'Recebimento de compra', p.nome, contexto.operador, contexto.data,
      antes, { estoque: p.estoque, custo: p.custo });
  }
  pedido.entregas.push({ id: corpo.id, hash, nota, data: contexto.data, userId: contexto.operador.id, frete, despesas, linhas });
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

function devolverFornecedor(estado, corpo, contexto) {
  const p = (estado.pedidosCompra || []).find(p => p.id === corpo.pedidoId);
  if (!p || !operacao.test(corpo.id || '')) falha(400, 'Pedido ou operação de devolução inválidos.');
  const motivo = texto(corpo.motivo), ref = texto(corpo.ref, 80);
  if (!motivo) falha(400, 'Informe o motivo da devolução ao fornecedor.');
  const lista = p.devolucoesFornecedor ||= [];
  const hash = assinatura([corpo.linhas, motivo, ref, corpo.credito ?? null]);
  const repetido = lista.find(d => d.id === corpo.id);
  if (repetido) {
    if (repetido.hash !== hash || repetido.userId !== contexto.operador.id) falha(409, 'Identificador já utilizado.');
    return { registro: p, mudou: false };
  }
  const linhas = validarLinhas(corpo.linhas, l => {
    const produto = l.avulsoId ? null : produtoPorId(estado, l.prodId);
    const entregues = p.entregas.flatMap(e => e.linhas).filter(i => chaveCompra(i) === chaveCompra(l));
    const anteriores = lista.flatMap(d => d.linhas).filter(i => chaveCompra(i) === chaveCompra(l)).reduce((s, i) => s + i.qtd, 0);
    const recebido = entregues.reduce((s, i) => s + i.qtd, 0);
    if (!entregues.length) falha(409, 'Item não recebido neste pedido.');
    const nome = produto ? produto.nome : entregues[0].nome;
    if (!inteiro(l.qtd, 1) || l.qtd > recebido - anteriores || (produto && l.qtd > produto.estoque)) {
      falha(409, `A devolução de ${nome} excede o saldo recebido ou o estoque.`);
    }
    let pular = anteriores, faltam = l.qtd, creditoMercadoria = 0;
    for (const i of entregues) {
      const puladas = Math.min(i.qtd, pular);
      pular -= puladas;
      const usadas = Math.min(i.qtd - puladas, faltam);
      faltam -= usadas;
      creditoMercadoria += usadas * i.custo;
    }
    return { ...referenciaCompra(l), nome, qtd: l.qtd, creditoMercadoria, ...(l.brinde === true && { brinde: true }) };
  }, 300, chaveCompra);
  const porProduto = new Map();
  for (const l of linhas) {
    if (l.avulsoId) continue;
    const qtd = l.qtd + (porProduto.get(l.prodId) || 0);
    if (qtd > produtoPorId(estado, l.prodId).estoque) falha(409, 'A quantidade total devolvida excede o estoque.');
    porProduto.set(l.prodId, qtd);
  }
  const padrao = linhas.reduce((s, l) => s + l.creditoMercadoria, 0);
  const credito = corpo.credito ?? padrao;
  if (!dinheiro(credito)) falha(400, 'Informe o valor combinado de crédito com o fornecedor.');
  if (credito && linhas.every(l => l.brinde)) falha(400, 'Uma devolução só de brindes não gera crédito.');
  for (const l of linhas) {
    if (l.avulsoId) {
      registrarAuditoria(estado, 'Devolução avulsa ao fornecedor', l.nome, contexto.operador, contexto.data,
        null, { pedido: p.numero, qtd: l.qtd, motivo });
      continue;
    }
    const produto = produtoPorId(estado, l.prodId);
    const antes = produto.estoque;
    gravarMovimento(estado, produto, 'devFornecedor', -l.qtd, contexto, motivo, 'Pedido de compra nº ' + p.numero, null);
    registrarAuditoria(estado, 'Devolução ao fornecedor', produto.nome, contexto.operador, contexto.data,
      { estoque: antes }, { estoque: produto.estoque, motivo });
  }
  lista.push({ id: corpo.id, hash, motivo, ref, credito, data: contexto.data, userId: contexto.operador.id,
    status: credito ? 'A receber' : 'Sem crédito', linhas });
  return { registro: p, mudou: true };
}
function baixarCreditoFornecedor(estado, corpo, contexto) {
  const p = (estado.pedidosCompra || []).find(p => p.id === corpo.pedidoId);
  const d = p?.devolucoesFornecedor?.find(d => d.id === corpo.id);
  if (!d || !d.credito) falha(404, 'Crédito de fornecedor não encontrado.');
  if (d.status === 'Compensado') return { registro: p, mudou: false };
  Object.assign(d, { status: 'Compensado', compensadoEm: contexto.data,
    compensadoPor: contexto.operador.id, comprovante: texto(corpo.comprovante, 100) });
  return { registro: p, mudou: true };
}
function salvarFalta(estado, corpo, { operador, data }) {
  const { id, versao, qtd, situacao } = corpo;
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim().replace(/\s+/g, ' ') : '';
  const obs = typeof corpo.obs === 'string' ? corpo.obs.trim() : '';
  if (typeof id !== 'string' || !operacao.test(id) || !inteiro(versao) ||
      !['pendente','comprado','arquivado'].includes(situacao) ||
      !nome || nome.length > 160 || !inteiro(qtd, 1) || obs.length > 300)
    falha(400, 'Confira o produto e a quantidade da lista de faltas.');
  const lista = estado.faltasCompra ||= [];
  const anterior = lista.find(i => i.id === id);
  if (anterior && anterior.versao === versao + 1 && anterior.userId === operador.id &&
      anterior.nome === nome && anterior.obs === obs && anterior.qtd === qtd && anterior.situacao === situacao)
    return { registro: anterior, mudou: false };
  if ((anterior?.versao ?? 0) !== versao || (!anterior && situacao !== 'pendente'))
    falha(409, 'Esta falta mudou em outro dispositivo. Reabra a lista antes de editar.');
  const mesma = i => i.id !== id && i.situacao === 'pendente' &&
    i.nome.toLowerCase() === nome.toLowerCase() && i.obs.toLowerCase() === obs.toLowerCase();
  if (situacao === 'pendente' && lista.some(mesma))
    falha(409, 'Este produto já está na lista. Edite a quantidade ou diferencie o modelo na observação.');
  const registro = { id, nome, qtd, obs, situacao, versao: versao + 1,
    criado: anterior?.criado || data, atualizado: data, userId: operador.id };
  registrarAuditoria(estado, 'Lista de faltas', nome, operador, data, anterior || null, registro);
  if (anterior) lista[lista.indexOf(anterior)] = registro;
  else lista.push(registro);
  return { registro, mudou: true };
}

module.exports = { salvarFalta, catalogoContagem, contagem, salvarFornecedor, salvarPrecosFornecedor, criarPedido, receberPedido, cancelarPedido,
  devolverFornecedor, baixarCreditoFornecedor };
