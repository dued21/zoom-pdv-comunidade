'use strict';
const { ErroOperacao, registrarAuditoria, proximo } = require('./operacoes-loja');
const custoEstoque = require('./custo-estoque');

const CHAVE = /^[A-Z0-9][A-Z0-9./_-]{2,79}$/;
const normalizar = valor => typeof valor === 'string' ? valor.trim().toUpperCase() : '';
const falha = (status, mensagem) => { throw new ErroOperacao(status, mensagem); };
const disponivel = s => s.status === 'em estoque';
const chavesUnidade = u => [u.id, u.relatorio3u?.serial, u.relatorio3u?.imei, u.relatorio3u?.imei2,
  u.fichaSeminovo?.serial, u.fichaSeminovo?.imei].filter(Boolean);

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
    const anterior = unidades.find(s => chavesUnidade(s).includes(numero));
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
function importarRelatorio(estado, corpo, operador, data) {
  const origem = corpo.relatorio;
  const ficha = corpo.ficha;
  const texto = (s, max) => typeof s === 'string' ? s.trim().slice(0, max) : '';
  const centavos = v => Number.isSafeInteger(v) && v >= 0;
  const marca = origem ? 'Apple' : texto(corpo.produto?.marca, 100);
  const modelo = texto(origem ? origem.modelo : corpo.produto?.modelo, 100);
  if (origem ? !/^(?:iPhone|iPad|iPod)\b[\w .()+-]{0,55}$/i.test(modelo) : !ficha || !corpo.produto || !marca || !modelo) {
    falha(422, 'Informe a marca e o modelo do aparelho.');
  }
  const lerNumero = (valor, k) => {
    if (!valor) return '';
    const numero = normalizar(valor);
    if (!(k === 'serial' ? /^[A-Z0-9]{6,20}$/ : /^\d{15}$/).test(numero)) falha(422, 'IMEI ou número de série inválido.');
    return numero;
  };
  const relatorio = { modelo, em: data };
  for (const k of ['serial', 'imei', 'imei2']) {
    const numero = lerNumero(origem?.[k], k);
    if (numero) relatorio[k] = numero;
  }
  const avaliacao = { em: data };
  if (ficha) {
    if (['excelente', 'bom', 'regular', 'avaria'].includes(ficha.condicao)) avaliacao.condicao = ficha.condicao;
    const obs = texto(ficha.obs, 500);
    if (obs) avaliacao.obs = obs;
    const testes = texto(ficha.testes, 1200);
    if (testes) avaliacao.testes = testes;
    if (ficha.fornecedorId != null) {
      const fornecedor = (estado.fornecedores || []).find(f => f.id === ficha.fornecedorId && f.ativo !== false);
      if (!fornecedor) falha(422, 'Selecione um fornecedor cadastrado.');
      avaliacao.fornecedorId = fornecedor.id;
      avaliacao.fornecedorNome = texto(fornecedor.nome, 120);
    }
    if (ficha.fotos != null && (!Array.isArray(ficha.fotos) || ficha.fotos.length > 5 ||
        ficha.fotos.some(f => typeof f !== 'string' || !/^[a-f0-9]{24}\.(webp|jpg|png)$/.test(f)))) {
      falha(422, 'Confira as fotos da unidade.');
    }
    avaliacao.fotos = [...new Set([corpo.produto?.foto, ...(ficha.fotos || [])].filter(f => /^[a-f0-9]{24}\.(webp|jpg|png)$/.test(f)))];
    for (const k of ['imei', 'serial']) {
      const numero = lerNumero(ficha[k], k);
      if (numero && !relatorio[k]) avaliacao[k] = numero;
      else if (numero && numero !== relatorio[k]) falha(422, 'Os identificadores da ficha divergem do relatório.');
    }
    if (ficha.bateriaSaude != null && origem?.bateriaSaude == null) {
      if (!Number.isInteger(ficha.bateriaSaude) || ficha.bateriaSaude < 0 || ficha.bateriaSaude > 100) falha(422, 'Saúde da bateria inválida.');
      avaliacao.bateriaSaude = ficha.bateriaSaude;
    }
  }
  const numeros = [relatorio.imei || avaliacao.imei, relatorio.serial || avaliacao.serial, relatorio.imei2].filter(Boolean);
  if (!numeros.length) falha(422, 'Informe o IMEI ou número de série da unidade.');
  for (const [k, min, max] of [['bateriaSaude', 0, 100], ['bateriaCiclos', 0, 100000], ['capacidadeGB', 1, 65536]]) {
    if (origem?.[k] == null) continue;
    if (!Number.isInteger(origem[k]) || origem[k] < min || origem[k] > max) falha(422, 'Medidas do relatório inválidas.');
    relatorio[k] = origem[k];
  }
  for (const [k, max] of [['cor', 100], ['versaoSistema', 40]]) {
    const valor = texto(origem?.[k], max);
    if (valor) relatorio[k] = valor;
  }
  if (['ativado', 'desativado', 'inconclusivo'].includes(origem?.icloud)) relatorio.icloud = origem.icloud;
  if (origem?.pecas && typeof origem.pecas === 'object') {
    relatorio.pecas = Object.fromEntries(['tela', 'bateria', 'placa', 'cameraFrontal', 'cameraTraseira']
      .filter(k => ['confere', 'divergente', 'inconclusivo'].includes(origem.pecas[k]))
      .map(k => [k, origem.pecas[k]]));
  }

  const unidades = estado.unidadesSeriais ||= [];
  const encontrados = unidades.filter(u => chavesUnidade(u).some(n => numeros.includes(n)));
  const anterior = encontrados[0];
  if (encontrados.length > 1 || (anterior && (!disponivel(anterior) || anterior.prodId !== corpo.prodId))) {
    falha(422, 'O aparelho já está identificado em outro produto ou em uma operação encerrada.');
  }
  if (anterior && ['serial', 'imei', 'imei2'].some(k => {
    const anteriorNumero = anterior.relatorio3u?.[k] || anterior.fichaSeminovo?.[k];
    const recebido = relatorio[k] || avaliacao[k];
    return anteriorNumero && recebido && anteriorNumero !== recebido;
  })) {
    falha(422, 'Os identificadores divergem dos dados já registrados para esta unidade.');
  }

  let p = estado.produtos.find(p => p.id === corpo.prodId);
  if (corpo.produto) {
    const d = corpo.produto;
    const nome = texto(d.nome, 200), codigo = texto(d.codigo, 80), barras = texto(d.barras, 80);
    if (corpo.prodId != null || !nome || !centavos(d.custo) || !centavos(d.preco) || !d.preco ||
        !(estado.categorias || []).includes(d.categoria)) falha(422, 'Confira os dados e preços do produto.');
    if (estado.produtos.some(p => (codigo && normalizar(p.codigo) === normalizar(codigo)) || (barras && p.barras === barras))) {
      falha(422, 'Já existe produto com esse código ou código de barras.');
    }
    const id = proximo(estado, 'produtos');
    const variacao = Object.fromEntries([['grupo', 80], ['cor', 40], ['tamanho', 40], ['capacidade', 40]]
      .map(([k, max]) => [k, texto(d.variacao?.[k], max)]));
    p = { id, nome, codigo: codigo || String(id).padStart(5, '0'), barras, marca, modelo,
      categoria: d.categoria, ativo: d.ativo !== false, custo: d.custo, preco: d.preco, custoInformado: true, estoque: 0,
      estoqueMin: centavos(d.estoqueMin) ? d.estoqueMin : 1, garantiaDias: centavos(d.garantiaDias) ? d.garantiaDias : null,
      obs: texto(d.obs, 4000), foto: /^[a-f0-9]{24}\.(webp|jpg|png)$/.test(d.foto) ? d.foto : '', variacao, imei: true, criado: data };
    estado.produtos.push(p);
  }
  if (!p?.imei) falha(422, 'Selecione um produto com controle por IMEI ou série.');
  if ((p.marca && normalizar(p.marca) !== normalizar(marca)) || (p.modelo && normalizar(p.modelo) !== normalizar(modelo))) {
    falha(422, 'O modelo do relatório diverge do produto selecionado.');
  }
  const darEntrada = !anterior && (Boolean(corpo.produto) || corpo.darEntrada === true);
  const custo = corpo.custo == null ? null : corpo.custo;
  if (custo !== null && !centavos(custo)) falha(422, 'Informe um custo válido.');
  if (darEntrada) {
    custoEstoque.movimentar(p, 1, custo);
    (estado.mov ||= []).push({ id: proximo(estado, 'mov'), data, prodId: p.id, nome: p.nome, tipo: 'entrada', qtd: 1,
      saldo: p.estoque, obs: origem ? 'Entrada pelo relatório do 3uTools' : 'Entrada de seminovo', ref: numeros[0], userId: operador.id, custoUnitarioEntrada: custo });
  }
  if (!anterior) cadastrar(estado, { prodId: p.id, numeros: [numeros[0]] }, operador, data);
  const unidade = anterior || unidades.find(u => u.id === numeros[0]);
  if (origem) {
    if (relatorio.icloud === 'inconclusivo' && ['ativado', 'desativado'].includes(unidade.relatorio3u?.icloud)) delete relatorio.icloud;
    unidade.relatorio3u = { ...unidade.relatorio3u, ...relatorio };
  }
  if (ficha) {
    if (corpo.produto || custo !== null) avaliacao.custoAquisicao = corpo.produto ? p.custo : custo;
    unidade.fichaSeminovo = { ...unidade.fichaSeminovo, ...avaliacao };
  }
  unidade.atualizadaEm = data;
  registrarAuditoria(estado, origem ? 'Importação de relatório 3uTools' : 'Cadastro de seminovo', p.nome, operador, data, null, { entrada: darEntrada ? 1 : 0 });
  return { prodId: p.id, unidade, darEntrada };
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
  const unidades = new Map(novo.unidadesSeriais.flatMap(u => chavesUnidade(u).map(numero => [numero, u])));
  const historico = new Set((anterior.vendas || []).filter(v => v.status === 'ok')
    .flatMap(v => (v.itens || []).filter(i => i.prodId && i.imei).map(i => normalizar(i.imei))));
  const produtosSeminovos = new Set(novo.unidadesSeriais.filter(u => u.fichaSeminovo).map(u => u.prodId));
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
      if (!u && produtosSeminovos.has(i.prodId)) falha(422, 'Selecione uma unidade seminova cadastrada no estoque.');
      if (u && (u.prodId !== i.prodId || !disponivel(u))) falha(422, `A série ${serie} pertence a outro produto ou já foi baixada.`);
      if (!u && historico.has(serie)) falha(422, `A série ${serie} já aparece em uma venda ativa.`);
      const registro = u || { id: serie, prodId: i.prodId, data };
      Object.assign(registro, { status: 'vendida', vendaId: v.id, atualizadaEm: data, userId: v.userId });
      if (!u) { unidades.set(serie, registro); novo.unidadesSeriais.push(registro); }
      i.imei = registro.id;
    }
  }
  const reservadas = new Map();
  for (const u of novo.unidadesSeriais) if (disponivel(u)) reservadas.set(u.prodId, (reservadas.get(u.prodId) || 0) + 1);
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

module.exports = { cadastrar, importarRelatorio, perda, aplicarVendas, aplicarDevolucao };
