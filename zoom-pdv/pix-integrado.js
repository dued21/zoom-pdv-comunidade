'use strict';
const { createHash } = require('node:crypto');
const { ErroOperacao } = require('./operacoes-loja');

const MP = 'https://api.mercadopago.com/v1/payments';
const ID = /^[a-f0-9]{32}$/;
const ESTADOS = new Set(['pending', 'in_process', 'approved', 'rejected', 'cancelled', 'refunded', 'charged_back', 'authorized', 'in_mediation']);
const hash = valor => createHash('sha256').update(JSON.stringify(valor)).digest('hex');
const falha = (status, mensagem) => { throw new ErroOperacao(status, mensagem); };
const centavos = valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 100_000_000;
const normal = itens => itens.map(i => [i.prodId ?? null, i.prodId ? '' : String(i.nome || ''), i.qtd, i.preco, i.desc || 0])
  .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

function impressaoCarrinho(total, itens) {
  if (!centavos(total) || !Array.isArray(itens) || !itens.length || itens.length > 500 ||
      itens.some(i => !i || !Number.isSafeInteger(i.qtd) || i.qtd < 1 || !centavos(i.preco) || !centavos(i.desc || 0))) {
    falha(400, 'Carrinho inválido.');
  }
  return hash([total, normal(itens)]);
}
function validarPagador(email, documento, tipo) {
  const limpo = typeof documento === 'string' ? documento.replace(/[^0-9]/g, '') : '';
  if (typeof email !== 'string' || email.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !((tipo === 'CPF' && limpo.length === 11) || (tipo === 'CNPJ' && limpo.length === 14))) {
    falha(400, 'Informe o e-mail e o CPF ou CNPJ do pagador.');
  }
  return { email: email.trim(), identification: { type: tipo, number: limpo } };
}

function adaptadorMercadoPago(token, buscar = globalThis.fetch) {
  async function consultar(caminho, opcoes) {
    let res;
    try {
      res = await buscar(MP + caminho, { ...opcoes, redirect: 'error', signal: AbortSignal.timeout(9000),
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token, ...opcoes.headers } });
    } catch { falha(503, 'Mercado Pago indisponível. Confira a conexão e tente novamente.'); }
    if (!res.ok) falha(res.status === 400 ? 422 : 503,
      res.status === 400 ? 'Mercado Pago recusou os dados da cobrança.' : 'Não foi possível consultar o Mercado Pago. Confira as credenciais e tente novamente.');
    try { return await res.json(); } catch { falha(502, 'Resposta inválida do Mercado Pago.'); }
  }
  return {
    criar(cobranca, pagador) {
      return consultar('', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': cobranca.id },
        body: JSON.stringify({ transaction_amount: cobranca.valor / 100, payment_method_id: 'pix',
          external_reference: cobranca.id, description: 'Pagamento Zoom PDV', date_of_expiration: cobranca.expira, payer: pagador }) });
    },
    status(id) {
      if (!/^\d{1,24}$/.test(id)) falha(400, 'Referência do pagamento inválida.');
      return consultar('/' + id, { method: 'GET' });
    },
  };
}

function validarProvedor(cobranca, bruto) {
  if (!bruto || !/^\d{1,24}$/.test(String(bruto.id || '')) ||
      (cobranca.provedorId && cobranca.provedorId !== String(bruto.id)) ||
      bruto.external_reference !== cobranca.id || bruto.payment_method_id !== 'pix' ||
      bruto.currency_id !== 'BRL' || typeof bruto.transaction_amount !== 'number' ||
      Math.abs(bruto.transaction_amount * 100 - cobranca.valor) > 0.00001 || !ESTADOS.has(bruto.status)) {
    falha(502, 'A confirmação do Mercado Pago não corresponde à cobrança.');
  }
  const dados = bruto.point_of_interaction?.transaction_data;
  const codigo = typeof dados?.qr_code === 'string' && dados.qr_code.length <= 2048 ? dados.qr_code : '';
  const imagem = typeof dados?.qr_code_base64 === 'string' && dados.qr_code_base64.length <= 100000 &&
    /^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(dados.qr_code_base64) ? dados.qr_code_base64 : '';
  return { status: bruto.status, provedorId: String(bruto.id), codigo, imagem };
}

function criarServicoPix({ estado, salvar, integracao }) {
  const emCurso = new Map();
  const agora = () => new Date().toISOString();
  function localizar(id) { return (estado()?.cobrancasPix || []).find(p => p.id === id); }
  function guardar(cobranca) {
    const st = structuredClone(estado());
    const lista = st.cobrancasPix ||= [];
    const i = lista.findIndex(p => p.id === cobranca.id);
    if (i === -1) lista.push(cobranca); else lista[i] = { ...lista[i], ...cobranca, vendaId: lista[i].vendaId ?? cobranca.vendaId };
    salvar(st);
  }
  function publico(c, carregarCodigo = true) {
    const campos = { id: c.id, valor: c.valor, status: c.status, provedorId: c.provedorId, data: c.data,
      vendaId: c.vendaId, expira: c.expira };
    if (carregarCodigo) Object.assign(campos, { codigo: c.codigo, imagem: c.imagem });
    return campos;
  }
  async function exclusivo(id, tarefa) {
    if (emCurso.has(id)) falha(409, 'A cobrança está sendo consultada. Tente novamente em alguns segundos.');
    emCurso.set(id, true);
    try { return await tarefa(); } finally { emCurso.delete(id); }
  }
  function listar(operador) {
    return (estado()?.cobrancasPix || []).filter(c => !c.vendaId && (c.userId === operador.id || operador.papel === 'admin'))
      .slice(-60).reverse().map(c => publico(c, false));
  }
  async function criar(corpo, operador) {
    const mp = integracao();
    if (!mp) falha(503, 'Mercado Pago ainda não foi configurado no servidor.');
    if (!ID.test(corpo.id || '') || !centavos(corpo.valor) || !corpo.valor || corpo.valor > corpo.total ||
        !ID.test(corpo.checkoutId || '')) falha(400, 'Valor ou identificação da cobrança inválidos.');
    const pagador = validarPagador(corpo.email, corpo.documento, corpo.tipoDocumento);
    const carrinho = impressaoCarrinho(corpo.total, corpo.itens);
    const assinatura = hash([corpo.valor, corpo.checkoutId, carrinho, pagador]);
    return exclusivo(corpo.id, async () => {
      let cobranca = localizar(corpo.id);
      if (cobranca) {
        if (cobranca.assinatura !== assinatura || cobranca.userId !== operador.id) falha(409, 'Identificador já utilizado.');
        if (cobranca.provedorId) return publico(cobranca);
        if (cobranca.expira <= agora()) falha(409, 'Esta tentativa expirou. Consulte a conta do Mercado Pago antes de gerar outra.');
      } else {
        const previas = (estado().cobrancasPix || []).filter(c => c.checkoutId === corpo.checkoutId && !c.vendaId &&
          !['cancelled', 'rejected', 'refunded'].includes(c.status));
        if (previas.length) falha(409, 'Já existe uma cobrança neste carrinho. Consulte as cobranças pendentes.');
        cobranca = { id: corpo.id, checkoutId: corpo.checkoutId, carrinho, assinatura, valor: corpo.valor,
          userId: operador.id, status: 'criando', data: agora(), expira: new Date(Date.now() + 30 * 60000).toISOString() };
        guardar(cobranca);
      }
      const resposta = validarProvedor(cobranca, await mp.criar(cobranca, pagador));
      const pronta = { ...cobranca, ...resposta, consultadaEm: agora() };
      guardar(pronta);
      return publico(pronta);
    });
  }
  async function status(id, operador, corpo) {
    const c = localizar(id);
    if (!c || (c.userId !== operador.id && operador.papel !== 'admin')) falha(404, 'Cobrança não encontrada.');
    const checarCarrinho = Array.isArray(corpo?.itens);
    if (checarCarrinho && c.carrinho !== impressaoCarrinho(corpo.total, corpo.itens)) falha(409, 'A cobrança pertence a outro carrinho.');
    if (!c.provedorId || Date.now() - Date.parse(c.consultadaEm || 0) < 4000) {
      return { ...publico(c), checkoutId: checarCarrinho ? c.checkoutId : undefined };
    }
    const mp = integracao();
    if (!mp) falha(503, 'Mercado Pago ainda não foi configurado no servidor.');
    return exclusivo(id, async () => {
      const resposta = validarProvedor(c, await mp.status(c.provedorId));
      const pronta = { ...c, ...resposta, codigo: resposta.codigo || c.codigo, imagem: resposta.imagem || c.imagem, consultadaEm: agora() };
      guardar(pronta);
      return { ...publico(pronta), checkoutId: checarCarrinho ? c.checkoutId : undefined };
    });
  }
  return { criar, status, listar };
}

function vincularPix(anterior, novo) {
  const originais = new Map((anterior?.vendas || []).map(v => [v.id, v]));
  novo.cobrancasPix = (anterior?.cobrancasPix || []).map(c => ({ ...c }));
  const cobrancas = new Map(novo.cobrancasPix.map(c => [c.id, c]));
  for (const v of novo.vendas || []) {
    const original = originais.get(v.id);
    for (const p of v.pagamentos || []) {
      if (!p.pixIntegrado) continue;
      const c = cobrancas.get(p.pixIntegrado);
      if (c?.vendaId === v.id && original?.pagamentos?.some(i => i.pixIntegrado === c.id && i.valor === p.valor && i.forma === p.forma)) continue;
      if (!c || c.status !== 'approved' || c.vendaId || p.forma !== 'pix' || p.valor !== c.valor ||
          v.checkoutId !== c.checkoutId || c.carrinho !== impressaoCarrinho(v.total, v.itens)) {
        falha(422, 'A cobrança Pix não está aprovada, já foi utilizada ou pertence a outro carrinho.');
      }
      c.vendaId = v.id;
      p.provedor = 'Mercado Pago';
      p.provedorId = c.provedorId;
    }
  }
}

module.exports = { adaptadorMercadoPago, validarProvedor, criarServicoPix, vincularPix, impressaoCarrinho };
