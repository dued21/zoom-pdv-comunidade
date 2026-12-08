'use strict';
const { ErroOperacao, registrarAuditoria } = require('./operacoes-loja');

const CHAVE = /^[A-Z0-9][A-Z0-9./_-]{2,79}$/;
const normalizar = valor => typeof valor === 'string' ? valor.trim().toUpperCase() : '';
const falha = (status, mensagem) => { throw new ErroOperacao(status, mensagem); };
const disponivel = s => s.status === 'em estoque';

function cadastrar(estado, corpo, operador, data) {
  const produto = estado.produtos.find(p => p.id === corpo.prodId && p.imei);
  if (!produto) falha(404, 'Selecione um produto com controle por IMEI ou série.');
  if (!Array.isArray(corpo.numeros) || !corpo.numeros.length || corpo.numeros.length > 100) {
    falha(400, 'Informe de 1 a 100 números de série.');
  }
  const numeros = [...new Set(corpo.numeros.map(normalizar))];
  if (numeros.length !== corpo.numeros.length || numeros.some(n => !CHAVE.test(n))) {
    falha(400, 'Há números de série repetidos ou inválidos.');
  }
  const unidades = estado.unidadesSeriais ||= [];
  const novos = [];
  for (const numero of numeros) {
    const anterior = unidades.find(s => s.id === numero);
    if (anterior?.prodId === produto.id && disponivel(anterior)) continue;
    if (anterior) falha(409, `O número ${numero} já está ligado a outro produto ou a uma operação encerrada.`);
    novos.push({ id: numero, prodId: produto.id, status: 'em estoque', data, userId: operador.id });
  }
  if (unidades.filter(s => s.prodId === produto.id && disponivel(s)).length + novos.length > produto.estoque) {
    falha(409, 'A quantidade de séries ultrapassa o estoque do produto.');
  }
  unidades.push(...novos);
  if (novos.length) registrarAuditoria(estado, 'Cadastro de séries', produto.nome, operador, data, null, { quantidade: novos.length });
  return unidades.filter(u => u.prodId === produto.id);
}
function perda(estado, corpo, operador, data) {
  const u = (estado.unidadesSeriais || []).find(s => s.id === normalizar(corpo.numero));
  const motivo = typeof corpo.motivo === 'string' ? corpo.motivo.trim().slice(0, 160) : '';
  if (!u || !disponivel(u)) falha(409, 'A unidade não está disponível no estoque.');
  if (!motivo) falha(400, 'Informe o motivo da perda ou avaria.');
  Object.assign(u, { status: 'avariada', atualizadaEm: data, userId: operador.id, motivo });
  return u;
}
function aplicarVendas(anterior, novo, data) {
  novo.unidadesSeriais = structuredClone(anterior?.unidadesSeriais || []);
  if (!anterior) return;
  const produtos = new Map((novo.produtos || []).map(p => [p.id, p]));
  const vendasAnteriores = new Map((anterior.vendas || []).map(v => [v.id, v]));
  const unidades = new Map(novo.unidadesSeriais.map(u => [u.id, u]));
  const historico = new Set((anterior.vendas || []).filter(v => v.status === 'ok')
    .flatMap(v => (v.itens || []).filter(i => i.prodId && i.imei).map(i => normalizar(i.imei))));
  for (const v of novo.vendas || []) {
    const existente = vendasAnteriores.get(v.id);
    if (existente?.status === 'ok' && v.status === 'cancelada') {
      for (const i of existente.itens || []) {
        const u = unidades.get(normalizar(i.imei));
        if (u?.vendaId === v.id && u.status === 'vendida') Object.assign(u, { status: 'em estoque', vendaId: null, atualizadaEm: data });
      }
    }
  }
  for (const v of novo.vendas || []) {
    if (vendasAnteriores.has(v.id) || v.status !== 'ok') continue;
    for (const i of v.itens || []) {
      const p = produtos.get(i.prodId);
      const serie = normalizar(i.imei);
      const u = unidades.get(serie);
      if (!p?.imei && !u && !serie) continue;
      if (!CHAVE.test(serie) || i.qtd !== 1) falha(422, `Informe uma série válida para cada unidade de ${i.nome}.`);
      if (u && (u.prodId !== i.prodId || !disponivel(u))) falha(422, `A série ${serie} pertence a outro produto ou já foi baixada.`);
      if (!u && historico.has(serie)) falha(422, `A série ${serie} já aparece em uma venda ativa.`);
      const registro = u || { id: serie, prodId: i.prodId, data };
      Object.assign(registro, { status: 'vendida', vendaId: v.id, atualizadaEm: data, userId: v.userId });
      if (!u) { unidades.set(serie, registro); novo.unidadesSeriais.push(registro); }
      i.imei = serie;
    }
  }
  const reservadas = new Map();
  for (const u of unidades.values()) if (disponivel(u)) reservadas.set(u.prodId, (reservadas.get(u.prodId) || 0) + 1);
  for (const [id, n] of reservadas) {
    const p = produtos.get(id);
    if (!p?.imei || p.estoque < n) falha(422, 'Identifique a unidade serializada antes de reduzir seu estoque ou desativar o controle.');
  }
}
function aplicarDevolucao(estado, devolucao) {
  const venda = estado.vendas.find(v => v.id === devolucao.vendaId);
  for (const linha of devolucao.itens) {
    const numero = normalizar(venda?.itens?.[linha.indice]?.imei);
    if (!CHAVE.test(numero)) continue;
    const unidades = estado.unidadesSeriais ||= [];
    let u = unidades.find(u => u.id === numero);
    if (!u) {
      u = { id: numero, prodId: linha.prodId, data: devolucao.data };
      unidades.push(u);
    }
    Object.assign(u, { status: linha.repor ? 'em estoque' : 'avariada', vendaId: null,
      atualizadaEm: devolucao.data, userId: devolucao.userId });
  }
}

module.exports = { cadastrar, perda, aplicarVendas, aplicarDevolucao };
