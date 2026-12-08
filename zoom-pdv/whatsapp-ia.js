// Liga o atendimento com IA no WhatsApp (pasta ../atende-ia) junto com o servidor do PDV.
// Só liga se ele estiver instalado e configurado (src/server.js, node_modules e .env).
// Roda escondido, grava o que acontece em atende-ia/data/servidor.log e religa sozinho se cair.
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

function criar({ raiz }) {
  const pasta = path.join(raiz, '..', 'atende-ia');
  const script = path.join(pasta, 'src', 'server.js');
  const arqEnv = path.join(pasta, '.env');

  // porta do painel: a mesma do .env do atende-ia (PORT=...), ou 3000
  let porta = 3000;
  try {
    const m = fs.readFileSync(arqEnv, 'utf8').match(/^\s*PORT\s*=\s*(\d+)/m);
    if (m) porta = +m[1];
  } catch (e) { }

  let filho = null, quedas = 0, parando = false;
  const instalado = () => fs.existsSync(script) && fs.existsSync(arqEnv) && fs.existsSync(path.join(pasta, 'node_modules'));

  // responde se o painel do atendimento já está no ar
  function ligado() {
    return new Promise(ok => {
      const req = http.get({ host: '127.0.0.1', port: porta, path: '/api/ping', timeout: 1500 }, r => {
        let corpo = ''; r.on('data', c => (corpo += c)); r.on('end', () => ok(corpo.includes('atende-ia')));
      });
      req.on('error', () => ok(false));
      req.on('timeout', () => { req.destroy(); ok(false); });
    });
  }

  function ligar() {
    const pastaLog = path.join(pasta, 'data');
    fs.mkdirSync(pastaLog, { recursive: true });
    const log = fs.openSync(path.join(pastaLog, 'servidor.log'), 'a');
    const este = spawn(process.execPath, [script], { cwd: pasta, windowsHide: true, stdio: ['ignore', log, log] });
    filho = este;
    fs.closeSync(log);
    // ficou 1 minuto no ar sem cair: zera a contagem de quedas
    const estavel = setTimeout(() => { if (filho === este) quedas = 0; }, 60000);
    este.on('exit', () => {
      clearTimeout(estavel);
      if (filho === este) filho = null;
      if (parando) return;
      if (++quedas > 5) return console.log('  WhatsApp IA parou várias vezes. Veja o arquivo atende-ia\\data\\servidor.log');
      setTimeout(religarSeNecessario, 10000);
    });
  }

  async function religarSeNecessario() {
    if (parando || filho) return;
    if (!(await ligado())) ligar();
  }

  async function iniciar() {
    if (!instalado()) return;
    if (await ligado()) return console.log(`  WhatsApp IA:       http://localhost:${porta}/  (já estava ligado)`);
    ligar();
    console.log(`  WhatsApp IA:       http://localhost:${porta}/`);
  }

  function parar() {
    parando = true;
    if (filho) try { filho.kill(); } catch (e) { }
  }

  return { iniciar, parar, porta, instalado };
}

module.exports = { criar };
