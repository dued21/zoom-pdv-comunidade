'use strict';
const pelUI = {
  aba: 'buscar',
  q: '',
  tipo: '',
  base: Peliculas.indexar({ refs: [], modelos: [], pares: [] }),
  hash: '',
  lista: null,
  selecionados: new Set(),
  rel: 0,
};
const pelProdutos = () => state.produtos.filter((p) => p.pelicula);
const pelNome = (q) => pelUI.base.nomes.get(Peliculas.chave(q)) || q.trim().slice(0, 100);
const pelBotao = (acao, label, extra = '', cls = '') =>
  `<button type="button" class="btn sm ${cls}" data-act="${acao}" ${extra}>${label}</button>`;
const pelOpcoes = (itens) => itens.map((x) => `<option value="${esc(x)}"></option>`).join('');
const pelTipos = () => [...new Set([...Peliculas.tipos, ...pelProdutos().map((p) => p.pelicula.tipo)])];
const pelNomes = () => [
  ...new Set([
    ...pelUI.base.nomes.values(),
    ...pelProdutos().map((p) => p.modelo),
    ...(state.pelTestes || []).map((e) => e.modelo),
  ]),
];
const pelBadge = (r) => `<span class="zp-tag zp-${r.nivel}">${Peliculas.rotulos[r.nivel]}</span>`;
const pelSaldo = (p) =>
  estoqueBalcao(p) -
  sum(
    pdv.itens.filter((i) => i.prodId === p.id),
    (i) => i.qtd
  );
function pelCampos(p) {
  const v = p.pelicula || {};
  return `<details class="c12 zp-detalhes" ${p.pelicula ? 'open' : ''}><summary>Película de tela · compatibilidade e localização</summary>
    <div class="form-grid">${fld('Tipo de película', 'pelTipo', v.tipo, 'c4', 'list="zp-tipos" maxlength="70" placeholder="Escolha ou digite"')}
    ${fld('Localização física', 'pelLocal', v.local, 'c4', 'maxlength="100" placeholder="Ex.: Gaveta B2"')}
    ${fld('Referência da base', 'pelSku', v.sku, 'c4', 'maxlength="16" list="zp-skus" placeholder="ZP…"')}
    <datalist id="zp-tipos">${pelOpcoes(pelTipos())}</datalist>
    <datalist id="zp-skus">${[...pelUI.base.refs.values()].map((r) => `<option value="${esc(r.sku)}">${esc(r.modelo)}</option>`).join('')}</datalist></div>
    <p class="hint">Preencha Modelo abaixo com o aparelho principal. Cada tipo usa um SKU e saldo próprios. O código ZP vincula as sugestões da base.</p></details>`;
}
function pelDados(data, d, antes) {
  if (
    !d.pelTipo &&
    !d.pelSku &&
    !d.pelLocal &&
    !antes?.pelicula &&
    (antes || norm(data.categoria) !== 'peliculas')
  )
    return true;
  const tipo = d.pelTipo?.trim(),
    sku = (d.pelSku || '').trim().toUpperCase(),
    ref = pelUI.base.refs.get(sku);
  if (!tipo || !data.modelo || !Peliculas.chave(data.modelo) || (sku && !/^ZP\d{4}$/.test(sku))) {
    toast('Confira tipo, referência e modelo principal da película.', 'warn');
    return false;
  }
  if (ref && (Peliculas.chave(data.modelo) !== Peliculas.chave(ref.modelo) || (ref.tipo && ref.tipo !== tipo))) {
    toast('O tipo ou modelo não corresponde à referência selecionada.', 'warn');
    return false;
  }
  if (
    sku &&
    pelProdutos().some((p) => p.id !== antes?.id && p.pelicula.sku === sku && norm(p.pelicula.tipo) === norm(tipo))
  ) {
    toast('Já existe uma película desse tipo vinculada à referência.', 'warn');
    return false;
  }
  data.pelicula = { tipo, sku, local: d.pelLocal.trim() };
  return true;
}
function pelRegistrar(prodId, acao) {
  const p = prodById(prodId);
  (state.pelHistorico ||= []).push({
    id: idOperacao(),
    data: nowISO(),
    usuario: user.nome,
    prodId,
    acao,
    resumo: [p.codigo, p.nome, p.modelo, p.pelicula.tipo, p.pelicula.local, p.pelicula.sku]
      .filter(Boolean)
      .join(' · '),
  });
}
async function pelCarregar() {
  const hash = state.pelHash || '';
  if (!hash) {
    pelUI.hash = '';
    pelUI.base = Peliculas.indexar({ refs: [], modelos: [], pares: [] });
    return;
  }
  if (hash === pelUI.hash || pelUI.carregando === hash) return;
  pelUI.base = Peliculas.indexar({ refs: [], modelos: [], pares: [] });
  pelUI.hash = '';
  pelUI.carregando = hash;
  const key = 'pel-' + srv.bancoId + '-' + hash;
  try {
    let b = await idbGet(key).catch(() => null);
    if (!b || b.hash !== hash) {
      b = await operarLoja('peliculas/base');
      if (b.hash !== hash) throw Error('Base indisponível. Reimporte os arquivos no servidor.');
      await idbSet(key, b).catch(() => toast('Sem espaço para armazenar a base offline.', 'warn'));
    }
    if (hash !== state.pelHash) return;
    pelUI.base = Peliculas.indexar(b);
    pelUI.hash = hash;
    if (view === 'peliculas' && pelUI.aba === 'buscar') pelAtualizar();
    if (view === 'peliculas' && pelUI.aba === 'rel') render();
    if (view === 'pdv' && $('#pdv-grid')) $('#pdv-grid').innerHTML = pdvGrid();
  } catch (e) {
    toast(e.message, 'warn');
  } finally {
    pelUI.carregando = null;
  }
}
function pelNoCaixa(q) {
  const k = Peliculas.chave(q);
  if (
    !k ||
    (pdvUI.cat !== 'Todas' && pdvUI.cat !== 'Películas') ||
    state.produtos.some((p) => p.ativo && [p.codigo, p.barras].some((c) => c && norm(c) === norm(q)))
  )
    return null;
  const resultados = Peliculas.buscar(state, q, pelUI.base, pelSaldo).filter((r) => r.nivel !== 'sem');
  return resultados.length || (pelUI.base.nomes.has(k) && pelProdutos().length) ? resultados : null;
}
function pelGradeCaixa(lista) {
  const alvo = pelNome(pdvUI.busca);
  return (
    `<div class="zp-bar" style="grid-column:1/-1"><b>Películas · ${esc(alvo)}</b>${pelBotao('pelAbrir', 'Ver compatibilidades')}</div>` +
    (lista
      .filter((r) => r.ok)
      .map(
        (r) => `<button class="pcard" data-act="pelAdd" data-id="${r.p.id}" data-alvo="${esc(alvo)}">${pelBadge(r)}
      <span class="pn">${esc(r.p.nome)}</span><span class="ps">${esc(r.p.pelicula.tipo)} · ${esc(r.p.pelicula.local || 'Sem local')}</span>
      <span class="pp num">${r.p.precoNaVenda ? 'Digitar preço' : brl(r.p.preco)}</span><span class="ps">Disponível: ${r.q}</span></button>`
      )
      .join('') || '<div class="muted">Nenhuma película disponível.</div>')
  );
}
function pelAgendar(q) {
  clearTimeout(pelUI.timer);
  if (!q.trim()) return;
  pelUI.timer = setTimeout(() => {
    if (
      !user ||
      !['pdv', 'peliculas'].includes(view) ||
      (view === 'pdv' && !pelNoCaixa(q)) ||
      (view === 'peliculas' && pelUI.aba !== 'buscar')
    )
      return;
    pelContar(q);
  }, 850);
}
function pelContar(q) {
  clearTimeout(pelUI.timer);
  const modelo = pelNome(q);
  if (!Peliculas.chave(modelo) || (pelUI.ultima === modelo && Date.now() - pelUI.quando < 5000)) return;
  pelUI.ultima = modelo;
  pelUI.quando = Date.now();
  (state.pelBuscas ||= []).push({ id: idOperacao(), data: nowISO(), modelo });
  save({ evento: 'Consulta de película' });
}
function pelResultados() {
  const q = pelUI.q.trim(),
    alvo = pelNome(q);
  const produtos = pelProdutos();
  const itens = Peliculas.buscar(state, q, pelUI.base, pelSaldo).filter(
    (r) => !pelUI.tipo || r.p.pelicula.tipo === pelUI.tipo
  );
  const encontrados = q ? itens.filter((r) => r.nivel !== 'sem') : itens;
  const sugestoes = q
    ? [...pelUI.base.refs.values()].filter(
        (r) =>
          Peliculas.chave(r.modelo) === Peliculas.chave(q) || pelUI.base.rel.get(Peliculas.chave(q))?.has(r.sku)
      )
    : [];
  const opcoes = pelNomes()
    .filter((n) => Peliculas.chave(n).startsWith(Peliculas.chave(q)))
    .slice(0, 30);
  const alternativas = encontrados.filter((r) => r.nivel !== 'original');
  const listaVazia = !produtos.length && !q;
  const semOriginal = !encontrados.some((r) => r.nivel === 'original' && r.ok);
  const originais = encontrados.filter((r) => r.nivel === 'original');
  function secao(titulo, lista) {
    return (
      `<h3 class="zp-section">${titulo} · ${lista.length}</h3>` +
      (lista.length
        ? `<div class="zp-grid">${lista
            .slice(0, pelUI.limite || 40)
            .map((r) => {
              const p = r.p,
                v = p.pelicula,
                extra = `data-id="${p.id}" data-alvo="${esc(alvo)}"`;
              return `<article class="card zp-item"><div class="zp-bar">${pelBadge(r)}<span class="muted">${esc(p.codigo)}</span></div>
        <h3>${esc(p.nome)}</h3><div>${esc(v.tipo)} · ${esc(p.modelo)}</div>
        <div class="muted">${esc(v.local || 'Local não informado')} · ${p.ativo ? r.q + ' disponíveis' : 'Inativo · ' + p.estoque + ' un.'}</div>
        ${r.nota ? `<small class="muted">${esc(r.nota)}</small>` : ''}
        <div class="zp-bar"><b>${v.pendente ? 'Cadastro pendente' : p.precoNaVenda ? 'Preço na venda' : brl(p.preco)}</b>
        ${q && r.ok && srv.escopo !== 'estoque' ? pelBotao('pelAdd', 'Adicionar ao carrinho', extra, 'primary') : ''}</div>
        <div class="zp-actions">${pelBotao('pelDetalhe', 'Compatibilidades', extra)}
        ${isAdmin() ? pelBotao('prodEdit', 'Editar', extra) : ''}</div></article>`;
            })
            .join('')}</div>`
        : '<p class="muted">Nenhum produto nesta seção.</p>')
    );
  }
  return `<datalist id="zp-modelos">${pelOpcoes(opcoes)}</datalist>
    <div class="zp-bar"><span class="muted">${produtos.length} ${produtos.length === 1 ? 'variante' : 'variantes'} · ${pelUI.base.refs.size.toLocaleString('pt-BR')} referências · ${state.pelHash && pelUI.hash !== state.pelHash ? 'Base ainda não carregada' : 'Estoque compartilhado por SKU'}</span>
    ${q ? pelBotao('pelVincular', 'Adicionar compatibilidade') : ''}</div>
    ${
      listaVazia
        ? `<div class="card mt"><h3>Consulte um aparelho ou cadastre uma película</h3><p class="muted">Cada tipo tem seu próprio saldo. A pesquisa por um modelo compatível usa o mesmo SKU.</p></div>`
        : q
          ? `<h2>${esc(alvo)}</h2>
    ${semOriginal && alternativas.some((r) => r.ok) ? secao('Alternativas e testes', alternativas) + secao('Película original', originais) : secao('Película original', originais) + secao('Alternativas e testes', alternativas)}`
          : secao('Produtos cadastrados', itens)
    }
    ${Math.max(originais.length, alternativas.length) > (pelUI.limite || 40) ? pelBotao('pelMais', 'Mostrar mais') : ''}
    ${
      q && sugestoes.length
        ? `<details class="card mt"><summary>Referências da base · ${sugestoes.length} (não representam estoque)</summary>
      <p class="hint">Sugestões direcionais para teste. A decisão da loja aparece na ficha da variante.</p>
      ${sugestoes.map((r) => `<p>${esc(r.sku)} · ${esc(r.nome)} · PDF p. ${r.pagina}</p>`).join('')}</details>`
        : ''
    }`;
}
function pelAtualizar() {
  const el = $('#zp-results');
  if (el) el.innerHTML = pelResultados();
}
VIEWS.peliculas = {
  title: 'Películas Compatíveis',
  render() {
    const aba = isAdmin() ? pelUI.aba : 'buscar';
    return `<div class="zp"><div class="toolbar"><div class="tabs">${[
      ['buscar', 'Consultar'],
      ...(isAdmin()
        ? [
            ['importar', 'Importar'],
            ['rel', 'Relatórios'],
          ]
        : []),
    ]
      .map(
        ([k, v]) => `<button class="tab ${aba === k ? 'on' : ''}" data-act="pelAba" data-aba="${k}">${v}</button>`
      )
      .join('')}</div>
    <div class="sp"></div>${isAdmin() ? pelBotao('pelNova', '+ Nova película', '', 'primary') : ''}</div>
    ${
      aba === 'importar' && isAdmin()
        ? pelImportar()
        : aba === 'rel' && isAdmin()
          ? pelRelatorio()
          : `<div class="zp-search card">
    <input class="search" type="search" list="zp-modelos" maxlength="100" id="zp-busca" aria-label="Modelo do aparelho" data-in="pelBusca" placeholder="Modelo ou sigla · IP 13 PM, G22, RN13…" value="${esc(pelUI.q)}">
    <select data-ch="pelFiltro" aria-label="Tipo de película"><option value="">Todos os tipos</option>${pelTipos()
      .map((t) => `<option ${t === pelUI.tipo ? 'selected' : ''}>${esc(t)}</option>`)
      .join('')}</select></div>
    <div id="zp-results">${pelResultados()}</div>`
    }</div>`;
  },
  mount: pelCarregar,
};
ACT.pelNova = () =>
  prodModal(null, {
    nome: 'Película de tela',
    categoria: 'Películas',
    ativo: true,
    estoqueMin: 0,
    precoNaVenda: true,
    pelicula: { tipo: '' },
  });
ACT.pelMais = () => {
  pelUI.limite = (pelUI.limite || 40) + 40;
  pelAtualizar();
};
ACT.pelAba = (el) => {
  pelUI.aba = el.dataset.aba;
  render();
};
ACT.pelAbrir = () => {
  pelUI.q = pdvUI.busca;
  pelUI.aba = 'buscar';
  view = 'peliculas';
  render();
};
IN.pelBusca = (el) => {
  pelUI.q = el.value;
  pelUI.limite = 40;
  pelAtualizar();
  pelAgendar(el.value);
};
CH.pelFiltro = (el) => {
  pelUI.tipo = el.value;
  pelAtualizar();
};
ACT.pelAdd = (el) => {
  if (!caixaAberto()) return toast('Abra o caixa antes de vender.', 'warn');
  const alvo = el.dataset.alvo;
  const r = Peliculas.buscar(state, alvo, pelUI.base, pelSaldo).find((x) => x.p.id === +el.dataset.id);
  if (!r?.ok || srv.escopo === 'estoque') return toast('Confira o estoque e a compatibilidade.', 'warn');
  pelContar(alvo);
  if (view !== 'pdv') {
    view = 'pdv';
    pdvUI.busca = '';
    pdvUI.cat = 'Todas';
    render();
  }
  if (addToCart(r.p, 1, null, alvo) && $('#pdv-grid')) $('#pdv-grid').innerHTML = pdvGrid();
};

ACT.pelVincular = () => {
  const ps = pelProdutos();
  if (!ps.length) return toast('Cadastre a película antes de criar vínculos.', 'warn');
  openModal({
    title: 'Selecionar película',
    html: `<div class="modal-b">${ps.map((p) => `<p>${pelBotao('pelDetalhe', esc(p.codigo + ' · ' + p.nome + ' · ' + p.pelicula.tipo), `data-id="${p.id}" data-alvo="${esc(pelNome(pelUI.q))}"`)}</p>`).join('')}</div>`,
  });
};
ACT.pelDetalhe = (el) => pelDetalhe(+el.dataset.id, el.dataset.alvo);
function pelDetalhe(id, alvo) {
  const p = prodById(id),
    v = p.pelicula,
    testes = Peliculas.decisoes(state),
    nomes = new Map(pelUI.base.nomes);
  nomes.set(Peliculas.chave(p.modelo), p.modelo);
  for (const t of testes.values())
    if (t.variante === Peliculas.id(p)) nomes.set(Peliculas.chave(t.modelo), t.modelo);
  const comp = [...nomes.values()]
    .map((m) => [m, Peliculas.avaliar(p, m, pelUI.base, testes)])
    .filter(([, r]) => r.nivel !== 'sem');
  const historico = [...(state.pelTestes || []), ...(state.pelHistorico || []), ...state.mov]
    .filter((e) => e.prodId === id)
    .sort((a, b) => b.data.localeCompare(a.data));
  const r = Peliculas.avaliar(p, alvo, pelUI.base, testes);
  openModal({
    title: 'Compatibilidades',
    size: 'lg',
    html: `<form data-form="pelTeste" data-id="${id}"><div class="modal-b">
    <h3>${esc(p.nome)} · ${esc(v.tipo)}</h3><p>${esc(v.local)} · ${esc(p.codigo)} · ${esc(v.sku || 'Referência manual')}</p>
    <div class="form-grid">${fld('Aparelho testado', 'aparelho', alvo, 'c6', 'required maxlength="100" list="zp-alvos" data-in="pelAlvo"')}
    ${fld('Observação do teste', 'nota', r.manual ? r.nota : '', 'c6', 'maxlength="220" placeholder="Borda, recorte, sensor…"')}</div>
    <datalist id="zp-alvos">${pelOpcoes([...nomes.values()])}</datalist>
    <p id="zp-atual">${pelBadge(r)}</p>
    <div class="zp-actions">${[
      ['sim', 'Serviu perfeitamente'],
      ['talvez', 'Serviu com ressalvas'],
      ['nao', 'Não serviu'],
      ['base', 'Adicionar compatibilidade'],
      ['sem', 'Remover compatibilidade'],
    ]
      .map(([k, t]) =>
        pelBotao('pelDecidir', t, `data-nivel="${k}"`, k === 'sim' ? 'primary' : k === 'nao' ? 'link-danger' : '')
      )
      .join('')}</div>
    <details class="zp-detalhes mt"><summary>Modelos vinculados e testes · ${comp.length}</summary>${comp.map(([m, t]) => `<p>${pelBotao('pelEscolher', esc(m), `data-modelo="${esc(m)}"`)} ${pelBadge(t)} ${esc(t.nota || '')}</p>`).join('')}</details>
    <details class="zp-detalhes mt"><summary>Histórico · ${historico.length}</summary>${historico.map((h) => `<p>${fmtDT(h.data)} · ${esc(h.usuario || userById(h.userId)?.nome || '')} · ${esc(h.acao || h.tipo || Peliculas.rotulos[h.nivel])} ${esc(h.modelo || h.resumo || '')} ${esc(h.nota || '')} ${h.qtd ?? ''}</p>`).join('')}</details></div>
    <div class="modal-f">${pelBotao('closeModal', 'Fechar')}</div></form>`,
  });
}
FORMS.pelTeste = () => toast('Escolha o resultado do teste.', 'warn');
IN.pelAlvo = (el) => {
  const p = prodById(+el.form.dataset.id);
  const r = Peliculas.avaliar(p, el.value, pelUI.base, Peliculas.decisoes(state));
  $('#zp-atual', el.form).innerHTML = pelBadge(r);
  el.form.elements.nota.value = r.manual ? r.nota : '';
};
ACT.pelEscolher = (el) => {
  const c = el.form.elements.aparelho;
  c.value = el.dataset.modelo;
  IN.pelAlvo(c);
  c.focus();
};
ACT.pelDecidir = (el) => {
  const f = el.form,
    p = prodById(+f.dataset.id),
    modelo = pelNome(f.elements.aparelho.value);
  if (!Peliculas.chave(modelo)) return toast('Informe o aparelho.', 'warn');
  const atual = Peliculas.avaliar(p, modelo, pelUI.base, Peliculas.decisoes(state));
  if (el.dataset.nivel === 'base' && atual.nivel !== 'sem')
    return toast('Já existe uma avaliação para este modelo.', 'warn');
  (state.pelTestes ||= []).push({
    id: idOperacao(),
    data: nowISO(),
    prodId: p.id,
    variante: Peliculas.id(p),
    usuario: user.nome,
    modelo,
    nivel: el.dataset.nivel,
    nota: f.elements.nota.value.trim(),
  });
  save({ evento: 'Teste de película' });
  closeAllModals();
  pelUI.q = modelo;
  pelAtualizar();
  toast('Teste salvo para esta variante.', 'ok');
};
function pelImportar() {
  const a = pelUI.lista;
  return `<div class="card"><h3>Importar catálogo e relações</h3>
    <p class="muted">Selecione juntos o PDF de modelos, o CSV de produtos e o ZIP de relações. A prévia não altera o estoque.</p>
    <input type="file" multiple accept=".csv,.zip,.pdf" data-ch="pelArquivos" aria-label="Arquivos de películas">
    <p id="zp-aviso" role="status"></p></div>
    ${
      a
        ? `<div class="card mt"><h3>${a.refs.length} referências · ${a.total} relações · ${a.paginas} páginas</h3>
      <p class="muted">Os produtos selecionados entram inativos até a conferência. Preencha custo, preço, localização e registre a entrada. Nada será somado aos SKUs existentes.</p>
      <div class="zp-search"><input class="search" placeholder="Filtrar por SKU ou modelo" data-in="pelFiltrar" aria-label="Filtrar referências">
      <input list="zp-tipos" maxlength="70" placeholder="Tipo para os selecionados" id="zp-tipo" aria-label="Tipo para os selecionados"><datalist id="zp-tipos">${pelOpcoes(pelTipos())}</datalist></div>
      <div class="zp-actions mt">${pelBotao('pelImportar', 'Importar somente a base', 'data-so="1"')}${pelBotao('pelImportar', 'Cadastrar selecionados (0)', 'id="zp-criar"', 'primary')}</div>
      <div id="zp-previa" class="tbl-wrap mt">${pelTabelaImportacao('')}</div></div>`
        : ''
    }`;
}
function pelTabelaImportacao(q) {
  const k = Peliculas.chave(q);
  return `<table class="t"><thead><tr><th>SKU</th><th>Produto</th><th>PDF</th><th>Relações</th></tr></thead><tbody>
   ${pelUI.lista.refs
     .filter((r) => !q || Peliculas.chave(r.modelo).includes(k) || norm(r.nome + ' ' + r.sku).includes(norm(q)))
     .map(
       (r) =>
         `<tr><td><label><input type="checkbox" data-ch="pelMarcar" value="${esc(r.sku)}" ${pelUI.selecionados.has(r.sku) ? 'checked' : ''}> ${esc(r.sku)}</label></td><td>${esc(r.nome)}</td><td>${r.pagina} · ${esc(r.lista)}</td><td>${r.quantidadeRelacoes}</td></tr>`
     )
     .join('')}</tbody></table>`;
}
IN.pelFiltrar = (el) => {
  $('#zp-previa').innerHTML = pelTabelaImportacao(el.value);
};
CH.pelMarcar = (el) => {
  pelUI.selecionados[el.checked ? 'add' : 'delete'](el.value);
  $('#zp-criar').textContent = 'Cadastrar selecionados (' + pelUI.selecionados.size + ')';
};
CH.pelArquivos = async (el) => {
  const files = [...el.files];
  const ler = async (ext) => {
    const f = files.find((x) => x.name.toLowerCase().endsWith(ext));
    if (!f || f.size > 6000000) throw Error('Selecione o PDF, o CSV e o ZIP originais.');
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(',')[1]);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(f);
    });
  };
  el.disabled = true;
  $('#zp-aviso').textContent = 'Conferindo arquivos…';
  try {
    const [pdf, catalogo, zip] = await Promise.all(['.pdf', '.csv', '.zip'].map(ler));
    pelUI.lista = await operarLoja('peliculas/prever', { pdf, catalogo, zip });
    pelUI.selecionados.clear();
    render();
  } catch (e) {
    pelUI.lista = null;
    render();
    toast(e.message, 'warn');
  }
};
ACT.pelImportar = async (el) => {
  if (pelUI.salvando) return;
  const skus = el.dataset.so ? [] : [...pelUI.selecionados];
  if (!el.dataset.so && !skus.length) return toast('Selecione as referências desejadas.', 'warn');
  pelUI.salvando = true;
  el.disabled = true;
  try {
    const r = await operarLoja(
      'peliculas/importar',
      { hash: pelUI.lista.hash, skus, tipo: $('#zp-tipo').value },
      true
    );
    pelUI.aba = 'buscar';
    pelUI.lista = null;
    pelUI.q = '';
    pelUI.tipo = '';
    render();
    toast(`Base importada. ${r.criados} novos · ${r.ignorados.length} preservados.`, 'ok');
  } catch (e) {
    toast(e.message, 'warn');
  } finally {
    pelUI.salvando = false;
    el.disabled = false;
  }
};
function pelRelatorio() {
  const rel = Peliculas.relatorios(state, pelUI.base);
  const [titulo, cab, linhas] = rel[pelUI.rel];
  return `<div class="card"><div class="zp-bar"><select aria-label="Relatório de películas" data-ch="pelRel">${rel.map(([nome], i) => `<option value="${i}" ${i === pelUI.rel ? 'selected' : ''}>${nome}</option>`).join('')}</select>
    <div class="zp-actions">${['PDF', 'CSV', 'Excel'].map((t) => pelBotao('pelExportar', t, `data-formato="${t}"`)).join('')}</div></div>
    <h3 class="zp-section">${titulo} · ${linhas.length}</h3><div class="tbl-wrap">${PelExport.tabela(cab, linhas)}</div></div>`;
}
CH.pelRel = (el) => {
  pelUI.rel = +el.value;
  render();
};
ACT.pelExportar = (el) => {
  if (isAdmin()) PelExport.baixar(el.dataset.formato, ...Peliculas.relatorios(state, pelUI.base)[pelUI.rel]);
};
