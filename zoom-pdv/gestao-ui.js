/* global $, $$, ACT, IN, FORMS, VIEWS, state, srv, isAdmin, esc, norm, kpi, brl, fmtDT, moneyIn, parseMoney, entradaPrivada, valorPrivado, temCustoRegistrado, idOperacao, operarLoja, openModal, closeModal, closeAllModals, confirmDialog, foot, fld, sel, render, toast, copiarTexto */
'use strict';

let contagemFisica = null;
function inventarioTabela() {
  const linhas = [...contagemFisica.contados.values()];
  if (!linhas.length) return '<div class="empty">Bipe um produto ou adicione pelo nome.</div>';
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>Produto</th><th>Estoque no início</th><th>Contado</th><th>Diferença</th><th></th></tr></thead>
    <tbody>${linhas.map(i => `<tr><td>${esc(i.nome)}</td><td>${i.estoque}</td>
      <td><input aria-label="Contagem de ${esc(i.nome)}" type="number" min="0" max="1000000" step="1"
        value="${i.contado === null ? '' : i.contado}" data-in="inventarioQuantidade" data-id="${i.id}"></td>
      <td id="inventario-dif-${i.id}">${i.contado === null ? '—' : i.contado - i.estoque}</td>
      <td><button class="btn sm" type="button" data-act="inventarioRemover" data-id="${i.id}">Remover</button></td></tr>`).join('')}</tbody></table></div>`;
}
function incluirInventario(produto, bipado) {
  const linha = contagemFisica.contados.get(produto.id);
  if (!linha) contagemFisica.contados.set(produto.id, { ...produto, contado: bipado ? 1 : null });
  else if (bipado) linha.contado = (linha.contado || 0) + 1;
  $('#inventario-itens').innerHTML = inventarioTabela();
  const leitura = $('#inventario-leitura');
  leitura.value = '';
  leitura.focus();
  if (bipado) $('#inventario-retorno').textContent =
    `${produto.nome} · ${contagemFisica.contados.get(produto.id).contado} contado(s)`;
}
ACT.inventarioAbrir = async () => {
  try {
    const { catalogo, inventarios } = await operarLoja('inventario/catalogo');
    if (!catalogo.length) return toast('Cadastre pelo menos um produto ativo.', 'warn');
    contagemFisica = { id: idOperacao(), catalogo, contados: new Map() };
    openModal({ title: 'Inventário físico', size: 'lg', html: `<form data-form="inventario"><div class="modal-b">
      <p>Bipe o código e pressione Enter. Para registrar um produto sem unidades na prateleira, escolha-o pelo nome e informe zero.</p>
      <div class="form-grid"><div class="field c6"><label for="inventario-leitura">Leitor de código de barras</label>
        <input id="inventario-leitura" autocomplete="off" autofocus></div>
        ${sel('Adicionar pelo nome', 'produto', [['', 'Selecione…'], ...catalogo.map(p => [p.id, p.nome])], '', 'c6', 'data-ch="inventarioProduto"')}</div>
      <p id="inventario-retorno" class="muted" role="status"></p><div id="inventario-itens">${inventarioTabela()}</div>
      ${fld('Observação', 'obs', '', 'c12', 'maxlength="160"')}
      ${inventarios.length ? `<details><summary>Últimas contagens</summary><ul>${inventarios.map(i =>
        `<li>${fmtDT(i.data)} · ${i.linhas.length} produto(s), ${i.linhas.filter(l => l.esperado !== l.contado).length} ajuste(s)</li>`).join('')}</ul></details>` : ''}
      </div>${foot('Revisar ajustes')}</form>` });
  } catch (e) { toast(e.message, 'warn'); }
};
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.target.id !== 'inventario-leitura') return;
  event.preventDefault();
  const codigo = norm(event.target.value);
  if (!codigo) return;
  const porBarras = contagemFisica.catalogo.filter(p => norm(p.barras || '') === codigo);
  const encontrados = porBarras.length ? porBarras : contagemFisica.catalogo.filter(p => norm(p.codigo || '') === codigo);
  if (encontrados.length === 1) incluirInventario(encontrados[0], true);
  else {
    $('#inventario-retorno').textContent = encontrados.length ? 'Código repetido. Escolha o produto pelo nome.' : 'Código não encontrado.';
    event.target.select();
  }
});
CH.inventarioProduto = el => {
  const produto = contagemFisica.catalogo.find(p => p.id === +el.value);
  if (produto) incluirInventario(produto, false);
  el.value = '';
};
IN.inventarioQuantidade = el => {
  const i = contagemFisica.contados.get(+el.dataset.id);
  i.contado = el.value === '' ? null : +el.value;
  $('#inventario-dif-' + i.id).textContent = i.contado === null ? '—' : i.contado - i.estoque;
};
ACT.inventarioRemover = el => {
  contagemFisica.contados.delete(+el.dataset.id);
  $('#inventario-itens').innerHTML = inventarioTabela();
};
FORMS.inventario = async f => {
  const linhas = [...contagemFisica.contados.values()].map(i => ({ prodId: i.id, esperado: i.estoque,
    movimento: i.movimento, contado: i.contado }));
  if (!linhas.length || linhas.some(i => !Number.isInteger(i.contado) || i.contado < 0 || i.contado > 1000000)) {
    return toast('Preencha a quantidade contada de todos os itens.', 'warn');
  }
  const mudancas = linhas.filter(i => i.esperado !== i.contado).length;
  if (!await confirmDialog(`Registrar ${linhas.length} contagem(ns) e aplicar ${mudancas} ajuste(s) ao estoque?`, { ok: 'Aplicar inventário' })) return;
  try {
    await operarLoja('inventario/aplicar', { id: contagemFisica.id, linhas, obs: f.obs.value }, true);
    closeAllModals(); render(); toast('Inventário registrado.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};

VIEWS.compras = {
  title: 'Compras', admin: true, render() {
    return `<div class="toolbar"><button class="btn" data-act="fornecedoresAbrir">Fornecedores</button>
      <button class="btn" data-act="compraNova" data-sugestao="1">Repor estoque baixo</button>
      <button class="btn primary" data-act="compraNova">Novo pedido</button></div>
      <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Pedido</th><th>Fornecedor</th><th>Situação</th><th>Recebido</th><th></th></tr></thead>
      <tbody>${state.pedidosCompra.slice().reverse().map(p => `<tr><td>[${p.numero}] ${fmtDT(p.data)}</td><td>${esc(p.fornecedorNome)}</td>
        <td>${esc(p.status)}</td><td>${p.linhas.reduce((s, l) => s + l.recebido, 0)} de ${p.linhas.reduce((s, l) => s + l.qtd, 0)} un.</td>
        <td><button class="btn sm" data-act="compraDetalhe" data-id="${p.id}">Abrir pedido</button></td></tr>`).join('') || '<tr><td colspan="5">Nenhum pedido registrado.</td></tr>'}</tbody></table></div></div>`;
  },
};
ACT.fornecedoresAbrir = () => openModal({ title: 'Fornecedores', size: 'md', html: `
  <div class="modal-b">${state.fornecedores.map(f => `<div class="list-item"><div class="grow"><b>${esc(f.nome)}</b>
    <small>${esc(f.contato)}${f.prazoDias != null ? ' · prazo de ' + f.prazoDias + ' dia(s)' : ''}</small></div>
    <button class="btn sm" data-act="fornecedorHistorico" data-id="${f.id}">Histórico</button>
    <button class="btn sm" data-act="fornecedorTabela" data-id="${f.id}">Tabela de preços</button>
    <button class="btn sm" data-act="fornecedorForm" data-id="${f.id}">Editar</button></div>`).join('') || '<div class="empty">Nenhum fornecedor.</div>'}</div>
  <div class="modal-f"><button class="btn primary" data-act="fornecedorForm">Novo fornecedor</button><button class="btn" data-act="closeModal">Fechar</button></div>` });
ACT.fornecedorForm = el => {
  const f = state.fornecedores.find(i => i.id === el.dataset.id);
  openModal({ title: f ? 'Editar fornecedor' : 'Novo fornecedor', size: 'sm', html: `<form data-form="fornecedor" data-id="${f?.id || ''}">
    <div class="modal-b">${fld('Nome *', 'nome', f?.nome, 'c12', 'required maxlength="100" autofocus')}
    ${fld('Contato', 'contato', f?.contato, 'c12', 'maxlength="120"')}
    ${fld('WhatsApp com DDD', 'whatsapp', f?.whatsapp, 'c12', 'inputmode="tel" maxlength="40"')}
    ${fld('Prazo em dias', 'prazo', f?.prazoDias, 'c12', 'type="number" min="0" step="1"')}
    ${fld('Condições comerciais', 'condicoes', f?.condicoes, 'c12', 'maxlength="260"')}</div>${foot('Salvar fornecedor')}</form>` });
};
FORMS.fornecedor = async f => {
  try {
    await operarLoja('fornecedor', { id: f.dataset.id || null, nome: f.nome.value, contato: f.contato.value, whatsapp: f.whatsapp.value,
      prazoDias: f.prazo.value === '' ? null : Number(f.prazo.value), condicoes: f.condicoes.value }, true);
    closeAllModals(); render(); ACT.fornecedoresAbrir();
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.fornecedorTabela = el => {
  const f = state.fornecedores.find(x => x.id === el.dataset.id);
  if (!f) return;
  openModal({ title: 'Tabela de preços · ' + esc(f.nome), size: 'lg', html: `<div class="modal-b">
    <form data-form="fornecedorPreco" data-id="${f.id}"><div class="form-grid">
      ${sel('Produto', 'produto', [['', 'Selecione…'], ...state.produtos.filter(p => p.ativo !== false).map(p => [p.id, nomeProduto(p)])], '', 'c7')}
      ${fld('Preço unitário (R$)', 'custo', '', 'c5', `inputmode="decimal" required ${entradaPrivada()}`)}
    </div><button class="btn primary">Salvar preço</button></form>
    <div class="sect"><label class="field">Importar planilha CSV <input type="file" accept=".csv,text/csv" data-ch="fornecedorImportarPrecos" data-id="${f.id}"></label>
    <p class="muted small">Use as colunas codigo e preco, com o código interno ou de barras do produto cadastrado.</p>
    <button class="btn sm" data-act="fornecedorModeloPrecos">Baixar modelo CSV</button></div>
    <table class="t"><thead><tr><th>Produto</th><th>Preço unitário</th><th></th></tr></thead><tbody>
    ${(f.precos || []).map(l => {
      const produto = prodById(l.prodId);
      return `<tr><td>${esc(produto ? nomeProduto(produto) : 'Produto removido')}</td><td>${valorPrivado(brl(l.custo))}</td>
      <td><button class="btn sm" data-act="fornecedorRemoverPreco" data-id="${f.id}" data-produto="${l.prodId}">Remover preço</button></td></tr>`;
    }).join('') || '<tr><td colspan="3">Nenhum preço cadastrado.</td></tr>'}</tbody></table></div>
    <div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
};
async function salvarTabelaFornecedor(id, linhas) {
  await operarLoja('fornecedor/precos', { fornecedorId: id, linhas }, true);
  closeModal();
  ACT.fornecedorTabela({ dataset: { id } });
  toast('Tabela de preços atualizada.', 'ok');
}
FORMS.fornecedorPreco = async f => {
  const custo = custoDigitado(f.custo.value);
  if (!f.produto.value || custo === null) return toast('Selecione o produto e informe o preço.', 'warn');
  try { await salvarTabelaFornecedor(f.dataset.id, [{ prodId: Number(f.produto.value), custo }]); }
  catch (e) { toast(e.message, 'warn'); }
};
ACT.fornecedorRemoverPreco = async el => {
  try { await salvarTabelaFornecedor(el.dataset.id, [{ prodId: +el.dataset.produto, custo: null }]); }
  catch (e) { toast(e.message, 'warn'); }
};
ACT.fornecedorModeloPrecos = () => download('modelo-precos-fornecedor.csv', toCSV([['codigo', 'preco']]));
CH.fornecedorImportarPrecos = async el => {
  const arquivo = el.files[0];
  if (!arquivo) return;
  try {
    if (arquivo.size > 256 * 1024) throw new Error('Escolha um CSV de até 256 KB.');
    const [cabecalho, ...dados] = parseCSV(await readFileText(arquivo));
    const colunas = (cabecalho || []).map(c => norm(c.trim()));
    const codigo = colunas.indexOf('codigo'), preco = colunas.indexOf('preco');
    if (codigo < 0 || preco < 0 || !dados.length || dados.length > 300) {
      throw new Error('Use as colunas codigo e preco e importe até 300 produtos por vez.');
    }
    const usados = new Set();
    const linhas = dados.map((l, i) => {
      const chave = norm(l[codigo]?.trim());
      const produtos = chave ? state.produtos.filter(p => [p.codigo, p.barras].some(c => norm(c) === chave)) : [];
      const custo = custoDigitado(l[preco] || '');
      if (produtos.length !== 1 || custo === null || usados.has(produtos[0].id)) {
        throw new Error(`Linha ${i + 2}: confira o código, o preço e se o produto aparece apenas uma vez.`);
      }
      usados.add(produtos[0].id);
      return { prodId: produtos[0].id, custo };
    });
    await salvarTabelaFornecedor(el.dataset.id, linhas);
  } catch (e) { toast(e.message, 'warn'); }
  finally { el.value = ''; }
};
ACT.fornecedorHistorico = el => {
  const f = state.fornecedores.find(f => f.id === el.dataset.id);
  if (!f) return;
  const linhas = state.pedidosCompra.filter(p => p.fornecedorId === f.id).flatMap(p =>
    p.entregas.flatMap(e => e.linhas.map(l => ({ ...l, data: e.data, pedido: p.numero, nota: e.nota }))))
    .sort((a, b) => b.data.localeCompare(a.data));
  openModal({ title: 'Preços de compra do fornecedor', size: 'lg', html: `<div class="modal-b"><p><b>${esc(f.nome)}</b>
    ${f.condicoes ? ' · ' + esc(f.condicoes) : ''}</p>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Data</th><th>Compra</th><th>Produto</th><th>Unidades</th><th>Preço cobrado</th><th>Rateio</th></tr></thead>
      <tbody>${linhas.map(l => `<tr><td>${fmtDT(l.data)}</td><td>Pedido ${l.pedido}${l.nota ? ' · ' + esc(l.nota) : ''}</td><td>${esc(l.nome)}</td>
      <td>${l.qtd}</td><td>${valorPrivado(brl(l.custo))}</td><td>${valorPrivado(brl(l.rateio || 0))}</td></tr>`).join('') ||
        '<tr><td colspan="6">Nenhum recebimento registrado.</td></tr>'}</tbody></table></div></div>
    <div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
};

const nomeLinhaCompra = l => l.nome + (l.brinde ? ' (brinde)' : '');
const marcaBrindeCompra = l => l.brinde ? ' data-compra-brinde="1"' : '';
function precoSugeridoCompra(produto, fornecedorId) {
  const tabela = state.fornecedores.find(f => f.id === fornecedorId)?.precos;
  const preco = tabela?.find(l => l.prodId === produto.id);
  return preco ? moneyIn(preco.custo) : temCustoRegistrado(produto) ? moneyIn(produto.custo) : '';
}
function compraLinha(p, qtd, custo, brinde = false) {
  const nome = esc(nomeLinhaCompra({ nome: nomeProduto(p), brinde }));
  return `<tr data-compra-produto="${p.id}"${marcaBrindeCompra({ brinde })}><td>${nome}</td>
    <td><input name="qtd" aria-label="Quantidade de ${nome}" required type="number" min="1" max="1000000" step="1" value="${qtd}"></td>
    <td>${brinde ? 'R$ 0,00' : `<input name="custo" aria-label="Custo de ${nome}" ${entradaPrivada()} inputmode="decimal" autocomplete="off" required value="${esc(custo)}" data-sugerido="${esc(custo)}">`}</td>
    <td><button class="btn sm" type="button" data-act="compraRemover">Remover</button></td></tr>`;
}
ACT.compraNova = el => {
  if (!state.fornecedores.length) { toast('Cadastre o fornecedor do pedido.', 'warn'); return ACT.fornecedorForm({ dataset: {} }); }
  const produtos = state.produtos.filter(p => p.ativo !== false);
  const sugestoes = el.dataset.sugestao ? produtos.filter(p => p.estoque <= p.estoqueMin) : [];
  openModal({ title: 'Novo pedido de compra', size: 'lg', html: `<form data-form="compraNova" data-id="${idOperacao()}"><div class="modal-b">
    <div class="form-grid">${sel('Fornecedor', 'fornecedor', state.fornecedores.map(f => [f.id, f.nome]), '', 'c6', 'data-ch="compraFornecedor"')}
    ${sel('Adicionar produto', 'produto', [['', 'Selecione…'], ...produtos.map(p => [p.id, nomeProduto(p)])], '', 'c6', 'data-ch="compraAdicionar"')}
    <label class="chk c12"><input type="checkbox" name="brinde">Adicionar o próximo produto como brinde</label></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Produto</th><th>Quantidade</th><th>Custo unitário</th><th></th></tr></thead>
      <tbody id="compra-linhas">${sugestoes.map(p => compraLinha(p, Math.max(1, p.estoqueMin * 2 - p.estoque),
        precoSugeridoCompra(p, state.fornecedores[0].id))).join('')}</tbody></table></div>
    <div class="form-grid">${fld('Previsão de entrega', 'previsao', '', 'c4', 'type="date"')}
    ${fld('Observação', 'obs', '', 'c8', 'maxlength="160"')}</div></div>${foot('Registrar pedido')}</form>` });
};
CH.compraAdicionar = el => {
  const p = state.produtos.find(p => p.id === +el.value);
  const brinde = el.form.brinde.checked;
  if (p && !$$(`[data-compra-produto="${p.id}"]`, el.form).some(l => Boolean(l.dataset.compraBrinde) === brinde)) {
    $('#compra-linhas').insertAdjacentHTML('beforeend', compraLinha(p, 1, precoSugeridoCompra(p, el.form.fornecedor.value), brinde));
  }
  el.form.brinde.checked = false;
  el.value = '';
};
CH.compraFornecedor = el => {
  for (const linha of $$('[data-compra-produto]', el.form)) {
    const custo = $('[name=custo]', linha), produto = prodById(+linha.dataset.compraProduto);
    if (custo && produto && custo.value === custo.dataset.sugerido) {
      custo.value = custo.dataset.sugerido = precoSugeridoCompra(produto, el.value);
    }
  }
};
ACT.compraRemover = el => el.closest('tr').remove();
const custoDigitado = valor => {
  const txt = valor.trim();
  return /^\d+(?:[,.]\d{1,2})?$|^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(txt) ? parseMoney(txt) : null;
};
const lerCompra = f => $$('tr[data-compra-produto]', f).map(row => ({ prodId: +row.dataset.compraProduto,
  qtd: Number($('[name="qtd"]', row).value),
  ...(row.dataset.compraBrinde ? { brinde: true, custo: 0 } : { custo: custoDigitado($('[name="custo"]', row).value) }) })).filter(l => l.qtd > 0);
FORMS.compraNova = async f => {
  try {
    const { registro } = await operarLoja('compras/criar', { id: f.dataset.id, fornecedorId: f.fornecedor.value,
      linhas: lerCompra(f), obs: f.obs.value, previsao: f.previsao.value }, true);
    closeAllModals(); render(); ACT.compraDetalhe({ dataset: { id: registro.id } });
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.compraDetalhe = el => {
  const p = state.pedidosCompra.find(pedido => pedido.id === el.dataset.id);
  if (!p) return;
  const fornecedor = state.fornecedores.find(f => f.id === p.fornecedorId);
  const aberto = ['Aberto', 'Parcial'].includes(p.status);
  openModal({ title: 'Pedido de compra nº ' + p.numero, size: 'lg', html: `<div class="modal-b">
    <p><b>${esc(p.fornecedorNome)}</b> · ${esc(p.status)}${p.previsao ? ' · previsão ' + p.previsao.split('-').reverse().join('/') : ''}</p>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Produto</th><th>Pedido</th><th>Recebido</th><th>Custo unitário</th></tr></thead>
    <tbody>${p.linhas.map(l => `<tr><td>${esc(nomeLinhaCompra(l))}</td><td>${l.qtd}</td><td>${l.recebido}</td><td>${l.brinde ? 'R$ 0,00' : valorPrivado(brl(l.custo))}</td></tr>`).join('')}</tbody></table></div>
    <p>Total dos produtos ${valorPrivado(brl(sum(p.linhas, l => l.qtd * l.custo)))}</p>
    ${p.entregas.length ? `<h3>Entregas</h3><ul>${p.entregas.map(e => `<li>${fmtDT(e.data)}${e.nota ? ' · Nota ' + esc(e.nota) : ''} ·
      ${e.linhas.map(l => `${l.qtd} × ${esc(nomeLinhaCompra(l))}${l.diferenca ? ' · diferença ' + valorPrivado(brl(l.diferenca)) : ''}`).join(', ')}
      ${e.frete || e.despesas ? ' · frete e despesas rateados ' + valorPrivado(brl((e.frete || 0) + (e.despesas || 0))) : ''}</li>`).join('')}</ul>` : ''}
    ${(p.devolucoesFornecedor || []).length ? `<h3>Devoluções ao fornecedor</h3>${p.devolucoesFornecedor.map(d =>
      `<div class="list-item"><div class="grow"><b>${esc(d.motivo)}</b><small>${d.linhas.map(l => `${l.qtd} × ${esc(nomeLinhaCompra(l))}`).join(', ')}
      · crédito ${valorPrivado(brl(d.credito))} · ${esc(d.status)}</small></div>
      ${d.status === 'A receber' ? `<button class="btn sm" data-act="compraBaixarCredito" data-id="${d.id}" data-pedido="${p.id}">Compensar crédito</button>` : ''}</div>`).join('')}` : ''}</div>
    <div class="modal-f"><button class="btn" data-act="compraCopiar" data-id="${p.id}">Copiar pedido</button>
    <button class="btn" data-act="compraImprimir" data-id="${p.id}">Imprimir pedido</button>
    ${fornecedor?.whatsapp ? `<button class="btn" data-act="compraWhats" data-id="${p.id}">Abrir no WhatsApp</button>` : ''}
    ${aberto ? `<button class="btn link-danger" data-act="compraCancelar" data-id="${p.id}">Cancelar saldo</button>
    <button class="btn primary" data-act="compraReceber" data-id="${p.id}">Registrar entrega</button>` : ''}
    ${p.entregas.length ? `<button class="btn" data-act="compraDevolver" data-id="${p.id}">Devolver ao fornecedor</button>` : ''}
    <button class="btn" data-act="closeModal">Fechar</button></div>` });
};
function textoPedidoCompra(p) {
  return [`Pedido nº ${p.numero} · ${p.fornecedorNome}`,
    p.previsao && `Previsão de entrega em ${fmtKey(p.previsao)}`,
    `Situação: ${p.status}`, ...p.linhas.map(l => `${l.qtd} × ${nomeLinhaCompra(l)}`), p.obs].filter(Boolean).join('\n');
}
ACT.compraCopiar = async el => {
  const p = state.pedidosCompra.find(pedido => pedido.id === el.dataset.id);
  if (!p) return;
  const copiado = await copiarTexto(textoPedidoCompra(p));
  toast(copiado ? 'Pedido copiado.' : 'Não foi possível copiar.', copiado ? 'ok' : 'warn');
};
ACT.compraWhats = el => {
  const p = state.pedidosCompra.find(pedido => pedido.id === el.dataset.id);
  const fornecedor = p && state.fornecedores.find(f => f.id === p.fornecedorId);
  if (fornecedor?.whatsapp) whats(fornecedor.whatsapp, textoPedidoCompra(p));
};
ACT.compraImprimir = el => {
  const p = state.pedidosCompra.find(pedido => pedido.id === el.dataset.id);
  if (!p) return;
  printHTML(`${lojaHeaderA4('PEDIDO DE COMPRA Nº ' + p.numero, 'Emitido em ' + fmtD(p.data))}
    <div class="box"><b>${esc(p.fornecedorNome)}</b><div>${esc(p.status)}${p.previsao ? ' · Previsão de entrega em ' + esc(fmtKey(p.previsao)) : ''}</div></div>
    <table><thead><tr><th>Produto</th><th class="r">Quantidade</th></tr></thead>
    <tbody>${p.linhas.map(l => `<tr><td>${esc(nomeLinhaCompra(l))}</td><td class="r">${l.qtd}</td></tr>`).join('')}</tbody></table>
    ${p.obs ? `<div class="box">${esc(p.obs)}</div>` : ''}`, 'a4');
};
ACT.compraCancelar = async el => {
  if (!await confirmDialog('Cancelar somente o saldo ainda não entregue?', { ok: 'Cancelar saldo' })) return;
  try { await operarLoja('compras/cancelar', { id: el.dataset.id }, true); closeAllModals(); render(); }
  catch (e) { toast(e.message, 'warn'); }
};
ACT.compraReceber = el => {
  const p = state.pedidosCompra.find(pedido => pedido.id === el.dataset.id);
  if (!p) return;
  openModal({ title: 'Receber pedido nº ' + p.numero, size: 'lg', html: `<form data-form="compraReceber" data-pedido="${p.id}" data-id="${idOperacao()}">
    <div class="modal-b"><div class="form-grid">${fld('Número da nota', 'nota', '', 'c6', 'maxlength="70"')}
      ${fld('Frete (R$)', 'frete', '', 'c3', `inputmode="decimal" ${entradaPrivada()}`)}
      ${fld('Outras despesas (R$)', 'despesas', '', 'c3', `inputmode="decimal" ${entradaPrivada()}`)}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Produto</th><th>Faltam</th><th>Recebido agora</th><th>Custo unitário da nota</th></tr></thead>
    <tbody>${p.linhas.filter(l => l.recebido < l.qtd).map(l => `<tr data-compra-produto="${l.prodId}"${marcaBrindeCompra(l)}><td>${esc(nomeLinhaCompra(l))}</td><td>${l.qtd - l.recebido}</td>
      <td><input aria-label="Receber ${esc(nomeLinhaCompra(l))}" name="qtd" type="number" min="0" max="${l.qtd - l.recebido}" step="1" value="0"></td>
      <td>${l.brinde ? 'R$ 0,00' : `<input aria-label="Custo da entrada de ${esc(l.nome)}" name="custo" ${entradaPrivada()} inputmode="decimal" autocomplete="off" value="${moneyIn(l.custo)}">
      <small>Pedido ${valorPrivado(brl(l.custo))}</small>`}</td></tr>`).join('')}
    </tbody></table></div></div>${foot('Registrar recebimento')}</form>` });
};
FORMS.compraReceber = async f => {
  try {
    const frete = custoDigitado(f.frete.value || '0'), despesas = custoDigitado(f.despesas.value || '0');
    if (frete === null || despesas === null) return toast('Confira os valores de frete e despesas.', 'warn');
    await operarLoja('compras/receber', { id: f.dataset.id, pedidoId: f.dataset.pedido, nota: f.nota.value, frete, despesas, linhas: lerCompra(f) }, true);
    closeAllModals(); render(); toast('Recebimento registrado no estoque.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.compraDevolver = el => {
  const p = state.pedidosCompra.find(p => p.id === el.dataset.id);
  if (!p) return;
  const linhas = p.linhas.map(l => ({ ...l, disponivel: Math.min(
    l.recebido - (p.devolucoesFornecedor || []).flatMap(d => d.linhas).filter(i => i.prodId === l.prodId && Boolean(i.brinde) === Boolean(l.brinde)).reduce((s, i) => s + i.qtd, 0),
    state.produtos.find(produto => produto.id === l.prodId)?.estoque || 0) })).filter(l => l.disponivel > 0);
  if (!linhas.length) return toast('Nenhum item recebido está disponível para devolução.', 'warn');
  openModal({ title: 'Devolver ao fornecedor', size: 'md', html: `<form data-form="compraDevolver" data-id="${idOperacao()}" data-pedido="${p.id}">
    <div class="modal-b"><table class="t"><thead><tr><th>Produto</th><th>Disponível</th><th>Devolver</th></tr></thead><tbody>
    ${linhas.map(l => `<tr data-compra-produto="${l.prodId}"${marcaBrindeCompra(l)}><td>${esc(nomeLinhaCompra(l))}</td><td>${l.disponivel}</td>
      <td><input name="qtd" type="number" min="0" max="${l.disponivel}" step="1" value="0" aria-label="Devolver ${esc(nomeLinhaCompra(l))}"></td></tr>`).join('')}
    </tbody></table><div class="form-grid">${fld('Motivo *', 'motivo', '', 'c12', 'required maxlength="160"')}
    ${fld('Referência da devolução', 'ref', '', 'c6', 'maxlength="80"')}
    ${fld('Crédito combinado (R$)', 'credito', '', 'c6', `inputmode="decimal" ${entradaPrivada()}`)}</div>
    <p class="muted">Deixe o crédito em branco para calcular pelo preço de compra das unidades devolvidas.</p>
    </div>${foot('Registrar devolução')}</form>` });
};
FORMS.compraDevolver = async f => {
  const linhas = $$('tr[data-compra-produto]', f).map(tr => ({ prodId: +tr.dataset.compraProduto, qtd: Number($('[name="qtd"]', tr).value), ...(tr.dataset.compraBrinde && { brinde: true }) })).filter(l => l.qtd > 0);
  const credito = custoDigitado(f.credito.value);
  if (f.credito.value.trim() && credito === null) return toast('Confira o crédito informado.', 'warn');
  try {
    await operarLoja('compras/devolver', { id: f.dataset.id, pedidoId: f.dataset.pedido, linhas, credito, ref: f.ref.value, motivo: f.motivo.value }, true);
    closeAllModals(); render(); ACT.compraDetalhe({ dataset: { id: f.dataset.pedido } });
    toast('Devolução registrada.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.compraBaixarCredito = async el => {
  const comprovante = await promptDialog('Compensar crédito', 'Referência do comprovante', { ok: 'Confirmar compensação' });
  if (comprovante === null) return;
  try {
    await operarLoja('compras/credito', { id: el.dataset.id, pedidoId: el.dataset.pedido, comprovante }, true);
    closeModal(); ACT.compraDetalhe({ dataset: { id: el.dataset.pedido } });
    toast('Crédito compensado.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};

const ETIQUETAS_SYNC = {
  pendente: 'Aguardando envio', confirmada: 'Confirmada no servidor',
  revisar: 'Pendente de revisão', 'revisar-confirmada': 'Confirmada com ajuste',
};
function atualizarPainelSincronizacao() {
  const tela = $('#sync-operacoes');
  if (!tela) return;
  const status = ({ offline: 'Sem conexão com o servidor.',
    negado: 'O servidor recusou o acesso ou a autorização do operador.',
    outroBanco: 'O banco é diferente. Volte ao servidor original.',
    erro: 'O servidor recusou os dados. Confira a operação antes de tentar novamente.' })[srv.status] ||
    (srv.enviando ? 'Enviando alterações.' : 'Servidor conectado.');
  const estado = $('#sync-conexao');
  estado.textContent = status + (srv.cacheOk ? '' : ' Falha no armazenamento local. Mantenha esta tela aberta.');
  tela.innerHTML = filaSincronizacao.slice().reverse().map(i => `<tr><td>${fmtDT(i.data)}</td><td>${esc(i.rotulo)}</td>
    <td>${ETIQUETAS_SYNC[i.status]}</td><td>${i.rev ?? '—'}</td><td>${i.status === 'revisar-confirmada' ?
    `<button class="btn sm" data-act="syncRevisada" data-id="${i.id}">Marcar conferida</button>` : ''}</td></tr>`).join('') ||
    '<tr><td colspan="5">Ainda não há operações registradas neste navegador.</td></tr>';
  const tentar = $('[data-act="syncTentar"]');
  if (tentar) tentar.disabled = srv.enviando || srv.status === 'outroBanco';
}
ACT.syncPainel = () => openModal({ title: 'Sincronização deste dispositivo', size: 'lg', html: `<div class="modal-b">
  <p id="sync-conexao" role="status"></p><div class="tbl-wrap"><table class="t"><thead><tr><th>Data</th><th>Operação</th><th>Situação</th>
  <th>Revisão</th><th></th></tr></thead><tbody id="sync-operacoes"></tbody></table></div></div><div class="modal-f">
  ${srv.acaoPendente ? '<button class="btn" data-act="syncAutorizar">Pedir autorização</button>' : ''}
  <button class="btn" data-act="syncTentar">Tentar sincronizar</button><button class="btn primary" data-act="closeModal">Fechar</button></div>`,
  onOpen: atualizarPainelSincronizacao });
ACT.syncRevisada = el => {
  const item = filaSincronizacao.find(i => i.id === el.dataset.id && i.status === 'revisar-confirmada');
  if (item) { item.status = 'confirmada'; item.conflito = false; limitarHistoricoSincronizacao(); srvCache(); }
};
ACT.syncTentar = async () => {
  if (srv.status === 'outroBanco' || srv.enviando) return;
  clearTimeout(srv.retry); srv.retry = null;
  if (srv.status === 'erro' || srv.status === 'negado') srv.status = 'ok';
  if (srv.pendente && !saveTimer) await srvPush();
  else {
    try {
      const r = await srvLer(false);
      if (!r.ok) throw new Error();
      const j = await r.json();
      if (j.bancoId !== srv.bancoId) srv.status = 'outroBanco';
      else if (!srv.pendente && !srv.enviando) { srvAplicar(j, false); srv.status = 'ok'; srvCache(); }
    } catch { srv.status = 'offline'; }
  }
  updateSaveInd();
};
ACT.syncAutorizar = async () => {
  const acao = srv.acaoPendente;
  if (!acao || !await prepararAutorizacao(acao)) return;
  await ACT.syncTentar();
};
FORMS.aprovarOperacao = async f => {
  const botao = $('.btn.primary', f);
  botao.disabled = true;
  try {
    const { autorizacao } = await operarLoja('autorizar', { responsavelId: +f.responsavel.value,
      pinResponsavel: f.pin.value, acao: f.acao });
    f.resolver(autorizacao);
    closeModal();
  } catch (e) { f.pin.value = ''; toast(e.message, 'warn'); }
  finally { botao.disabled = false; }
};

const PERFIS_OPERACAO = [['vendedor', 'Vendedor'], ['tecnico', 'Técnico'], ['estoque', 'Estoque']];
ACT.permissoesAbrir = () => {
  if (!isAdmin()) return;
  const config = state.config.controleOperadores || {};
  openModal({ title: 'Permissões por função', size: 'lg', html: `<form data-form="politicaOperadores"><div class="modal-b">
    <label class="chk"><input type="checkbox" name="ativo" ${config.ativo ? 'checked' : ''}> Exigir autorização de operador no servidor</label>
    <p class="muted">Valores em reais por venda ou devolução. Acima do limite, o PDV solicita o PIN de um administrador.</p>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Função</th><th>Editar preço/custo</th><th>Ajustar estoque</th><th>Cancelar venda</th>
    <th>Limite de desconto</th><th>Limite de devolução</th></tr></thead><tbody>${PERFIS_OPERACAO.map(([id, nome]) => {
      const r = config.regras?.[id] || {};
      return `<tr data-perfil="${id}"><td>${nome}</td>
        ${['preco','estoque','cancelar'].map(c => `<td><input name="${id}_${c}" type="checkbox" ${r[c] ? 'checked' : ''} aria-label="${c} ${nome}"></td>`).join('')}
        <td><input name="${id}_desconto" inputmode="decimal" required value="${moneyIn(r.desconto)}" aria-label="Limite de desconto ${nome}"></td>
        <td><input name="${id}_devolucao" inputmode="decimal" required value="${moneyIn(r.devolucao)}" aria-label="Limite de devolução ${nome}"></td></tr>`;
    }).join('')}</tbody></table></div></div>${foot('Salvar permissões')}</form>` });
};
FORMS.politicaOperadores = async f => {
  const regras = Object.fromEntries(PERFIS_OPERACAO.map(([id]) => [id, {
    preco: f.elements[id + '_preco'].checked,
    estoque: f.elements[id + '_estoque'].checked,
    cancelar: f.elements[id + '_cancelar'].checked,
    desconto: custoDigitado(f.elements[id + '_desconto'].value),
    devolucao: custoDigitado(f.elements[id + '_devolucao'].value),
  }]));
  try {
    if (f.ativo.checked && !controleAtivo()) await abrirSessaoOperador(user.id, user.pin);
    await operarLoja('permissoes', { ativo: f.ativo.checked, regras }, true);
    closeAllModals(); render(); toast('Permissões salvas.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};

const PIX_ROTULOS = {
  criando: 'Aguardando resposta da criação', pending: 'Aguardando pagamento', in_process: 'Em processamento',
  approved: 'Pagamento confirmado pelo Mercado Pago', rejected: 'Pagamento recusado', cancelled: 'Cobrança cancelada',
  refunded: 'Pagamento estornado', charged_back: 'Pagamento contestado', authorized: 'Em autorização', in_mediation: 'Em análise',
};
function pixIntegradoHTML(valor) {
  const c = pay.pix.cobranca;
  const final = c && ['rejected', 'cancelled', 'refunded', 'charged_back'].includes(c.status);
  const qr = c?.imagem ? `<img width="164" height="164" alt="QR Code Pix do Mercado Pago" src="data:image/png;base64,${esc(c.imagem)}">`
    : c?.codigo ? qrSVG(c.codigo, 164) : '';
  return `<div class="pix-box" role="status"><div>
    <b>Pix pelo Mercado Pago</b>
    ${c ? `<p>${esc(PIX_ROTULOS[c.status] || c.status)} · ${brl(c.valor)}</p>
      ${c.status !== 'approved' && !final ? qr : ''}
      ${c.status !== 'approved' && !final && c.codigo ? `<button class="btn sm" data-act="pixCopiar" data-c="${esc(c.codigo)}">Copiar código Pix</button>` : ''}`
      : `<p>Crie uma cobrança de ${brl(valor)} para confirmar o recebimento.</p>
      <button class="btn sm primary" data-act="pixGerar" ${valor > 0 ? '' : 'disabled'}>Gerar cobrança Pix</button>`}
    ${pay.pix.erro ? `<p class="neg">${esc(pay.pix.erro)}</p>` : ''}
    <button class="btn sm" data-act="pixCobrancas">Cobranças pendentes</button>
    ${!c || final ? '<button class="btn sm" data-act="pixManual">Usar Pix manual</button>' : ''}
    ${final ? '<button class="btn sm" data-act="pixNovaTentativa">Nova cobrança</button>' : ''}
  </div></div>`;
}
function dadosCarrinhoPix() {
  return { total: cartTotals().total, itens: pdv.itens.map(i => ({
    prodId: i.prodId, nome: i.nome, qtd: i.qtd, preco: i.preco, desc: i.desc || 0,
  })) };
}
ACT.pixManual = () => {
  if (pay.pix.cria && !pay.pix.cobranca) return toast('Consulte a tentativa de cobrança antes de usar o Pix manual.', 'warn');
  pay.pix.modo = 'manual';
  desenharPix();
};
ACT.pixNovaTentativa = () => { pay.pix = { config: pay.pix.config }; desenharPix(); };
ACT.pixGerar = () => {
  const campo = $('#pay-valor');
  if (!campo || pay.pix.cobranca || !pay.pix.config?.integrado) return;
  const id = pay.pix.cria?.id || idOperacao();
  const valor = pay.pix.cria?.valor || parseMoney(campo.value);
  if (!valor) return toast('Informe o valor do Pix.', 'warn');
  openModal({ title: 'Gerar cobrança no Mercado Pago', size: 'sm', html: `<form data-form="pixIntegrado" data-id="${id}" data-valor="${valor}"><div class="modal-b">
    <p>Valor da cobrança <b>${brl(valor)}</b>. Os dados do pagador serão enviados ao Mercado Pago.</p>
    ${fld('E-mail do pagador', 'email', '', 'c12', 'type="email" required maxlength="250" autocomplete="off" autofocus')}
    <div class="form-grid">${sel('Documento', 'tipoDocumento', ['CPF','CNPJ'], 'CPF', 'c4')}
    ${fld('Número do documento', 'documento', '', 'c8', 'required maxlength="18" inputmode="numeric" autocomplete="off"')}</div>
    </div>${foot('Criar cobrança')}</form>` });
};
FORMS.pixIntegrado = async f => {
  const atual = pay.pix;
  const botao = $('.btn.primary', f);
  botao.disabled = true;
  try {
    const id = f.dataset.id, valor = +f.dataset.valor;
    atual.cria = { id, valor };
    const c = await operarLoja('pix/criar', { id, valor, checkoutId: pdv.checkoutId, ...dadosCarrinhoPix(),
      email: f.email.value, documento: f.documento.value, tipoDocumento: f.tipoDocumento.value });
    if (atual !== pay.pix) return;
    atual.cobranca = c;
    atual.erro = '';
    closeModal(); desenharPix();
  } catch (e) { toast(e.message, 'warn'); }
  finally { botao.disabled = false; }
};
async function atualizarPixIntegrado(atual) {
  if (atual.buscando || !atual.cobranca || Date.now() - (atual.ultimaConsulta || 0) < 4500) return;
  atual.buscando = true;
  atual.ultimaConsulta = Date.now();
  try {
    const c = await operarLoja('pix/status', { id: atual.cobranca.id });
    if (atual !== pay.pix) return;
    atual.cobranca = c;
    atual.erro = '';
  } catch (e) {
    atual.erro = e.message;
  } finally {
    atual.buscando = false;
    if (atual === pay.pix) desenharPix();
  }
}
ACT.pixCobrancas = async () => {
  try {
    const { cobrancas } = await operarLoja('pix/listar');
    openModal({ title: 'Cobranças Pix sem venda', size: 'md', html: `<div class="modal-b">
      ${cobrancas.map(c => `<div class="list-item"><div class="grow"><b>${brl(c.valor)} · ${esc(PIX_ROTULOS[c.status] || c.status)}</b>
        <small>${fmtDT(c.data)}${c.provedorId ? ' · Pagamento ' + esc(c.provedorId) : ''}</small></div>
        ${['approved','pending','in_process','criando'].includes(c.status) ? `<button class="btn sm" data-act="pixRetomar" data-id="${esc(c.id)}">Consultar e vincular</button>` : ''}</div>`).join('') ||
        '<div class="empty">Nenhuma cobrança para recuperar.</div>'}</div><div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.pixRetomar = async el => {
  try {
    const c = await operarLoja('pix/status', { id: el.dataset.id, ...dadosCarrinhoPix() });
    if (!c.checkoutId || c.vendaId) return toast('A cobrança não está disponível para este carrinho.', 'warn');
    pdv.checkoutId = c.checkoutId;
    closeModal();
    if (c.status === 'criando') {
      pay.pix.cria = { id: c.id, valor: c.valor };
      ACT.pixGerar();
    } else {
      pay.pix.cobranca = c;
      pay.pix.modo = 'integrado';
      if ($('#pay-valor')) $('#pay-valor').value = moneyIn(c.valor);
      desenharPix();
    }
  } catch (e) { toast(e.message, 'warn'); }
};
function projecaoFinanceira(hoje) {
  const fim = addDays(hoje, 29);
  const parcelas = state.clientes.flatMap(c => crediarioLoja.pendencias(state.fiado, c.id)).filter(p => p.saldo > 0);
  const cartoes = resultadoLoja.recebiveisCartao(state.caixas);
  const despesas = state.despesas.filter(d => !d.pago);
  const valores = new Map();
  function acumular(data, entrada, saida) {
    if (!data || data < hoje || data > fim) return;
    const dia = valores.get(data) || { entrada: 0, saida: 0 };
    dia.entrada += entrada; dia.saida += saida;
    valores.set(data, dia);
  }
  for (const p of parcelas) acumular(p.vencimento, p.saldo, 0);
  for (const p of cartoes.agenda) acumular(p.data, p.valor, 0);
  for (const d of despesas) acumular(d.vencimento, 0, d.valor);
  const dias = [...valores.entries()].sort(([a], [b]) => a.localeCompare(b));
  const receber = sum(dias, ([, d]) => d.entrada), pagar = sum(dias, ([, d]) => d.saida);
  const atrasadas = sum(parcelas.filter(p => p.vencimento && p.vencimento < hoje), p => p.saldo);
  const semData = sum(parcelas.filter(p => !p.vencimento), p => p.saldo);
  const pagarVencido = sum(despesas.filter(d => d.vencimento && d.vencimento < hoje), d => d.valor);
  const cartoesVencidos = sum(cartoes.agenda.filter(p => p.data < hoje), p => p.valor);
  let acumulado = 0;
  return `<p class="muted">De ${fmtKey(hoje)} até ${fmtKey(fim)}. Inclui parcelas do crediário, repasses de cartão com data informada e contas a pagar no período.</p>
    <div class="grid g3">${kpi('A receber', valorPrivado(brl(receber)))}${kpi('A pagar', valorPrivado(brl(pagar)))}${kpi('Variação projetada', valorPrivado(brl(receber - pagar)), '', 'dark')}</div>
    <p class="muted mt">Crediário vencido ${valorPrivado(brl(atrasadas))} · sem vencimento ${valorPrivado(brl(semData))} · contas vencidas ${valorPrivado(brl(pagarVencido))}</p>
    <p class="muted">Cartão com repasse vencido ${valorPrivado(brl(cartoesVencidos))} · sem data ${valorPrivado(brl(cartoes.semData))} · em revisão ${valorPrivado(brl(cartoes.emRevisao))}</p>
    <div class="card mt">${dias.length ? `<table class="t"><thead><tr><th>Vencimento</th><th class="right">Entradas</th><th class="right">Saídas</th><th class="right">Variação acumulada</th></tr></thead>
    <tbody>${dias.map(([data, dia]) => {
      acumulado += dia.entrada - dia.saida;
      return `<tr><td>${fmtKey(data)}</td><td class="right num">${valorPrivado(brl(dia.entrada))}</td><td class="right num">${valorPrivado(brl(dia.saida))}</td><td class="right num">${valorPrivado(brl(acumulado))}</td></tr>`;
    }).join('')}</tbody></table>` : '<div class="empty">Sem vencimentos no período.</div>'}</div>`;
}

ACT.diagnosticoSistema = async () => {
  openModal({ title: 'Diagnóstico do sistema', size: 'md', html: `<div class="modal-b">
    <div class="list-item"><div class="grow"><b>Conexão e banco</b><small id="diag-sistema-rede" role="status">Verificando…</small></div></div>
    <div class="list-item"><div class="grow"><b>Atualizador do servidor</b><small id="diag-sistema-atualizador" role="status">${srv.on ? 'Verificando…' : 'Indisponível no modo local.'}</small></div></div>
    <div class="list-item"><div class="grow"><b>Sincronização</b><small>${srv.on ? (srv.pendente ? 'Existem alterações pendentes' : 'Nenhuma alteração pendente') : 'Modo de armazenamento local'}</small></div></div>
    <form data-form="diagnosticoLeitor" class="sect"><div class="field"><label for="diag-codigo">Capture um código com o leitor</label>
    <input id="diag-codigo" name="codigo" maxlength="100" autocomplete="off" autofocus required></div>
    <div class="row-flex"><button class="btn">Conferir leitura</button><span id="diag-sistema-leitor" role="status"></span></div></form>
    <div class="list-item"><div class="grow"><b>Impressora</b><small>Confira o cupom de teste na impressora selecionada.</small></div><button class="btn" data-act="diagnosticoImprimir">Imprimir teste</button></div>
    </div><div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
  const el = $('#diag-sistema-rede');
  if (!srv.on) { el.textContent = 'Modo local no navegador.'; return; }
  const atualizador = $('#diag-sistema-atualizador');
  api('/api/sistema-atualizacao', { signal: AbortSignal.timeout(5000) }).then(async r => {
    if (!r.ok) throw new Error('Falha na leitura.');
    const { versao, situacao, data, pronta } = await r.json();
    const texto = { agendado: 'Verificação agendada', desativado: 'Canal desativado', verificando: 'Verificação em andamento',
      falha: 'Falha na última verificação', disponivel: 'Atualização disponível', atual: 'Versão atualizada', indisponivel: 'Estado do atualizador indisponível' };
    atualizador.textContent = [versao && 'Versão ' + versao, texto[situacao], pronta, data && fmtDT(data)].filter(Boolean).join(' · ');
  }).catch(() => { atualizador.textContent = 'Não foi possível consultar o atualizador.'; });
  const inicio = performance.now();
  try {
    const r = await srvLer(false);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const { bancoId, rev } = await r.json();
    const tempo = Math.round(performance.now() - inicio);
    el.textContent = bancoId !== srv.bancoId ? 'O servidor respondeu com outro banco.' :
      `Servidor respondeu em ${tempo} ms. Revisão do banco ${rev}.`;
  } catch (e) { el.textContent = 'Falha ao consultar o servidor. ' + (e.message || ''); }
};
FORMS.diagnosticoLeitor = f => {
  const codigo = f.codigo.value.trim();
  if (!codigo) return;
  const produto = state.produtos.find(p => p.barras === codigo);
  $('#diag-sistema-leitor').textContent = codigo + (produto ? ' · ' + nomeProduto(produto) : ' · sem produto vinculado');
  f.codigo.select();
};
ACT.diagnosticoImprimir = () => printHTML('<div class="c b">Zoom PDV · Cupom de teste</div><div class="hr"></div>' +
  '<div class="c">' + esc(fmtDT(nowISO())) + '</div><div class="c">0123456789 | ÀÉÍÓÚ Ç ã</div>');

ACT.osResultado = () => {
  if (!isAdmin() || !verFinanceiro()) return toast('Ative a visualização de custos e lucro para abrir o resultado.', 'warn');
  osSync();
  const o = osDraft;
  const venda = state.vendas.find(v => v.osId === o.id && v.status === 'ok');
  const devolucoes = venda ? devolucoesDaVenda(venda.id) : [];
  const receita = venda ? venda.total - sum(devolucoes, d => d.total) : osTotais(o).total;
  const custoPecas = venda ? custoVenda(venda) - sum(devolucoes, custoDevolvido) : sum(o.pecas, p => (p.custo || 0) * p.qtd);
  const custoTrabalho = venda ? venda.custoTrabalhoOS : o.custoTrabalho;
  const semCusto = venda ? venda.itens.some(i => i.prodId && !temCustoRegistrado(i)) :
    o.pecas.some(p => !temCustoRegistrado(p));
  const temTotal = !semCusto && Number.isSafeInteger(custoTrabalho);
  const margem = receita - custoPecas - (custoTrabalho || 0);
  openModal({ title: venda ? 'Resultado da OS entregue' : 'Estimativa da OS', size: 'md', html: `<div class="modal-b" data-finance-value ${financeiroOculto()}>
    <div class="grid g2">${kpi('Receita líquida dos estornos', brl(receita))}${kpi('Custo das peças', semCusto ? 'Parcial · ' + brl(custoPecas) : brl(custoPecas))}
    ${kpi('Custo do trabalho', Number.isSafeInteger(custoTrabalho) ? brl(custoTrabalho) : 'A confirmar')}
    ${kpi('Margem após peças e trabalho', temTotal ? brl(margem) : 'A confirmar', temTotal && receita ? fmtPct(pct(margem, receita)) : '')}</div>
  </div><div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
};

ACT.relComparar = () => {
  const [inicio, fim] = periodoRange(relUI.periodo);
  const atual = relatorio(inicio, fim);
  if (atual.nd < 1) return toast('Confira as datas do relatório.', 'warn');
  const inicioAnterior = addDays(inicio, -atual.nd), fimAnterior = addDays(inicio, -1);
  const anterior = relatorio(inicioAnterior, fimAnterior);
  function tabela(titulo, a, b) {
    const chaves = [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .sort((x, y) => (a[y]?.v || 0) - (a[x]?.v || 0) || x.localeCompare(y, 'pt-BR'));
    return `<div class="sect"><h3>${titulo}</h3>${chaves.length ? `<table class="t"><thead><tr><th>${titulo}</th><th class="right">Anterior</th><th class="right">Atual</th><th class="right">Diferença</th></tr></thead>
      <tbody>${chaves.map(k => {
        const antes = b[k]?.v || 0, agora = a[k]?.v || 0;
        return `<tr><td>${esc(k)}</td><td class="right num">${brl(antes)}</td><td class="right num">${brl(agora)}</td><td class="right num">${brl(agora - antes)}</td></tr>`;
      }).join('')}</tbody></table>` : '<p class="muted">Sem registros nos períodos selecionados.</p>'}</div>`;
  }
  openModal({ title: 'Comparar vendas por período', size: 'lg', html: `<div class="modal-b">
    <p class="muted">De ${fmtKey(inicio)} a ${fmtKey(fim)}, comparado com ${fmtKey(inicioAnterior)} a ${fmtKey(fimAnterior)}.</p>
    <div class="grid g3">${kpi('Receita anterior', brl(anterior.m.fat))}${kpi('Receita atual', brl(atual.m.fat))}${kpi('Diferença', brl(atual.m.fat - anterior.m.fat))}</div>
    ${tabela('Categoria', atual.cat, anterior.cat)}
    ${tabela('Atendente · vendas antes dos estornos', atual.vend, anterior.vend)}
    </div><div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
};

ACT.relIdadeEstoque = () => {
  const hoje = dayKey();
  const entradas = new Map();
  const diaCivil = dia => Date.parse(dia + 'T00:00:00Z');
  for (const m of state.mov) {
    if (!Number.isSafeInteger(m.qtd) || m.qtd <= 0 || !Number.isFinite(Date.parse(m.data))) continue;
    const lista = entradas.get(m.prodId) || [];
    lista.push(m); entradas.set(m.prodId, lista);
  }
  const mostra = state.produtos.filter(p => p.estoque > 0).map(p => {
    const recentes = (entradas.get(p.id) || []).sort((a, b) => Date.parse(b.data) - Date.parse(a.data) || b.id - a.id);
    let faltam = p.estoque, maisAntiga = null, acima90 = 0;
    for (const m of recentes) {
      if (!faltam) break;
      const unidades = Math.min(faltam, m.qtd);
      const idade = Math.max(0, Math.floor((diaCivil(hoje) - diaCivil(dayKey(m.data))) / 86400000));
      faltam -= unidades;
      maisAntiga = idade;
      if (idade >= 90) acima90 += unidades;
    }
    return { p, faltam, maisAntiga, acima90 };
  }).sort((a, b) => b.acima90 - a.acima90 || (b.maisAntiga ?? -1) - (a.maisAntiga ?? -1) || a.p.nome.localeCompare(b.p.nome));
  openModal({ title: 'Idade estimada do estoque', size: 'lg', html: `<div class="modal-b">
    <p class="muted">Estimativa pelas entradas registradas, considerando que as unidades mais antigas saem primeiro.</p>
    ${mostra.length ? `<table class="t"><thead><tr><th>Produto</th><th class="right">Em estoque</th><th class="right">Mais antiga</th><th class="right">90 dias ou mais</th><th class="right">Sem data</th></tr></thead>
    <tbody>${mostra.map(({ p, faltam, maisAntiga, acima90 }) => `<tr><td>${esc(nomeProduto(p))}</td><td class="right">${p.estoque}</td><td class="right">${maisAntiga == null ? '—' : maisAntiga + ' dias'}</td><td class="right">${acima90}</td><td class="right">${faltam}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sem produtos em estoque.</p>'}
    </div><div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
};

ACT.relCSV = () => {
  if (!isAdmin()) return;
  const incluirFinanceiro = verFinanceiro();
  const [inicio, fim] = periodoRange(relUI.periodo);
  const r = relatorio(inicio, fim);
  const lista = [['Produto', 'Quantidade líquida', 'Receita líquida (R$)']];
  if (incluirFinanceiro) lista[0].push('Custo dos vendidos (R$)', 'Taxas rateadas (R$)', 'Resultado após taxas (R$)', 'Situação do resultado');
  const monetario = n => (n / 100).toFixed(2).replace('.', ',');
  const seguro = texto => /^[\s\u0000-\u001f]*[=+@-]/.test(texto) ? "'" + texto : texto;
  for (const produto of Object.values(r.prod).filter(p => p.prodId)) {
    const linha = [seguro(produto.nome), produto.q, monetario(produto.v)];
    if (incluirFinanceiro) {
      const parcial = produto.semCusto || produto.taxaPendente;
      const situacao = [produto.semCusto && 'Custo a confirmar', produto.taxaPendente && 'Taxas a confirmar'].filter(Boolean);
      linha.push(monetario(produto.c), monetario(produto.taxas),
        parcial ? '' : monetario(produto.v - produto.c - produto.taxas), situacao.join(' · ') || 'Apurado');
    }
    lista.push(linha);
  }
  const conteudo = lista.map(l => l.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(';')).join('\r\n');
  download(`relatorio-${inicio}-${fim}.csv`, '\uFEFF' + conteudo);
};
