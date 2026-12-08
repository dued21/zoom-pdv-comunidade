'use strict';

const reparos = (() => {
  const LABEL = { pdf: 'PDF', manual: 'Manual', suporte: 'Suporte', esquema: 'Esquema', guia: 'Guia iFixit',
    tutorial: 'Tutorial', boardview: 'Boardview', defeito: 'Falha documentada', diagnostico: 'Diagnóstico' };
  const ATALHOS = [
    ['Apple', 'Manuais e reparo de iPhone', 'https://support.apple.com/en-us/self-service-repair', 'Manuais, diagnóstico e peças'],
    ['Samsung', 'Repara Contigo', 'https://www.samsung.com/br/support/self-repair/', 'Manuais e reparos Galaxy'],
    ['Motorola', 'Suporte Motorola Brasil', 'https://pt-br.support.motorola.com/', 'Manuais por aparelho e tutoriais'],
    ['Motorola', 'Motorola Right to Repair', 'https://en-us.support.motorola.com/app/right-to-repair', 'Manuais técnicos de modelos elegíveis'],
    ['Xiaomi', 'Xiaomi, Redmi e POCO', 'https://spare-parts.mi.com/de/pages/manuals', 'Portal de PDFs de reparo'],
    ['Google', 'Google Pixel', 'https://support.google.com/product-documentation/answer/14725410', 'Manuais e lista de peças'],
    ['OPPO', 'OPPO Brasil', 'https://support.oppo.com/br/', 'Suporte e assistência'],
    ['Huawei', 'Huawei Brasil', 'https://consumer.huawei.com/br/support/', 'Suporte por produto'],
    ['Nokia', 'HMD e Nokia', 'https://www.hmd.com/en_int/support/', 'Manuais e suporte por modelo'],
    ['Sony', 'Sony Xperia', 'https://www.sony.com/electronics/support/mobile-phones-tablets-mobile-phones', 'Manuais e downloads'],
    ['Fairphone', 'Guias de reparo Fairphone', 'https://support.fairphone.com/hc/en-us/sections/31680016190610-Repair-guides-phones', 'Guias de troca de peças'],
    ['PINE64', 'PinePhone', 'https://pine64.org/documentation/PinePhone/Further_information/Schematics_and_certifications/', 'Esquemas por revisão da placa'],
    ['', 'iFixit', 'https://www.ifixit.com/Device/Phone', 'Guias ilustrados por aparelho'],
  ];
  const PLACA = [
    ['Fairphone · Documentos de placa', 'https://support.fairphone.com/hc/en-us/articles/33713041269394-Where-can-I-find-and-download-Fairphone-schematics', 'Roteiro oficial para localizar os PDFs por modelo'],
    ['ZXW Tools', 'https://www.zxwtools.com/en/', 'Fornecedor comercial de diagramas e mapas da placa'],
    ['Phoneboard', 'https://phoneboard.co/', 'Visualizador de boardview. Os esquemas elétricos são obtidos à parte.'],
  ];
  const TEMAS = [
    ['', 'Reparo geral', 'repair'], ['bateria', 'Bateria', 'battery'], ['tela', 'Tela e touch', 'screen'],
    ['carga', 'Conector e carregamento', 'charging port'], ['camera', 'Câmera', 'camera'],
    ['som', 'Áudio e microfone', 'speaker microphone'], ['placa', 'Placa e alimentação', 'motherboard'],
  ];
  const FILTROS = [['todos', 'Tudo'], ['pdf', 'PDFs'], ['esquema', 'Esquemas e placa'], ['guia', 'Guias iFixit'], ['salvos', 'Salvos']];
  let dados = [], catalogo, marca = '', modelo = '', tema = '', filtro = 'todos';
  let busca = null, resultados = [], buscando = false, aviso = '', erroCatalogo = '', sequencia = 0;
  const marcas = [...new Set(ATALHOS.map(([m]) => m).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const chaveSalvos = 'zoom-pdv-reparos-salvos';
  const externos = (url, texto, cls = '') => '<a class="' + cls + '" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(texto) + '</a>';
  const validarUrl = url => { try { return new URL(url).protocol === 'https:'; } catch { return false; } };
  const ehPdf = d => d.tipo === 'pdf' || /\.pdf(?:[?#]|$)/i.test(d.url);
  const palavras = texto => norm(texto).replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const compactar = texto => palavras(texto).join('');
  const opcoes = (lista, valor) => lista.map(([id, label]) => '<option value="' + esc(id) + '"' + (id === valor ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
  const buscaGoogle = q => 'https://www.google.com/search?' + new URLSearchParams({ q });
  const dispositivo = (m, texto) => !m || norm(texto).includes(norm(m)) ||
    (m === 'Apple' && /iphone/i.test(texto)) || (m === 'Xiaomi' && /redmi|poco/i.test(texto)) ||
    (m === 'Google' && /pixel/i.test(texto)) || (m === 'Samsung' && /galaxy|^sm-/i.test(texto)) ?
    texto : (m + ' ' + texto).trim();

  function salvos() {
    try {
      return JSON.parse(localStorage.getItem(chaveSalvos) || '[]').filter(d => d && validarUrl(d.url) && typeof d.titulo === 'string');
    } catch { return []; }
  }

  function alternarSalvo(d) {
    try {
      const atuais = salvos();
      const lista = atuais.some(item => item.url === d.url) ? atuais.filter(item => item.url !== d.url) : [...atuais, d];
      localStorage.setItem(chaveSalvos, JSON.stringify(lista));
      return true;
    } catch {
      toast(traduzirTexto("O navegador não conseguiu guardar o material."), 'warn');
      return false;
    }
  }

  function render() {
    return '<div class="reparos-wrap"><section class="reparos-pesquisa" aria-labelledby="reparos-titulo">' +
      ("<div class=\"reparos-cabecalho\"><h2 id=\"reparos-titulo\">" + traduzirTextoHtml("Encontre o material do aparelho") + "</h2>") +
      '<button class="btn" data-act="nav" data-v="reparos-iphone">' + icon('phone') + ' Acervo iPhone</button></div>' +
      ("<form class=\"reparos-form\" id=\"reparos-form\"><label>" + traduzirTextoHtml("Marca") + "<select id=\"reparos-marca\">") +
      opcoes([['', 'Todas as marcas'], ...marcas.map(m => [m, m])], marca) + '</select></label>' +
      ("<label>" + traduzirTextoHtml("Modelo ou código") + "<input id=\"reparos-modelo\" list=\"reparos-modelos\" autocomplete=\"off\" maxlength=\"65\" placeholder=\"" + traduzirTextoHtml("Galaxy A15, iPhone 13 ou SM-S918B") + "\" value=\"") + esc(modelo) + '"></label>' +
      ("<label>" + traduzirTextoHtml("Assunto") + "<select id=\"reparos-tema\">") + opcoes(TEMAS, tema) + '</select></label>' +
      '<button class="btn primary" type="submit">' + icon('search') + ' Pesquisar</button><datalist id="reparos-modelos"></datalist></form></section>' +
      ("<div class=\"reparos-grid\"><section class=\"reparos-resultados\" aria-label=\"" + traduzirTextoHtml("Resultados de reparo") + "\">") +
      ("<nav class=\"reparos-filtros\" aria-label=\"" + traduzirTextoHtml("Filtrar resultados") + "\">") + FILTROS.map(([id, titulo]) =>
        '<button type="button" class="btn" data-reparo-filtro="' + id + '">' + titulo + '</button>').join('') +
      '</nav><div id="reparos-resultados"></div></section>' +
      ("<aside class=\"reparos-fontes\" aria-label=\"" + traduzirTextoHtml("Fontes de reparo") + "\"><section><h2>" + traduzirTextoHtml("Fontes por marca") + "</h2><div id=\"reparos-fontes\"></div></section>") +
      ("<section><h2>" + traduzirTextoHtml("Reparo de placa") + "</h2><div>") + PLACA.map(([nome, url, desc]) =>
        '<div class="reparos-fonte">' + externos(url, nome) + '<small>' + esc(desc) + '</small></div>').join('') + '</div>' +
      ("<p class=\"muted small\">" + traduzirTextoHtml("Confira o código e a revisão da placa antes de usar um esquema.") + "</p></section></aside></div></div>");
  }

  function modelos() {
    const lista = $('#reparos-modelos');
    if (!lista) return;
    const nomes = new Set(dados.filter(d => !marca || d.marca === marca).map(d => d.modelo));
    lista.replaceChildren(...[...nomes].sort().map(m => new Option(m)));
  }

  function filtrarDados() {
    const m = busca?.marca || marca;
    const texto = busca?.modelo || '';
    const termos = palavras(texto);
    const chave = compactar(texto);
    return dados.filter(d => {
      if (m && d.marca !== m) return false;
      if (!termos.length) return true;
      const doc = palavras([d.modelo, d.marca, d.codigo].join(' '));
      if (termos.every(t => doc.includes(t))) return true;
      if (chave.length < 3) return false;
      return [d.modelo, d.codigo].some(v => compactar(v) === chave);
    }).sort((a, b) => Number(compactar(b.modelo) === chave || compactar(b.codigo) === chave) -
      Number(compactar(a.modelo) === chave || compactar(a.codigo) === chave));
  }

  function pintarFontes() {
    const el = $('#reparos-fontes');
    if (!el) return;
    const m = busca?.marca || marca;
    const listar = m ? ATALHOS.filter(([nome]) => nome === m || nome === '') : ATALHOS;
    el.innerHTML = listar.map(([, nome, url, desc]) =>
      '<div class="reparos-fonte">' + externos(url, nome) + '<small>' + esc(desc) + '</small></div>').join('');
  }

  function atalhosBusca() {
    if (!busca || (!busca.modelo && !busca.marca) || filtro === 'salvos') return '';
    const q = dispositivo(busca.marca, busca.modelo).trim();
    const assunto = TEMAS.find(t => t[0] === busca.tema)[1];
    const complemento = busca.tema ? ' ' + assunto : '';
    return ("<div class=\"reparos-externos\" aria-label=\"" + traduzirTextoHtml("Pesquisar fora do Zoom PDV") + "\">") +
      externos(buscaGoogle(q + ' manual reparo service manual filetype:pdf' + complemento), 'Buscar PDFs na web', 'btn sm') +
      externos(buscaGoogle(q + ' schematic boardview esquema elétrico'), 'Buscar esquemas na web', 'btn sm') +
      externos('https://www.youtube.com/results?' + new URLSearchParams({ search_query: q + ' reparo' + complemento }), 'Buscar vídeos', 'btn sm') + '</div>';
  }

  function pintar() {
    const el = $('#reparos-resultados');
    if (!el) return;
    for (const b of $$('.reparos-filtros button')) b.setAttribute('aria-pressed', String(b.dataset.reparoFiltro === filtro));
    const gravados = salvos();
    const gravadosUrls = new Set(gravados.map(d => d.url));
    const biblioteca = filtrarDados().map(d => ({ ...d, titulo: d.modelo, detalhe: [d.fonte, d.codigo, d.idioma].filter(Boolean).join(' · ') }));
    let lista = filtro === 'salvos' ? gravados : filtro === 'guia' ? resultados :
      filtro === 'todos' ? [...biblioteca, ...resultados] : biblioteca.filter(d => filtro === 'pdf' ? ehPdf(d) : d.tipo === filtro);
    const destacarGuias = filtro === 'todos' && Boolean(busca?.tema) && resultados.length;
    if (destacarGuias) lista = [...resultados, ...biblioteca];
    let mostra = lista.slice(0, busca?.modelo || filtro !== 'todos' || busca?.marca ? 80 : 18);
    let estado = aviso || erroCatalogo;
    if (buscando) estado = 'Consultando os guias da iFixit…';
    else if (!lista.length && !estado) estado = filtro === 'salvos' ? 'Seus materiais salvos aparecem aqui.' :
      filtro === 'guia' && !busca?.modelo ? 'Digite o modelo para buscar guias ilustrados.' : 'Nenhum material deste tipo encontrado para a pesquisa.';
    else if (mostra.length < lista.length && filtro === 'todos' && !busca?.modelo && !busca?.marca)
      estado ||= 'Seleção da biblioteca. Use modelo ou código para encontrar o manual certo.';
    else if (mostra.length < lista.length) estado ||= 'Refine por modelo ou código para reduzir os resultados.';
    const listaHtml = mostra.map((d, i) =>
      '<li class="reparos-item"><div class="reparos-item-texto"><small>' + esc(d.tipo === 'esquema' && ehPdf(d) ? 'Esquema PDF' : LABEL[d.tipo] || 'Link') + '</small>' +
      externos(d.url, d.titulo, 'reparos-item-link') + '<span>' + esc(d.detalhe || '') + '</span></div>' +
      '<button type="button" class="btn sm" data-reparo-salvar="' + i + '" aria-pressed="' + gravadosUrls.has(d.url) +
      '" aria-label="' + esc((gravadosUrls.has(d.url) ? 'Remover dos salvos: ' : 'Salvar: ') + d.titulo) + '">' +
      (gravadosUrls.has(d.url) ? 'Salvo' : 'Salvar') + '</button></li>').join('');
    el.innerHTML = atalhosBusca() + '<p class="reparos-estado muted small" role="status">' + esc(estado) + '</p>' +
      (listaHtml ? '<ul class="reparos-itens">' + listaHtml + '</ul>' : '');
    el.onclick = e => {
      const btn = e.target.closest('[data-reparo-salvar]');
      if (!btn) return;
      const d = mostra[Number(btn.dataset.reparoSalvar)];
      if (d && alternarSalvo(d)) pintar();
    };
    pintarFontes();
  }

  function catalogar() {
    if (!catalogo) {
      catalogo = fetch('/reparos-dados.json').then(r => {
        if (!r.ok) throw new Error();
        return r.json();
      }).then(lista => { dados = lista.filter(d => validarUrl(d.url)); erroCatalogo = ''; })
        .catch(() => { erroCatalogo = 'A biblioteca local está indisponível. As fontes ainda podem ser abertas.'; catalogo = null; });
    }
    return catalogo;
  }

  async function pesquisar(event) {
    event.preventDefault();
    const entrada = modelo.trim();
    aviso = '';
    if (entrada && (!/^[\p{L}\p{N} +(),.\-/_]{2,65}$/u.test(entrada) || /\d{12,}/.test(entrada))) {
      aviso = 'Informe o nome ou código comercial do modelo.';
      pintar();
      return;
    }
    busca = { marca, modelo: entrada, tema };
    if (filtro === 'salvos') filtro = 'todos';
    const pedido = ++sequencia;
    resultados = [];
    buscando = Boolean(entrada);
    pintar();
    if (!entrada) return;
    const termo = TEMAS.find(t => t[0] === tema)[2];
    const q = dispositivo(marca, entrada) + (tema ? ' ' + termo : '');
    try {
      const r = await api('/api/reparos/guias?' + new URLSearchParams({ q }));
      const dados = await r.json();
      if (pedido !== sequencia) return;
      if (!r.ok) throw new Error(dados.erro);
      resultados = dados.guias.map(d => ({ ...d, tipo: 'guia', detalhe: ['iFixit', d.tipo, d.categoria].filter(Boolean).join(' · ') }));
      if (!resultados.length) aviso = 'A iFixit não retornou guias para esses termos.';
    } catch (erro) {
      if (pedido === sequencia) aviso = erro.message || 'A busca on-line está indisponível.';
    } finally {
      if (pedido === sequencia) { buscando = false; pintar(); }
    }
  }

  function montar() {
    $('#reparos-form').onsubmit = pesquisar;
    $('#reparos-modelo').oninput = e => { modelo = e.target.value; };
    $('#reparos-marca').onchange = e => {
      marca = e.target.value;
      ++sequencia;
      busca = null; resultados = []; buscando = false; aviso = '';
      modelos(); pintar();
    };
    $('#reparos-tema').onchange = e => { tema = e.target.value; };
    $('.reparos-filtros').onclick = e => {
      const b = e.target.closest('[data-reparo-filtro]');
      if (!b) return;
      filtro = b.dataset.reparoFiltro;
      pintar();
    };
    modelos(); pintar();
    if (!dados.length) void catalogar().then(() => { modelos(); pintar(); });
  }
  return { render, montar, salvos, alternarSalvo };
})();
