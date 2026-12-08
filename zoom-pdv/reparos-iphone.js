'use strict';

const reparosIphone = (() => {
  const FILTROS = [['todos', 'Resumo'], ['manuais', 'Manuais e PDFs'], ['tutoriais', 'Tutoriais'],
    ['falhas', 'Falhas e diagnóstico'], ['placa', 'Esquemas e placa']];
  const ROTULOS = {
    pdf: 'PDF', manual: 'Manual de reparo', suporte: 'Suporte', tutorial: 'Tutorial',
    diagnostico: 'Diagnóstico', defeito: 'Ocorrência documentada', esquema: 'Esquema',
    boardview: 'Boardview', interconexao: 'Interconexão', explodida: 'Vista explodida', vista: 'Vista interna',
  };
  const TIPOS = {
    manuais: ['manual', 'pdf', 'suporte'], tutoriais: ['tutorial'],
    placa: ['esquema', 'boardview', 'interconexao', 'explodida', 'vista'],
  };
  let catalogo, carregando, erro = '', modelo = '', filtro = 'todos', consulta = '', assunto = '';
  let visiveis = [];
  const normalizar = valor => norm(valor).replace(/[^a-z0-9]+/g, ' ').trim();
  const semPrefixo = valor => normalizar(valor).replace(/^iphone\s*/, '');
  const palavras = valor => semPrefixo(valor).split(' ').filter(Boolean);
  const nomes = m => [m.nome, ...(m.aliases || [])];
  const selecionado = () => catalogo?.modelos.find(m => m.nome === modelo);
  const chave = v => semPrefixo(v).replaceAll(' ', '');

  function pesquisaModelo(m, texto) {
    const limpo = normalizar(texto);
    if (/^a\d{1,4}$/.test(limpo)) return m.codigos.some(c => c.toLowerCase().startsWith(limpo));
    const termos = palavras(limpo);
    return nomes(m).some(nome => {
      const partes = palavras(nome);
      return termos.every(p => partes.some(r => /^\d+$/.test(p) ? r === p : r.startsWith(p)));
    });
  }

  const resultadoExato = texto => catalogo?.modelos.find(m =>
    [...nomes(m), ...m.codigos].some(v => chave(v) === chave(texto)));

  function seletorAssunto(itens) {
    const lista = [...new Set(itens.map(d => d.assunto).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const opcoes = lista.map(t => `<option value="${esc(t)}"${t === assunto ? ' selected' : ''}>${esc(t)}</option>`).join('');
    return lista.length ? `<label class="iphone-assunto">${traduzirTextoHtml("Filtrar por assunto")}<select id="iphone-assunto">
      <option value="">${traduzirTextoHtml("Todos")}</option>${opcoes}</select></label>` : '';
  }

  const doAssunto = itens => itens.filter(d => !assunto || d.assunto === assunto);

  function render() {
    return `
      <div class="reparos-wrap iphone-acervo">
        <header class="iphone-cabecalho">
          <div><h2>${traduzirTextoHtml("Reparo de iPhone")}</h2><p class="muted">${traduzirTextoHtml("Do iPhone 5 ao 18 Pro Max")}</p></div>
          <button class="btn" data-act="nav" data-v="reparos">${traduzirTextoHtml("Voltar à Central")}</button>
        </header>
        <div class="iphone-layout">
          <section class="iphone-indice" aria-label="${traduzirTextoHtml("Índice de modelos")}">
            <label for="iphone-procurar">${traduzirTextoHtml("Modelo ou código Apple")}</label>
            <input id="iphone-procurar" value="${esc(consulta)}" maxlength="45" autocomplete="off" placeholder="${traduzirTextoHtml("Ex.: 13 mini ou A3717")}">
            <p id="iphone-contagem" class="muted small" role="status"></p>
            <div id="iphone-modelos" class="iphone-modelos"></div>
          </section>
          <section class="iphone-conteudo" aria-label="${traduzirTextoHtml("Materiais do modelo")}">
            <div id="iphone-titulo"></div>
            <nav id="iphone-filtros" class="reparos-filtros" aria-label="${traduzirTextoHtml("Tipos de material")}"></nav>
            <div id="iphone-recursos" class="iphone-recursos"></div>
          </section>
        </div>
      </div>`;
  }

  function pintarModelos() {
    const painel = $('#iphone-modelos');
    if (!painel) return;
    const lista = (catalogo?.modelos || []).filter(m => pesquisaModelo(m, consulta));
    $('#iphone-contagem').textContent = !catalogo ? erro || 'Carregando o acervo…' :
      lista.length ? lista.length + (lista.length === 1 ? ' modelo' : ' modelos') : 'Nenhum modelo encontrado.';
    painel.innerHTML = lista.map(m => `
      <button type="button" class="iphone-modelo" aria-pressed="${m.nome === modelo}" data-iphone-modelo="${esc(m.nome)}">
        <span>${esc(m.nome)}</span><small>${esc(m.codigos.join(' · '))}</small>
      </button>`).join('');
  }

  const metadados = d => [d.fonte, d.idioma, d.codigo, d.acesso].filter(Boolean).join(' · ');

  function secao(titulo, itens, vazio = '') {
    const favoritos = new Set(reparos.salvos().map(d => d.url));
    const conteudo = itens.length ? `<ul class="iphone-lista">${itens.map(d => {
      const indice = visiveis.push(d) - 1;
      const salvo = favoritos.has(d.url);
      const tipo = ROTULOS[d.tipo] + (d.tipo !== 'pdf' && d.pdf ? ' · PDF' : '');
      return `<li class="iphone-referencia">
        <div><small class="iphone-tipo">${esc(tipo)}</small>
          <a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${esc(d.titulo)}</a>
          <div class="muted small">${esc(metadados(d))}</div>
          ${d.descricao ? `<p>${esc(d.descricao)}</p>` : ''}
        </div>
        <button type="button" class="btn sm" data-iphone-salvar="${indice}" aria-pressed="${salvo}"
          aria-label="${esc((salvo ? 'Remover dos salvos: ' : 'Salvar: ') + d.titulo)}">${salvo ? 'Salvo' : 'Salvar'}</button>
      </li>`;
    }).join('')}</ul>` : `<p class="muted small">${esc(vazio)}</p>`;
    return `<section class="iphone-secao"><h3>${esc(titulo)}</h3>${conteudo}</section>`;
  }

  function resumo(itens) {
    return secao('Manuais do aparelho', itens.filter(d => d.tipo === 'manual' || d.tipo === 'suporte').slice(0, 4),
      'Consulte os tutoriais disponíveis para este modelo.') +
      secao('Tutoriais', itens.filter(d => d.tipo === 'tutorial').slice(0, 5), 'Nenhum tutorial verificado.') +
      secao('Ocorrências documentadas', itens.filter(d => d.tipo === 'defeito').slice(0, 4),
        'Nenhuma ocorrência específica foi indexada. Use Falhas e diagnóstico para a triagem por sintoma.') +
      secao('Documentação de placa', itens.filter(d => TIPOS.placa.includes(d.tipo)).slice(0, 5),
        'Consulte as fontes especializadas em Esquemas e placa.');
  }

  function pintarDetalhe() {
    const topo = $('#iphone-titulo'), filtros = $('#iphone-filtros'), painel = $('#iphone-recursos');
    if (!painel) return;
    const m = selecionado();
    visiveis = [];
    if (!m) {
      topo.textContent = filtros.textContent = '';
      painel.innerHTML = `<p class="muted">${esc(erro || 'Selecione um iPhone para abrir os materiais.')}</p>`;
      return;
    }
    const itens = m.referencias;
    topo.innerHTML = `<h2 tabindex="-1">${esc(m.nome)}</h2><p class="muted small">Modelos Apple ${esc(m.codigos.join(' · '))}</p>`;
    filtros.innerHTML = FILTROS.map(([id, label]) =>
      `<button type="button" class="btn" data-iphone-filtro="${id}" aria-pressed="${id === filtro}">${esc(label)}</button>`).join('');

    if (filtro === 'todos') { painel.innerHTML = resumo(itens); return; }
    if (filtro === 'falhas') {
      const defeitos = itens.filter(d => d.tipo === 'defeito');
      const diagnosticos = itens.filter(d => d.tipo === 'diagnostico');
      const triagem = catalogo.triagem.filter(d => !d.modelos || d.modelos.includes(m.nome));
      painel.innerHTML = seletorAssunto([...defeitos, ...diagnosticos, ...triagem]) +
        secao('Ocorrências documentadas para este modelo', doAssunto(defeitos),
          'Nenhuma ocorrência específica indexada para esta seleção.') +
        secao('Diagnóstico indicado para este aparelho', doAssunto(diagnosticos),
          'Consulte os testes por sintoma abaixo e verifique a compatibilidade na fonte.') +
        secao('Testes por sintoma', doAssunto(triagem), 'Nenhum teste geral para este assunto.');
      return;
    }
    const fontes = itens.filter(d => TIPOS[filtro].includes(d.tipo) ||
      (filtro === 'manuais' && d.pdf) || (filtro === 'placa' && d.assunto === 'Placa' && (d.pdf || d.tipo === 'manual')));
    if (filtro === 'placa') {
      painel.innerHTML = secao('Documentação do modelo', fontes, 'Nenhuma referência de placa confirmada para este modelo.') +
        ("<p class=\"iphone-nota small muted\">" + traduzirTextoHtml("Interconexão mostra a ligação entre módulos. Boardview localiza componentes. Confira o código e a revisão antes de usar qualquer esquema elétrico.") + "</p>") +
        secao('Consultar na fonte', catalogo.fontesPlaca);
    } else if (filtro === 'tutoriais') {
      painel.innerHTML = seletorAssunto(fontes) + secao('Guias de reparo', doAssunto(fontes),
        'Nenhum tutorial disponível com esse filtro.');
    } else {
      painel.innerHTML = secao('Manuais e PDFs do modelo', fontes, 'Nenhum manual ou PDF verificado para este modelo.');
    }
  }

  function escolher(nome, focar = true) {
    modelo = nome;
    assunto = '';
    pintarModelos();
    pintarDetalhe();
    if (focar) $('#iphone-titulo h2')?.focus();
  }

  function carregar() {
    if (!carregando) carregando = fetch('/reparos-iphone.json').then(r => {
      if (!r.ok) throw new Error();
      return r.json();
    }).then(j => { catalogo = j; erro = ''; if (!modelo) modelo = j.modelos[0]?.nome || ''; })
      .catch(() => { carregando = null; erro = 'Não foi possível carregar o acervo. Volte à Central e tente de novo.'; });
    return carregando;
  }

  function montar() {
    const campo = $('#iphone-procurar');
    campo.oninput = e => {
      consulta = e.target.value;
      const exato = resultadoExato(consulta);
      if (exato && exato.nome !== modelo) escolher(exato.nome, false);
      else pintarModelos();
    };
    campo.onkeydown = e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const primeiro = resultadoExato(consulta) || catalogo?.modelos.find(m => pesquisaModelo(m, consulta));
      if (primeiro) escolher(primeiro.nome);
    };
    $('#iphone-modelos').onclick = e => {
      const b = e.target.closest('[data-iphone-modelo]');
      if (b) escolher(b.dataset.iphoneModelo);
    };
    $('#iphone-filtros').onclick = e => {
      const b = e.target.closest('[data-iphone-filtro]');
      if (!b) return;
      filtro = b.dataset.iphoneFiltro;
      assunto = '';
      pintarDetalhe();
      $('#iphone-filtros [aria-pressed="true"]')?.focus();
    };
    const painel = $('#iphone-recursos');
    painel.onchange = e => {
      if (e.target.id !== 'iphone-assunto') return;
      assunto = e.target.value;
      pintarDetalhe();
      $('#iphone-assunto')?.focus();
    };
    painel.onclick = e => {
      const b = e.target.closest('[data-iphone-salvar]');
      if (!b) return;
      const indice = Number(b.dataset.iphoneSalvar);
      const d = visiveis[indice];
      if (d && reparos.alternarSalvo({ ...d, detalhe: metadados(d) })) {
        pintarDetalhe();
        painel.querySelector('[data-iphone-salvar="' + indice + '"]')?.focus();
      }
    };
    pintarModelos();
    pintarDetalhe();
    if (!catalogo) void carregar().then(() => { pintarModelos(); pintarDetalhe(); });
  }

  return { render, montar };
})();
