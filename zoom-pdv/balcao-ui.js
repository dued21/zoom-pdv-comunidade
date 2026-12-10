/* global $, ACT, FORMS, pdv, newCart, srv, user, state, esc, uid, fmtDT, foot, fld, toast, render, renderCart, view, operarLoja, openModal, closeAllModals, confirmDialog, osDraft, osPersist, osRerender */
'use strict';

function chaveRascunhoBalcao() {
  return 'zoom-pdv-carrinho:' + (srv.bancoId || 'local') + ':' + user?.id;
}
function salvarRascunhoBalcao() {
  if (!user) return;
  try {
    const chave = chaveRascunhoBalcao();
    if (pdv.itens.length || pdv.clienteId) sessionStorage.setItem(chave, JSON.stringify(custosDoOperador() ? pdv : custoEstoque.semCustos(pdv)));
    else sessionStorage.removeItem(chave);
  } catch { /* O modo offline ainda pode guardar o atendimento no navegador enquanto a aba está aberta. */ }
}
function restaurarRascunhoBalcao() {
  if (!user || pdv.itens.length) return;
  try {
    const chave = chaveRascunhoBalcao();
    const r = JSON.parse(sessionStorage.getItem(chave) || 'null');
    if (!r || !Array.isArray(r.itens) || !/^[a-f0-9]{32}$/.test(r.checkoutId || '')) return;
    if (state.vendas.some(v => v.checkoutId === r.checkoutId)) {
      sessionStorage.removeItem(chave);
      return;
    }
    pdv = custosDoOperador() ? r : custoEstoque.semCustos(r);
    if (pdv !== r) salvarRascunhoBalcao();
  } catch { }
}
ACT.carrinhoGuardar = () => {
  if (!pdv.itens.length) return toast(traduzirTexto("Adicione os itens primeiro."), 'warn');
  openModal({ title: traduzirTexto("Guardar atendimento"), size: 'sm', html: `<form data-form="guardarCarrinho"><div class="modal-b">
    ${fld(traduzirTexto("Nome para identificar na lista"), 'nome', '', 'c12', 'maxlength="80" autofocus')}
    <label class="chk"><input type="checkbox" name="reservar"> ${traduzirTextoHtml("Reservar os produtos por 24 horas")}</label>
    </div>${foot(traduzirTexto("Guardar carrinho"))}</form>` });
};
FORMS.guardarCarrinho = async f => {
  const botao = $('.btn.primary', f);
  botao.disabled = true;
  try {
    await operarLoja('carrinhos/guardar', { nome: f.nome.value, reservar: f.reservar.checked, carrinho: pdv }, true);
    pdv = newCart(); salvarRascunhoBalcao(); closeAllModals(); render();
    toast(traduzirTexto("Carrinho guardado no servidor."), 'ok');
  } catch (e) { toast(e.message, 'warn'); }
  finally { botao.disabled = false; }
};
ACT.carrinhosAbrir = async () => {
  try {
    const { registros } = await operarLoja('carrinhos/listar');
    openModal({ title: traduzirTexto("Carrinhos em espera"), size: 'md', html: `<div class="modal-b">${registros.map(c =>
      `<div class="list-item"><div class="grow"><b>${esc(c.nome)}</b><small>${fmtDT(c.data)} · ${c.qtd} un. ·
        ${c.reservado ? 'estoque reservado' : 'sem reserva'}${c.status === 'em atendimento' ? ' · em atendimento' : ''}</small></div>
        <button class="btn sm" data-act="carrinhoRetomar" data-id="${esc(c.id)}">${traduzirTextoHtml("Retomar")}</button>
        <button class="btn sm link-danger" data-act="carrinhoDescartar" data-id="${esc(c.id)}">${traduzirTextoHtml("Descartar")}</button></div>`).join('') ||
      ("<div class=\"empty\">" + traduzirTextoHtml("Nenhum carrinho em espera.") + "</div>")}</div><div class="modal-f"><button class="btn" data-act="closeModal">${traduzirTextoHtml("Fechar")}</button></div>` });
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.carrinhoRetomar = async el => {
  if (pdv.itens.length && pdv.checkoutId !== el.dataset.id) return toast(traduzirTexto("Guarde ou conclua o carrinho atual primeiro."), 'warn');
  try {
    const { registro } = await operarLoja('carrinhos/retomar', { id: el.dataset.id }, true);
    pdv = { ...registro.carrinho, guardado: true, itens: registro.carrinho.itens.map(i => ({ ...i, key: uid() })) };
    salvarRascunhoBalcao(); closeAllModals(); view = 'pdv'; render();
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.carrinhoDescartar = async el => {
  if (!await confirmDialog(traduzirTexto("Descartar o carrinho e liberar os produtos reservados?"), { ok: 'Descartar', danger: true })) return;
  try {
    await operarLoja('carrinhos/descartar', { id: el.dataset.id }, true);
    if (pdv.checkoutId === el.dataset.id) { pdv = newCart(); salvarRascunhoBalcao(); }
    closeAllModals(); render(); toast(traduzirTexto("Carrinho descartado."), 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.reservarPecasOS = async el => {
  const liberar = el.dataset.liberar === '1';
  const o = liberar ? osDraft : await osPersist();
  if (!o?.id) return;
  el.disabled = true;
  try {
    await operarLoja('reserva/os', { osId: o.id, liberar }, true);
    osRerender(); toast(liberar ? 'Reserva de peças liberada.' : 'Peças reservadas por 24 horas.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
  finally { el.disabled = false; }
};
const estoqueRelatorios3u = new WeakMap();
const estoqueBotaoRelatorio3u = acao => `<button class="btn sm" type="button" data-act="estoqueEscolherRelatorio3u">${traduzirTextoHtml('Importar TXT do 3uTools')}</button>
  <input type="file" data-ch="${acao}" accept=".txt,text/plain" hidden>`;
ACT.estoqueEscolherRelatorio3u = el => el.nextElementSibling.click();
async function estoqueLerRelatorio3u(input) {
  try {
    const relatorio = await lerRelatorio3u(input);
    if (!relatorio || !input.isConnected || input.closest('.saindo')) return null;
    const a = relatorio.aparelho;
    if (!a.serial && !a.imei && !a.imei2) {
      const entrada = await promptDialog(traduzirTextoHtml('Identificar a unidade'),
        traduzirTextoHtml('Informe o IMEI ou número de série da unidade.'), { ok: traduzirTextoHtml('Continuar') });
      if (entrada === null || !input.isConnected || input.closest('.saindo')) return null;
      const numero = entrada.trim().toUpperCase();
      if (dgImeiValido(numero)) a.imei = numero;
      else if (/^[A-Z0-9]{6,20}$/.test(numero) && !/^\d{15}$/.test(numero)) a.serial = numero;
      else throw new Error('IMEI ou número de série inválido.');
    }
    return relatorio;
  } catch (e) {
    toast(traduzirTexto(e.message), 'warn');
    return null;
  }
}
CH.produtoRelatorio3u = async input => {
  const f = input.form;
  if (f.dataset.salvando) return;
  const r = await estoqueLerRelatorio3u(input);
  if (!r || !await confirmDialog(`${traduzirTextoHtml('O produto será cadastrado com uma unidade identificada.')}<br><br>${previaRelatorio3u(r)}${pecasRelatorio3u(r.pecas)}`,
    { title: traduzirTextoHtml('Revisar relatório do 3uTools'), ok: traduzirTextoHtml('Preencher ficha') })) return;
  if (!f.isConnected || f.closest('.saindo') || f.dataset.salvando) return;
  const a = r.aparelho;
  const capacidade = a.capacidadeGB ? a.capacidadeGB + ' GB' : '';
  if (!f.nome.value.trim() || f.nome.value === f.nome.dataset.sugerido) {
    f.nome.value = f.nome.dataset.sugerido = [a.modelo, capacidade].filter(Boolean).join(' ');
  }
  f.marca.value = a.marca;
  f.modelo.value = a.modelo;
  if (!f.corVariacao.value) f.corVariacao.value = (a.cor || '').slice(0, 40);
  if (!f.capacidadeVariacao.value) f.capacidadeVariacao.value = capacidade;
  const categoria = [...f.categoria.options].find(o => norm(o.value) === (a.tipo === 'Tablet' ? 'tablets' : 'smartphones'));
  if (categoria && f.categoria.selectedIndex === 0) f.categoria.value = categoria.value;
  f.imei.checked = true;
  f.imei.disabled = true;
  f.estoque.value = '1';
  f.estoque.readOnly = true;
  if (f.seminovoBateria) {
    for (const [campo, valor] of [['seminovoImei', a.imei], ['seminovoSerial', a.serial], ['seminovoBateria', a.bateriaSaude]]) {
      f[campo].value = valor ?? '';
      f[campo].readOnly = valor != null;
    }
  }
  estoqueRelatorios3u.set(f, { ...a, icloud: r.icloud?.status, pecas: r.pecas });
  const pecas = $('[data-prod-pecas-3u]', f);
  pecas.innerHTML = pecasRelatorio3u(r.pecas);
  pecas.hidden = false;
  const resumo = $('[data-resumo-relatorio]', f);
  resumo.textContent = [traduzirTexto('Relatório pronto para salvar com uma unidade.'), (a.imei || a.serial || a.imei2),
    a.bateriaSaude != null ? `${traduzirTexto('Saúde da bateria')} ${a.bateriaSaude}%` : ''].filter(Boolean).join(' · ');
  resumo.hidden = false;
  $('[data-act="prodLimparRelatorio3u"]', f).hidden = false;
};
ACT.prodLimparRelatorio3u = el => {
  const f = el.form;
  if (f.dataset.salvando) return;
  estoqueRelatorios3u.delete(f);
  if (f.seminovoBateria) {
    for (const campo of ['seminovoImei', 'seminovoSerial', 'seminovoBateria']) {
      if (f[campo].readOnly) f[campo].value = '';
      f[campo].readOnly = false;
    }
  } else {
    f.imei.disabled = false;
    f.estoque.readOnly = false;
    f.estoque.value = '0';
  }
  $('[data-resumo-relatorio]', f).hidden = true;
  $('[data-prod-pecas-3u]', f).hidden = true;
  el.hidden = true;
};
ACT.seriesAbrir = el => {
  const p = state.produtos.find(p => p.id === +el.dataset.id);
  if (!p?.imei) return;
  const unidades = state.unidadesSeriais.filter(u => u.prodId === p.id);
  openModal({ title: traduzirTexto("IMEI e séries em estoque"), size: 'lg', html: `<form data-form="seriesCadastro" data-id="${p.id}"><div class="modal-b">
    <p><b>${esc(nomeProduto(p))}</b> · ${unidades.filter(u => u.status === 'em estoque').length} identificada(s) de ${p.estoque} em estoque</p>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>${traduzirTextoHtml("IMEI ou série")}</th><th>${traduzirTextoHtml("Situação")}</th><th>${traduzirTextoHtml("Atualização")}</th><th></th></tr></thead><tbody>${unidades.map(u =>
      `<tr><td>${esc(u.id)}</td><td>${esc(u.status)}</td><td>${fmtDT(u.atualizadaEm || u.data)}</td>
      <td>${u.relatorio3u || u.fichaSeminovo ? `<button type="button" class="btn sm" data-act="serieVerRelatorio" data-numero="${esc(u.id)}">${traduzirTextoHtml(u.fichaSeminovo ? 'Ver ficha' : 'Ver relatório')}</button>` : ''}
      ${u.status === 'em estoque' ? `<button type="button" class="btn sm" data-act="seriePerda" data-prod="${p.id}" data-numero="${esc(u.id)}">${traduzirTextoHtml("Registrar perda")}</button>` : ''}</td></tr>`).join('') ||
      ("<tr><td colspan=\"4\">" + traduzirTextoHtml("Nenhuma unidade identificada.") + "</td></tr>")}</tbody></table></div>
    <div class="field"><label for="estoque-series">${traduzirTextoHtml("Novos números, um por linha")}</label>
      <textarea id="estoque-series" name="numeros" rows="4" required></textarea></div>
    ${estoqueBotaoRelatorio3u('serieRelatorio3u')}
    </div>${foot(traduzirTexto("Cadastrar séries"))}</form>` });
};
CH.serieRelatorio3u = async input => {
  const f = input.form, prodId = +f.dataset.id;
  const r = await estoqueLerRelatorio3u(input);
  if (!r) return;
  const p = prodById(prodId);
  if (!p) return;
  openModal({ title: traduzirTextoHtml('Revisar relatório do 3uTools'), size: 'sm', html: `
    <form data-form="serieImportar3u" data-id="${prodId}"><div class="modal-b">
      <p><b>${esc(nomeProduto(p))}</b></p><p>${previaRelatorio3u(r)}</p>${pecasRelatorio3u(r.pecas)}
      <div class="form-grid">${sel(traduzirTextoHtml('Movimento'), 'movimento', [
        ['entrada', traduzirTexto('Dar entrada de uma unidade')], ['vincular', traduzirTexto('Identificar unidade que já está no estoque')],
      ], 'entrada', 'c12')}${moneyFld(traduzirTextoHtml('Custo unit. (opcional)'), 'custo', 0, 'c12')}</div>
    </div>${foot(traduzirTexto('Salvar relatório'))}</form>`,
    onOpen: bg => estoqueRelatorios3u.set($('form', bg), { ...r.aparelho, icloud: r.icloud?.status, pecas: r.pecas }) });
};
FORMS.serieImportar3u = async f => {
  if (f.dataset.salvando) return;
  const prodId = +f.dataset.id, relatorio = estoqueRelatorios3u.get(f);
  const darEntrada = f.movimento.value === 'entrada';
  const valor = darEntrada ? f.custo.value.trim() : '';
  const custo = valor ? parseMoney(valor) : null;
  if (valor && (!/^(?:\d+(?:[,.]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})$/.test(valor) || !Number.isSafeInteger(custo))) {
    return toast(traduzirTexto('Informe um custo válido.'), 'warn');
  }
  f.dataset.salvando = '1';
  try {
    const resposta = await operarLoja('series/importar-3utools', { prodId, relatorio, darEntrada, custo }, true);
    if (f.isConnected && !f.closest('.saindo')) {
      closeModal(); closeModal(); ACT.seriesAbrir({ dataset: { id: prodId } });
    }
    render();
    toast(traduzirTexto(resposta.darEntrada ? 'Unidade adicionada ao estoque.' : 'Relatório vinculado à unidade.'), 'ok');
  } catch (e) { toast(traduzirTexto(e.message), 'warn'); }
  finally { delete f.dataset.salvando; }
};
ACT.serieVerRelatorio = el => {
  const unidade = state.unidadesSeriais.find(u => u.id === el.dataset.numero);
  const r = unidade?.relatorio3u, f = unidade?.fichaSeminovo;
  if (!r && !f) return;
  const condicoes = { excelente: 'Excelente', bom: 'Bom', regular: 'Regular', avaria: 'Com avaria' };
  const { em, icloud, pecas, ...aparelho } = r || {};
  const linhas = f ? [
    f.condicao && [traduzirTexto('Condição física'), traduzirTexto(condicoes[f.condicao])],
    f.imei && ['IMEI', f.imei],
    f.serial && [traduzirTexto('Número de série'), f.serial],
    f.bateriaSaude != null && [traduzirTexto('Saúde da bateria (informada na loja)'), f.bateriaSaude + '%'],
    f.fornecedorNome && isAdmin() && ['Fornecedor', f.fornecedorNome],
    f.custoAquisicao != null && isAdmin() && ['Custo de aquisição', verFinanceiro() ? brl(f.custoAquisicao) : '••••'],
    f.testes && ['Testes feitos na loja', f.testes],
    f.obs && [traduzirTexto('Avarias e acessórios inclusos'), f.obs],
  ].filter(Boolean) : [];
  openModal({ title: traduzirTextoHtml(f ? 'Ficha do seminovo' : 'Relatório do 3uTools'), size: 'md', html: `
    <div class="modal-b">${linhas.length ? `<p>${linhas.map(([k, v]) => `${esc(k)} · <b>${esc(v)}</b>`).join('<br>')}</p>` : ''}
    ${f?.fotos?.length ? `<div class="row-flex">${f.fotos.map(nome => fotoTag(nome, 'grande')).join('')}</div>` : ''}
    ${r ? `<p>${previaRelatorio3u({ aparelho, icloud: icloud ? { status: icloud } : null })}</p>${pecasRelatorio3u(pecas)}
    <p class="muted small">${traduzirTextoHtml('Registro salvo em')} ${fmtDT(em)}.</p>` : ''}</div>` });
};
FORMS.seriesCadastro = async f => {
  const id = +f.dataset.id;
  try {
    await operarLoja('series/cadastrar', { prodId: id, numeros: f.numeros.value.split(/\s+/).filter(Boolean) }, true);
    closeModal(); ACT.seriesAbrir({ dataset: { id } });
    toast(traduzirTexto("Séries registradas."), 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.seriePerda = async el => {
  const motivo = await promptDialog(traduzirTexto("Baixar unidade"), 'Motivo da perda ou avaria *', { ok: 'Baixar unidade', danger: true });
  if (!motivo?.trim()) return;
  try {
    await operarLoja('series/perda', { numero: el.dataset.numero, motivo }, true);
    closeModal(); ACT.seriesAbrir({ dataset: { id: el.dataset.prod } });
    toast(traduzirTexto("Unidade baixada."), 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
function revisarCobrancaCrediario(el) {
  const c = cliById(+el.dataset.id);
  if (!c?.telefone) return toast(traduzirTexto("Cadastre o telefone do cliente."), 'warn');
  const parcelas = crediarioLoja.pendencias(state.fiado, c.id).filter(p => p.saldo > 0 && p.vencimento && p.vencimento <= dayKey());
  const vencimentos = parcelas.length ? '\n' + parcelas.map(p => `${fmtKey(p.vencimento)} · ${brl(p.saldo)}`).join('\n') : '';
  const msg = `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${state.config.loja.nome}. Seu saldo no crediário é de ${brl(saldoFiado(c.id))}.${vencimentos}\nSe precisar, fale com a gente para combinar o pagamento.`;
  openModal({ title: traduzirTexto("Revisar cobrança"), size: 'md', html: `<form data-form="cliCobrarRevisada" data-id="${c.id}"><div class="modal-b">
    ${area(traduzirTexto("Mensagem de cobrança"), 'mensagem', msg, 'c12', 'required rows="7" maxlength="2000"')}
    </div>${foot(traduzirTexto("Abrir no WhatsApp"))}</form>` });
}
FORMS.cliCobrarRevisada = f => {
  const c = cliById(+f.dataset.id);
  if (c?.telefone && f.mensagem.value.trim()) whats(c.telefone, f.mensagem.value.trim());
};
