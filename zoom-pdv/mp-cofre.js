'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');

// Only ciphertext goes to disk. The token never appears in process arguments.
function dpapi(value, decrypt) {
  const method = decrypt ? 'Unprotect' : 'Protect';
  const script = "$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;" +
    "$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());" +
    "$r=[Security.Cryptography.ProtectedData]::"+method+"($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);" +
    "[Console]::Write([Convert]::ToBase64String($r))";
  const exe = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const r = spawnSync(exe,['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,timeout:5000,input:value.toString('base64'),encoding:'utf8',maxBuffer:16384
  });
  if (r.status !== 0 || !r.stdout) throw new Error('DPAPI');
  return Buffer.from(r.stdout,'base64');
}

function criarCofre(dados, buscar=globalThis.fetch) {
  const disponivel = process.platform === 'win32' && !!process.env.LOCALAPPDATA;
  const id = createHash('sha256').update(path.resolve(dados).toLowerCase()).digest('hex');
  const arquivo = path.join(process.env.LOCALAPPDATA || dados,'Zoom PDV','Credenciais',id+'.dpapi');
  const ambiente = (process.env.ZOOM_MP_ACCESS_TOKEN || '').trim();
  let chave='', falhou=false, ocupado=false;
  if (disponivel && fs.existsSync(arquivo)) {
    try { chave=dpapi(fs.readFileSync(arquivo),true).toString('utf8'); }
    catch { falhou=true; }
  }
  const token=()=>falhou ? '' : chave || ambiente;
  const info=()=>({disponivel, salva:!!chave || falhou, falhou, ambiente:!!ambiente, ativo:!!token()});
  async function alterar(acao, valor) {
    if (!disponivel) return {erro:'Use a variável ZOOM_MP_ACCESS_TOKEN neste servidor.'};
    if (ocupado) return {erro:'Já existe uma alteração em andamento.'};
    ocupado=true;
    try {
      if (acao==='remover') {
        fs.rmSync(arquivo,{force:true});
        chave=''; falhou=false;
        return info();
      }
      const nova=typeof valor==='string' ? valor.trim() : '';
      if (!['validar','salvar'].includes(acao) || !/^(APP_USR|TEST)-[A-Za-z0-9_-]{20,400}$/.test(nova))
        return {erro:'Confira o Access Token completo.'};
      if (acao==='salvar' && nova.startsWith('TEST-')) return {erro:'Use a chave de teste apenas para validar.'};
      try {
        const r=await buscar('https://api.mercadopago.com/v1/payment_methods',{
          headers:{Authorization:'Bearer '+nova,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6500)
        });
        if (!r.ok) return {erro:'O Mercado Pago não confirmou a chave. Confira a credencial e tente novamente.'};
        const meios=await r.json();
        if (!Array.isArray(meios) || !meios.some(m=>m.id==='pix' && m.status==='active'))
          return {erro:'Pix ativo não encontrado para essa chave.'};
      } catch { return {erro:'Não foi possível consultar o Mercado Pago. Tente novamente.'}; }
      if (acao==='validar') return info();
      const protegido=dpapi(Buffer.from(nova),false);
      if (!protegido.length || dpapi(protegido,true).toString('utf8')!==nova) throw new Error('DPAPI');
      fs.mkdirSync(path.dirname(arquivo),{recursive:true});
      const tmp=arquivo+'.'+randomUUID();
      try {
        fs.writeFileSync(tmp,protegido,{flag:'wx',mode:0o600});
        fs.renameSync(tmp,arquivo);
      } finally { fs.rmSync(tmp,{force:true}); }
      chave=nova; falhou=false;
      return info();
    } catch { return {erro:'Falha no armazenamento protegido do Windows.'}; }
    finally { ocupado=false; }
  }
  return {token,info,alterar};
}
module.exports={criarCofre};
