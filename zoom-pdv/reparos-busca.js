'use strict';

const cache = new Map();
let emCurso = 0;

async function consultar(query) {
  const url = new URL('https://www.ifixit.com/api/2.0/suggest/' + encodeURIComponent(query));
  url.search = new URLSearchParams({ doctypes: 'guide,topic', limit: '12' });
  const resposta = await fetch(url, { signal: AbortSignal.timeout(7000), redirect: 'error' });
  if (!resposta.ok) throw new Error('iFixit indisponível');
  const dados = await resposta.json();
  const guias = [];
  for (const item of (Array.isArray(dados.results) ? dados.results : []).slice(0, 12)) {
    const titulo = item.display_title || item.title;
    const endereco = typeof item.url === 'string' && URL.canParse(item.url) ? new URL(item.url) : null;
    if (typeof titulo !== 'string' || !endereco || endereco.origin !== 'https://www.ifixit.com' ||
        !/^\/(?:Guide|Device)\//.test(endereco.pathname) || item.public === false) continue;
    guias.push({ titulo: titulo.slice(0, 160), url: endereco.href,
      categoria: String(item.category || '').slice(0, 100),
      tipo: endereco.pathname.startsWith('/Guide/') ? 'Guia ilustrado' : 'Página do aparelho' });
  }
  return guias;
}

async function buscar(query) {
  const chave = query.trim().toLowerCase();
  const salvo = cache.get(chave);
  if (salvo && salvo.ate > Date.now()) return salvo.guias;
  if (emCurso >= 4) throw new Error('Busca ocupada');
  emCurso++;
  try {
    const guias = await consultar(query);
    if (cache.size >= 60) cache.delete(cache.keys().next().value);
    cache.set(chave, { guias, ate: Date.now() + 15 * 60000 });
    return guias;
  } finally {
    emCurso--;
  }
}

module.exports = { buscar };
