'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { normalizarImei } = require('./diagnostico');
const modelos = require('./iphone-modelos.json');

const UDID = /^(?:[a-f0-9]{40}|[a-f0-9]{8}-[a-f0-9]{16})$/i;
const PROPRIEDADES = /^(ProductType|ProductVersion|BuildVersion|SerialNumber|InternationalMobileEquipmentIdentity2?):[ \t]*(.{0,100})$/gm;

function interpretar(saida) {
  const d = Object.fromEntries(Array.from(saida.replace(/\r/g, '').matchAll(PROPRIEDADES), m => [m[1], m[2].trim()]));
  const produto = d.ProductType || '';
  if (!/^iPhone\d{1,3},\d{1,3}$/.test(produto)) {
    if (produto) throw new Error('O aparelho Apple conectado não é um iPhone.');
    throw new Error('Não foi possível confirmar o modelo do iPhone. Desbloqueie e toque em Confiar, se solicitado.');
  }
  const imei = normalizarImei(d.InternationalMobileEquipmentIdentity);
  const imei2 = normalizarImei(d.InternationalMobileEquipmentIdentity2);
  return {
    marca: 'Apple',
    modelo: modelos[produto] || produto,
    tipo: 'Celular',
    serial: /^[A-Z0-9]{1,32}$/i.test(d.SerialNumber || '') ? d.SerialNumber : '',
    ios: /^\d{1,3}(?:\.\d{1,3}){0,3}$/.test(d.ProductVersion || '') ? d.ProductVersion : '',
    build: /^[A-Z0-9]{1,32}$/i.test(d.BuildVersion || '') ? d.BuildVersion : '',
    imei,
    imei2: imei2 !== imei ? imei2 : '',
  };
}

function criar(raiz) {
  const pasta = process.env.ZOOM_IPHONE_TOOLS || path.join(raiz, 'iphone-tools');
  function rodar(nome, args, timeout = 9000) {
    return new Promise(resolve => {
      execFile(path.join(pasta, nome + '.exe'), args, { windowsHide: true, timeout, maxBuffer: 512 * 1024 },
        (falha, stdout, stderr) => resolve({ falha, stdout, stderr }));
    });
  }

  async function listar() {
    const ajuda = 'Abra Dispositivos Apple no Windows e confirme se o iPhone aparece com um cabo USB de dados.';
    if (!['idevice_id.exe', 'ideviceinfo.exe'].every(nome => fs.existsSync(path.join(pasta, nome))))
      return { aparelhos: [], erro: 'O leitor USB de iPhone está ausente. Instale libimobiledevice para Windows e configure ZOOM_IPHONE_TOOLS com a pasta dos utilitários.' };
    const { falha, stdout } = await rodar('idevice_id', ['--list'], 2000);
    if (falha) return { aparelhos: [], erro: 'Não foi possível consultar o serviço USB da Apple. ' + ajuda };
    const ids = [...new Set(stdout.split(/\r?\n/).map(l => l.trim()).filter(l => UDID.test(l)))];
    return { aparelhos: ids.map(id => ({ id })), erro: ids.length ? '' : 'Nenhum iPhone disponível por USB. ' + ajuda };
  }

  async function identificar(id) {
    if (typeof id !== 'string' || !UDID.test(id)) throw new Error('Identificador USB do iPhone inválido.');
    const { falha, stdout, stderr } = await rodar('ideviceinfo', ['--udid', id]);
    if (falha || !stdout.trim()) {
      if (/not found|no device/i.test(stderr)) throw new Error('O iPhone foi desconectado. Reconecte e escolha o aparelho novamente.');
      throw new Error('Desbloqueie o iPhone, toque em Confiar se for solicitado e tente de novo. Confira a conexão em Dispositivos Apple.');
    }
    return interpretar(stdout);
  }

  return { listar, identificar };
}

module.exports = { criar };
