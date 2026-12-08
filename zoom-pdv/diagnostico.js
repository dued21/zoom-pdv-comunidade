// Zoom PDV - diagnóstico de celulares Android pelo cabo USB (ADB)
// Só lê informações técnicas do aparelho. Não acessa fotos, mensagens, contas nem arquivos do cliente.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const SERIAL_OK = /^[\w.:\-]{1,64}$/;
const PACOTE_OK = /^[a-zA-Z][\w.]{1,150}$/;
const TESTES = new Set(['tela', 'touch', 'multitoque', 'alto', 'mic', 'camtras', 'camfront',
  'vibra', 'sensores', 'lanterna', 'proximidade', 'auricular', 'wifi', 'bluetooth', 'chip', 'carga']);
const VALIDADE_TESTES = 30 * 60e3;
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// ---------- achar o adb ----------
function acharAdb(raiz) {
  const L = process.env.LOCALAPPDATA || '';
  const cand = [
    path.join(raiz, 'platform-tools', 'adb.exe'),
    path.join(L, 'Microsoft', 'WinGet', 'Links', 'adb.exe'),
    path.join(L, 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    'C:\\platform-tools\\adb.exe',
  ];
  try {
    const pk = path.join(L, 'Microsoft', 'WinGet', 'Packages');
    for (const d of fs.readdirSync(pk)) if (/^Google\.PlatformTools/i.test(d)) cand.push(path.join(pk, d, 'platform-tools', 'adb.exe'));
  } catch (e) { }
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) if (dir) cand.push(path.join(dir, process.platform === 'win32' ? 'adb.exe' : 'adb'));
  return cand.find(f => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } }) || null;
}

function rodar(adb, args, { timeout = 30000, buffer = false } = {}) {
  return new Promise(ok => {
    execFile(adb, args, { timeout, windowsHide: true, maxBuffer: (buffer ? 24 : 2) * 1024 * 1024, encoding: buffer ? 'buffer' : 'utf8' }, (err, stdout, stderr) => {
      ok({ ok: !err, saida: stdout, erro: err ? (err.killed ? 'O ADB excedeu o tempo de resposta.' : String(stderr || err.message).trim().slice(0, 400)) : '' });
    });
  });
}

// ---------- leitura das saídas ----------
function lerDevices(txt) {
  return String(txt).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const [serial, primeiro, ...resto] = l.split(/\s+/);
    const estado = primeiro === 'no' && resto[0] === 'permissions' ? 'no permissions' : primeiro;
    const kv = {}; resto.forEach(p => { const i = p.indexOf(':'); if (i > 0) kv[p.slice(0, i)] = p.slice(i + 1); });
    const usb = Boolean(kv.usb) && !/^emulator-/i.test(serial);
    return { serial, estado, modelo: (kv.model || '').replace(/_/g, ' '), produto: kv.product || '', usb,
      transporte: /^\d+$/.test(kv.transport_id || '') ? kv.transport_id : '' };
  }).filter(d => SERIAL_OK.test(d.serial) && ['device', 'unauthorized', 'offline', 'recovery', 'sideload', 'bootloader', 'no permissions', 'authorizing', 'rescue'].includes(d.estado));
}
function secoes(txt) {
  const out = {}; let atual = null;
  for (const l of String(txt).split(/\r?\n/)) {
    const m = l.match(/^===(\w+)===$/);
    if (m) { atual = m[1]; out[atual] = []; } else if (atual) out[atual].push(l);
  }
  for (const k in out) out[k] = out[k].join('\n').trim();
  return out;
}
function lerProps(txt) { const p = {}; String(txt).replace(/^\[([^\]]+)\]: \[([^\]]*)\]/gm, (_, k, v) => { p[k] = v; }); return p; }
function lerKV(txt) { const o = {}; String(txt).split(/\r?\n/).forEach(l => { const m = l.match(/^\s*([^:]+?):\s*(.*)$/); if (m) o[m[1].trim()] = m[2].trim(); }); return o; }
function lerImei(txt) {
  const s = (String(txt).match(/'([^']*)'/g) || []).map(x => x.slice(1, -1)).join('').replace(/[^0-9]/g, '');
  return /^\d{15}$/.test(s) ? s : '';
}
function normalizarImei(s) {
  const n = String(s || '').trim().replace(/[ -]/g, '');
  if (!/^\d{15}$/.test(n) || /^(\d)\1+$/.test(n)) return '';
  const soma = [...n].reduce((acc, x, i) => {
    const d = Number(x) * (i % 2 ? 2 : 1);
    return acc + (d > 9 ? d - 9 : d);
  }, 0);
  return soma % 10 === 0 ? n : '';
}

function identidade(sec, serial) {
  const p = lerProps(sec.props);
  const primeira = [p['ro.product.manufacturer'], p['ro.product.brand']].find(Boolean) || '';
  const candidatos = Object.entries(p).filter(([k]) => /(?:^|[._])imei(?:[._]?[12])?$/i.test(k))
    .map(([k, v]) => ({ slot2: /2$/.test(k), numero: normalizarImei(v) })).filter(x => x.numero);
  const unicos = slot2 => [...new Set(candidatos.filter(x => x.slot2 === slot2).map(x => x.numero))];
  const primarios = unicos(false), secundarios = unicos(true);
  const imei = primarios.length === 1 ? primarios[0] : '';
  return {
    marca: primeira ? primeira[0].toUpperCase() + primeira.slice(1) : '',
    modelo: p['ro.product.model'] || '',
    nome: p['ro.product.marketname'] || p['ro.product.vendor.marketname'] || p['ro.config.marketing_name'] || '',
    serial: p['ro.serialno'] || p['ro.boot.serialno'] || serial,
    android: p['ro.build.version.release'] || '',
    build: p['ro.build.display.id'] || '',
    armazenamento: lerDf(sec.df)?.total ?? null,
    imei, imei2: secundarios.length === 1 && secundarios[0] !== imei ? secundarios[0] : '',
  };
}

function imeisDaTela(xml) {
  const slots = [new Set(), new Set()];
  let aguardando = null;
  for (const no of String(xml).matchAll(/<node\b[\s\S]*?>/g)) {
    const textos = [...no[0].matchAll(/\b(?:text|content-desc)="([^"]*)"/g)]
      .map(m => m[1].replace(/&#(?:10|13);/g, ' ').trim()).filter(Boolean);
    if (!textos.length) continue;
    for (const texto of new Set(textos)) {
      const rotulo = texto.match(/^IMEI(?:\s*(?:\(\s*(?:(?:SIM\s*)?(?:slot\s*)?)?([12])\s*\)|([12])(?!\d)))?\s*[:–-]?\s*(.*)$/i);
      if (rotulo && (rotulo[0].length === 4 || /[\s:(0-9–-]/.test(texto[4] || ' '))) {
        const valor = rotulo[3];
        const slot = (rotulo[1] || rotulo[2]) === '2' ? 1 : 0;
        const imei = normalizarImei(valor);
        if (imei) slots[slot].add(imei);
        aguardando = valor ? null : slot;
      } else if (aguardando != null) {
        const imei = normalizarImei(texto);
        if (imei) slots[aguardando].add(imei);
        aguardando = null;
      }
    }
  }
  const [imei, imei2] = slots.map(s => s.size === 1 ? [...s][0] : '');
  return { imei, imei2: imei2 === imei ? '' : imei2 };
}
function lerDf(txt) {
  const row = String(txt).match(/^\s*(?:\S+\s+)?(\d+)\s+(\d+)\s+(\d+)\s+\d+%\s+\/data\s*$/m);
  if (!row) return null;
  const [total, usado, livre] = row.slice(1).map(x => +x * 1024);
  return [total, usado, livre].every(Number.isSafeInteger) && total > 0 && usado <= total && livre <= total ? { total, usado, livre } : null;
}
function lerDiskstats(txt) {
  const t = String(txt); const num = k => { const m = t.match(new RegExp('^' + k + ':\\s*(\\d+)', 'm')); return m ? +m[1] : null; };
  const arr = k => { const m = t.match(new RegExp('^' + k + ':\\s*\\[(.*)\\]', 'm')); return m ? m[1].split(',').map(s => s.trim().replace(/^"|"$/g, '')) : []; };
  const nomes = arr('Package Names'), apps = arr('App Sizes').map(Number), dados = arr('App Data Sizes').map(Number), cache = arr('Cache Sizes').map(Number);
  // Android informa cache como parte dos dados do app.
  const pesados = nomes.map((p, i) => ({ pacote: p, total: apps[i] + dados[i], cache: cache[i] }))
    .filter(a => PACOTE_OK.test(a.pacote) && Number.isSafeInteger(a.total) && a.total > 0).sort((a, b) => b.total - a.total).slice(0, 12);
  return {
    apps: num('App Size'), dadosApps: num('App Data Size'), cacheApps: num('App Cache Size'), fotos: num('Photos Size'), videos: num('Videos Size'),
    audio: num('Audio Size'), downloads: num('Downloads Size'), sistema: num('System Size'), outros: num('Other Size'), pesados,
  };
}
function lerMeminfo(txt) { const g = k => { const m = String(txt).match(new RegExp('^' + k + ':\\s*(\\d+)', 'm')); return m ? +m[1] * 1024 : null; }; return { total: g('MemTotal'), disponivel: g('MemAvailable') }; }
const SAUDE_BAT = { 1: 'Desconhecida', 2: 'Boa', 3: 'Superaquecida', 4: 'Morta', 5: 'Sobretensão', 6: 'Falha', 7: 'Fria' };
const STATUS_BAT = { 1: 'Desconhecido', 2: 'Carregando', 3: 'Descarregando', 4: 'Não carregando', 5: 'Cheia' };

function interpretar(sec) {
  const P = lerProps(sec.props);
  const B = lerKV(sec.battery);
  const num = (s, min = -Infinity, max = Infinity) => {
    const raw = String(s ?? '').trim();
    const n = /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const bool = s => /^(1|true)$/.test(String(s).trim()) ? true : /^(0|false)$/.test(String(s).trim()) ? false : null;
  const sys = k => { const v = num((String(sec.bsys || '').match(new RegExp('^' + k + '=(.*)$', 'm')) || [])[1]); return v; };
  const escala = num(B.scale, 1, 100000) ?? 100, nivel = num(B.level, 0, escala);
  const pct = nivel != null ? Math.round(nivel / escala * 100) : null;
  const contador = num(B['Charge counter'], 1, 30000000); // µAh
  const fullDesign = sys('charge_full_design'), full = sys('charge_full');
  const ciclos = [sys('cycle_count'), sys('battery_cycle'), num(B['cycle count'] ?? B['Cycle count'])].find(n => Number.isInteger(n) && n >= 0 && n <= 100000) ?? null;
  const asoc = num(B.mSavedBatteryAsoc) ?? sys('battery_asoc') ?? null; // Samsung: saúde da bateria em %
  let saudePct = null;
  let fonteSaude = '';
  if (asoc != null && asoc > 0 && asoc <= 110) { saudePct = Math.round(asoc); fonteSaude = 'Indicador do fabricante'; }
  else if (full > 0 && fullDesign > 0 && full / fullDesign <= 1.2) { saudePct = Math.round(full / fullDesign * 100); fonteSaude = 'Carga cheia ÷ capacidade de projeto'; }
  const capEstimada = full >= 100000 && full <= 30000000 ? Math.round(full / 1000) : pct >= 20 && contador ? Math.round(contador / pct * 100 / 1000) : null;
  const meminfo = lerMeminfo(sec.mem);
  const df = lerDf(sec.df);
  const ds = lerDiskstats(sec.disk);
  const wm = (String(sec.wm).match(/Physical size:\s*(\d+x\d+)/) || [])[1] || '';
  const telaAtiva = (String(sec.wm).match(/Override size:\s*(\d+x\d+)/) || [])[1] || '';
  const dens = (String(sec.wm).match(/Physical density:\s*(\d+)/) || [])[1] || '';
  const uptime = num(String(sec.uptime).split(/\s+/)[0]);
  const feats = new Set(String(sec.features || '').split(/\r?\n/).filter(line => line.startsWith('feature:')).map(line => line.slice(8)));
  const tem = feature => feats.size ? feats.has('android.hardware.' + feature) : null;
  const nCam = num((String(sec.camera).match(/Number of camera devices:\s*(\d+)/i) || [])[1], 0, 32);
  const currentNow = num(sys('current_now'), -30000000, 30000000);
  const thermal = num((String(sec.thermal).match(/Thermal Status:\s*(\d+)/i) || [])[1], 0, 6);
  const fontes = { bateria: pct != null || Object.hasOwn(B, 'status'), armazenamento: !!df,
    memoria: meminfo.total != null, tela: !!wm, recursos: feats.size > 0, temperatura: thermal != null };
  const marca = P['ro.product.manufacturer'] || P['ro.product.brand'] || '';
  const nome = P['ro.product.marketname'] || P['ro.product.vendor.marketname'] || P['ro.config.marketing_name'] || P['ro.product.odm.marketname'] || '';
  return {
    aparelho: {
      marca: marca ? marca[0].toUpperCase() + marca.slice(1) : '', modelo: P['ro.product.model'] || '', nome,
      android: P['ro.build.version.release'] || '', sdk: +P['ro.build.version.sdk'] || null, patch: P['ro.build.version.security_patch'] || '',
      build: P['ro.build.display.id'] || '', serial: P['ro.serialno'] || P['ro.boot.serialno'] || '', imei: lerImei(sec.imei1), imei2: lerImei(sec.imei2),
      cpu: P['ro.soc.model'] || P['ro.board.platform'] || P['ro.hardware'] || '', nucleos: (String(sec.cpu).match(/^processor/gm) || []).length || null,
      tela: wm, telaAtiva, densidade: dens, bootloader: P['ro.boot.verifiedbootstate'] || '', flashLocked: P['ro.boot.flash.locked'] || '',
      root: /\/su\b/.test(String(sec.su)), locale: P['persist.sys.locale'] || P['ro.product.locale'] || '',
      abi: P['ro.product.cpu.abilist'] || P['ro.product.cpu.abi'] || '', criptografia: P['ro.crypto.state'] || '',
    },
    bateria: {
      nivel: pct, status: STATUS_BAT[num(B.status)] || B.status || '', saude: SAUDE_BAT[num(B.health)] || B.health || '',
      temperatura: num(B.temperature, -300, 1000) == null ? null : num(B.temperature) / 10, voltagem: num(B.voltage, 1500, 20000) == null ? null : num(B.voltage) / 1000,
      tecnologia: B.technology || '', usb: bool(B['USB powered']), ac: bool(B['AC powered']), sem_fio: bool(B['Wireless powered']),
      ciclos, saudePct, fonteSaude, capEstimada, capMedida: full >= 100000 && full <= 30000000, capProjeto: fullDesign >= 100000 && fullDesign <= 30000000 ? Math.round(fullDesign / 1000) : null, correnteMa: currentNow != null ? currentNow / 1000 : null,
    },
    armazenamento: { ...(df || {}), detalhe: ds },
    memoria: meminfo,
    sistema: { uptimeSeg: uptime, apps3: sec.apps3?.startsWith('package:') ? sec.apps3.split(/\r?\n/).filter(l => l.startsWith('package:')).length : null, animacao: num(sec.anim), thermal },
    conexao: {
      wifi: bool(sec.wifion), bluetooth: bool(sec.bton),
      chip: P['gsm.sim.state'] || '', operadora: P['gsm.operator.alpha'] || P['gsm.sim.operator.alpha'] || '',
    },
    hardware: {
      cameras: nCam, digital: tem('fingerprint'), nfc: tem('nfc'), faceid: tem('biometrics.face'),
      acelerometro: tem('sensor.accelerometer'), giroscopio: tem('sensor.gyroscope'), proximidade: tem('sensor.proximity'),
      luz: tem('sensor.light'), bussola: tem('sensor.compass'), lanterna: tem('camera.flash'),
    },
    coleta: { fontes },
  };
}

const BSYS = 'for f in cycle_count battery_cycle charge_full charge_full_design battery_asoc current_now; do for d in /sys/class/power_supply/battery /sys/class/power_supply/bms; do [ -r $d/$f ] && echo "$f=$(cat $d/$f)" && break; done; done';
const SCRIPT = [
  ['props', 'getprop'],
  ['battery', 'dumpsys battery'],
  ['bsys', BSYS],
  ['mem', 'cat /proc/meminfo'],
  ['df', 'df -k /data'],
  ['disk', 'dumpsys -t 5 diskstats'],
  ['wm', 'wm size; wm density'],
  ['uptime', 'cat /proc/uptime'],
  ['cpu', 'cat /proc/cpuinfo'],
  ['features', 'pm list features'],
  ['camera', 'dumpsys -t 5 media.camera | grep -i "number of camera"'],
  ['thermal', 'dumpsys -t 5 thermalservice | grep -i "thermal status"'],
  ['wifion', 'settings get global wifi_on'],
  ['bton', 'settings get global bluetooth_on'],
  ['apps3', 'pm list packages -3'],
  ['anim', 'settings get global window_animation_scale'],
  ['su', 'which su 2>/dev/null; ls /system/xbin/su /system/bin/su /sbin/su 2>/dev/null'],
  ['fim', 'echo OK'],
].map(([k, c]) => `echo ===${k}===; ${c}`).join('; ');

// ---------- estado do módulo ----------
function criar({ raiz, portaTeste }) {
  let adb = acharAdb(raiz);
  const instalacao = { status: 'parado', saida: '' };
  const jobs = new Map();
  const sessoes = new Map(); // testes abertos no celular
  const botoes = new Map(); // serial -> { proc, teclas:Set }
  const ocupados = new Set();
  let sondagem = null;
  const porta = `tcp:${portaTeste}`;

  const seletor = d => d.transporte ? ['-t', d.transporte] : ['-s', d.serial];
  const aparelho = (d, args, opt) => rodar(adb, [...seletor(d), ...args], opt);
  const sh = (d, cmd, opt) => aparelho(d, ['shell', cmd], opt);
  const livreData = async d => { const r = await sh(d, 'df -k /data'); return r.ok ? lerDf(r.saida)?.livre ?? null : null; };

  async function sondar() {
    if (!adb || !fs.existsSync(adb)) adb = acharAdb(raiz);
    if (!adb) return { adb: false, instalacao, aparelhos: [] };
    const r = await rodar(adb, ['devices', '-l'], { timeout: 8000 });
    const aparelhos = r.ok ? lerDevices(r.saida) : [];
    if (aparelhos.some(d => d.estado === 'device' && !d.usb && !d.serial.includes(':') && !/^emulator-|_adb-tls/i.test(d.serial))) {
      const usb = await rodar(adb, ['-d', 'get-serialno'], { timeout: 3000 });
      if (usb.ok) for (const d of aparelhos) if (d.serial === usb.saida.trim()) d.usb = true;
    }
    return { adb: true, instalacao, aparelhos, erro: r.ok ? '' : r.erro };
  }
  const status = () => sondagem || (sondagem = sondar().finally(() => { sondagem = null; }));

  async function usar(serial, transporte, fn) {
    if (!SERIAL_OK.test(String(serial || ''))) throw new Error('Aparelho inválido.');
    if (ocupados.has(serial)) throw new Error('Já há uma operação em andamento neste aparelho.');
    ocupados.add(serial);
    try {
      const s = await status();
      if (!s.adb) throw new Error('ADB indisponível no computador.');
      if (s.erro) throw new Error(s.erro);
      const d = s.aparelhos.find(a => a.serial === serial);
      if (!d || d.estado !== 'device' || !d.usb) throw new Error('Conecte o aparelho por USB, desbloqueie a tela e autorize a depuração.');
      if (transporte && String(transporte) !== d.transporte) throw new Error('O aparelho foi reconectado. Rode o diagnóstico de novo antes desta ação.');
      return await fn(d);
    } finally { ocupados.delete(serial); }
  }

  function instalarAdb() {
    if (instalacao.status === 'instalando') return;
    instalacao.status = 'instalando'; instalacao.saida = '';
    const p = spawn('winget', ['install', '--id', 'Google.PlatformTools', '-e', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'], { windowsHide: true });
    const ler = d => { instalacao.saida = (instalacao.saida + d).slice(-3000); };
    p.stdout.on('data', ler); p.stderr.on('data', ler);
    p.on('error', e => { instalacao.status = 'erro'; instalacao.saida += '\n' + e.message; });
    p.on('exit', code => { adb = acharAdb(raiz); instalacao.status = adb ? 'pronto' : 'erro'; if (!adb && !instalacao.saida) instalacao.saida = 'código ' + code; });
  }

  function coletar(serial) {
    return usar(serial, null, async d => {
      const r = await sh(d, SCRIPT, { timeout: 60000 });
      if (!r.ok) throw new Error(r.erro || 'O aparelho não respondeu.');
      const sec = secoes(r.saida);
      const info = interpretar(sec);
      if (sec.fim !== 'OK' || !(info.aparelho.modelo || info.aparelho.android)) throw new Error('A coleta veio incompleta. Confira o cabo e tente novamente.');
      info.coleta = { ...info.coleta, em: Date.now(), transporte: d.transporte };
      info.aparelho.serial ||= d.serial;
      return info;
    });
  }

  function novoJob(d, args, titulo) {
    const id = crypto.randomBytes(6).toString('hex');
    const job = { id, titulo, serial: d.serial, status: 'rodando', saida: '', inicio: Date.now() };
    const p = spawn(adb, [...seletor(d), ...args], { windowsHide: true });
    const ler = d => { job.saida = (job.saida + d).slice(-4000); };
    p.stdout.on('data', ler); p.stderr.on('data', ler);
    const fim = (ok, erro) => { if (job.status !== 'rodando') return; clearTimeout(timer); job.status = ok ? 'ok' : 'erro'; job.fim = Date.now(); if (erro) ler(erro); };
    const timer = setTimeout(() => { fim(false, '\nTempo esgotado'); p.kill(); }, 30 * 60e3);
    timer.unref();
    p.on('close', code => fim(code === 0 && !/^\s*(failure|error|unknown command|exception)\b/im.test(job.saida)));
    p.on('error', e => fim(false, e.message));
    jobs.set(id, job);
    return job;
  }

  async function fecharSessao(t, s) {
    sessoes.delete(t);
    if (adb) await aparelho(s.device, ['reverse', '--remove', porta], { timeout: 4000 });
  }

  async function encerrarTestes(serial) {
    const encontrados = [...sessoes].filter(([, s]) => s.device.serial === serial);
    await Promise.all(encontrados.map(([t, s]) => fecharSessao(t, s)));
  }

  function pararBotoes(serial) {
    const b = botoes.get(serial);
    if (b?.ligado) { b.ligado = false; b.proc.kill(); }
  }

  async function acao(serial, nome, p = {}) {
    if (!SERIAL_OK.test(String(serial || ''))) throw new Error('Aparelho inválido.');
    if (nome === 'botoes' && p.ligar === false) { pararBotoes(serial); return { ok: true }; }
    if (nome === 'finalizarTestes') { pararBotoes(serial); await encerrarTestes(serial); return { ok: true }; }
    return usar(serial, p.transporte, d => executar(d, nome, p));
  }

  async function executar(d, nome, p) {
    const serial = d.serial;
    switch (nome) {
      case 'identificar': {
        const r = await sh(d, 'echo ===props===; getprop; echo ===df===; df -k /data; echo ===fim===; echo OK', { timeout: 10000 });
        const sec = secoes(r.saida), dados = identidade(sec, serial);
        if (!r.ok || sec.fim !== 'OK' || !dados.modelo) throw new Error('O aparelho não retornou o modelo. Desbloqueie a tela e confira o cabo USB.');
        return { ...dados, transporte: d.transporte };
      }
      case 'identificarImeiTela': {
        // Só é executado depois que o atendente confirma que a tela de IMEI está aberta.
        const r = await sh(d, 'f=$(mktemp /data/local/tmp/zoom-imei.XXXXXX) || exit 1; trap \'rm -f "$f"\' EXIT; uiautomator dump "$f" >/dev/null && cat "$f"', { timeout: 19000 });
        return r.ok ? imeisDaTela(r.saida) : { imei: '', imei2: '' };
      }
      case 'amostrarBateria': {
        const amostras = [];
        for (let i = 0; i < 5; i++) {
          const r = await sh(d, `echo ===battery===; dumpsys -t 4 battery && echo ===bsys=== && { ${BSYS}; echo ===fim===; echo OK; }`, { timeout: 6500 });
          const sec = secoes(r.saida);
          if (!r.ok || sec.fim !== 'OK') return { ok: false, erro: r.erro || 'A bateria deixou de responder durante a medição.' };
          const b = interpretar(sec).bateria;
          if (b.status || b.correnteMa != null) amostras.push({ em: Date.now(), corrente: b.correnteMa, temperatura: b.temperatura, usb: b.usb, status: b.status });
          if (i < 4) await new Promise(resolve => setTimeout(resolve, 750));
        }
        return amostras.length ? { ok: true, amostras } : { ok: false, erro: 'O Android não respondeu com dados da bateria.' };
      }
      case 'limparCache': {
        const antes = await livreData(d);
        const r = await sh(d, 'pm trim-caches 9999G', { timeout: 120000 });
        const depois = r.ok ? await livreData(d) : null;
        return { ok: r.ok, antes, depois, liberado: antes != null && depois != null ? depois - antes : null, erro: r.erro };
      }
      case 'fecharApps': { const r = await sh(d, 'am kill-all'); return { ok: r.ok, erro: r.erro }; }
      case 'animacoes': {
        const v = [0.5, 1].includes(+p.escala) ? +p.escala : 0.5;
        const chaves = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'];
        const ler = () => sh(d, chaves.map(k => `settings get global ${k}`).join(' && '));
        const antes = await ler();
        const originais = antes.saida.trim().split(/\s+/);
        if (!antes.ok || originais.length !== chaves.length || originais.some(x => !/^(null|\d+(\.\d+)?)$/.test(x))) {
          return { ok: false, erro: 'Não foi possível verificar as animações atuais.' };
        }
        const r = await sh(d, chaves.map(k => `settings put global ${k} ${v}`).join(' && '));
        const depois = r.ok && await ler();
        if (depois?.ok && depois.saida.trim().split(/\s+/).length === chaves.length && depois.saida.trim().split(/\s+/).every(x => Number(x) === v)) return { ok: true, escala: v };
        await sh(d, chaves.map((k, i) => originais[i] === 'null' ? `settings delete global ${k}` : `settings put global ${k} ${originais[i]}`).join('; '));
        return { ok: false, erro: r.erro || 'As três escalas não foram confirmadas. Confira as animações no aparelho.' };
      }
      case 'otimizarApps': {
        if ([...jobs.values()].some(j => j.serial === serial && j.status === 'rodando')) return { ok: false, erro: 'Já há uma otimização em andamento.' };
        const j = novoJob(d, ['shell', 'cmd package bg-dexopt-job'], 'Otimizar aplicativos'); return { ok: true, job: j.id };
      }
      case 'reiniciar': { const r = await aparelho(d, ['reboot'], { timeout: 15000 }); return { ok: r.ok, erro: r.erro }; }
      case 'abrirApp': {
        if (!PACOTE_OK.test(String(p.pacote || ''))) throw new Error('pacote inválido');
        const r = await sh(d, `am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d package:${p.pacote}`); return { ok: r.ok, erro: r.erro };
      }
      case 'menuSamsung': { const r = await sh(d, 'am start -a android.intent.action.DIAL -d tel:*%230*%23'); return { ok: r.ok, erro: r.erro }; }
      case 'desligarDepuracao': {
        await encerrarTestes(serial);
        pararBotoes(serial);
        const r = await sh(d, 'settings put global adb_enabled 0', { timeout: 8000 });
        return { ok: r.ok, erro: r.erro || 'Confirme no aparelho se a depuração USB foi desativada.' };
      }
      case 'tela': {
        const r = await aparelho(d, ['exec-out', 'screencap', '-p'], { timeout: 20000, buffer: true });
        if (!r.ok || !r.saida || !r.saida.subarray(0, PNG.length).equals(PNG)) return { ok: false, erro: r.erro || 'Não foi possível capturar a tela' };
        return { ok: true, png: r.saida.toString('base64') };
      }
      case 'iniciarTestes': {
        const anterior = [...sessoes].find(([t, s]) => s.device.serial === serial && s.device.transporte === d.transporte && sessao(t));
        if (!anterior) await encerrarTestes(serial);
        const t = anterior ? anterior[0] : crypto.randomBytes(16).toString('hex');
        if (!anterior) {
          const rr = await aparelho(d, ['reverse', porta, porta], { timeout: 10000 });
          if (!rr.ok) return { ok: false, erro: rr.erro };
          sessoes.set(t, { device: d, criado: Date.now(), resultados: Object.create(null) });
        }
        const url = `http://localhost:${portaTeste}/teste#t=${t}`;
        const r = await sh(d, `am start -a android.intent.action.VIEW -d '${url}'`);
        if (!r.ok && !anterior) await fecharSessao(t, sessoes.get(t));
        return { ok: r.ok, sessao: t, erro: r.erro };
      }
      case 'botoes': {
        const atual = botoes.get(serial);
        if (atual?.ligado && atual.transporte === d.transporte) return { ok: true };
        pararBotoes(serial);
        const proc = spawn(adb, [...seletor(d), 'shell', 'getevent', '-lq'], { windowsHide: true });
        const reg = { proc, teclas: new Set(), toque: false, ligado: true, transporte: d.transporte, erro: '', em: Date.now() };
        let buf = '';
        proc.stdout.on('data', d => {
          const linhas = (buf + d).split(/\r?\n/);
          buf = linhas.pop().slice(-512);
          for (const linha of linhas) {
            const m = linha.match(/EV_KEY\s+(KEY_VOLUMEUP|KEY_VOLUMEDOWN|KEY_POWER|KEY_HOME|KEY_CAMERA|KEY_ASSIST)\s+DOWN/);
            if (m) reg.teclas.add(m[1]);
            if (/ABS_MT_POSITION|BTN_TOUCH/.test(linha)) reg.toque = true;
          }
        });
        proc.stderr.on('data', chunk => { reg.erro = (reg.erro + chunk).slice(-200); });
        proc.on('error', e => { reg.ligado = false; reg.erro = e.message; });
        proc.on('close', code => { if (reg.ligado && code !== 0 && !reg.erro) reg.erro = 'Leitura de botões não disponível neste aparelho.'; reg.ligado = false; });
        botoes.set(serial, reg);
        setTimeout(() => { if (botoes.get(serial) === reg) pararBotoes(serial); }, 2 * 60e3).unref();
        return { ok: true };
      }
      default: throw new Error('ação desconhecida');
    }
  }

  const job = id => jobs.get(id) || null;
  const lerBotoes = (serial, transporte) => { const b = botoes.get(serial); return b && (!transporte || transporte === b.transporte) ? { ligado: b.ligado, teclas: [...b.teclas], toque: b.toque, erro: b.erro } : { ligado: false, teclas: [], toque: false }; };
  function sessao(t) {
    const s = sessoes.get(String(t || ''));
    return s && Date.now() - s.criado < VALIDADE_TESTES ? s : null;
  }
  function registrarTeste(t, item, okv, detalhe) {
    const s = sessao(t); if (!s) return false;
    if (!TESTES.has(item) || (okv !== true && okv !== false && okv !== null)) return false;
    s.resultados[item] = { ok: okv === true ? true : okv === false ? false : null, detalhe: String(detalhe || '').slice(0, 200), em: Date.now() };
    return true;
  }
  setInterval(() => {
    const agora = Date.now();
    for (const [k, s] of sessoes) if (agora - s.criado >= VALIDADE_TESTES) fecharSessao(k, s).catch(() => {});
    for (const [id, j] of jobs) if (j.fim && agora - j.fim > VALIDADE_TESTES) jobs.delete(id);
    for (const [serial, b] of botoes) if (!b.ligado && agora - b.em > VALIDADE_TESTES) botoes.delete(serial);
  }, 60000).unref();

  return { status, instalarAdb, coletar, acao, job, lerBotoes, sessao, registrarTeste };
}

module.exports = { criar, normalizarImei, _teste: { lerDevices, secoes, lerProps, lerImei, lerDf, lerDiskstats, interpretar, identidade, imeisDaTela, normalizarImei } };
