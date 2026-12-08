'use strict';
const { randomBytes } = require('node:crypto');
const { ErroOperacao, portalPublico, responderPortal } = require('./operacoes-loja');

const ROTA = /^\/acompanhar\/([a-f0-9]{48})$/;
const html = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const moeda = centavos => brl.format(centavos / 100);

function pagina(dados, nonce, aviso) {
  const cotacao = dados?.cotacao;
  const status = dados?.decisao === 'aprovar' ? 'Orçamento aprovado' : dados?.decisao === 'recusar' ? 'Orçamento recusado' : '';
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
  </style><main>${aviso ? `<p class="aviso" role="alert">${html(aviso)}</p>` : ''}
  ${dados ? `<header>${html(dados.loja)}<h1>Ordem de serviço nº ${html(dados.numero)}</h1>
  ${dados.aparelho ? `<p>${html(dados.aparelho)}</p>` : ''}<span class="estado">${html(dados.status)}</span>
  ${dados.previsao ? `<p>Previsão de entrega <time datetime="${dados.previsao}">${dados.previsao.split('-').reverse().join('/')}</time></p>` : ''}</header>
  ${cotacao.itens.length ? `<h2>Orçamento</h2><table><thead><tr><th>Item</th><th>Qtd.</th><th>Valor</th></tr></thead>
  <tbody>${cotacao.itens.map(i => `<tr><td>${html(i.nome)}</td><td>${i.qtd}</td><td>${moeda(i.qtd * i.valor)}</td></tr>`).join('')}</tbody>
  <tfoot>${cotacao.desconto ? `<tr><td colspan="2">Desconto</td><td>${moeda(cotacao.desconto)}</td></tr>` : ''}<tr><td colspan="2">Total</td><td>${moeda(cotacao.total)}</td></tr></tfoot></table>` : ''}
  ${status ? `<p role="status"><strong>${status}</strong></p>` : ''}
  ${dados.podeResponder && !dados.decisao ? `<form method="post"><input type="hidden" name="versao" value="${dados.versao}">
    <button name="decisao" value="aprovar">Aprovar orçamento</button><button name="decisao" value="recusar">Recusar orçamento</button></form>` : ''}`
  : '<h1>Link indisponível</h1><p>Peça um novo link à assistência.</p>'}</main></html>`;
}

function criarAtendimento({ estado, salvar, lerCorpo }) {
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
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
    };
    const data = new Date().toISOString();
    let codigo = 200, dados, aviso;
    try {
      if (req.method === 'POST') {
        if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) {
          throw new ErroOperacao(415, 'Formato de resposta inválido.');
        }
        const form = new URLSearchParams(await lerCorpo(req, 2048));
        const novo = structuredClone(estado());
        if (responderPortal(novo, token, form.get('decisao'), form.get('versao'), data)) salvar(novo);
        res.writeHead(303, { ...cabecalhos, Location: rota });
        return res.end();
      }
      dados = portalPublico(estado(), token, data).publico;
    } catch (e) {
      codigo = e instanceof ErroOperacao ? e.status : 500;
      aviso = e instanceof ErroOperacao ? e.message : 'Não foi possível concluir a operação.';
      if (codigo !== 404) {
        try { dados = portalPublico(estado(), token, data).publico; } catch { }
      }
    }
    res.writeHead(codigo, cabecalhos);
    res.end(pagina(dados, nonce, aviso));
  };
}

module.exports = { criarAtendimento };
