'use strict';
const resultadoLoja = (() => {
  const formas = new Set(['pix', 'debito', 'credito']);
  const dinheiro = n => Number.isSafeInteger(n) && n > 0 ? n : 0;

  function ratear(total, pesos) {
    const pesosValidos = pesos.map(n => BigInt(dinheiro(n)));
    const base = pesosValidos.reduce((s, n) => s + n, 0n);
    const valor = BigInt(dinheiro(total));
    let acumulado = 0n, distribuido = 0n;
    return pesosValidos.map(peso => {
      if (!base) return 0;
      acumulado += peso;
      const ateAqui = (valor * acumulado * 2n + base) / (base * 2n);
      const parcela = ateAqui - distribuido;
      distribuido = ateAqui;
      return Number(parcela);
    });
  }

  function taxasPorVenda(caixas, vendas, devolucoes) {
    const movimentos = new Map(caixas.map(c => [c.id, new Map()]));
    const resultado = new Map();
    function grupo(caixaId, forma) {
      const meios = movimentos.get(caixaId);
      if (!meios || !formas.has(forma)) return null;
      if (!meios.has(forma)) meios.set(forma, { vendas: new Map(), recebimentos: 0, estornos: 0 });
      return meios.get(forma);
    }
    for (const v of vendas) {
      if (v.status !== 'ok') continue;
      resultado.set(v.id, { valor: 0, pendente: false });
      for (const p of v.pagamentos || []) {
        const valor = p.forma === 'credito' ? Math.max(dinheiro(p.cobrado), dinheiro(p.valor)) : dinheiro(p.valor);
        if (!valor || !formas.has(p.forma)) continue;
        const dados = grupo(v.caixaId, p.forma);
        if (dados) dados.vendas.set(v.id, (dados.vendas.get(v.id) || 0) + valor);
        else resultado.get(v.id).pendente = true;
      }
    }
    for (const d of devolucoes) {
      for (const p of d.pagamentos || []) {
        const dados = grupo(d.caixaId, p.forma);
        if (dados) dados.estornos += dinheiro(p.valor);
      }
    }
    for (const c of caixas) {
      for (const m of c.movs || []) {
        if (m.tipo !== 'recebimento') continue;
        const dados = grupo(c.id, m.forma);
        if (dados) dados.recebimentos += dinheiro(m.valor);
      }
      for (const [forma, dados] of movimentos.get(c.id)) {
        const entradas = [...dados.vendas];
        const registro = c.conciliacao?.[forma];
        const base = entradas.reduce((s, [, valor]) => s + valor, dados.recebimentos);
        const completa = registro && Number.isSafeInteger(registro.recebido) && Number.isSafeInteger(registro.taxas) &&
          registro.taxas >= 0 && registro.pendente === 0 && registro.esperado === base - dados.estornos &&
          registro.recebido + registro.taxas === registro.esperado;
        if (!completa) {
          for (const [id] of entradas) resultado.get(id).pendente = true;
          continue;
        }
        // A conciliação tem uma taxa por meio de pagamento no caixa. Pondera pelo valor
        // capturado e inclui baixas de crediário na base, sem transferir sua parcela para as vendas.
        const parcelas = ratear(registro.taxas, [...entradas.map(([, valor]) => valor), dados.recebimentos]);
        for (const [indice, [id]] of entradas.entries()) resultado.get(id).valor += parcelas[indice];
      }
    }
    return resultado;
  }
  return { ratear, taxasPorVenda };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = resultadoLoja;
