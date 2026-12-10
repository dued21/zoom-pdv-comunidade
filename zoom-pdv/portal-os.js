'use strict';
const { randomBytes } = require('node:crypto');
const { ErroOperacao, portalPublico, responderPortal } = require('./operacoes-loja');

const ROTA = /^\/acompanhar\/([a-f0-9]{48})(?:\/foto\/([a-f0-9]{24}\.(?:jpg|png|webp)))?$/;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const html = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const moeda = centavos => brl.format(centavos / 100);

function pagina(dados, nonce, aviso) {
  const cotacao = dados?.cotacao;
  const status = { aprovar: 'Orçamento aprovado', parcial: 'Orçamento aprovado parcialmente', recusar: 'Orçamento recusado' }[dados?.decisao];
  const responder = dados?.podeResponder && !dados.decisao;
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Acompanhar ordem de serviço</title><style nonce="${nonce}">
  *{box-sizing:border-box}body{margin:0;background:#f2f6fb;color:#19273a;font:16px system-ui,sans-serif}
  main{width:min(100% - 28px,640px);margin:36px auto;background:#fff;border:1px solid #dbe2ec;border-radius:16px;padding:clamp(16px,5vw,32px)}
  h1{margin:8px 0 12px;font-size:clamp(24px,6vw,32px)}h2{margin-top:28px;font-size:20px}
  .estado{display:inline-block;background:#e5edf8;border-radius:8px;padding:8px 12px;font-weight:650}
  table{border-collapse:collapse;width:100%}td,th{padding:10px 5px;border-bottom:1px solid #dbe2ec;text-align:left}
  td:last-child,th:last-child{text-align:right}tfoot{font-weight:700}form{display:flex;gap:12px;flex-wrap:wrap;margin-top:22px}
  button{min-height:44px;border:1px solid #34679d;border-radius:8px;padding:8px 14px;background:#fff;color:#16436e;font:inherit;font-weight:650;cursor:pointer}
  button:first-of-type{background:#174c82;color:#fff}.aviso{background:#fff3d4;padding:12px;border-radius:8px}
  input[type=checkbox]{width:22px;height:22px;vertical-align:middle;margin-right:8px}
  .fotos{display:grid;grid-template-columns:repeat(auto-fit,minmax(124px,1fr));gap:12px}.fotos img{width:100%;height:130px;object-fit:contain;background:#edf2f8;border-radius:8px}
  </style><main>${aviso ? `<p class="aviso" role="alert">${html(aviso)}</p>` : ''}
  ${dados ? `<header>${html(dados.loja)}<h1>Ordem de serviço nº ${html(dados.numero)}</h1>
  ${dados.aparelho ? `<p>${html(dados.aparelho)}</p>` : ''}<span class="estado">${html(dados.status)}</span>
  ${dados.previsao ? `<p>Previsão de entrega <time datetime="${dados.previsao}">${dados.previsao.split('-').reverse().join('/')}</time></p>` : ''}
  <p>${dados.garantia ? `Garantia do serviço de ${dados.garantia} dias` : 'Serviço sem garantia cadastrada'}</p></header>
  ${dados.fotos.length ? `<h2>Fotos do aparelho</h2><div class="fotos">${dados.fotos.map(f =>
    `<img loading="lazy" src="${html(dados.rota)}/foto/${f.nome}" alt="${html(f.titulo)}">`).join('')}</div>` : ''}
  ${cotacao.itens.length ? `<h2>Orçamento</h2><table><thead><tr><th>Item</th><th>Qtd.</th><th>Valor</th></tr></thead>
  <tbody>${cotacao.itens.map((i, indice) => `<tr><td>${responder
    ? `<label><input type="checkbox" form="resposta-orcamento" name="item" value="${indice}" checked>${html(i.nome)}</label>`
    : html(i.nome) + (dados.decisao === 'parcial' ? ` <small>(${dados.selecao.includes(indice) ? 'aprovado' : 'fora da aprovação'})</small>` : '')}</td><td>${i.qtd}</td><td>${moeda(i.qtd * i.valor)}</td></tr>`).join('')}</tbody>
  <tfoot>${cotacao.desconto ? `<tr><td colspan="2">Desconto</td><td>${moeda(cotacao.desconto)}</td></tr>` : ''}<tr><td colspan="2">Total</td><td>${moeda(cotacao.total)}</td></tr></tfoot></table>` : ''}
  ${status ? `<p role="status"><strong>${status}</strong>${dados.decisao === 'parcial' ? ' · ' + moeda(dados.totalAprovado) : ''}</p>` : ''}
  ${responder ? `<p>Marque os itens que deseja aprovar. O desconto é ajustado proporcionalmente quando você aprova só uma parte.</p>
    <form method="post" id="resposta-orcamento"><input type="hidden" name="versao" value="${dados.versao}"><input type="hidden" name="selecao" value="1">
    <button name="decisao" value="aprovar">Aprovar orçamento</button><button name="decisao" value="recusar">Recusar orçamento</button></form>` : ''}`
  : '<h1>Link indisponível</h1><p>Peça um novo link à assistência.</p>'}</main></html>`;
}

function criarAtendimento({ estado, salvar, lerCorpo, lerFoto }) {
  return async (req, res, rota) => {
    const match = ROTA.exec(rota);
    if (!match || !['GET', 'POST'].includes(req.method)) {
      res.writeHead(404, { 'Cache-Control': 'no-store' });
      return res.end('Não encontrado');
    }
    const token = match[1];
    const nonce = randomBytes(18).toString('base64');
    const cabecalhos = {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; img-src 'self'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
    };
    const data = new Date().toISOString();
    let codigo = 200, dados, aviso;
    try {
      const foto = match[2];
      if (foto) {
        try {
          if (req.method !== 'GET' || !portalPublico(estado(), token, data).publico.fotos.some(f => f.nome === foto)) throw new Error();
          const bytes = await lerFoto(foto);
          res.writeHead(200, { ...cabecalhos, 'Content-Type': MIME[foto.split('.').at(-1)], 'Cross-Origin-Resource-Policy': 'same-origin' });
          return res.end(bytes);
        } catch {
          res.writeHead(404, { ...cabecalhos, 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Foto indisponível.');
        }
      }
      if (req.method === 'POST') {
        if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) {
          throw new ErroOperacao(415, 'Formato de resposta inválido.');
        }
        const form = new URLSearchParams(await lerCorpo(req, 8192));
        const escolha = form.has('selecao') ? form.getAll('item').map(s => /^\d{1,4}$/.test(s) ? Number(s) : NaN) : undefined;
        const novo = structuredClone(estado());
        if (responderPortal(novo, token, form.get('decisao'), form.get('versao'), data, escolha)) salvar(novo);
        res.writeHead(303, { ...cabecalhos, Location: rota });
        return res.end();
      }
      dados = { ...portalPublico(estado(), token, data).publico, rota };
    } catch (e) {
      codigo = e instanceof ErroOperacao ? e.status : 500;
      aviso = e instanceof ErroOperacao ? e.message : 'Não foi possível concluir a operação.';
      if (codigo !== 404) {
        try { dados = { ...portalPublico(estado(), token, data).publico, rota }; } catch { }
      }
    }
    res.writeHead(codigo, cabecalhos);
    res.end(pagina(dados, nonce, aviso));
  };
}

module.exports = { criarAtendimento };
