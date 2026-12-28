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
    ...pelProdutos().map((p) => p.modelo).filter(Boolean),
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
    ${v.unitaria ? chk('Saldo provisório até a contagem física', 'saldoProvisorio', p.saldoProvisorio, 'c12') : ''}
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
  const unitaria = antes?.pelicula?.unitaria && !sku && !data.modelo;
  if (!tipo || (!unitaria && !Peliculas.chave(data.modelo)) || (sku && !/^ZP\d{4}$/.test(sku))) {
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
  data.pelicula = { tipo, sku, local: d.pelLocal.trim(), ...(unitaria && { unitaria: true }) };
  return true;
}
function pelRegistrar(prodId, acao) {
  const p = prodById(prodId);
  state.categorias ||= [];
  if (p.categoria && !state.categorias.includes(p.categoria)) state.categorias.push(p.categoria);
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
  const key = 'pel-complemento-1-' + srv.bancoId + '-' + hash;
  try {
    let b = await idbGet(key).catch(() => null);
    if (!b && !navigator.onLine) b = await idbGet('pel-a3-1-' + srv.bancoId + '-' + hash).catch(() => null);
    if (!b && !navigator.onLine) b = await idbGet('pel-' + srv.bancoId + '-' + hash).catch(() => null);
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
  return resultados.length || pelUI.base.complemento.has(k) || (pelUI.base.nomes.has(k) && pelProdutos().length)
    ? resultados
    : null;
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
const pelFamilias = [
  'Todas',
  'iPhone',
  'Galaxy',
  'Moto',
  'Redmi',
  'Poco',
  'Realme',
  'Infinix',
  'Honor',
  'Oppo',
  'Asus',
  'LG',
  'Lenovo',
  'Huawei',
  'Outros',
];
function pelFamilia(n) {
  const k = Peliculas.chave(n);
  if (/^note20[45]g$/.test(k)) return 'Galaxy';
  return (
    pelFamilias.slice(1, -1).find((f) => k.startsWith(f.toLowerCase())) ||
    (/^(edge|razr)/.test(k) ? 'Moto' : 'Outros')
  );
}
function pelAtalhos(nomes, q) {
  const chave = Peliculas.chave(q);
  const lista = nomes.filter((n) =>
    chave ? Peliculas.chave(n).includes(chave) : !pelUI.familia || pelFamilia(n) === pelUI.familia
  );
  const limite = pelUI.maxModelos || 18;
  const botao = (n) =>
    `<button type="button" class="zp-phone" data-act="pelModelo" data-modelo="${esc(n)}"><i aria-hidden="true"></i>${esc(n)}</button>`;
  const recentes = [
    ...new Set(
      [...(state.pelBuscas || [])]
        .reverse()
        .map((b) => pelUI.base.nomes.get(Peliculas.chave(b.modelo)))
        .filter(Boolean)
    ),
  ].slice(0, 5);
  const grupos = pelFamilias.slice(1).filter((f) => nomes.some((n) => pelFamilia(n) === f));
  const ordenada = [...lista].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  if (!q && !pelUI.familia) {
    const porFamilia = grupos.map((f) => ordenada.filter((n) => pelFamilia(n) === f));
    ordenada.length = 0;
    for (let i = 0; i < lista.length && ordenada.length < Math.min(limite, lista.length); i++) {
      for (const g of porFamilia) if (g[i]) ordenada.push(g[i]);
    }
  }
  return `<div class="zp-picker">
 ${!q && recentes.length ? `<div class="zp-actions"><strong>Recentes</strong>${recentes.map(botao).join('')}</div>` : ''}
 <div class="zp-bar"><h3>${q ? 'Selecione a versão exata' : 'Escolha o aparelho'}</h3><span class="muted">${lista.length.toLocaleString('pt-BR')} modelos</span></div>
 ${q ? '' : `<div class="zp-actions zp-controls">${['Todas', ...grupos].map((f) => pelBotao('pelFamilia', f, `data-familia="${f}" aria-pressed="${(pelUI.familia || 'Todas') === f}"`)).join('')}</div>`}
 <div class="zp-phones">${ordenada.slice(0, limite).map(botao).join('')}</div>
 ${lista.length > limite ? pelBotao('pelOutros', 'Ver mais modelos') : ''}
 ${!lista.length ? '<p class="muted">Modelo não encontrado. Confira a sigla ou tente outra versão.</p>' : ''}</div>`;
}
ACT.pelFamilia = (el) => {
  pelUI.familia = el.dataset.familia === 'Todas' ? '' : el.dataset.familia;
  pelUI.maxModelos = 18;
  pelAtualizar();
};
ACT.pelOutros = () => {
  pelUI.maxModelos = (pelUI.maxModelos || 18) + 36;
  pelAtualizar();
};
ACT.pelModelo = (el) => {
  const campo = $('#zp-busca');
  campo.value = el.dataset.modelo || '';
  IN.pelBusca(campo);
  if (!campo.value) campo.focus();
  else campo.scrollIntoView({ block: 'nearest' });
};
function pelFichaExtra(k) {
  const b = pelUI.base,
    ficha = b.complemento.get(k);
  if (!ficha) return '';
  const status = { FABRICANTE: 'Fabricante', CATÁLOGO: 'Catálogo', TESTAR: 'Testar', PENDENTE: 'Pendente' };
  const aviso =
    ficha.nivel === 'PENDENTE'
      ? 'Sem equivalência verificada.'
      : 'Teste a seco antes de colar. A indicação vale apenas para a marca e o tipo descritos.';
  const opcoes = [...new Set(ficha.opcoes.map(Peliculas.chave))].filter(
    (c) => c !== k && b.nomes.has(c) && b.candidatos.get(c)?.has(k)
  );
  const link = /^https:\/\//i.test(ficha.url)
    ? `<a href="${esc(ficha.url)}" target="_blank" rel="noopener noreferrer">${esc(ficha.origem)} ↗</a>`
    : esc(ficha.origem);
  return `<section class="card zp-extra" aria-label="Ficha complementar">
 <div class="zp-bar"><strong>Películas indicadas</strong><span class="zp-tag ${['FABRICANTE', 'CATÁLOGO'].includes(ficha.nivel) ? 'zp-alternativa' : ficha.nivel === 'TESTAR' ? 'zp-base' : 'zp-sem'}">${esc(status[ficha.nivel] || 'Verificar')}</span></div>
 <h3>${esc(ficha.indicacao)}</h3><p>${esc(ficha.nota)}</p>
 ${ficha.aviso ? `<p>${esc(ficha.aviso)}</p>` : ''}
 <p class="muted">${aviso}</p>
 ${opcoes.length ? `<details><summary>Consultar esses modelos · ${opcoes.length}</summary><div class="zp-actions">${opcoes.map((c) => pelBotao('pelModelo', esc(b.nomes.get(c)), `data-modelo="${esc(b.nomes.get(c))}"`)).join('')}</div></details>` : ''}
 <div class="zp-bar"><span class="muted">Complemento · pág. ${esc(String(ficha.pagina))}</span>${link}
 ${isAdmin() ? pelBotao('pelNovaExtra', 'Cadastrar película própria', `data-modelo="${esc(ficha.modelo)}"`) : ''}</div></section>`;
}
ACT.pelNovaExtra = (el) => {
  if (!isAdmin()) return;
  const modelo = el.dataset.modelo;
  prodModal(null, {
    nome: 'Película de tela - ' + modelo,
    modelo,
    categoria: 'Películas',
    ativo: false,
    estoqueMin: 0,
    precoNaVenda: true,
    pelicula: { tipo: '' },
  });
};
function pelCatalogo(q, produtos) {
  const k = Peliculas.chave(q),
    b = pelUI.base;
  const vinculados = new Set(produtos.map((p) => p.pelicula.sku).filter(Boolean));
  const niveis = ['original', 'sim', 'grupo', 'alternativa', 'base'];
  const grupos = niveis.map(() => []);
  for (const ref of b.refs.values()) {
    if (vinculados.has(ref.sku)) continue;
    const i = niveis.indexOf(Peliculas.classificar(ref, k, b));
    if (i >= 0) grupos[i].push(ref);
  }
  const total = grupos.reduce((a, g) => a + g.length, 0);
  if (!total) return '';
  const nomes = ['Original', 'Loja', 'Mesmo grupo', 'Alternativas', 'Verificar'];
  const filtro = grupos[pelUI.filtroRef]?.length ? pelUI.filtroRef : -1;
  const busca = Peliculas.chave(pelUI.refBusca);
  const linhas = grupos
    .flatMap((g, i) => g.map((ref) => ({ ref, i })))
    .filter(
      ({ ref, i }) =>
        (filtro === -1 || i === filtro) &&
        (!busca || Peliculas.chave(ref.modelo).includes(busca) || Peliculas.chave(ref.sku).includes(busca))
    );
  const limite = pelUI.maxRefs || 12;
  const tab = (i, n) =>
    pelBotao(
      'pelRefFiltro',
      (i < 0 ? 'Todas' : nomes[i]) + ' · ' + n,
      `data-ref="${i}" aria-pressed="${filtro === i}"`
    );
  return `<section id="zp-catalogo">
 <div class="zp-bar"><h3>Guia de encaixe</h3><span class="muted">Referências sem cadastro no estoque</span></div>
 ${b.grupos.has(k) ? '<p class="zp-orientacao">Verde indica o mesmo bloco da tabela. Azul vale só para o aparelho pesquisado. Teste o encaixe antes de colar.</p>' : ''}
 <div class="zp-bar"><div class="zp-actions zp-controls">${tab(-1, total)}${grupos.map((g, i) => (g.length ? tab(i, g.length) : '')).join('')}</div>
 <input type="search" id="zp-refBusca" aria-label="Filtrar películas do guia" placeholder="Filtrar por modelo ou SKU" data-in="pelRefBusca" value="${esc(pelUI.refBusca || '')}"></div>
 <div id="zp-refLista"><div class="zp-refs">${linhas
   .slice(0, limite)
   .map(
     ({ ref, i }) => `<details class="zp-ref" data-tom="${i}">
 <summary><span class="zp-ref-head"><small>${['✓ Original', '★ Loja', 'Mesmo grupo', 'Alternativa', '⚠ Verificar'][i]}</small><small>${esc(ref.sku)}</small></span>
 <strong>${esc(ref.modelo)}</strong><span>${esc(ref.tipo || 'Película de tela')} <b aria-hidden="true">＋</b></span></summary>
 <div class="zp-body">${esc(ref.nome)}<p>PDF · página ${ref.pagina}</p>
 ${i >= 2 ? (i === 4 ? esc(b.rel.get(k).get(ref.sku)[1]) + ' · ' : '') + 'Teste a borda, os sensores e a câmera antes de colar.' : i === 1 ? 'Use a versão indicada na embalagem.' : 'Modelo principal da referência.'}
 ${isAdmin() ? pelBotao('pelNovaRef', 'Cadastrar película', `data-sku="${esc(ref.sku)}"`) : ''}</div></details>`
   )
   .join('')}</div>
 ${!linhas.length ? '<p>Nenhuma referência com esse filtro.</p>' : ''}
 ${linhas.length > limite ? pelBotao('pelRefMais', 'Mostrar mais · ' + (linhas.length - limite) + ' restantes') : ''}</div></section>`;
}
ACT.pelNovaRef = (el) => {
  const r = pelUI.base.refs.get(el.dataset.sku);
  if (!r || !isAdmin()) return;

  prodModal(null, {
    nome: r.nome,
    modelo: r.modelo,
    codigo: r.sku,
    categoria: 'Películas',
    ativo: false,
    estoqueMin: 0,
    precoNaVenda: true,
    pelicula: { sku: r.sku, tipo: r.tipo },
  });
};
ACT.pelRefFiltro = (el) => {
  pelUI.filtroRef = +el.dataset.ref;
  pelUI.maxRefs = 12;
  pelAtualizar();
};
ACT.pelRefMais = () => {
  pelUI.maxRefs = (pelUI.maxRefs || 12) + 24;
  pelAtualizar();
};
IN.pelRefBusca = (el) => {
  pelUI.refBusca = el.value;
  pelUI.maxRefs = 12;
  const t = document.createElement('template');
  t.innerHTML = pelCatalogo(pelUI.q, pelProdutos());
  $('#zp-refLista').replaceWith(t.content.querySelector('#zp-refLista'));
};
function pelResultados() {
  const q = pelUI.q.trim(),
    alvo = pelNome(q);
  const produtos = pelProdutos();
  const itens = Peliculas.buscar(state, q, pelUI.base, pelSaldo).filter(
    (r) => !pelUI.tipo || r.p.pelicula.tipo === pelUI.tipo
  );
  const encontrados = q ? itens.filter((r) => r.nivel !== 'sem') : itens;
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
              return `<article class="card zp-item" data-nivel="${r.nivel}"><div class="zp-bar">${pelBadge(r)}<span class="muted">${esc(p.codigo)}</span></div>
        <h3>${esc(p.nome)}</h3><div>${esc(v.tipo)} · ${v.unitaria ? 'Por unidade' : esc(p.modelo)}</div>
        <div class="zp-gaveta">${esc(v.local || 'Local não informado')} · ${p.ativo ? r.q + (p.saldoProvisorio ? ' (provisório)' : ' disponíveis') : 'Inativo · ' + p.estoque + ' un.'}</div>
        ${r.nota ? `<small class="muted">${esc(r.nota)}</small>` : ''}
        <div class="zp-bar"><b>${v.pendente ? 'Cadastro pendente' : p.precoNaVenda ? 'Preço na venda' : brl(p.preco)}</b>
        ${q && r.ok && srv.escopo !== 'estoque' ? pelBotao('pelAdd', 'Adicionar ao carrinho', extra, 'primary') : ''}</div>
        <div class="zp-actions">${pelBotao('pelDetalhe', r.conferir ? 'Registrar teste de encaixe' : 'Compatibilidades', extra)}
        ${isAdmin() ? pelBotao('prodEdit', 'Editar', extra) : ''}</div></article>`;
            })
            .join('')}</div>`
        : '<p class="muted">Nenhum produto nesta seção.</p>')
    );
  }
  const nomes = pelNomes(),
    k = Peliculas.chave(q);
  const bloco = pelUI.base.grupos.get(k);
  const parcial =
    bloco && [...(pelUI.base.rel.get(k)?.values() || [])].some(([, status]) => status === 'Lista parcial');
  const colegas = bloco
    ? [...pelUI.base.grupos.values()].filter((g) => g.bloco === bloco.bloco && Peliculas.chave(g.modelo) !== k)
    : [];
  const versoes = k ? nomes.filter((n) => Peliculas.chave(n) !== k && Peliculas.chave(n).startsWith(k)) : [];
  const exato = nomes.some((n) => Peliculas.chave(n) === k) || encontrados.length > 0;
  const disponiveis = encontrados.filter((r) => r.ok).length;
  const guiar = q && exato;
  const vitrine = !q ? itens : encontrados;
  const visiveis = pelUI.soSaldo ? vitrine.filter((r) => (q ? r.ok : r.p.ativo && r.q > 0)) : vitrine;
  return `<div class="zp-bar zp-info">
 <span class="muted">${state.pelHash && pelUI.hash !== state.pelHash ? 'Carregando referências…' : pelUI.base.nomes.size.toLocaleString('pt-BR') + ' modelos'} · ${produtos.length} variantes na loja</span>
 ${q ? pelBotao('pelModelo', 'Trocar aparelho') : ''}</div>
 ${!guiar && nomes.length ? pelAtalhos(nomes, q) : ''}
 ${
   guiar
     ? `<div class="zp-target"><div><small>Aparelho do cliente${bloco ? ' · Grupo ' + bloco.bloco + ' · A3 pág. ' + bloco.pagina + (parcial ? ' · Lista parcial' : '') : ''}</small><h2>${esc(alvo)}</h2></div>
 <div><strong>${disponiveis ? disponiveis + (disponiveis === 1 ? ' opção disponível' : ' opções disponíveis') : !produtos.length ? 'Estoque sem cadastro' : pelUI.tipo ? 'Sem saldo para este tipo' : 'Sem opções disponíveis'}</strong>
 ${produtos.length ? pelBotao('pelVincular', 'Adicionar compatibilidade') : ''}</div></div>`
     : ''
 }
 ${guiar ? pelFichaExtra(k) : ''}
 ${!nomes.length && !state.pelHash ? '<p>Importe a base ou cadastre uma película para começar.</p>' : ''}
 ${colegas.length ? `<details class="zp-grupo-a3"><summary>Ver outros aparelhos do grupo · ${colegas.length}</summary><p class="muted">Toque no aparelho para consultar as opções dele.</p><div class="zp-actions">${colegas.map((g) => pelBotao('pelModelo', esc(g.modelo), `data-modelo="${esc(g.modelo)}"`)).join('')}</div></details>` : ''}
 ${guiar && versoes.length ? `<details class="zp-versions"><summary>Outras versões · ${versoes.length}</summary><div class="zp-actions">${versoes.map((n) => pelBotao('pelModelo', esc(n), `data-modelo="${esc(n)}"`)).join('')}</div></details>` : ''}
 ${
   vitrine.length
     ? `<div class="zp-bar zp-stock"><strong>Estoque da loja</strong>${pelBotao('pelSaldoFiltro', 'Somente disponíveis', `aria-pressed="${!!pelUI.soSaldo}"`)}</div>
 ${visiveis.length ? secao(q ? 'Películas para o aparelho' : 'Produtos cadastrados', visiveis) : '<p>Nenhuma opção disponível com esse filtro.</p>'}
 ${visiveis.length > (pelUI.limite || 40) ? pelBotao('pelMais', 'Mostrar mais') : ''}`
     : ''
 }
 ${guiar ? pelCatalogo(q, produtos) : ''}`;
}
ACT.pelSaldoFiltro = () => {
  pelUI.soSaldo = !pelUI.soSaldo;
  pelAtualizar();
};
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
    <input class="search" type="search" maxlength="100" id="zp-busca" aria-label="Modelo do aparelho" data-in="pelBusca" placeholder="Modelo ou sigla · IP 13 PM, G22, RN13…" value="${esc(pelUI.q)}">
    <select ${pelProdutos().length ? '' : 'hidden'} data-ch="pelFiltro"  aria-label="Tipo de película"><option value="">Todos os tipos</option>${pelTipos()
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
  Object.assign(pelUI, { refBusca: '', maxRefs: 12, filtroRef: -1, tipo: '', soSaldo: false });
  pelUI.q = pdvUI.busca;
  pelUI.aba = 'buscar';
  view = 'peliculas';
  render();
};
IN.pelBusca = (el) => {
  Object.assign(pelUI, { refBusca: '', maxRefs: 12, filtroRef: -1, maxModelos: 18, soSaldo: false });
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
  if (p.modelo) nomes.set(Peliculas.chave(p.modelo), p.modelo);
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
  if ($('#zp-busca')) $('#zp-busca').value = modelo;
  Object.assign(pelUI, { refBusca: '', filtroRef: -1, soSaldo: false });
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
