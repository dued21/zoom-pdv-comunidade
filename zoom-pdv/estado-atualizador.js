'use strict';
const fs = require('node:fs');
const path = require('node:path');
function historico(arquivo) {
  let fd;
  const lista = [];
  try {
    fd = fs.openSync(path.join(path.dirname(arquivo), 'atualizacao.log'), 'r');
    const size = fs.fstatSync(fd).size;
    const buf = Buffer.alloc(Math.min(size, 256 * 1024));
    const n = fs.readSync(fd, buf, 0, buf.length, size - buf.length);
    // Nunca retornar linhas do log, que podem conter caminhos e endereços privados.
    for (const linha of buf.toString('utf8',0,n).split(/\r?\n/).reverse()) {
      const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d) (Atualização|Versão) (\d+\.\d+\.\d+) (instalada|iniciada)\.$/.exec(linha);
      if (!m || !Number.isFinite(Date.parse(m[1]))) continue;
      const evento = {data:new Date(m[1]).toISOString(), versao:m[3], tipo:m[4]};
      if (lista.at(-1)?.versao === evento.versao) {
        if (evento.tipo === 'instalada') lista[lista.length-1] = evento;
      } else lista.push(evento);
      if (lista.length >= 50) break;
    }
  } catch {} finally { if (fd !== undefined) fs.closeSync(fd); }
  return lista;
}
module.exports = function estadoAtualizador(local, incluirHistorico) {
  const arquivo = process.env.ZOOM_ATUALIZADOR_ESTADO;
  const formato = /^\d+\.\d+\.\d+$/;
  const versao = process.env.ZOOM_VERSAO_APP || '';
  const info = {versao:formato.test(versao)?versao:null,situacao:'indisponivel',data:null,pronta:null};
  if (!arquivo) return info;
  if (local && incluirHistorico) info.historico = historico(arquivo);
  try {
    const [v,status,data,nova,b,t] = fs.readFileSync(arquivo,'utf8').split(/\r?\n/);
    if (v !== versao || !['agendado','desativado','verificando','baixando','validando','falha','disponivel','atual'].includes(status)) return info;
    info.situacao = status;
    if (Number.isFinite(Date.parse(data))) info.data = new Date(data).toISOString();
    if (formato.test(nova)) info.pronta = nova;
    const bytes=Number(b),total=Number(t);
    if (['baixando','validando'].includes(status) && info.pronta && Number.isSafeInteger(bytes) &&
        Number.isSafeInteger(total) && total>0 && bytes>=0 && bytes<=total) {
      info.progresso = {bytes,total,percentual:Math.floor(100*bytes/total)};
    }
  } catch {}
  return info;
};

