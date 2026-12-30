'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { criarCofre } = require('../zoom-pdv/mp-cofre');
test('Pix: DPAPI, reinício, validação sem cobrança, substituição e remoção', {skip:process.platform!=='win32'}, async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'zoom-cofre-'));
  const local=process.env.LOCALAPPDATA, env=process.env.ZOOM_MP_ACCESS_TOKEN;
  t.after(()=>{
    process.env.LOCALAPPDATA=local;
    if (env===undefined) delete process.env.ZOOM_MP_ACCESS_TOKEN;
    else process.env.ZOOM_MP_ACCESS_TOKEN=env;
    fs.rmSync(temp,{recursive:true,force:true});
  });
  process.env.LOCALAPPDATA=temp;
  process.env.ZOOM_MP_ACCESS_TOKEN='fallback';
  const fake='APP_USR-'+'z'.repeat(40);
  let ativo=true;
  const abrir=()=>criarCofre(temp,async(url,opt)=>{
    assert.equal(url,'https://api.mercadopago.com/v1/payment_methods');
    assert.equal(opt.method,undefined);
    assert.equal(opt.redirect,'error');
    return {ok:true,json:async()=>[{id:'pix',status:ativo?'active':'inactive'}]};
  });
  const c=abrir();
  assert.equal((await c.alterar('validar',fake)).salva,false);
  assert.ok((await c.alterar('salvar','TEST-'+'a'.repeat(40))).erro);
  assert.equal((await c.alterar('salvar',fake)).salva,true);
  const reaberto=abrir();
  assert.equal(reaberto.token(),fake);
  assert.ok(!JSON.stringify(reaberto.info()).includes(fake));
  ativo=false;
  assert.ok((await reaberto.alterar('salvar',fake+'a')).erro);
  assert.equal(abrir().token(),fake);
  await reaberto.alterar('remover');
  assert.equal(abrir().token(),'fallback');
});
