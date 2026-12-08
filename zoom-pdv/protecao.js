// Zoom PDV - cópia na nuvem e início junto com o Windows
// - Nuvem: copia o banco para uma pasta do Google Drive / OneDrive (ou pendrive). O programa da nuvem
//   envia o arquivo para a internet. Um arquivo por dia, atualizado a cada hora se algo mudou; guarda 30 dias.
// - Windows: coloca um pequeno arquivo na pasta "Inicializar" do Windows que liga o servidor do PDV.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const SUBPASTA = 'Zoom PDV - backups';
const MANTER = 30;
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ehPasta = p => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } };

function criar({ raiz, db, cfg, fotos, fotosOs, fotosOsUsadas, salvarCfg }) {
  cfg.nuvem = Object.assign({ pasta: '', ultima: '', revCopiada: -1, erro: '' }, cfg.nuvem || {});
  const N = cfg.nuvem;

  // ---------- pastas de nuvem deste computador ----------
  function programasRodando() {
    return new Promise(ok => {
      if (process.platform !== 'win32') return ok('');
      execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 }, (e, out) => ok(String(out || '').toLowerCase()));
    });
  }
  async function sugestoes() {
    const casa = process.env.USERPROFILE || require('os').homedir();
    const lista = [];
    const add = (pasta, nome, programa) => { if (pasta && ehPasta(pasta) && !lista.some(s => s.pasta.toLowerCase() === pasta.toLowerCase())) lista.push({ pasta, nome, programa }); };
    // Google Drive para computador: aparece como uma unidade (ex.: G:\Meu Drive)
    for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ') for (const n of ['Meu Drive', 'My Drive']) add(`${l}:\\${n}`, 'Google Drive', 'googledrivefs.exe');
    add(path.join(casa, 'Google Drive'), 'Google Drive', 'googledrivefs.exe');
    add(path.join(casa, 'Meu Drive'), 'Google Drive', 'googledrivefs.exe');
    for (const v of ['OneDriveConsumer', 'OneDriveCommercial', 'OneDrive']) add(process.env[v], 'OneDrive', 'onedrive.exe');
    try { for (const n of fs.readdirSync(casa)) if (/^onedrive/i.test(n)) add(path.join(casa, n), 'OneDrive', 'onedrive.exe'); } catch (e) { }
    add(path.join(casa, 'Dropbox'), 'Dropbox', 'dropbox.exe');
    const rodando = await programasRodando();
    return lista.map(s => ({ pasta: s.pasta, nome: s.nome, sincronizando: rodando.includes(s.programa) }));
  }

  // ---------- copiar ----------
  // fotos dos produtos: copia só as que ainda não estão na nuvem (cada foto tem nome único e nunca muda)
  function copiarFotos(dest) {
    if (!fotos) return;
    try {
      const alvo = path.join(dest, 'fotos'); fs.mkdirSync(alvo, { recursive: true });
      const la = new Set(fs.readdirSync(alvo));
      for (const n of fs.readdirSync(fotos)) if (!la.has(n)) fs.copyFileSync(path.join(fotos, n), path.join(alvo, n));
    } catch (e) { console.error('Cópia das fotos falhou:', e.message); }
  }
  function copiarFotosAssistencia(dest) {
    if (!fotosOs) return;
    const nomes = fotosOsUsadas();
    if (!nomes.size) return;
    const alvo = path.join(dest, 'os-fotos');
    fs.mkdirSync(alvo, { recursive: true });
    for (const nome of nomes) {
      const final = path.join(alvo, nome);
      if (fs.existsSync(final)) continue;
      const temp = final + '.tmp';
      fs.copyFileSync(path.join(fotosOs, nome), temp);
      fs.renameSync(temp, final);
    }
  }
  function copiar(forcar = false) {
    if (!N.pasta) return { ok: false, erro: 'Nenhuma pasta escolhida' };
    if (!forcar && N.revCopiada === db.rev && N.ultima.slice(0, 10) === hoje()) return { ok: true, igual: true };
    try {
      if (!ehPasta(N.pasta)) throw new Error('A pasta não foi encontrada. O Google Drive/OneDrive está ligado? O pendrive está conectado?');
      const dest = path.join(N.pasta, SUBPASTA);
      fs.mkdirSync(dest, { recursive: true });
      const nomeArq = `zoom-pdv-${hoje()}${db.extensao}`;
      copiarFotosAssistencia(dest);
      db.exportar(path.join(dest, nomeArq));
      try {
        const re = new RegExp(`^zoom-pdv-\\d{4}-\\d\\d-\\d\\d\\${db.extensao}$`);
        fs.readdirSync(dest).filter(n => re.test(n)).sort().slice(0, -MANTER).forEach(n => fs.unlinkSync(path.join(dest, n)));
      } catch (e) { }
      copiarFotos(dest);
      Object.assign(N, { ultima: new Date().toISOString(), revCopiada: db.rev, erro: '' }); salvarCfg();
      return { ok: true, arquivo: path.join(dest, nomeArq) };
    } catch (e) {
      N.erro = e.message; salvarCfg();
      console.error('Cópia na nuvem falhou:', e.message);
      return { ok: false, erro: e.message };
    }
  }
  function definirPasta(p) {
    p = String(p || '').trim();
    if (p && (!path.isAbsolute(p) || !ehPasta(p))) return { ok: false, erro: 'Pasta não encontrada' };
    Object.assign(N, { pasta: p, revCopiada: -1, erro: '' }); salvarCfg();
    return p ? copiar(true) : { ok: true };
  }
  // confere a cada hora (e 15 s depois de ligar); só copia se algo mudou
  const tick = () => { if (N.pasta && db.state) copiar(false); };
  setTimeout(tick, 15000).unref();
  setInterval(tick, 60 * 60e3).unref();

  // ---------- iniciar com o Windows ----------
  const pastaInicio = process.env.ZOOM_INICIO_DIR || path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  const arqInicio = path.join(pastaInicio, 'Zoom PDV Comunidade (servidor).vbs');
  const inicioLigado = () => fs.existsSync(arqInicio);
  function definirInicio(ligar) {
    if (!ligar) { try { fs.unlinkSync(arqInicio); } catch (e) { } return { ok: true, ligado: inicioLigado() }; }
    if (process.platform !== 'win32') return { ok: false, erro: 'Só no Windows' };
    const q = s => s.replace(/"/g, '""');
    const node = process.execPath, srv = path.join(raiz, 'server.js');
    const vbs = [
      "' Liga o servidor do Zoom PDV quando o Windows inicia. Criado pelo PDV (Configuracoes > Seguranca dos dados).",
      "' Para desligar, desmarque a opcao no PDV ou apague este arquivo.",
      'Set sh = CreateObject("WScript.Shell")',
      `sh.CurrentDirectory = "${q(raiz)}"`,
      `sh.Run "cmd /c start ""Zoom PDV - servidor (NAO FECHE)"" /min ""${q(q(node))}"" ""${q(q(srv))}""", 0, False`,
    ].join('\r\n') + '\r\n';
    try {
      fs.mkdirSync(pastaInicio, { recursive: true });
      // UTF-16 com BOM: o Windows lê certo mesmo com acentos no caminho
      fs.writeFileSync(arqInicio, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(vbs, 'utf16le')]));
      return { ok: true, ligado: true };
    } catch (e) { return { ok: false, erro: e.message }; }
  }

  async function info() {
    return { nuvem: { pasta: N.pasta, ultima: N.ultima, erro: N.erro, pendente: !!N.pasta && N.revCopiada !== db.rev, sugestoes: await sugestoes() }, inicioWindows: inicioLigado() };
  }
  return { info, copiar, definirPasta, definirInicio, _arqInicio: arqInicio };
}
module.exports = { criar };
