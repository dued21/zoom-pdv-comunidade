'use strict';
const Peliculas = (() => {
  const tipos = [
    'Vidro comum',
    'Vidro 3D',
    'Vidro 3D reduzida',
    'Vidro 9D',
    'Cerâmica',
    'Privacidade',
    'Fosca',
    'Hidrogel',
  ];
  const rotulos = {
    original: 'Modelo original',
    sim: 'Confirmada pela loja',
    talvez: 'Com ressalvas',
    grupo: 'Mesmo grupo',
    alternativa: 'Alternativa indicada',
    base: 'Verificar encaixe',
    nao: 'Não serviu',
    sem: 'Sem informação',
  };
  function chave(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\+/g, 'plus')
      .replace(/[^a-z0-9]/g, '')
      .replace(/^appleiphone/, 'iphone')
      .replace(/^ip(?=\d|se|x)/, 'iphone')
      .replace(/^(iphone\d+)pm$/, '$1promax')
      .replace(/^(iphone\d+)p$/, '$1pro')
      .replace(/^xiaomi(?=redmi|poco|mi)/, '')
      .replace(/^rn(?=\d)/, 'redminote')
      .replace(/^rm(?=note|\d)/, 'redmi')
      .replace(/^pc(?=[a-z]\d)/, 'poco')
      .replace(/^motorola(?=moto|edge|razr)/, '')
      .replace(/^(motorola)?([ge]\d)/, 'moto$2')
      .replace(/^(?:samsung)?(?:galaxy)?note20(?=[45]g$)/, 'note20')
      .replace(/^samsung(?=galaxy)/, '')
      .replace(/^(samsung)?([asjm]\d)/, 'galaxy$2');
  }
  function indexar(b) {
    const refs = new Map(),
      nomes = new Map(),
      rel = new Map();
    b.modelos.forEach((n) => nomes.set(chave(n), n));
    b.refs.forEach((r) => refs.set(r.sku, { ...r, modelo: b.modelos[r.principal - 1] }));
    const chaves = b.modelos.map(chave);
    for (let i = 0; i < b.pares.length; i += 3) {
      const alvo = chaves[b.pares[i + 1]];
      const ref = refs.get(b.refs[b.pares[i]].sku);
      (ref.alvos ||= []).push(b.modelos[b.pares[i + 1]]);
      if (!rel.has(alvo)) rel.set(alvo, new Map());
      rel.get(alvo).set(b.refs[b.pares[i]].sku, b.notas[b.pares[i + 2]]);
    }
    const grupos = new Map();
    for (const g of b.grupos || []) grupos.set(chave(g.modelo), g);
    const complemento = new Map(),
      candidatos = new Map();
    for (const ficha of b.complemento || []) {
      const k = chave(ficha.modelo);
      if (!k || complemento.has(k)) continue;
      if (!nomes.has(k)) nomes.set(k, ficha.modelo);
      complemento.set(k, ficha);
      if (ficha.nivel === 'PENDENTE') continue;
      for (const modelo of ficha.opcoes) {
        const c = chave(modelo);
        if (!c || c === k) continue;
        if (!candidatos.has(c)) candidatos.set(c, new Set());
        candidatos.get(c).add(k);
      }
    }
    return { refs, nomes, rel, grupos, complemento, candidatos };
  }
  function id(p) {
    return p.id + '|' + p.pelicula.tipo.trim().toLowerCase();
  }
  function decisoes(s) {
    const mapa = new Map();
    for (const e of s.pelTestes || []) mapa.set(e.variante + '|' + chave(e.modelo), e);
    return mapa;
  }
  // O grupo classifica um vínculo já existente. Nunca cria um vínculo inverso.
  function classificar(ref, k, base) {
    const modelo = chave(ref.modelo);
    if (modelo === k) return 'original';
    const link = base.rel.get(k)?.get(ref.sku);
    if (!link) return 'sem';
    if (link[1] === 'Confirmada pela loja') return 'sim';
    const alvo = base.grupos.get(k),
      fonte = base.grupos.get(modelo);
    if (!alvo || !fonte) return 'base';
    // O asterisco do A3 indica uma lista incompleta, sem invalidar os pares explícitos do bloco.
    if (alvo.bloco === fonte.bloco && ['Contagem confere', 'Lista parcial'].includes(link[1])) return 'grupo';
    return link[1] === 'Contagem confere' ? 'alternativa' : 'base';
  }
  function avaliar(p, alvo, base, manual) {
    const k = chave(alvo);
    const teste = manual.get(id(p) + '|' + k);
    if (teste) return { nivel: teste.nivel, nota: teste.nota || '', manual: true };
    if (k && k === chave(p.modelo)) return { nivel: 'original' };
    // Uma indicação pode depender de uma marca ou material específico. Requer teste da variante.
    if (base.candidatos.get(chave(p.modelo))?.has(k)) {
      const ficha = base.complemento.get(k);
      return { nivel: 'base', conferir: true, nota: ficha.origem + ' · ' + ficha.nota };
    }
    const ref = base.refs.get(p.pelicula.sku);
    const link = base.rel.get(k)?.get(p.pelicula.sku);
    if (!link || !ref || (ref.tipo && ref.tipo !== p.pelicula.tipo)) return { nivel: 'sem' };
    const nivel = classificar(ref, k, base);
    const g = base.grupos.get(k);
    return {
      nivel,
      nota:
        g && nivel !== 'sim'
          ? 'Grupo ' + g.bloco + ' · A3 pág. ' + g.pagina + (link[1] !== 'Contagem confere' ? ' · ' + link[1] : '')
          : link.join(' · '),
    };
  }
  function buscar(s, alvo, base, disponivel = (p) => p.estoque) {
    const manual = decisoes(s),
      ordem = ['original', 'sim', 'grupo', 'alternativa', 'talvez', 'base', 'nao', 'sem'];
    return s.produtos
      .filter((p) => p.pelicula)
      .map((p) => {
        const item = avaliar(p, alvo, base, manual);
        return {
          ...item,
          p,
          q: disponivel(p),
          ok: !item.conferir && p.ativo && disponivel(p) > 0 && !['nao', 'sem'].includes(item.nivel),
        };
      })
      .sort((a, b) => Number(b.ok) - Number(a.ok) || ordem.indexOf(a.nivel) - ordem.indexOf(b.nivel) || b.q - a.q);
  }
  function relatorios(s, base) {
    const ps = s.produtos.filter((p) => p.pelicula),
      testes = decisoes(s);
    const vendas = new Map(),
      procura = new Map(),
      confirmadas = [],
      rejeitadas = [],
      alcance = [];
    const somar = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
    for (const v of s.vendas) if (v.status === 'ok') for (const i of v.itens) somar(vendas, i.prodId, i.qtd);
    for (const d of s.devolucoes || []) for (const i of d.itens) somar(vendas, i.prodId, -i.qtd);
    for (const e of s.pelBuscas || []) somar(procura, chave(e.modelo), 1);
    const nomes = new Map(base.nomes);
    for (const e of s.pelBuscas || []) if (!nomes.has(chave(e.modelo))) nomes.set(chave(e.modelo), e.modelo);
    for (const p of ps) {
      const modelos = new Map();
      for (const alvo of base.refs.get(p.pelicula.sku)?.alvos || []) modelos.set(chave(alvo), alvo);
      for (const alvo of base.candidatos.get(chave(p.modelo)) || []) modelos.set(alvo, base.nomes.get(alvo));
      modelos.set(chave(p.modelo), p.modelo);
      for (const t of testes.values()) if (t.variante === id(p)) modelos.set(chave(t.modelo), t.modelo);
      let certos = 0,
        pendentes = 0;
      for (const modelo of modelos.values()) {
        const r = avaliar(p, modelo, base, testes);
        if (['original', 'sim'].includes(r.nivel)) certos++;
        if (['base', 'grupo', 'alternativa', 'talvez'].includes(r.nivel)) pendentes++;
        const linha = [p.codigo, p.pelicula.tipo, modelo, r.nota || ''];
        if (r.nivel === 'sim') confirmadas.push(linha);
        if (r.nivel === 'nao') rejeitadas.push(linha);
      }
      alcance.push([p.codigo, p.nome, p.pelicula.tipo, certos, pendentes]);
    }
    const cab = ['SKU', 'Produto', 'Tipo'],
      comp = ['SKU', 'Tipo', 'Aparelho', 'Observação'];
    const linha = (p) => [p.codigo, p.nome, p.pelicula.tipo];
    return [
      [
        'Mais vendidas',
        [...cab, 'Unidades líquidas'],
        ps.map((p) => [...linha(p), vendas.get(p.id) || 0]).sort((a, b) => b[3] - a[3]),
      ],
      [
        'Mais procurados',
        ['Aparelho', 'Consultas'],
        [...procura].map(([m, n]) => [nomes.get(m), n]).sort((a, b) => b[1] - a[1]),
      ],
      [
        'Sem estoque',
        [...cab, 'Local'],
        ps.filter((p) => p.estoque <= 0).map((p) => [...linha(p), p.pelicula.local]),
      ],
      ['Confirmadas', comp, confirmadas],
      ['Rejeitadas', comp, rejeitadas],
      [
        'Reposição',
        [...cab, 'Saldo', 'Mínimo', 'Comprar'],
        ps
          .filter((p) => p.ativo && p.estoque <= p.estoqueMin)
          .map((p) => [...linha(p), p.estoque, p.estoqueMin, Math.max(1, 2 * p.estoqueMin - p.estoque)]),
      ],
      [
        'Cobertura',
        [...cab, 'Originais e confirmados', 'A testar'],
        alcance.sort((a, b) => b[3] - a[3] || b[4] - a[4]),
      ],
    ];
  }
  return { tipos, rotulos, chave, indexar, id, decisoes, classificar, avaliar, buscar, relatorios };
})();
if (typeof module !== 'undefined') module.exports = Peliculas;
