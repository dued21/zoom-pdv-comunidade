'use strict';

const CHAVE_IDIOMA_PDV = 'zoom-pdv-idioma';
let idiomaPdv = 'pt-BR';
try {
  if (localStorage.getItem(CHAVE_IDIOMA_PDV) === 'en') idiomaPdv = 'en';
} catch { }
document.documentElement.lang = idiomaPdv;

function definirIdiomaPdv(valor) {
  if (valor !== 'en' && valor !== 'pt-BR') return false;
  idiomaPdv = valor;
  document.documentElement.lang = valor;
  try { localStorage.setItem(CHAVE_IDIOMA_PDV, valor); } catch { }
  return true;
}

function traduzirTexto(texto) {
  return idiomaPdv === 'en' && Object.hasOwn(mensagensIngles, texto) ? mensagensIngles[texto] : texto;
}

function traduzirTextoHtml(original) {
  const texto = traduzirTexto(original);
  if (texto === original) return original;
  const entidades = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return texto.replace(/[&<>"']/g, c => entidades[c]);
}

function seletorIdiomaPdv() {
  return `<select class="pdv-idioma" data-ch="idiomaPdv" aria-label="${traduzirTextoHtml('Idioma / Language')}">
    <option value="pt-BR" lang="pt-BR" ${idiomaPdv === 'pt-BR' ? 'selected' : ''}>Português</option>
    <option value="en" lang="en" ${idiomaPdv === 'en' ? 'selected' : ''}>English</option>
  </select>`;
}
