'use strict';
const crediarioLoja = (() => {
  const VALOR = (v, minimo = 0) => Number.isSafeInteger(v) && v >= minimo;
  function dataValida(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s;
  }
  function parcelas(valor, quantidade, primeiro) {
    if (!VALOR(valor, 1) || !Number.isSafeInteger(quantidade) || quantidade < 1 || quantidade > 24 ||
        quantidade > valor || !dataValida(primeiro)) throw new RangeError('Confira as parcelas e o primeiro vencimento.');
    const [ano, mes, dia] = primeiro.split('-').map(Number);
    const base = Math.floor(valor / quantidade), resto = valor % quantidade;
    return Array.from({ length: quantidade }, (_, i) => {
      const mesLocal = mes - 1 + i;
      const ultimo = new Date(Date.UTC(ano, mesLocal + 1, 0)).getUTCDate();
      const vencimento = new Date(Date.UTC(ano, mesLocal, Math.min(dia, ultimo))).toISOString().slice(0, 10);
      return { numero: i + 1, vencimento, valor: base + (i < resto ? 1 : 0) };
    });
  }
  function pendencias(extrato, clienteId) {
    const registros = (extrato || []).filter(f => f.clienteId === clienteId);
    const contas = registros.filter(f => f.tipo === 'debito' && VALOR(f.valor, 1)).flatMap(f => {
      const lista = Array.isArray(f.parcelas) && f.parcelas.length ? f.parcelas : [{ numero: 1, valor: f.valor, vencimento: null }];
      return lista.map(p => ({ ...p, fiadoId: f.id, vendaId: f.vendaId, saldo: p.valor, data: f.data }));
    }).sort((a, b) => String(a.vencimento || a.data || '').localeCompare(String(b.vencimento || b.data || '')) || a.numero - b.numero);
    function aplicar(quantia, filtros) {
      let resta = quantia;
      for (const p of contas) {
        if (!filtros(p) || !p.saldo || !resta) continue;
        const baixado = Math.min(resta, p.saldo);
        p.saldo -= baixado;
        resta -= baixado;
      }
      return resta;
    }
    const pagamentos = registros.filter(f => f.tipo === 'pagamento' && VALOR(f.valor, 1));
    const gerais = [];
    // Baixas direcionadas têm prioridade sobre adiantamentos sem parcela, inclusive nos dados antigos.
    for (const f of pagamentos) {
      let saldo = f.valor;
      if (f.fiadoId != null && f.parcela != null) saldo = aplicar(saldo, p => p.fiadoId === f.fiadoId && p.numero === f.parcela);
      else if (f.vendaId != null) saldo = aplicar(saldo, p => p.vendaId === f.vendaId);
      if (saldo) gerais.push(saldo);
    }
    for (const saldo of gerais) aplicar(saldo, () => true);
    return contas;
  }
  function validarLimites(anterior, novo, restaurando) {
    if (!anterior || restaurando) return;
    const extrato = [...(anterior.fiado || [])];
    const baixas = new Set(extrato.map(f => f.id));
    for (const f of novo.fiado || []) {
      if (baixas.has(f.id)) continue;
      if (f.tipo === 'pagamento' && (f.fiadoId != null || f.parcela != null)) {
        const parcela = pendencias(extrato, f.clienteId).find(p => p.fiadoId === f.fiadoId && p.numero === f.parcela);
        if (!parcela || !VALOR(f.valor, 1) || f.valor > parcela.saldo) {
          throw new RangeError('O valor supera o saldo desta parcela ou ela já foi recebida.');
        }
      }
      baixas.add(f.id);
      extrato.push(f);
    }
    const existentes = new Set((anterior.vendas || []).map(v => v.id));
    const clientes = new Map((novo.clientes || []).map(c => [c.id, c]));
    const novas = (novo.vendas || []).filter(v => v.status === 'ok' && !existentes.has(v.id));
    for (const v of novas) {
      const total = (v.pagamentos || []).filter(p => p.forma === 'crediario').reduce((s, p) => s + p.valor, 0);
      if (!total) continue;
      const c = clientes.get(v.clienteId);
      if (!c || !VALOR(total, 1)) throw new RangeError('O crediário exige cliente e valor válido.');
      const debitos = (novo.fiado || []).filter(f => f.vendaId === v.id && f.tipo === 'debito' && f.clienteId === c.id);
      if (debitos.reduce((s, f) => s + f.valor, 0) !== total) throw new RangeError('O lançamento de crediário difere da venda.');
      for (const d of debitos.filter(d => d.parcelas)) {
        if (!Array.isArray(d.parcelas)) throw new RangeError('O plano de parcelas é inválido.');
        const esperado = parcelas(d.valor, d.parcelas.length, d.parcelas[0]?.vencimento);
        if (esperado.some((p, i) => p.numero !== d.parcelas[i]?.numero || p.valor !== d.parcelas[i]?.valor ||
          p.vencimento !== d.parcelas[i]?.vencimento)) throw new RangeError('O plano de parcelas é inválido.');
      }
      const limite = c.limiteCrediario;
      if (limite != null) {
        const saldo = (novo.fiado || []).filter(f => f.clienteId === c.id)
          .reduce((s, f) => s + (f.tipo === 'debito' ? f.valor : -f.valor), 0);
        if (!VALOR(limite) || saldo > limite) throw new RangeError('Limite de crediário excedido para ' + c.nome + '.');
      }
    }
  }
  return { parcelas, pendencias, dataValida, validarLimites };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = crediarioLoja;
