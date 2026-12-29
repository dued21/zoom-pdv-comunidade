'use strict';
const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { ErroOperacao, operadorAdmin, proximo, registrarAuditoria } = require('./operacoes-loja');
const { movimentar, custoSaida, semCustos, campoPrivado } = require('./custo-estoque');

const PAPEIS = ['admin', 'vendedor', 'tecnico', 'estoque'];
const TIPOS = ['preco', 'estoque', 'desconto', 'devolucao', 'cancelamento', 'pisoVenda'];
const REGRAS_PADRAO = { preco: false, estoque: false, desconto: 0, devolucao: 0, cancelar: false };
const EM_MS = 12 * 60 * 60 * 1000;
const sha = t => createHash('sha256').update(String(t)).digest();
const validarPin = pin => typeof pin === 'string' && /^\d{4,8}$/.test(pin);
const token = () => randomBytes(32).toString('hex');
const negado = (status, mensagem) => { throw new ErroOperacao(status, mensagem); };
const valido = v => Number.isSafeInteger(v) && v >= 0;

function encontrarOperador(estado, id, pin) {
  const operador = estado?.users?.find(u => u.id === id && u.ativo !== false);
  if (!operador || !validarPin(pin) || !timingSafeEqual(sha(pin), sha(operador.pin))) negado(403, 'Operador ou PIN inválido.');
  return operador;
}
const ativa = estado => estado?.config?.controleOperadores?.ativo === true;
const regras = (estado, papel) => ({ ...REGRAS_PADRAO, ...estado?.config?.controleOperadores?.regras?.[papel] });

function precoMinimoVenda(estado, venda, saldo) {
  const config = estado?.config;
  if (!ativa(estado) || config?.precoMinimoBalcao !== true) return null;
  const itens = venda.itens;
  if (!valido(venda.total) || !Array.isArray(itens) || !itens.length || itens.length > 250) negado(422, 'Confira os dados da venda.');
  const produtos = saldo || new Map((estado.produtos || []).map(p => [p.id, p]));
  const provisao = new Map();
  const seriais = new Map();
  for (const u of estado.unidadesSeriais || []) {
    for (const chave of [u.id, u.relatorio3u?.imei, u.relatorio3u?.imei2, u.relatorio3u?.serial, u.fichaSeminovo?.imei, u.fichaSeminovo?.serial]) {
      if (chave) seriais.set(chave, u);
    }
  }
  let aquisicao = 0, incompleto = false;
  for (const i of itens) {
    if (!Number.isSafeInteger(i.qtd) || i.qtd < 1) negado(422, 'Quantidade de venda inválida.');
    const produto = produtos.get(i.prodId);
    if (!produto) { incompleto = true; continue; }
    const p = provisao.get(i.prodId) || { ...produto };
    const unidade = typeof i.imei === 'string' && seriais.get(i.imei.trim().toUpperCase());
    const custoUnidade = unidade?.prodId === i.prodId ? unidade.fichaSeminovo?.custoAquisicao : null;
    const custo = i.qtd === 1 && valido(custoUnidade) ? custoUnidade : custoSaida(p, i.qtd);
    if (custo == null) incompleto = true;
    else aquisicao += custo;
    movimentar(p, -i.qtd);
    provisao.set(i.prodId, p);
  }
  let taxas = 0, cartao = 0;
  const pagamentos = venda.pagamentos || [];
  if (!Array.isArray(pagamentos) || pagamentos.length > 100) negado(422, 'Confira os pagamentos.');
  for (const p of pagamentos) {
    if (!['credito', 'debito'].includes(p.forma)) continue;
    if (!valido(p.valor) || p.valor > venda.total) negado(422, 'Valor de cartão inválido.');
    cartao += p.valor;
    const parcelas = p.parcelas || 1;
    if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 3) negado(422, 'Parcelamento inválido.');
    const percentual = Number(String(p.forma === 'credito' ? config.credito?.['taxa' + parcelas] || 0 : config.taxaDebitoBalcao || 0).replace(',', '.'));
    const taxa = Number.isFinite(percentual) && percentual > 0 && percentual < 50 ? Math.round(percentual * 100) : 0;
    const divisor = BigInt(10000 - taxa);
    const brutoEsperado = Number((BigInt(p.valor) * 10000n + divisor - 1n) / divisor);
    const bruto = p.forma === 'credito' && p.cobrado === brutoEsperado ? brutoEsperado : p.valor;
    const taxaCentavos = Number((BigInt(bruto) * BigInt(taxa) + 9999n) / 10000n);
    taxas += Math.max(0, taxaCentavos - (bruto - p.valor));
  }
  if (cartao > venda.total || !valido(aquisicao + taxas)) negado(422, 'Confira os valores da venda.');
  const totalMinimo = aquisicao + taxas;
  const precisaAutorizar = incompleto || venda.total < totalMinimo;
  const descontoDisponivel = precisaAutorizar ? 0 : Math.max(0, venda.total - totalMinimo);
  return { custoTotal: aquisicao, taxas, totalMinimo, descontoDisponivel, incompleto, precisaAutorizar };
}

const acaoPisoVenda = venda => ({ tipo: 'pisoVenda',
  ref: (venda.checkoutId || String(venda.id)) + '/' + sha(JSON.stringify([
    venda.itens.map(i => [i.prodId ?? null, i.qtd, i.preco, i.desc || 0, String(i.imei || '').trim().toUpperCase(), i.brinde === true]),
    (venda.pagamentos || []).map(p => [p.forma, p.valor, p.parcelas || 1, p.cobrado || 0]),
  ])).toString('hex'), valor: venda.total });

class AprovacaoNecessaria extends ErroOperacao {
  constructor(acao) {
    super(428, 'Esta operação precisa do PIN de um responsável.');
    this.acao = acao;
  }
}

function acaoCanonica(acao) {
  if (!TIPOS.includes(acao?.tipo) || typeof acao.ref !== 'string' || !acao.ref || acao.ref.length > 2048 ||
      !valido(acao.valor)) negado(400, 'Ação de autorização inválida.');
  return { tipo: acao.tipo, ref: acao.ref, valor: acao.valor };
}

function criarControle() {
  const sessoes = new Map(), autorizacoes = new Map(), errosPin = new Map();
  const varrer = (colecao, agora) => {
    for (const [id, registro] of colecao) if (registro.expira <= agora) colecao.delete(id);
  };
  function limitarPin(chave, fn) {
    const agora = Date.now();
    varrer(errosPin, agora);
    const erros = errosPin.get(chave);
    if (erros?.n >= 5) negado(429, 'Muitas tentativas de PIN. Aguarde um minuto.');
    try {
      const resultado = fn();
      errosPin.delete(chave);
      return resultado;
    } catch (e) {
      if (e instanceof ErroOperacao && e.status === 403) errosPin.set(chave, { n: (erros?.n || 0) + 1, expira: agora + 60000 });
      throw e;
    }
  }
  function iniciar(estado, id, pin, aparelho) {
    const usuario = limitarPin('sessao:' + id, () => encontrarOperador(estado, id, pin));
    const idSessao = token(), agora = Date.now();
    varrer(sessoes, agora);
    sessoes.set(idSessao, { userId: usuario.id, aparelho, expira: agora + EM_MS, provaPin: sha(usuario.pin).toString('hex') });
    return { sessao: idSessao, operador: { id: usuario.id, nome: usuario.nome, papel: usuario.papel } };
  }
  function sessao(estado, id, aparelho, obrigatoria = true) {
    const registro = typeof id === 'string' && sessoes.get(id);
    const usuario = registro && estado?.users?.find(u => u.id === registro.userId && u.ativo !== false);
    if (registro && usuario && registro.aparelho === aparelho && registro.expira > Date.now() &&
        registro.provaPin === sha(usuario.pin).toString('hex')) {
      registro.expira = Date.now() + EM_MS;
      return usuario;
    }
    if (obrigatoria) negado(401, 'Entre novamente com o PIN para sincronizar.');
    return null;
  }
  function autorizar(estado, operador, responsavelId, pin, acao) {
    const responsavel = limitarPin('autorizacao:' + operador.id, () => operadorAdmin(estado, responsavelId, pin));
    const detalhe = acaoCanonica(acao), id = token();
    varrer(autorizacoes, Date.now());
    autorizacoes.set(id, { detalhe, userId: operador.id, responsavel, expira: Date.now() + 30 * 60000 });
    return id;
  }
  function verificar(estado, operador, acao, provas = []) {
    if (!ativa(estado) || operador?.papel === 'admin') return null;
    const detalhe = acaoCanonica(acao);
    const { tipo, valor } = detalhe;
    const regra = regras(estado, operador?.papel);
    if ((tipo === 'preco' && regra.preco) || (tipo === 'estoque' && regra.estoque) ||
        (tipo === 'cancelamento' && regra.cancelar) ||
        (tipo === 'desconto' && valor <= regra.desconto) || (tipo === 'devolucao' && valor <= regra.devolucao)) return null;
    const agora = Date.now();
    const candidatos = Array.isArray(provas) ? provas.slice(0, 300) : [provas];
    for (const id of candidatos) {
      const prova = autorizacoes.get(id);
      if (prova && prova.userId === operador?.id && prova.expira > agora &&
          JSON.stringify(prova.detalhe) === JSON.stringify(detalhe)) return { id, responsavel: prova.responsavel, acao: detalhe };
    }
    throw new AprovacaoNecessaria(detalhe);
  }
  function consumir(provas) {
    for (const p of provas) if (p) autorizacoes.delete(p.id);
  }
  function revogarUsuario(userId) {
    for (const [id, registro] of sessoes) {
      if (registro.userId === userId) sessoes.delete(id);
    }
    for (const [id, prova] of autorizacoes) {
      if (prova.userId === userId || prova.responsavel.id === userId) autorizacoes.delete(id);
    }
  }
  function revogarTodas(exceto) {
    const atual = sessoes.get(exceto);
    sessoes.clear();
    autorizacoes.clear();
    if (atual) sessoes.set(exceto, atual);
  }
  return { iniciar, sessao, sair: id => sessoes.delete(id), autorizar, verificar, consumir, revogarUsuario, revogarTodas };
}
const GERENCIA = ['auditoria', 'despesas', 'documentosFiscais', 'fornecedores', 'faltasCompra', 'pedidosCompra', 'inventarios'];
const ATENDIMENTO = ['clientes', 'vendas', 'caixas', 'os', 'fiado', 'orcamentos', 'diagnosticos',
  'devolucoes', 'portaisOS', 'carrinhos', 'comprovantesPix'];
function escopoEstado(estado, operador) {
  if (!ativa(estado)) return 'livre';
  if (!operador) return 'entrada';
  if (operador.papel === 'admin') return 'admin';
  return operador.papel === 'estoque' ? 'estoque' : 'atendimento';
}
function camposPublicos(estado, operador) {
  if (!estado) return estado;
  const saida = { ...estado };
  const escopo = escopoEstado(estado, operador);
  if (escopo !== 'livre') saida.users = (estado.users || []).map(({ pin, ...usuario }) => usuario);
  delete saida.cobrancasPix;
  if (escopo === 'entrada') {
    const { loja, primeiroAcesso, controleOperadores } = estado.config;
    return { users: saida.users, config: { loja: { nome: loja?.nome || 'Minha Loja' }, primeiroAcesso,
      controleOperadores: { ativo: true } } };
  }
  if (escopo === 'atendimento' || escopo === 'estoque') {
    for (const campo of GERENCIA) delete saida[campo];
    if (escopo === 'atendimento' && Array.isArray(saida.comprovantesPix)) {
      const proprias = new Set((estado.vendas || []).filter(v => v.userId === operador.id).map(v => v.id));
      saida.comprovantesPix = saida.comprovantesPix.filter(p => proprias.has(p.vendaId));
    }
    if (escopo === 'estoque') {
      for (const campo of ATENDIMENTO) delete saida[campo];
      const { pix, credito, ...config } = saida.config;
      saida.config = config;
    }
  }
  return custosOperacionais(estado, operador, saida);
}
const custosOperacionais = (estado, operador, dados) => ativa(estado) && operador?.papel !== 'admin' ? semCustos(dados) : dados;

function recuperarCustos(atual, anterior) {
  if (!atual || !anterior || typeof atual !== 'object' || typeof anterior !== 'object') return;
  if (Array.isArray(atual)) {
    if (!Array.isArray(anterior)) return;
    const porId = new Map(anterior.filter(item => item?.id != null).map(item => [item.id, item]));
    atual.forEach((item, i) => {
      const original = item?.id != null ? porId.get(item.id) : anterior[i];
      if (item?.prodId === original?.prodId) recuperarCustos(item, original);
    });
    return;
  }
  for (const [campo, valor] of Object.entries(anterior)) {
    if (campoPrivado(campo)) atual[campo] = structuredClone(valor);
    else if (Object.hasOwn(atual, campo)) recuperarCustos(atual[campo], valor);
  }
}
function salvarPolitica(estado, corpo, operador) {
  if (operador.papel !== 'admin') negado(403, 'Somente um administrador pode configurar as permissões.');
  if (typeof corpo.ativo !== 'boolean') negado(400, 'Configuração inválida.');
  const novas = {};
  for (const papel of PAPEIS.slice(1)) {
    const r = corpo.regras?.[papel];
    if (!r || !valido(r.desconto) || !valido(r.devolucao) || r.desconto > 100_000_000 || r.devolucao > 100_000_000 ||
        [r.preco, r.estoque, r.cancelar].some(v => typeof v !== 'boolean')) negado(400, 'Confira os limites por função.');
    novas[papel] = { preco: r.preco, estoque: r.estoque, cancelar: r.cancelar, desconto: r.desconto, devolucao: r.devolucao };
  }
  if (corpo.ativo && estado.users.some(u => u.ativo !== false && u.papel === 'admin' && u.pin === '1234')) {
    negado(409, 'Troque o PIN inicial de administrador antes de ativar o controle.');
  }
  const antes = estado.config.controleOperadores?.ativo ?? false;
  estado.config.controleOperadores = { ativo: corpo.ativo, regras: novas };
  registrarAuditoria(estado, 'Permissões por função', 'Configurações', operador, new Date().toISOString(),
    { status: antes ? 'Ativo' : 'Desligado' }, { status: corpo.ativo ? 'Ativo' : 'Desligado' });
  return estado.config.controleOperadores;
}
function editarUsuario(estado, dados, operador) {
  if (operador.papel !== 'admin') negado(403, 'Somente um administrador pode editar operadores.');
  const existente = dados.id == null ? null : estado.users.find(u => u.id === dados.id);
  if (dados.id != null && !existente) negado(404, 'Operador não encontrado.');
  if (dados.acao === 'desativar') {
    if (!existente || existente.id === operador.id) negado(400, 'Não é possível desativar o operador atual.');
    existente.ativo = false;
    return existente.id;
  }
  const nome = typeof dados.nome === 'string' ? dados.nome.trim().slice(0, 80) : '';
  const pin = dados.pin || existente?.pin;
  if (!nome || !validarPin(pin) || !PAPEIS.includes(dados.papel)) negado(400, 'Confira nome, função e PIN.');
  if (existente?.id === operador.id && (dados.papel !== 'admin' || dados.ativo === false)) negado(403, 'O operador atual precisa continuar administrador.');
  const u = existente || { id: proximo(estado, 'users') };
  Object.assign(u, { nome, pin, papel: dados.papel, ativo: dados.ativo !== false });
  if (!existente) estado.users.push(u);
  if (u.papel === 'admin' && u.pin !== '1234') estado.config.primeiroAcesso = false;
  return u.id;
}
function validarMudancas(anterior, novo, operador, controle, provas) {
  if (!ativa(anterior)) return [];
  // A lista de operadores e as próprias regras só mudam pelos endpoints administrativos.
  novo.users = anterior.users;
  novo.config ||= {};
  novo.config.controleOperadores = anterior.config.controleOperadores;
  if (operador.papel !== 'admin') {
    Object.assign(novo, semCustos(novo));
    for (const campo of Object.keys(novo)) {
      if (campoPrivado(campo)) delete novo[campo];
      else recuperarCustos(novo[campo], anterior[campo]);
    }
    novo.config = anterior.config;
    const protegidos = operador.papel === 'estoque' ? [...GERENCIA, ...ATENDIMENTO] : GERENCIA;
    for (const campo of protegidos) {
      if (Object.hasOwn(anterior, campo)) novo[campo] = structuredClone(anterior[campo]);
      else delete novo[campo];
    }
    if (Object.hasOwn(anterior, 'devolucoes')) novo.devolucoes = structuredClone(anterior.devolucoes);
    else delete novo.devolucoes;
    novo.seq ||= {};
    for (const campo of protegidos) {
      if (Object.hasOwn(anterior.seq || {}, campo)) novo.seq[campo] = anterior.seq[campo];
      else delete novo.seq[campo];
    }
    if ((anterior.produtos || []).some(p => !(novo.produtos || []).some(n => n.id === p.id))) {
      negado(403, 'Somente um administrador pode excluir produtos.');
    }
  }
  const utilizadas = [];
  const conferir = acao => {
    const p = controle.verificar(anterior, operador, acao, provas);
    if (p) {
      if (utilizadas.some(a => a.id === p.id)) negado(422, 'Uma autorização não pode ser reutilizada.');
      utilizadas.push(p);
    }
  };
  const produtos = new Map((anterior.produtos || []).map(p => [p.id, p]));
  if (operador.papel !== 'admin') {
    for (const ordem of novo.os || []) for (const peca of ordem.pecas || []) {
      const p = produtos.get(peca.prodId);
      if (p && !Object.hasOwn(peca, 'custo')) {
        peca.custo = p.custo;
        peca.custoInformado = p.custoInformado === true;
      }
    }
    const idsMov = new Set((anterior.mov || []).map(m => m.id));
    const vendas = new Map((anterior.vendas || []).map(v => [v.id, v]));
    const vendasNovas = (novo.vendas || []).filter(v => !vendas.has(v.id) && v.status === 'ok');
    const canceladas = (novo.vendas || []).filter(v => vendas.get(v.id)?.status === 'ok' && v.status === 'cancelada');
    const saldo = new Map([...produtos].map(([id, p]) => [id, { ...p }]));
    for (const v of vendasNovas) {
      if (v.userId !== operador.id) negado(403, 'A venda precisa pertencer ao operador autenticado.');
      const desconto = (v.desconto || 0) + (v.descItens || 0);
      const ref = v.checkoutId || String(v.id);
      const itens = v.itens || [];
      const subtotal = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
      const descontoItens = itens.reduce((s, i) => s + (i.desc || 0), 0);
      if (![subtotal, descontoItens, v.desconto || 0, v.total].every(valido) ||
          descontoItens !== (v.descItens || 0) || Math.max(0, subtotal - desconto) !== v.total) {
        negado(422, 'O total e os descontos da venda estão inconsistentes.');
      }
      if (desconto) conferir({ tipo: 'desconto', ref, valor: desconto });
      const orc = v.orcId && (anterior.orcamentos || []).find(o => o.id === v.orcId);
      const os = v.osId && (anterior.os || []).find(o => o.id === v.osId);
      const precosAlterados = itens.filter(i => produtos.has(i.prodId) && i.preco !== produtos.get(i.prodId).preco &&
        !(orc?.itens || []).some(l => l.prodId === i.prodId && l.preco === i.preco) &&
        !(os?.pecas || []).some(l => l.prodId === i.prodId && l.valor === i.preco));
      if (precosAlterados.length) conferir({ tipo: 'preco', ref, valor: precosAlterados.reduce((total, i) => total + i.preco * i.qtd, 0) });
      if (precoMinimoVenda(anterior, v, saldo)?.precisaAutorizar) conferir(acaoPisoVenda(v));
      if (v.osId && Number.isSafeInteger(os?.custoTrabalho)) v.custoTrabalhoOS = os.custoTrabalho;
      for (const i of itens) {
        if (!Number.isSafeInteger(i.qtd) || i.qtd < 1) negado(422, 'Quantidade de venda inválida.');
        const p = saldo.get(i.prodId);
        if (!p) continue;
        const total = custoSaida(p, i.qtd);
        Object.assign(i, { custo: total === null ? 0 : Math.round(total / i.qtd), custoInformado: total !== null, custoTotal: total });
        movimentar(p, -i.qtd);
      }
    }
    for (const v of canceladas) {
      conferir({ tipo: 'cancelamento', ref: String(v.id), valor: v.total });
      for (const i of vendas.get(v.id).itens) {
        const p = saldo.get(i.prodId);
        if (p) movimentar(p, i.qtd, null, i.custo > 0 || i.custoInformado === true ?
          (i.custoTotal ?? i.custo * i.qtd) : false);
      }
    }
    for (const p of novo.produtos || []) {
      const velho = produtos.get(p.id);
      if (!velho || velho.preco !== p.preco) {
        conferir({ tipo: 'preco', ref: String(p.id) + '/' + p.preco, valor: p.preco });
      }
      const previsto = saldo.get(p.id);
      const diferenca = p.estoque - (previsto?.estoque || 0);
      if (!Number.isSafeInteger(p.estoque) || !Number.isSafeInteger(diferenca)) negado(422, 'Quantidade de estoque inválida.');
      if (diferenca) conferir({ tipo: 'estoque', ref: String(p.id) + '/' + p.estoque, valor: Math.abs(diferenca) });
      if (previsto) {
        movimentar(previsto, diferenca);
        for (const campo of ['custo', 'custoInformado', 'valorEstoque']) {
          if (Object.hasOwn(previsto, campo)) p[campo] = previsto[campo];
          else delete p[campo];
        }
      }
    }
    for (const m of novo.mov || []) {
      if (!idsMov.has(m.id) && !produtos.has(m.prodId) && !(novo.produtos || []).some(p => p.id === m.prodId)) {
        negado(422, 'Movimentação sem produto.');
      }
    }
    for (const v of novo.vendas || []) {
      const original = vendas.get(v.id);
      if (original && ['total', 'subtotal', 'descItens', 'desconto', 'itens', 'pagamentos'].some(k =>
        !isDeepStrictEqual(semCustos(v[k]), semCustos(original[k])))) negado(403, 'Uma venda concluída só pode ser alterada pelo fluxo de estorno.');
    }
    if ((anterior.vendas || []).some(v => !(novo.vendas || []).some(n => n.id === v.id))) negado(403, 'Não é possível excluir vendas.');
  }
  return utilizadas;
}

module.exports = { PAPEIS, ativa, regras, encontrarOperador, criarControle, AprovacaoNecessaria,
  camposPublicos, custosOperacionais, escopoEstado, salvarPolitica, editarUsuario, validarMudancas, precoMinimoVenda, acaoPisoVenda };
