'use strict';
const custoEstoque = (() => {
  const centavos = valor => Number.isSafeInteger(valor) && valor >= 0;
  const conhecido = p => centavos(p.custo) && (p.custo > 0 || p.custoInformado === true);
  const campoPrivado = nome => /^(?:custo|lucro|margem)(?:[A-Z_]|$)|^valorEstoque$/.test(nome);
  function semCustos(valor) {
    if (Array.isArray(valor)) return valor.map(semCustos);
    if (!valor || typeof valor !== 'object') return valor;
    return Object.fromEntries(Object.entries(valor).filter(([nome]) => !campoPrivado(nome))
      .map(([nome, conteudo]) => [nome, semCustos(conteudo)]));
  }
  function saldo(p) {
    const qtd = Math.max(0, p.estoque || 0);
    const v = p.valorEstoque;
    if (v && v.qtd === qtd && v.unitario === p.custo && centavos(v.total) && conhecido(p)) {
      return { qtd, total: v.total };
    }
    return { qtd, total: !qtd ? 0 : conhecido(p) && centavos(qtd * p.custo) ? qtd * p.custo : null };
  }
  function custoSaida(p, quantidade) {
    if (!Number.isSafeInteger(quantidade) || quantidade < 1 || !conhecido(p)) return null;
    const atual = saldo(p);
    if (atual.total === null) return null;
    const disponivel = Math.min(quantidade, atual.qtd);
    const dentro = atual.qtd ? Math.round(atual.total * (disponivel / atual.qtd)) : 0;
    const total = dentro + (quantidade - disponivel) * p.custo;
    return centavos(total) ? total : null;
  }
  function movimentar(p, delta, precoEntrada = null, totalEntrada = null) {
    if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(p.estoque) || !Number.isSafeInteger(p.estoque + delta)) {
      throw new RangeError('Quantidade de estoque inválida.');
    }
    if (!delta) return;
    const atual = saldo(p);
    const depois = Math.max(0, p.estoque + delta);
    const cobertas = depois - atual.qtd;
    let total = atual.total;
    if (delta > 0) {
      const custoNovo = totalEntrada === false ? null : centavos(totalEntrada) ? totalEntrada : centavos(precoEntrada) ? delta * precoEntrada :
        conhecido(p) ? delta * p.custo : null;
      if (centavos(custoNovo) && !depois) {
        p.custo = Math.round(custoNovo / delta);
        p.custoInformado = true;
      }
      total = !depois ? 0 : total !== null && centavos(custoNovo) ?
        total + Math.round(custoNovo * (cobertas / delta)) : null;
    } else if (total !== null) {
      total = depois ? total - Math.round(total * ((atual.qtd - depois) / atual.qtd)) : 0;
    }
    p.estoque += delta;
    if (centavos(total) && depois) {
      p.custo = Math.round(total / depois);
      p.custoInformado = true;
      p.valorEstoque = { qtd: depois, unitario: p.custo, total };
    } else {
      delete p.valorEstoque;
      if (depois && total === null) { p.custo = 0; p.custoInformado = false; }
    }
  }
  return { saldo, custoSaida, movimentar, semCustos, campoPrivado };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = custoEstoque;
