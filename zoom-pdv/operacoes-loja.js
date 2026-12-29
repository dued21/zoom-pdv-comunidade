'use strict';
const { createHash, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { movimentar } = require('./custo-estoque');

const FORMAS = ['dinheiro', 'pix', 'debito', 'credito', 'crediario'];
const STATUS_PUBLICOS = new Set(['Aberta', 'Em análise', 'Aguardando aprovação', 'Aprovada', 'Aguardando peça', 'Em reparo', 'Em teste', 'Pronta', 'Entregue', 'Cancelada']);
const TOKEN = /^[a-f0-9]{48}$/;
const ID = /^[a-f0-9]{32}$/;
const soma = xs => xs.reduce((total, valor) => total + valor, 0);
const digest = texto => createHash('sha256').update(texto).digest('hex');
const dinheiro = valor => Number.isSafeInteger(valor) && valor >= 0 ? valor : 0;
const texto = (valor, max = 200) => typeof valor === 'string' ? valor.trim().slice(0, max) : '';

class ErroOperacao extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function operadorAdmin(estado, id, pin) {
  const usuario = estado?.users?.find(u => u.id === id && u.ativo !== false && u.papel === 'admin');
  if (!usuario || typeof pin !== 'string' || !/^\d{1,8}$/.test(pin) ||
      !timingSafeEqual(Buffer.from(digest(pin)), Buffer.from(digest(String(usuario.pin))))) {
    throw new ErroOperacao(403, 'Confira o PIN do administrador.');
  }
  return usuario;
}

// Arredonda pelo acumulado para que a última fração feche exatamente em centavos.
function ratear(total, pesos) {
  const base = soma(pesos);
  let acumulado = 0, anterior = 0;
  return pesos.map(peso => {
    acumulado += peso;
    const atual = base ? Math.round(total * (acumulado / base)) : 0;
    const parcela = atual - anterior;
    anterior = atual;
    return parcela;
  });
}

function modeloVenda(estado, vendaId) {
  const venda = estado?.vendas?.find(v => v.id === vendaId && v.status === 'ok');
  if (!venda) throw new ErroOperacao(404, 'Venda concluída não encontrada.');
  const anteriores = (estado.devolucoes || []).filter(d => d.vendaId === vendaId);
  const totais = ratear(dinheiro(venda.total), venda.itens.map(i => Math.max(0, (i.preco || 0) * i.qtd - (i.desc || 0))));
  const itens = venda.itens.map((i, indice) => ({
    indice, nome: i.nome, qtd: i.qtd,
    devolvido: soma(anteriores.flatMap(d => d.itens.filter(l => l.indice === indice).map(l => l.qtd))),
    total: totais[indice],
    produto: Boolean(i.prodId && estado.produtos?.some(p => p.id === i.prodId)),
  }));
  return { venda, anteriores, itens };
}

function calcularDevolucao(estado, vendaId, selecao) {
  const { venda, anteriores, itens } = modeloVenda(estado, vendaId);
  if (!Array.isArray(selecao) || !selecao.length || selecao.length > itens.length) {
    throw new ErroOperacao(400, 'Selecione pelo menos um item.');
  }
  const indices = new Set();
  const linhas = selecao.map(linha => {
    const { indice, qtd, repor } = linha || {};
    const item = itens[indice];
    if (!Number.isInteger(indice) || !item || indices.has(indice) ||
        !Number.isSafeInteger(qtd) || qtd < 1 || qtd > item.qtd - item.devolvido) {
      throw new ErroOperacao(409, 'Uma quantidade ultrapassa o saldo devolvível. Atualize a venda.');
    }
    if (typeof repor !== 'boolean' || (repor && !item.produto)) throw new ErroOperacao(400, 'Confira o retorno ao estoque.');
    indices.add(indice);
    const original = venda.itens[indice];
    const valorAte = n => Math.round(item.total * (n / item.qtd));
    const custoOriginal = Number.isSafeInteger(original.custoTotal) ? original.custoTotal : dinheiro(original.custo) * item.qtd;
    const custoAte = n => Math.round(custoOriginal * (n / item.qtd));
    return { indice, qtd, repor, nome: original.nome, prodId: original.prodId ?? null,
      valor: valorAte(item.devolvido + qtd) - valorAte(item.devolvido),
      custo: dinheiro(original.custo), custoInformado: original.custoInformado === true,
      custoTotal: custoAte(item.devolvido + qtd) - custoAte(item.devolvido) };
  });
  const total = soma(linhas.map(i => i.valor));
  const totalAnterior = soma(anteriores.map(d => d.total));
  if (totalAnterior + total > venda.total) throw new ErroOperacao(409, 'Saldo de estorno inconsistente.');
  const pagos = FORMAS.map(forma => Math.max(0, soma((venda.pagamentos || [])
    .filter(p => p.forma === forma).map(p => dinheiro(p.valor))) - (forma === 'dinheiro' ? dinheiro(venda.troco) : 0)));
  if (soma(pagos) !== venda.total) throw new ErroOperacao(422, 'Os pagamentos históricos não correspondem ao total da venda.');
  // Distribui sobre o saldo de cada forma, evitando estornos negativos em compras mistas com centavos.
  const saldos = pagos.map((pago, i) => pago - soma(anteriores.flatMap(d => d.pagamentos
    .filter(p => p.origem === FORMAS[i]).map(p => p.valor))));
  if (saldos.some(saldo => saldo < 0)) throw new ErroOperacao(409, 'Saldo por forma de pagamento inconsistente.');
  const parcelas = ratear(total, saldos);
  const pagamentos = FORMAS.flatMap((origem, i) => parcelas[i] ? [{ origem, forma: origem, valor: parcelas[i] }] : []);
  if (pagamentos.some(p => p.forma === 'crediario')) {
    const saldoFiado = Math.max(0, soma((estado.fiado || []).filter(f => f.clienteId === venda.clienteId)
      .map(f => f.tipo === 'debito' ? dinheiro(f.valor) : -dinheiro(f.valor))));
    const crediario = pagamentos.find(p => p.forma === 'crediario');
    if (crediario.valor > saldoFiado) {
      pagamentos.push({ origem: 'crediario', forma: 'dinheiro', valor: crediario.valor - saldoFiado });
      crediario.valor = saldoFiado;
    }
  }
  return { venda, total, itens: linhas, pagamentos: pagamentos.filter(p => p.valor > 0) };
}

function registrarDevolucao(estado, corpo, operador, data) {
  if (!ID.test(corpo.id || '')) throw new ErroOperacao(400, 'Identificador inválido.');
  const anterior = (estado.devolucoes || []).find(d => d.id === corpo.id);
  const motivo = texto(corpo.motivo);
  const tipo = corpo.tipo === 'troca' ? 'troca' : 'devolucao';
  const assinatura = digest(JSON.stringify([tipo, corpo.vendaId, corpo.itens, motivo, corpo.totalConfirmado, corpo.formasConfirmadas]));
  if (anterior) {
    if (anterior.assinatura !== assinatura || anterior.userId !== operador.id) throw new ErroOperacao(409, 'Identificador já utilizado.');
    return { registro: anterior, repetido: true };
  }
  if (!motivo) throw new ErroOperacao(400, 'Informe o motivo da devolução.');
  const caixa = estado.caixas?.find(c => c.status === 'aberto');
  if (!caixa) throw new ErroOperacao(409, 'Abra o caixa antes de registrar a devolução.');
  const { venda, total, itens, pagamentos } = calcularDevolucao(estado, corpo.vendaId, corpo.itens);
  if (corpo.totalConfirmado !== total || JSON.stringify(corpo.formasConfirmadas) !== JSON.stringify(pagamentos)) {
    throw new ErroOperacao(409, 'O valor ou a forma mudou. Revise a prévia antes de confirmar.');
  }
  const registro = { id: corpo.id, assinatura, tipo, vendaId: venda.id, vendaNum: venda.num, caixaId: caixa.id,
    userId: operador.id, data, motivo, total, itens, pagamentos };
  (estado.devolucoes ||= []).push(registro);
  for (const item of itens.filter(i => i.repor)) {
    const produto = estado.produtos.find(p => p.id === item.prodId);
    const conhecido = item.custo > 0 || item.custoInformado;
    movimentar(produto, item.qtd, null, conhecido ? item.custoTotal : false);
    (estado.mov ||= []).push({ id: proximo(estado, 'mov'), data, tipo: 'devolucao', prodId: produto.id,
      nome: produto.nome, qtd: item.qtd, saldo: produto.estoque, obs: motivo, ref: 'Venda nº ' + venda.num, userId: operador.id });
  }
  for (const p of pagamentos.filter(p => p.forma === 'crediario')) {
    (estado.fiado ||= []).push({ id: proximo(estado, 'fiado'), clienteId: venda.clienteId, data,
      tipo: 'pagamento', valor: p.valor, vendaId: venda.id, obs: 'Devolução da venda nº ' + venda.num, userId: operador.id });
  }
  registrarAuditoria(estado, tipo === 'troca' ? 'Retorno para troca' : 'Devolução por item', 'Venda nº ' + venda.num, operador, data, null, { total, motivo });
  return { registro, repetido: false };
}

function proximo(estado, colecao) {
  estado.seq ||= {};
  const maior = (estado[colecao] || []).reduce((max, r) => Math.max(max, +r.id || 0), estado.seq[colecao] || 0);
  return estado.seq[colecao] = maior + 1;
}

function registrarAuditoria(estado, acao, referencia, operador, data, antes, depois) {
  (estado.auditoria ||= []).push({ id: randomUUID(), data, acao, referencia, userId: operador?.id ?? null,
    operador: operador?.nome || 'Não identificado', antes, depois });
}

function aplicarAuditoria(anterior, novo, operadorId, data) {
  // Estas coleções são alteradas somente pelo servidor, inclusive quando clientes antigos enviam o estado.
  for (const chave of ['auditoria', 'devolucoes', 'portaisOS', 'inventarios', 'fornecedores', 'faltasCompra', 'pedidosCompra', 'comprovantesPix']) {
    novo[chave] = [...(anterior?.[chave] || [])];
  }
  if (!anterior) return;
  const operador = (anterior.users || []).find(u => u.id === operadorId && u.ativo !== false);
  conferirGarantias(anterior, novo, operador, data);
  conferirMedidasAparelho(anterior, novo);
  conferirRegistrosIcloud(anterior, novo, operador, data);
  const produtos = new Map((anterior.produtos || []).map(p => [p.id, p]));
  const movimentosAntigos = new Set((anterior.mov || []).map(m => m.id));
  const ajustados = new Set((novo.mov || []).filter(m => !movimentosAntigos.has(m.id)
    && ['entrada', 'saida', 'perda', 'ajuste'].includes(m.tipo)).map(m => m.prodId));
  for (const p of novo.produtos || []) {
    const a = produtos.get(p.id);
    if (!a) continue;
    const antes = {}, depois = {};
    for (const campo of ['custo', 'preco', 'estoque']) {
      if (a[campo] !== p[campo]) { antes[campo] = a[campo] ?? null; depois[campo] = p[campo] ?? null; }
    }
    const campos = Object.keys(depois);
    if (campos.length && (campos.some(c => c !== 'estoque') || ajustados.has(p.id))) {
      registrarAuditoria(novo, 'Alteração de produto', p.nome, operador, data, antes, depois);
    }
  }
  const vendas = new Map((anterior.vendas || []).map(v => [v.id, v]));
  const trocas = new Set();
  for (const venda of novo.vendas || []) {
    const a = vendas.get(venda.id);
    if (venda.trocaId && venda.status === 'ok') {
      if (trocas.has(venda.trocaId) || !novo.devolucoes.some(d => d.tipo === 'troca' && d.id === venda.trocaId)) {
        throw new ErroOperacao(422, 'Já existe uma venda de substituição para esta troca, ou o vínculo é inválido.');
      }
      trocas.add(venda.trocaId);
    }
    if (a?.status === 'ok' && venda.status === 'cancelada') {
      if (novo.devolucoes.some(d => d.vendaId === venda.id)) {
        throw new ErroOperacao(422, 'Venda com devolução parcial não pode ser cancelada integralmente.');
      }
      registrarAuditoria(novo, 'Cancelamento', 'Venda nº ' + venda.num, operador, data,
        { status: a.status, total: a.total }, { status: venda.status, motivo: texto(venda.motivo) });
    }
    const desconto = (venda.desconto || 0) + (venda.descItens || 0);
    const anteriorDesconto = (a?.desconto || 0) + (a?.descItens || 0);
    if (desconto !== anteriorDesconto) {
      registrarAuditoria(novo, 'Desconto em venda', 'Venda nº ' + venda.num, operador, data,
        { desconto: anteriorDesconto, total: a?.total ?? venda.subtotal }, { desconto, total: venda.total });
    }
  }
}

function conferirMedidasAparelho(anterior, novo) {
  const anteriores = new Map((anterior.os || []).map(o => [o.id, o.aparelho]));
  const medidas = [['bateriaSaude', 0, 100], ['bateriaCiclos', 0, 100000], ['capacidadeGB', 1, 65536]];
  for (const os of novo.os || []) {
    const aparelho = os.aparelho;
    if (!aparelho) continue;
    const antigo = anteriores.get(os.id);
    for (const k of [...medidas.map(([campo]) => campo), 'versaoSistema']) {
      if (!Object.hasOwn(aparelho, k) && antigo && Object.hasOwn(antigo, k)) aparelho[k] = antigo[k];
    }
    for (const [k, min, max] of medidas) {
      const valor = aparelho[k];
      if (valor != null && (!Number.isInteger(valor) || valor < min || valor > max)) {
        throw new ErroOperacao(422, 'Confira a saúde da bateria, os ciclos e a capacidade do aparelho.');
      }
    }
    if (aparelho.versaoSistema != null && (typeof aparelho.versaoSistema !== 'string' || aparelho.versaoSistema.length > 40)) {
      throw new ErroOperacao(422, 'Confira a versão do sistema do aparelho.');
    }
  }
}

function conferirRegistrosIcloud(anterior, novo, operador, data) {
  const anteriores = new Map((anterior.os || []).map(o => [o.id, o.icloud]));
  for (const os of novo.os || []) {
    const antigo = anteriores.get(os.id);
    if (!Object.hasOwn(os, 'icloud')) {
      if (antigo) os.icloud = antigo;
      continue;
    }
    const registro = os.icloud;
    if (registro !== null && (!registro || !['ativado', 'desativado', 'inconclusivo'].includes(registro.status) ||
        !['aparelho', '3utools', 'cliente'].includes(registro.fonte))) {
      throw new ErroOperacao(422, 'Confira o status do iCloud e a fonte da verificação.');
    }
    if (antigo?.status === registro?.status && antigo?.fonte === registro?.fonte) {
      os.icloud = antigo ?? null;
      continue;
    }
    os.icloud = registro ? { status: registro.status, fonte: registro.fonte, em: data, userId: operador?.id ?? null } : null;
    const resumo = r => r ? { status: r.status, fonte: r.fonte } : null;
    registrarAuditoria(novo, 'Verificação do iCloud', 'OS nº ' + os.num, operador, data, resumo(antigo), resumo(os.icloud));
  }
}

function conferirGarantias(anterior, novo, operador, data) {
  const antigos = new Map((anterior.os || []).map(o => [o.id, o]));
  const abertos = new Set();
  const dia = d => Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Sao_Paulo',
  }).format(d);
  for (const os of novo.os || []) {
    const origem = os.garantiaOrigem;
    const anteriorOS = antigos.get(os.id);
    if (anteriorOS && ['osId', 'vendaId', 'indice', 'numero'].some(k => origem?.[k] !== anteriorOS.garantiaOrigem?.[k])) {
      throw new ErroOperacao(422, 'A origem de uma garantia já registrada não pode ser alterada.');
    }
    if (!origem) continue;
    const chave = origem.osId ? 'os:' + origem.osId : 'venda:' + origem.vendaId + ':' + origem.indice;
    if (!['Entregue', 'Cancelada'].includes(os.status)) {
      if (abertos.has(chave)) throw new ErroOperacao(422, 'Já existe um atendimento em andamento para esta garantia.');
      abertos.add(chave);
    }
    if (anteriorOS) continue;
    const original = origem.osId ? antigos.get(origem.osId) : (anterior.vendas || []).find(v => v.id === origem.vendaId);
    const item = origem.osId ? null : original?.itens?.[origem.indice];
    const devolvido = origem.osId ? 0 : (anterior.devolucoes || []).filter(d => d.vendaId === origem.vendaId)
      .flatMap(d => d.itens).filter(i => i.indice === origem.indice).reduce((s, i) => s + i.qtd, 0);
    const valido = origem.osId
      ? !origem.vendaId && original?.status === 'Entregue'
      : Number.isSafeInteger(origem.indice) && original?.status === 'ok' && !original.osId && item?.qtd > devolvido;
    const dias = item?.garantiaDias ?? original?.garantiaDias;
    const inicio = new Date(original?.entregueEm || original?.data);
    if (!valido || !Number.isSafeInteger(dias) || dias < 1 || !Number.isFinite(inicio.valueOf()) ||
        (original.clienteId && original.clienteId !== os.clienteId)) {
      throw new ErroOperacao(422, 'Vínculo de garantia inválido. Confira o cliente e o registro original.');
    }
    const vencimento = new Date(dia(inicio) + 'T12:00:00Z');
    vencimento.setUTCDate(vencimento.getUTCDate() + dias);
    if (!Number.isFinite(vencimento.valueOf()) || dia(vencimento) < dia(new Date(data))) {
      throw new ErroOperacao(422, 'A garantia da origem está vencida.');
    }
    origem.numero = original.num;
    registrarAuditoria(novo, 'Atendimento em garantia', 'OS nº ' + os.num, operador, data, null,
      { numeroOrigem: origem.numero, osId: origem.osId, vendaId: origem.vendaId, indice: origem.indice });
  }
}

function orcamento(o) {
  const servicos = (o.servicos || []).map(s => ({ nome: texto(s.desc, 120) || 'Serviço', qtd: 1, valor: dinheiro(s.valor) }));
  const pecas = (o.pecas || []).map(p => ({ nome: texto(p.desc, 120) || 'Peça', qtd: dinheiro(p.qtd) || 1, valor: dinheiro(p.valor) }));
  const itens = [...servicos, ...pecas];
  const desconto = dinheiro(o.desconto);
  return { itens, desconto, total: Math.max(0, soma(itens.map(i => i.qtd * i.valor)) - desconto) };
}

function criarPortal(estado, osId, operador, data) {
  const o = (estado.os || []).find(o => o.id === osId);
  if (!o) throw new ErroOperacao(404, 'OS não encontrada.');
  const token = randomBytes(24).toString('hex');
  const id = digest(token);
  estado.portaisOS = (estado.portaisOS || []).filter(p => p.osId !== o.id);
  estado.portaisOS.push({ id, osId: o.id, userId: operador.id, criado: data, expira: new Date(Date.parse(data) + 30 * 86400000).toISOString() });
  return token;
}

function portalPublico(estado, token, data) {
  const portal = TOKEN.test(token) && (estado?.portaisOS || []).find(p => p.id === digest(token) && p.expira > data);
  const o = portal && (estado.os || []).find(o => o.id === portal.osId);
  if (!o) throw new ErroOperacao(404, 'Link indisponível ou expirado.');
  const cotacao = orcamento(o);
  const garantia = dinheiro(o.garantiaDias);
  const previsao = /^\d{4}-\d{2}-\d{2}$/.test(o.previsao || '') ? o.previsao : '';
  const versao = digest(JSON.stringify({ cotacao, garantia, previsao }));
  const anterior = portal.decisao;
  const decisao = anterior && [anterior.versao, anterior.resultadoVersao].includes(versao)
    ? anterior : anterior?.versao === digest(JSON.stringify(cotacao)) ? anterior : null;
  const fotos = o.compartilharFotosPortal === true ? ['entrada', 'saida'].flatMap(fase =>
    (o.fotos?.[fase] || []).slice(0, 8)
      .filter(f => /^[a-f0-9]{24}\.(?:webp|jpg|png)$/.test(f.nome))
      .map((f, i) => ({ nome: f.nome, titulo: (fase === 'entrada' ? 'Entrada' : 'Saída') + ' ' + (i + 1) }))) : [];
  return { portal, o, publico: {
    loja: texto(estado.config?.loja?.nome) || 'Assistência técnica', numero: o.num,
    aparelho: [texto(o.aparelho?.marca), texto(o.aparelho?.modelo)].filter(Boolean).join(' '),
    status: STATUS_PUBLICOS.has(o.status) ? o.status : 'Em análise',
    previsao, garantia, fotos, cotacao: decisao?.cotacao || cotacao, versao,
    decisao: decisao?.tipo || null, selecao: decisao?.selecao, totalAprovado: decisao?.total,
    podeResponder: o.status === 'Aguardando aprovação' && cotacao.itens.length > 0,
  } };
}

function responderPortal(estado, token, tipo, versao, data, escolha) {
  const { portal, o, publico } = portalPublico(estado, token, data);
  if (!['aprovar', 'recusar'].includes(tipo)) throw new ErroOperacao(400, 'Resposta inválida.');
  const cotacao = publico.cotacao;
  const selecao = tipo === 'recusar' ? [] : escolha === undefined
    ? cotacao.itens.map((_, indice) => indice)
    : [...new Set(escolha)].sort((a, b) => a - b);
  if (tipo === 'aprovar' && (!selecao.length || selecao.some(i => !Number.isSafeInteger(i) || i < 0 || i >= cotacao.itens.length))) {
    throw new ErroOperacao(422, 'Selecione pelo menos um item válido do orçamento.');
  }
  const parcial = tipo === 'aprovar' && selecao.length < cotacao.itens.length;
  const tipoSalvo = parcial ? 'parcial' : tipo;
  const repetida = publico.decisao && portal.decisao?.versao === versao;
  if (repetida) {
    if (portal.decisao.tipo === tipoSalvo && JSON.stringify(portal.decisao.selecao || selecao) === JSON.stringify(selecao)) return false;
    throw new ErroOperacao(409, 'Já existe uma resposta para este orçamento.');
  }
  if (publico.versao !== versao) throw new ErroOperacao(409, 'O orçamento mudou. Confira a versão atual antes de responder.');
  if (publico.decisao) throw new ErroOperacao(409, 'Já existe uma resposta para este orçamento.');
  if (!publico.podeResponder) throw new ErroOperacao(409, 'Esta OS não aguarda aprovação.');
  if (parcial) {
    const subtotal = soma(cotacao.itens.map(i => i.qtd * i.valor));
    const selecionado = soma(selecao.map(i => cotacao.itens[i].qtd * cotacao.itens[i].valor));
    if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(selecionado)) throw new ErroOperacao(422, 'Confira os valores do orçamento.');
    const servicos = o.servicos || [];
    o.servicos = servicos.filter((_, i) => selecao.includes(i));
    o.pecas = (o.pecas || []).filter((_, i) => selecao.includes(servicos.length + i));
    o.desconto = subtotal ? Number(BigInt(Math.min(subtotal, cotacao.desconto)) * BigInt(selecionado) / BigInt(subtotal)) : 0;
    // Uma reserva da proposta original pode conter peças que o cliente não aprovou.
    for (const r of estado.reservasEstoque || []) {
      if (r.tipo === 'os' && r.origemId === o.id && r.status === 'reservada') Object.assign(r, { status: 'liberada', finalizadaEm: data });
    }
  }
  const resultado = orcamento(o);
  const total = tipo === 'aprovar' ? resultado.total : 0;
  const resultadoVersao = digest(JSON.stringify({ cotacao: resultado, garantia: publico.garantia, previsao: publico.previsao }));
  portal.decisao = { tipo: tipoSalvo, versao, resultadoVersao, data, total, selecao, cotacao };
  o.respostaOrcamentoPortal = { tipo: tipoSalvo, data, total, selecao, cotacao };
  o.status = tipo === 'aprovar' ? 'Aprovada' : 'Em análise';
  const acao = parcial ? 'Orçamento aprovado parcialmente no portal'
    : tipo === 'aprovar' ? 'Orçamento aprovado no portal' : 'Orçamento recusado no portal';
  (o.historico ||= []).push({ data, status: o.status, obs: acao });
  registrarAuditoria(estado, acao, 'OS nº ' + o.num, { nome: 'Cliente no portal' }, data,
    { status: 'Aguardando aprovação' }, { status: o.status, total });
  return true;
}

function preservarRespostasPortal(anterior, novo) {
  const originais = new Map((anterior?.os || []).map(o => [o.id, o]));
  for (const ordem of novo.os || []) {
    const original = originais.get(ordem.id);
    if (!original?.respostaOrcamentoPortal) {
      delete ordem.respostaOrcamentoPortal;
      continue;
    }
    ordem.respostaOrcamentoPortal = original.respostaOrcamentoPortal;
    if (original.respostaOrcamentoPortal.tipo !== 'recusar' && !['Aguardando aprovação', 'Cancelada'].includes(ordem.status) &&
        JSON.stringify(orcamento(ordem)) !== JSON.stringify(orcamento(original))) {
      throw new ErroOperacao(409, 'O cliente já aprovou este orçamento. Para alterá-lo, salve a OS como Aguardando aprovação.');
    }
  }
}

module.exports = { ErroOperacao, TOKEN, operadorAdmin, proximo, registrarAuditoria, modeloVenda, calcularDevolucao, registrarDevolucao,
  aplicarAuditoria, criarPortal, portalPublico, responderPortal, preservarRespostasPortal };
