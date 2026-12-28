'use strict';
const zlib = require('node:zlib');
const crypto = require('node:crypto');

function exigir(ok, msg) {
  if (!ok) throw Object.assign(new Error(msg), { status: 422 });
}
function relacoes(zip) {
  const fim = zip.lastIndexOf(Buffer.from([80, 75, 5, 6]));
  exigir(
    fim >= 0 && fim + 22 <= zip.length && zip.readUInt16LE(fim + 10) === 1,
    'Use o ZIP com um único relacoes.csv.'
  );
  const c = zip.readUInt32LE(fim + 16);
  exigir(
    c + 46 <= fim &&
      zip.readUInt32LE(c) === 0x02014b50 &&
      zip.toString('utf8', c + 46, c + 46 + zip.readUInt16LE(c + 28)) === 'relacoes.csv',
    'Arquivo relacoes.csv ausente.'
  );
  const pos = zip.readUInt32LE(c + 42),
    metodo = zip.readUInt16LE(c + 10);
  exigir(pos + 30 <= c && zip.readUInt32LE(pos) === 0x04034b50 && [0, 8].includes(metodo), 'ZIP inválido.');
  const ini = pos + 30 + zip.readUInt16LE(pos + 26) + zip.readUInt16LE(pos + 28);
  const bloco = zip.subarray(ini, ini + zip.readUInt32LE(c + 20));
  const dados = metodo ? zlib.inflateRawSync(bloco, { maxOutputLength: 24000000 }) : bloco;
  exigir(
    dados.length === zip.readUInt32LE(c + 24) && zlib.crc32(dados) === zip.readUInt32LE(c + 16),
    'ZIP danificado.'
  );
  return dados;
}
// Os PDFs de referência ReportLab fornecidos usam streams ASCII85 + Flate.
function lerPDF(pdf) {
  const s = pdf.toString('latin1'),
    paginas = new Map();
  exigir(s.startsWith('%PDF-'), 'PDF inválido.');
  let pagina = 0,
    total = 0;
  for (const m of s.matchAll(/\/ASCII85Decode\s+\/FlateDecode[^>]*>>\s*stream\r?\n([\s\S]*?)~>/g)) {
    const bytes = [];
    let n = 0,
      valor = 0;
    for (const c of m[1].replace(/\s/g, '')) {
      if (!n && c === 'z') {
        bytes.push(0, 0, 0, 0);
        continue;
      }
      valor = valor * 85 + c.charCodeAt(0) - 33;
      if (++n === 5) {
        bytes.push(valor >>> 24, (valor >>> 16) & 255, (valor >>> 8) & 255, valor & 255);
        valor = n = 0;
      }
    }
    if (n) {
      for (let i = n; i < 5; i++) valor = valor * 85 + 84;
      for (let j = 0; j < n - 1; j++) bytes.push((valor >>> (24 - 8 * j)) & 255);
    }
    const page = zlib.inflateSync(Buffer.from(bytes), { maxOutputLength: 2000000 });
    total += page.length;
    exigir(total <= 48000000, 'PDF grande demais.');
    pagina++;
    for (const [sku] of page.toString('latin1').matchAll(/ZP\d{4}/g)) {
      if (!paginas.has(sku) || paginas.get(sku) === 1) paginas.set(sku, pagina);
    }
  }
  exigir(paginas.size, 'Use o PDF de modelos Zoom com códigos ZP.');
  return { paginas, pagina };
}
function* csv(buf, cabecalho) {
  const texto = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  let aspas = false,
    linha = [],
    campo = '',
    primeira = true;
  for (let i = 0; i <= texto.length; i++) {
    const c = texto[i] ?? '\n';
    if (c === '"') {
      if (aspas && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else aspas = !aspas;
    } else if (!aspas && (c === ';' || c === '\n')) {
      linha.push(campo.trim());
      campo = '';
      if (c === ';') continue;
      if (primeira) exigir(linha.join(';') === cabecalho, 'Cabeçalho CSV incorreto.');
      else if (linha.length > 1) yield linha;
      primeira = false;
      linha = [];
    } else campo += c;
  }
  exigir(!aspas, 'Aspas abertas no CSV.');
}
function analisar({ pdf, catalogo, zip }) {
  const files = [pdf, catalogo, zip].map((x) => Buffer.from(x, 'base64'));
  const hash = crypto.createHash('sha256');
  for (const f of files) hash.update(crypto.createHash('sha256').update(f).digest());
  const { paginas, pagina } = lerPDF(files[0]);
  const refs = new Map(),
    modelos = new Set();
  for (const [sku, nome, categoria, un, lista, obs, qtd, custo, preco] of csv(
    files[1],
    'sku;nome;categoria;unidade;referencia_pdf;observacao;quantidade;custo_unitario;preco_venda'
  )) {
    exigir(
      /^ZP\d{4}$/.test(sku) && paginas.has(sku) && nome && nome.length <= 180 && lista && !refs.has(sku),
      'SKU repetido ou ausente no PDF: ' + sku
    );
    const especial = lista === 'LOJA' && /^Película 3D reduzida /i.test(nome);
    if (especial) exigir(obs.includes('|'), 'Informe o modelo principal antes do separador |.');
    const modelo = especial ? obs.split('|')[0].trim() : nome.replace(/^Película de tela - /, '');
    exigir(modelo && modelo.length <= 100, 'Modelo inválido em ' + sku);
    refs.set(sku, {
      sku,
      nome,
      modelo,
      lista,
      pagina: paginas.get(sku),
      tipo: especial ? 'Vidro 3D reduzida' : '',
      qtd,
      custo,
      preco,
      rel: [],
    });
    modelos.add(modelo);
  }
  exigir(refs.size && refs.size === paginas.size, 'PDF e CSV têm quantidades diferentes de referências.');
  const vistos = new Map();
  for (const [sku, pelicula, alvo, origem, status] of csv(
    relacoes(files[2]),
    'sku;pelicula;aparelho;origem;situacao_da_lista'
  )) {
    const r = refs.get(sku);
    exigir(
      r &&
        (r.modelo === pelicula || r.nome === pelicula) &&
        modelos.has(alvo) &&
        origem &&
        status &&
        origem.length < 80 &&
        status.length < 80,
      'Relação inválida: ' + sku + ' / ' + alvo
    );
    const chave = sku + '|' + alvo;
    if (vistos.has(chave)) {
      exigir(vistos.get(chave) === origem + status, 'Relações conflitantes: ' + chave);
      continue;
    }
    vistos.set(chave, origem + status);
    r.rel.push([alvo, origem, status]);
  }
  exigir(vistos.size, 'Nenhuma relação encontrada.');
  return { hash: hash.digest('hex'), refs: [...refs.values()], paginas: pagina, total: vistos.size };
}
module.exports = { analisar, exigir };
