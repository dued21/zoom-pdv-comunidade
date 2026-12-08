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
    <small>${esc(f.contato)}</small></div><button class="btn sm" data-act="fornecedorForm" data-id="${f.id}">Editar</button></div>`).join('') || '<div class="empty">Nenhum fornecedor.</div>'}</div>
  <div class="modal-f"><button class="btn primary" data-act="fornecedorForm">Novo fornecedor</button><button class="btn" data-act="closeModal">Fechar</button></div>` });
ACT.fornecedorForm = el => {
  const f = state.fornecedores.find(i => i.id === el.dataset.id);
  openModal({ title: f ? 'Editar fornecedor' : 'Novo fornecedor', size: 'sm', html: `<form data-form="fornecedor" data-id="${f?.id || ''}">
    <div class="modal-b">${fld('Nome *', 'nome', f?.nome, 'c12', 'required maxlength="100" autofocus')}
    ${fld('Contato', 'contato', f?.contato, 'c12', 'maxlength="120"')}</div>${foot('Salvar fornecedor')}</form>` });
};
FORMS.fornecedor = async f => {
  try {
    await operarLoja('fornecedor', { id: f.dataset.id || null, nome: f.nome.value, contato: f.contato.value }, true);
    closeAllModals(); render(); ACT.fornecedoresAbrir();
  } catch (e) { toast(e.message, 'warn'); }
};

function compraLinha(p, qtd = '', custo = '') {
  return `<tr data-compra-produto="${p.id}"><td>${esc(p.nome)}</td>
    <td><input name="qtd" aria-label="Quantidade de ${esc(p.nome)}" required type="number" min="1" max="1000000" step="1" value="${qtd}"></td>
    <td><input name="custo" aria-label="Custo de ${esc(p.nome)}" ${entradaPrivada()} inputmode="decimal" autocomplete="off" required value="${esc(custo)}"></td>
    <td><button class="btn sm" type="button" data-act="compraRemover">Remover</button></td></tr>`;
}
ACT.compraNova = el => {
  if (!state.fornecedores.length) { toast('Cadastre o fornecedor do pedido.', 'warn'); return ACT.fornecedorForm({ dataset: {} }); }
  const produtos = state.produtos.filter(p => p.ativo !== false);
  const sugestoes = el.dataset.sugestao ? produtos.filter(p => p.estoque <= p.estoqueMin) : [];
  openModal({ title: 'Novo pedido de compra', size: 'lg', html: `<form data-form="compraNova" data-id="${idOperacao()}"><div class="modal-b">
    <div class="form-grid">${sel('Fornecedor', 'fornecedor', state.fornecedores.map(f => [f.id, f.nome]), '', 'c6')}
    ${sel('Adicionar produto', 'produto', [['', 'Selecione…'], ...produtos.map(p => [p.id, p.nome])], '', 'c6', 'data-ch="compraAdicionar"')}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Produto</th><th>Quantidade</th><th>Custo unitário</th><th></th></tr></thead>
      <tbody id="compra-linhas">${sugestoes.map(p => compraLinha(p, Math.max(1, p.estoqueMin * 2 - p.estoque),
        temCustoRegistrado(p) ? moneyIn(p.custo) : '')).join('')}</tbody></table></div>
    ${fld('Observação', 'obs', '', 'c12', 'maxlength="160"')}</div>${foot('Registrar pedido')}</form>` });
};
CH.compraAdicionar = el => {
  const p = state.produtos.find(p => p.id === +el.value);
  if (p && !$(`[data-compra-produto="${p.id}"]`)) $('#compra-linhas').insertAdjacentHTML('beforeend',
    compraLinha(p, 1, temCustoRegistrado(p) ? moneyIn(p.custo) : ''));
  el.value = '';
};
ACT.compraRemover = el => el.closest('tr').remove();
const custoDigitado = valor => {
  const txt = valor.trim();
  return /^\d+(?:[,.]\d{1,2})?$|^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(txt) ? parseMoney(txt) : null;
};
const lerCompra = f => $$('tr[data-compra-produto]', f).map(row => ({ prodId: +row.dataset.compraProduto,
  qtd: Number($('[name="qtd"]', row).value), custo: custoDigitado($('[name="custo"]', row).value) })).filter(l => l.qtd > 0);
FORMS.compraNova = async f => {
  try {
    const { registro } = await operarLoja('compras/criar', { id: f.dataset.id, fornecedorId: f.fornecedor.value,
      linhas: lerCompra(f), obs: f.obs.value }, true);
    closeAllModals(); render(); ACT.compraDetalhe({ dataset: { id: registro.id } });
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.compraDetalhe = el => {
  const p = state.pedidosCompra.find(pedido => pedido.id === el.dataset.id);
  if (!p) return;
  const aberto = ['Aberto', 'Parcial'].includes(p.status);
  openModal({ title: 'Pedido de compra nº ' + p.numero, size: 'lg', html: `<div class="modal-b">
    <p><b>${esc(p.fornecedorNome)}</b> · ${esc(p.status)}</p>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Produto</th><th>Pedido</th><th>Recebido</th><th>Custo unitário</th></tr></thead>
    <tbody>${p.linhas.map(l => `<tr><td>${esc(l.nome)}</td><td>${l.qtd}</td><td>${l.recebido}</td><td>${valorPrivado(brl(l.custo))}</td></tr>`).join('')}</tbody></table></div>
    ${p.entregas.length ? `<h3>Entregas</h3><ul>${p.entregas.map(e => `<li>${fmtDT(e.data)}${e.nota ? ' · Nota ' + esc(e.nota) : ''} ·
      ${e.linhas.map(l => `${l.qtd} × ${esc(l.nome)}`).join(', ')}</li>`).join('')}</ul>` : ''}</div>
    <div class="modal-f"><button class="btn" data-act="compraCopiar" data-id="${p.id}">Copiar pedido</button>
    ${aberto ? `<button class="btn link-danger" data-act="compraCancelar" data-id="${p.id}">Cancelar saldo</button>
    <button class="btn primary" data-act="compraReceber" data-id="${p.id}">Registrar entrega</button>` : ''}
    <button class="btn" data-act="closeModal">Fechar</button></div>` });
};
ACT.compraCopiar = async el => {
  const p = state.pedidosCompra.find(pedido => pedido.id === el.dataset.id);
  if (!p) return;
  const texto = [`Pedido nº ${p.numero} · ${p.fornecedorNome}`, ...p.linhas.map(l => `${l.qtd} × ${l.nome}`), p.obs].filter(Boolean).join('\n');
  toast(await copiarTexto(texto) ? 'Pedido copiado.' : 'Não foi possível copiar.', 'ok');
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
    <div class="modal-b">${fld('Número da nota', 'nota', '', 'c12', 'maxlength="70"')}
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Produto</th><th>Faltam</th><th>Recebido agora</th><th>Custo unitário da entrada</th></tr></thead>
    <tbody>${p.linhas.filter(l => l.recebido < l.qtd).map(l => `<tr data-compra-produto="${l.prodId}"><td>${esc(l.nome)}</td><td>${l.qtd - l.recebido}</td>
      <td><input aria-label="Receber ${esc(l.nome)}" name="qtd" type="number" min="0" max="${l.qtd - l.recebido}" step="1" value="0"></td>
      <td><input aria-label="Custo da entrada de ${esc(l.nome)}" name="custo" ${entradaPrivada()} inputmode="decimal" autocomplete="off" value="${moneyIn(l.custo)}"></td></tr>`).join('')}
    </tbody></table></div></div>${foot('Registrar recebimento')}</form>` });
};
FORMS.compraReceber = async f => {
  try {
    await operarLoja('compras/receber', { id: f.dataset.id, pedidoId: f.dataset.pedido, nota: f.nota.value, linhas: lerCompra(f) }, true);
    closeAllModals(); render(); toast('Recebimento registrado no estoque.', 'ok');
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
