'use strict';
const { ErroOperacao } = require('./operacoes-loja');

const ID = /^[a-f0-9]{32}$/;
const ABA = /^srvcache-[a-f0-9]{32}$/;
const MAX_DURACAO = 24 * 60 * 60 * 1000;
const MAX_ITEM = 100000;
const falha = (status, mensagem) => { throw new ErroOperacao(status, mensagem); };
const inteiro = (n, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const texto = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';

function quantidades(itens) {
  const agrupadas = new Map();
  for (const i of itens || []) {
    if (i.prodId != null) agrupadas.set(i.prodId, (agrupadas.get(i.prodId) || 0) + i.qtd);
  }
  return agrupadas;
}
const reservaAtiva = (r, data) => r.status === 'reservada' && r.expira > data;
function reservadoPorOutros(estado, data, ignorar = () => false) {
  const totais = new Map();
  for (const r of estado.reservasEstoque || []) {
    if (!reservaAtiva(r, data) || ignorar(r)) continue;
    for (const l of r.itens) totais.set(l.prodId, (totais.get(l.prodId) || 0) + l.qtd);
  }
  return totais;
}
function conferirDisponivel(estado, itens, data, ignorar, permitirSemEstoque = false) {
  const reservas = reservadoPorOutros(estado, data, ignorar);
  for (const [id, qtd] of quantidades(itens)) {
    const p = (estado.produtos || []).find(p => p.id === id);
    const reservado = reservas.get(id) || 0;
    if (!p || !Number.isSafeInteger(qtd) || qtd <= 0) falha(409, 'Há um produto indisponível no atendimento.');
    if (p.estoqueIndeterminado === true && !p.imei) continue;
    if (qtd > p.estoque - reservado && (reservado || !permitirSemEstoque)) {
      falha(409, `Estoque disponível insuficiente para ${p.nome}.`);
    }
  }
}
function normalizarCarrinho(estado, c) {
  if (!c || !ID.test(c.checkoutId || '') || !inteiro(c.desconto, 1000000000) ||
      !Array.isArray(c.itens) || !c.itens.length || c.itens.length > 300) falha(400, 'Confira os itens do carrinho.');
  const itens = c.itens.map(i => {
    const qtd = i?.qtd, preco = i?.preco, desc = i?.desc || 0;
    if (!i || !inteiro(qtd, MAX_ITEM) || !qtd || !inteiro(preco, 100000000) ||
        !inteiro(desc, preco * qtd) || (i.prodId != null && !inteiro(i.prodId))) falha(400, 'Produto, quantidade ou preço inválido.');
    const p = i.prodId == null ? null : estado.produtos.find(p => p.id === i.prodId);
    if (i.brinde === true && (!p || desc !== preco * qtd)) falha(422, 'O brinde deve ser um produto sem cobrança.');
    const nome = texto(p ? [p.nome, p.variacao?.cor, p.variacao?.tamanho, p.variacao?.capacidade].filter(Boolean).join(' · ') : i.nome, 160);
    if (!nome || (i.prodId != null && !p) || (p?.imei && qtd !== 1)) falha(400, 'Confira o produto ou sua quantidade por número de série.');
    return { prodId: p?.id ?? null, nome, qtd, preco, desc, imei: texto(i.imei, 80),
      ...((p?.modeloNaVenda || p?.pelicula) && { modeloVendido: texto(i.modeloVendido, 100) }),
      imeiReq: p?.imei === true, custo: p ? p.custo : inteiro(i.custo, 100000000) ? i.custo : 0,
      ...(i.brinde === true && { brinde: true }),
      custoInformado: p ? p.custoInformado === true : i.custoInformado === true };
  });
  const osId = c.osId && (estado.os || []).some(o => o.id === c.osId) ? c.osId : null;
  const orcId = c.orcId && (estado.orcamentos || []).some(o => o.id === c.orcId) ? c.orcId : null;
  const clienteId = c.clienteId && (estado.clientes || []).some(o => o.id === c.clienteId) ? c.clienteId : null;
  const trocaId = c.trocaId && (estado.devolucoes || []).some(d => d.id === c.trocaId && d.tipo === 'troca') ? c.trocaId : null;
  return { checkoutId: c.checkoutId, desconto: c.desconto, itens, osId, orcId, clienteId, trocaId };
}
function atualizarReserva(estado, tipo, idOrigem, itens, contexto) {
  const { data, operador } = contexto;
  const lista = estado.reservasEstoque ||= [];
  const chave = tipo + ':' + idOrigem;
  const anterior = lista.find(r => r.id === chave);
  conferirDisponivel(estado, itens, data, r => r.id === chave);
  const r = { id: chave, tipo, origemId: idOrigem, data, userId: operador.id,
    expira: new Date(Date.parse(data) + MAX_DURACAO).toISOString(), status: 'reservada',
    itens: [...quantidades(itens)].map(([prodId, qtd]) => ({ prodId, qtd })) };
  if (anterior) Object.assign(anterior, r); else lista.push(r);
  return r;
}
function soltarReserva(estado, tipo, idOrigem, data, status = 'liberada') {
  const reserva = (estado.reservasEstoque || []).find(r => r.id === tipo + ':' + idOrigem);
  if (reserva?.status === 'reservada') Object.assign(reserva, { status, finalizadaEm: data });
}
function carrinhosVisiveis(estado, data) {
  return (estado.carrinhos || []).filter(c => ['guardado', 'em atendimento'].includes(c.status)).map(c => ({
    id: c.id, nome: c.nome, data: c.data, qtd: c.carrinho.itens.reduce((s, i) => s + i.qtd, 0),
    reservado: (estado.reservasEstoque || []).some(r => r.id === 'carrinho:' + c.id && reservaAtiva(r, data)),
    status: c.status === 'em atendimento' && c.usoAte <= data ? 'guardado' : c.status,
  }));
}
function guardarCarrinho(estado, corpo, contexto) {
  const carrinho = normalizarCarrinho(estado, corpo.carrinho);
  const nome = texto(corpo.nome, 80) || 'Atendimento em espera';
  const { data, operador, aba } = contexto;
  if ((estado.vendas || []).some(v => v.checkoutId === carrinho.checkoutId)) falha(409, 'Este carrinho já foi vendido.');
  const lista = estado.carrinhos ||= [];
  const anterior = lista.find(c => c.id === carrinho.checkoutId);
  if (anterior && !['guardado', 'em atendimento'].includes(anterior.status)) falha(409, 'Este carrinho foi encerrado.');
  if (anterior?.status === 'em atendimento' && anterior.aba !== aba && anterior.usoAte > data) {
    falha(409, 'Este atendimento está aberto em outro caixa.');
  }
  if (corpo.reservar) {
    if (carrinho.osId && (estado.reservasEstoque || []).some(r => r.id === 'os:' + carrinho.osId && reservaAtiva(r, data))) {
      falha(409, 'As peças já estão reservadas na OS vinculada.');
    }
    atualizarReserva(estado, 'carrinho', carrinho.checkoutId, carrinho.itens, contexto);
  } else soltarReserva(estado, 'carrinho', carrinho.checkoutId, data);
  const registro = { id: carrinho.checkoutId, data, nome, status: 'guardado', carrinho,
    userId: operador.id, aba: null, usoAte: null };
  if (anterior) Object.assign(anterior, registro); else lista.push(registro);
  return registro;
}
function retomarCarrinho(estado, id, contexto) {
  const { data, aba } = contexto;
  if (!ABA.test(aba || '')) falha(400, 'Não foi possível identificar esta aba. Reabra o PDV.');
  const c = (estado.carrinhos || []).find(c => c.id === id);
  if (!c || !['guardado', 'em atendimento'].includes(c.status)) falha(404, 'Carrinho não está mais disponível.');
  if (c.status === 'em atendimento' && c.aba !== aba && c.usoAte > data) falha(409, 'O carrinho está em outro caixa.');
  Object.assign(c, { status: 'em atendimento', aba, usoAte: new Date(Date.parse(data) + MAX_DURACAO).toISOString() });
  return c;
}
function descartarCarrinho(estado, id, contexto) {
  const c = retomarCarrinho(estado, id, contexto);
  Object.assign(c, { status: 'descartado', finalizadoEm: contexto.data });
  soltarReserva(estado, 'carrinho', id, contexto.data);
  return c;
}
function reservaOS(estado, id, liberar, contexto) {
  const o = (estado.os || []).find(o => o.id === id);
  if (!o || ['Entregue', 'Cancelada'].includes(o.status)) falha(409, 'Só é possível reservar peças de uma OS em andamento.');
  if (liberar) {
    soltarReserva(estado, 'os', id, contexto.data);
    return null;
  }
  const pecas = (o.pecas || []).filter(p => p.prodId != null && inteiro(p.qtd, MAX_ITEM) && p.qtd > 0);
  if (!pecas.length) falha(400, 'Selecione uma peça cadastrada na OS.');
  return atualizarReserva(estado, 'os', id, pecas, contexto);
}
function aplicarVendas(anterior, novo, contexto) {
  novo.carrinhos = structuredClone(anterior?.carrinhos || []);
  novo.reservasEstoque = structuredClone(anterior?.reservasEstoque || []);
  if (!anterior) return;
  const ids = new Set((anterior.vendas || []).map(v => v.id));
  const checkouts = new Set((anterior.vendas || []).map(v => v.checkoutId).filter(Boolean));
  const canceladas = new Set((novo.vendas || []).filter(v => v.status === 'cancelada').map(v => v.id));
  const vendasAtivas = (anterior.vendas || []).filter(v => v.status === 'ok' && !canceladas.has(v.id));
  const ordensCobradas = new Set(vendasAtivas.map(v => v.osId).filter(Boolean));
  const orcamentosCobrados = new Set(vendasAtivas.map(v => v.orcId).filter(Boolean));
  const saldo = { ...anterior, produtos: structuredClone(anterior.produtos), reservasEstoque: novo.reservasEstoque };
  const novosIds = new Set(saldo.produtos.map(p => p.id));
  const vendidasAgora = quantidades((novo.vendas || []).filter(v => v.status === 'ok' && !ids.has(v.id)).flatMap(v => v.itens));
  for (const p of novo.produtos || []) {
    if (!novosIds.has(p.id)) saldo.produtos.push({ ...p, estoque: p.estoque + (vendidasAgora.get(p.id) || 0) });
  }
  const { data, aba } = contexto;
  for (const v of novo.vendas || []) {
    if (ids.has(v.id) || v.status !== 'ok') continue;
    if (v.registradaOffline === true && (v.osId || v.orcId || v.trocaId || !Array.isArray(v.pagamentos) ||
        v.pagamentos.some(p => !['dinheiro', 'debito', 'credito'].includes(p.forma)))) {
      falha(422, 'A venda offline precisa de dinheiro ou cartão e deve ser registrada direto no balcão.');
    }
    for (const i of v.itens || []) {
      const produto = saldo.produtos.find(p => p.id === i.prodId);
      if (produto?.precoNaVenda && (!Number.isSafeInteger(i.preco) || i.preco <= 0 || i.preco > 100000000))
        falha(422, 'Informe um preço unitário maior que zero.');
      if (!produto?.modeloNaVenda) continue;
      const modelo = texto(i.modeloVendido, 100);
      if (!modelo || i.modeloVendido.length > 100) {
        falha(422, 'Escolha o modelo antes de concluir a venda.');
      }
      if (produto.modelosVenda?.length && !produto.modelosVenda.includes(modelo)) {
        falha(422, 'Escolha um modelo cadastrado para este produto.');
      }
      i.modeloVendido = modelo;
    }
    const brindes = (v.itens || []).filter(i => i.brinde === true);
    if (brindes.some(i => !i.prodId || !inteiro(i.desc || 0, 1000000000) || (i.desc || 0) !== i.preco * i.qtd)) {
      falha(422, 'O brinde deve ser um produto sem cobrança.');
    }
    if (brindes.length && !(v.itens || []).some(i => !i.brinde && i.preco * i.qtd > (i.desc || 0))) {
      falha(422, 'Inclua um item pago na venda com brindes.');
    }
    const c = v.checkoutId && novo.carrinhos.find(c => c.id === v.checkoutId);
    if (v.checkoutId && checkouts.has(v.checkoutId)) falha(422, 'Este atendimento já tem uma venda.');
    if (v.osId && ordensCobradas.has(v.osId)) falha(422, 'Esta ordem de serviço já tem uma venda ativa.');
    if (v.orcId && orcamentosCobrados.has(v.orcId)) falha(422, 'Este orçamento já tem uma venda ativa.');
    if (c && (c.status !== 'em atendimento' || c.aba !== aba)) falha(422, 'Retome este carrinho nesta aba antes de cobrar.');
    try {
      conferirDisponivel(saldo, v.itens, data, r => (r.tipo === 'carrinho' && r.origemId === v.checkoutId) ||
        (r.tipo === 'os' && r.origemId === v.osId), v.registradaOffline !== true && anterior.config?.permitirSemEstoque === true);
    } catch (e) {
      if (e.status === 409) falha(422, e.message);
      throw e;
    }
    for (const [id, qtd] of quantidades(v.itens)) saldo.produtos.find(p => p.id === id).estoque -= qtd;
    if (v.checkoutId) checkouts.add(v.checkoutId);
    if (v.osId) ordensCobradas.add(v.osId);
    if (v.orcId) orcamentosCobrados.add(v.orcId);
    if (c) { Object.assign(c, { status: 'vendido', finalizadoEm: data, vendaId: v.id }); soltarReserva(novo, 'carrinho', c.id, data, 'consumida'); }
    if (v.osId) soltarReserva(novo, 'os', v.osId, data, 'consumida');
  }
  for (const r of novo.reservasEstoque) {
    if (!reservaAtiva(r, data) || r.tipo !== 'os') continue;
    const o = (novo.os || []).find(o => o.id === r.origemId);
    if (!o || ['Entregue', 'Cancelada'].includes(o.status)) soltarReserva(novo, r.tipo, r.origemId, data);
  }
  conferirReservas(novo, data);
}
function conferirReservas(estado, data) {
  const reservados = reservadoPorOutros(estado, data);
  for (const [id, qtd] of reservados) {
    const produto = estado.produtos.find(p => p.id === id);
    if (produto?.estoqueIndeterminado === true && !produto.imei) continue;
    if (!produto || produto.estoque < qtd) falha(422, `Libere as reservas de ${produto?.nome || 'um produto'} antes de reduzir o estoque.`);
  }
}

module.exports = { carrinhosVisiveis, guardarCarrinho, retomarCarrinho, descartarCarrinho, reservaOS,
  aplicarVendas, reservadoPorOutros, conferirReservas };
