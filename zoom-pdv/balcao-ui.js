/* global $, ACT, FORMS, pdv, newCart, srv, user, state, esc, uid, fmtDT, foot, fld, toast, render, renderCart, view, operarLoja, openModal, closeAllModals, confirmDialog, osDraft, osPersist, osRerender */
'use strict';

function chaveRascunhoBalcao() {
  return 'zoom-pdv-carrinho:' + (srv.bancoId || 'local') + ':' + user?.id;
}
function salvarRascunhoBalcao() {
  if (!user) return;
  try {
    const chave = chaveRascunhoBalcao();
    if (pdv.itens.length || pdv.clienteId) sessionStorage.setItem(chave, JSON.stringify(pdv));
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
    pdv = r;
  } catch { }
}
ACT.carrinhoGuardar = () => {
  if (!pdv.itens.length) return toast('Adicione os itens primeiro.', 'warn');
  openModal({ title: 'Guardar atendimento', size: 'sm', html: `<form data-form="guardarCarrinho"><div class="modal-b">
    ${fld('Nome para identificar na lista', 'nome', '', 'c12', 'maxlength="80" autofocus')}
    <label class="chk"><input type="checkbox" name="reservar"> Reservar os produtos por 24 horas</label>
    </div>${foot('Guardar carrinho')}</form>` });
};
FORMS.guardarCarrinho = async f => {
  const botao = $('.btn.primary', f);
  botao.disabled = true;
  try {
    await operarLoja('carrinhos/guardar', { nome: f.nome.value, reservar: f.reservar.checked, carrinho: pdv }, true);
    pdv = newCart(); salvarRascunhoBalcao(); closeAllModals(); render();
    toast('Carrinho guardado no servidor.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
  finally { botao.disabled = false; }
};
ACT.carrinhosAbrir = async () => {
  try {
    const { registros } = await operarLoja('carrinhos/listar');
    openModal({ title: 'Carrinhos em espera', size: 'md', html: `<div class="modal-b">${registros.map(c =>
      `<div class="list-item"><div class="grow"><b>${esc(c.nome)}</b><small>${fmtDT(c.data)} · ${c.qtd} un. ·
        ${c.reservado ? 'estoque reservado' : 'sem reserva'}${c.status === 'em atendimento' ? ' · em atendimento' : ''}</small></div>
        <button class="btn sm" data-act="carrinhoRetomar" data-id="${esc(c.id)}">Retomar</button>
        <button class="btn sm link-danger" data-act="carrinhoDescartar" data-id="${esc(c.id)}">Descartar</button></div>`).join('') ||
      '<div class="empty">Nenhum carrinho em espera.</div>'}</div><div class="modal-f"><button class="btn" data-act="closeModal">Fechar</button></div>` });
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.carrinhoRetomar = async el => {
  if (pdv.itens.length && pdv.checkoutId !== el.dataset.id) return toast('Guarde ou conclua o carrinho atual primeiro.', 'warn');
  try {
    const { registro } = await operarLoja('carrinhos/retomar', { id: el.dataset.id }, true);
    pdv = { ...registro.carrinho, guardado: true, itens: registro.carrinho.itens.map(i => ({ ...i, key: uid() })) };
    salvarRascunhoBalcao(); closeAllModals(); view = 'pdv'; render();
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.carrinhoDescartar = async el => {
  if (!await confirmDialog('Descartar o carrinho e liberar os produtos reservados?', { ok: 'Descartar', danger: true })) return;
  try {
    await operarLoja('carrinhos/descartar', { id: el.dataset.id }, true);
    if (pdv.checkoutId === el.dataset.id) { pdv = newCart(); salvarRascunhoBalcao(); }
    closeAllModals(); render(); toast('Carrinho descartado.', 'ok');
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
ACT.seriesAbrir = el => {
  const p = state.produtos.find(p => p.id === +el.dataset.id);
  if (!p?.imei) return;
  const unidades = state.unidadesSeriais.filter(u => u.prodId === p.id);
  openModal({ title: 'IMEI e séries em estoque', size: 'lg', html: `<form data-form="seriesCadastro" data-id="${p.id}"><div class="modal-b">
    <p><b>${esc(nomeProduto(p))}</b> · ${unidades.filter(u => u.status === 'em estoque').length} identificada(s) de ${p.estoque} em estoque</p>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>IMEI ou série</th><th>Situação</th><th>Atualização</th><th></th></tr></thead><tbody>${unidades.map(u =>
      `<tr><td>${esc(u.id)}</td><td>${esc(u.status)}</td><td>${fmtDT(u.atualizadaEm || u.data)}</td>
      <td>${u.status === 'em estoque' ? `<button type="button" class="btn sm" data-act="seriePerda" data-prod="${p.id}" data-numero="${esc(u.id)}">Registrar perda</button>` : ''}</td></tr>`).join('') ||
      '<tr><td colspan="4">Nenhuma unidade identificada.</td></tr>'}</tbody></table></div>
    <div class="field"><label for="estoque-series">Novos números, um por linha</label>
      <textarea id="estoque-series" name="numeros" rows="4" required></textarea></div>
    </div>${foot('Cadastrar séries')}</form>` });
};
FORMS.seriesCadastro = async f => {
  const id = +f.dataset.id;
  try {
    await operarLoja('series/cadastrar', { prodId: id, numeros: f.numeros.value.split(/\s+/).filter(Boolean) }, true);
    closeModal(); ACT.seriesAbrir({ dataset: { id } });
    toast('Séries registradas.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
ACT.seriePerda = async el => {
  const motivo = await promptDialog('Baixar unidade', 'Motivo da perda ou avaria *', { ok: 'Baixar unidade', danger: true });
  if (!motivo?.trim()) return;
  try {
    await operarLoja('series/perda', { numero: el.dataset.numero, motivo }, true);
    closeModal(); ACT.seriesAbrir({ dataset: { id: el.dataset.prod } });
    toast('Unidade baixada.', 'ok');
  } catch (e) { toast(e.message, 'warn'); }
};
function revisarCobrancaCrediario(el) {
  const c = cliById(+el.dataset.id);
  if (!c?.telefone) return toast('Cadastre o telefone do cliente.', 'warn');
  const parcelas = crediarioLoja.pendencias(state.fiado, c.id).filter(p => p.saldo > 0 && p.vencimento && p.vencimento <= dayKey());
  const vencimentos = parcelas.length ? '\n' + parcelas.map(p => `${fmtKey(p.vencimento)} · ${brl(p.saldo)}`).join('\n') : '';
  const msg = `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${state.config.loja.nome}. Seu saldo no crediário é de ${brl(saldoFiado(c.id))}.${vencimentos}\nSe precisar, fale com a gente para combinar o pagamento.`;
  openModal({ title: 'Revisar cobrança', size: 'md', html: `<form data-form="cliCobrarRevisada" data-id="${c.id}"><div class="modal-b">
    ${area('Mensagem de cobrança', 'mensagem', msg, 'c12', 'required rows="7" maxlength="2000"')}
    </div>${foot('Abrir no WhatsApp')}</form>` });
}
FORMS.cliCobrarRevisada = f => {
  const c = cliById(+f.dataset.id);
  if (c?.telefone && f.mensagem.value.trim()) whats(c.telefone, f.mensagem.value.trim());
};
