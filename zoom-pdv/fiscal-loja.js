'use strict';
const crypto = require('node:crypto');
const { ErroOperacao } = require('./operacoes-loja');

const AMBIENTE = 'https://homologacao.focusnfe.com.br/v2/nfce';
const ORIGEM = new URL(AMBIENTE).origin;
const LIMITE_ARQUIVO = 6 * 1024 * 1024;
const FORMAS = { dinheiro: '01', credito: '03', debito: '04', pix: '17' };
const dinheiro = centavos => (centavos / 100).toFixed(2);
const campo = (valor, formato) => typeof valor === 'string' && formato.test(valor);

function preparar(venda, perfil, data) {
  if (venda.status !== 'ok' || venda.osId || !venda.itens?.length) {
    throw new ErroOperacao(422, 'A NFC-e de teste exige uma venda concluída de mercadorias.');
  }
  if (!campo(perfil.cnpj, /^[0-9]{14}$/) || !perfil.produtos) {
    throw new ErroOperacao(503, 'O perfil fiscal de homologação ainda não foi configurado no servidor.');
  }
  let bruto = 0, totalItens = 0;
  for (const item of venda.itens) {
    const valor = item.preco * item.qtd;
    if (!Number.isSafeInteger(valor) || valor <= 0 || !Number.isSafeInteger(item.qtd) || item.qtd <= 0 ||
        !Number.isSafeInteger(item.desc || 0) || (item.desc || 0) < 0 || (item.desc || 0) > valor) {
      throw new ErroOperacao(422, 'Confira as quantidades, os descontos e os valores dos itens.');
    }
    bruto += valor;
    totalItens += valor - (item.desc || 0);
  }
  const desconto = venda.desconto || 0;
  if (!Number.isSafeInteger(bruto) || !Number.isSafeInteger(desconto) || desconto < 0 ||
      venda.total <= 0 || totalItens - desconto !== venda.total) {
    throw new ErroOperacao(422, 'O total da venda difere da soma dos itens e descontos.');
  }
  let peso = 0, rateado = 0;
  const items = venda.itens.map((item, i) => {
    const fiscal = perfil.produtos[String(item.prodId)] || {};
    if (!item.prodId || !campo(fiscal.codigo_ncm, /^\d{8}$/) || !campo(fiscal.cfop, /^5\d{3}$/) ||
        !campo(fiscal.icms_origem, /^[0-8]$/) || !campo(fiscal.icms_situacao_tributaria, /^\d{2,3}$/) ||
        !campo(fiscal.pis_situacao_tributaria, /^\d{2}$/) || !campo(fiscal.cofins_situacao_tributaria, /^\d{2}$/) ||
        !campo(fiscal.unidade_comercial, /^[A-Z0-9]{1,6}$/)) {
      throw new ErroOperacao(422, 'Confira o perfil fiscal do item ' + item.nome + '.');
    }
    const valor = item.preco * item.qtd;
    peso += valor - (item.desc || 0);
    const acumulado = Math.round(desconto * (peso / totalItens));
    const descontoLinha = (item.desc || 0) + acumulado - rateado;
    rateado = acumulado;
    return {
      ...fiscal, numero_item: i + 1, codigo_produto: String(item.prodId), descricao: item.nome,
      unidade_tributavel: fiscal.unidade_comercial, quantidade_comercial: item.qtd, quantidade_tributavel: item.qtd,
      valor_unitario_comercial: dinheiro(item.preco), valor_unitario_tributavel: dinheiro(item.preco),
      valor_bruto: dinheiro(valor), valor_desconto: dinheiro(descontoLinha), inclui_no_total: '1',
    };
  });
  const pagamentos = venda.pagamentos || [];
  const troco = venda.troco || 0;
  if (!Number.isSafeInteger(troco) || troco < 0 || pagamentos.reduce((s, p) => s + p.valor, 0) - troco !== venda.total ||
      troco > pagamentos.filter(p => p.forma === 'dinheiro').reduce((s, p) => s + p.valor, 0)) {
    throw new ErroOperacao(422, 'Confira os pagamentos e o troco da venda.');
  }
  const formas_pagamento = pagamentos.map(p => {
    if (!Object.hasOwn(FORMAS, p.forma) || !Number.isSafeInteger(p.valor) || p.valor <= 0) {
      throw new ErroOperacao(422, 'Há uma forma de pagamento sem configuração fiscal.');
    }
    const dados = perfil.pagamentos?.[p.forma];
    if ((p.forma === 'credito' || p.forma === 'debito') && !dados) {
      throw new ErroOperacao(422, 'Configure os dados fiscais do cartão na homologação.');
    }
    return { ...dados, forma_pagamento: FORMAS[p.forma], valor_pagamento: dinheiro(p.valor) };
  });
  return {
    cnpj_emitente: perfil.cnpj, data_emissao: data, modalidade_frete: '9', local_destino: '1',
    presenca_comprador: '1', items, formas_pagamento,
    ...(troco > 0 ? { valor_troco: dinheiro(troco) } : {}),
  };
}

function criar({ bancoId, token, lerPerfil, lerEstado, salvarEstado, requisitar = fetch }) {
  const emAndamento = new Set();
  const authorization = 'Basic ' + Buffer.from((token || '') + ':').toString('base64');
  async function chamar(url, opcoes) {
    let resp, documento;
    try {
      resp = await requisitar(url, {
        ...opcoes, redirect: 'error', signal: AbortSignal.timeout(11000),
        headers: { authorization, 'content-type': 'application/json' },
      });
      documento = await resp.json();
    } catch {
      throw new ErroOperacao(502, 'Resposta fiscal indisponível. Consulte a referência antes de tentar novamente.');
    }
    return { resp, documento };
  }
  async function baixar(documento, tipo, ref) {
    if (!['autorizado', 'cancelado'].includes(documento.status)) {
      throw new ErroOperacao(409, 'O emissor ainda não disponibilizou o documento.');
    }
    const caminho = tipo === 'xml' ? documento.caminho_xml_nota_fiscal : documento.caminho_danfe;
    if (typeof caminho !== 'string' || !caminho) throw new ErroOperacao(404, 'O arquivo ainda não está disponível no emissor.');
    let url;
    try { url = new URL(caminho, ORIGEM); }
    catch { throw new ErroOperacao(502, 'Caminho fiscal inválido.'); }
    const extensao = (tipo === 'xml' ? /\.(xml)$/i : /\.(html?|pdf)$/i).exec(url.pathname)?.[1]?.toLowerCase();
    if (url.origin !== ORIGEM || url.username || url.password || !url.pathname.startsWith('/arquivos/') || !extensao) {
      throw new ErroOperacao(502, 'O emissor informou um caminho de arquivo inesperado.');
    }
    try {
      const resposta = await requisitar(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(11000),
        headers: { authorization } });
      const aceitos = { xml: ['application/xml', 'text/xml'], htm: ['text/html'], html: ['text/html'], pdf: ['application/pdf'] };
      const mime = resposta.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (!resposta.ok || Number(resposta.headers.get('content-length')) > LIMITE_ARQUIVO || !resposta.body ||
          (mime !== 'application/octet-stream' && !aceitos[extensao].includes(mime))) {
        throw new ErroOperacao(502, 'O emissor não disponibilizou um arquivo no formato esperado.');
      }
      const partes = [];
      let tamanho = 0;
      for await (const parte of resposta.body) {
        tamanho += parte.byteLength;
        if (tamanho > LIMITE_ARQUIVO) throw new ErroOperacao(502, 'O arquivo fiscal excede o tamanho máximo.');
        partes.push(parte);
      }
      if (!tamanho) throw new ErroOperacao(502, 'O emissor devolveu um arquivo vazio.');
      return { arquivo: Buffer.concat(partes, tamanho), nome: ref + '-' + tipo + '.' + extensao };
    } catch (e) {
      if (e instanceof ErroOperacao) throw e;
      throw new ErroOperacao(502, 'Não foi possível baixar o documento do emissor.');
    }
  }
  return async (acao, vendaId) => {
    const atual = lerEstado();
    const venda = atual?.vendas?.find(v => v.id === vendaId);
    if (!venda) throw new ErroOperacao(404, 'Venda não encontrada no servidor.');
    const perfil = lerPerfil();
    const pronto = Boolean(token && perfil);
    if (acao === 'situacao') return {
      configurado: pronto, ambiente: 'homologação', registro: (atual.documentosFiscais || []).find(d => d.vendaId === vendaId) || null,
    };
    if (!pronto) throw new ErroOperacao(503, 'A homologação fiscal está desativada neste servidor.');
    if (emAndamento.has(vendaId)) throw new ErroOperacao(409, 'Já existe uma consulta fiscal em andamento para esta venda.');
    const ref = 'zoom-' + crypto.createHash('sha256').update(JSON.stringify([bancoId, vendaId, venda.checkoutId || venda.data])).digest('hex').slice(0, 32);
    const consulta = AMBIENTE + '/' + ref;
    emAndamento.add(vendaId);
    try {
      let { resp, documento } = await chamar(consulta, { method: 'GET' });
      if (resp.status === 404 && acao === 'emitir') {
        if (JSON.stringify(venda) !== JSON.stringify(lerEstado()?.vendas?.find(v => v.id === vendaId))) {
          throw new ErroOperacao(409, 'A venda mudou durante a conferência. Abra a venda novamente.');
        }
        const dados = preparar(venda, perfil, new Date().toISOString());
        ({ resp, documento } = await chamar(AMBIENTE + '?ref=' + ref, { method: 'POST', body: JSON.stringify(dados) }));
      }
      if (resp.status === 404) return { registro: null };
      const status = ['autorizado', 'processando_autorizacao', 'erro_autorizacao', 'denegado', 'cancelado'].includes(documento?.status)
        ? documento.status : null;
      if (!status || (documento.ref && documento.ref !== ref) ||
        (documento.cnpj_emitente && documento.cnpj_emitente !== perfil.cnpj)) {
        throw new ErroOperacao(502, 'O emissor não retornou uma situação fiscal reconhecida para esta referência.');
      }
      if (['xml', 'danfce'].includes(acao)) return await baixar(documento, acao, ref);
      const registro = {
        id: ref, vendaId, ref, status, ambiente: 'homologação',
        chave: /^(?:nfe|nfce)?(\d{44})$/i.exec(documento.chave_nfe || '')?.[1] || null,
        mensagem: String(documento.mensagem_sefaz || '').slice(0, 300),
        data: new Date().toISOString(),
      };
      const novo = structuredClone(lerEstado());
      novo.documentosFiscais = (novo.documentosFiscais || []).filter(d => d.vendaId !== vendaId);
      novo.documentosFiscais.push(registro);
      salvarEstado(novo);
      return { registro };
    } finally {
      emAndamento.delete(vendaId);
    }
  };
}
module.exports = { preparar, criar };
