'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const status=require('../zoom-pdv/estado-atualizador');
test('Histórico local filtra mensagens privadas e descarta progresso inválido', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zoom-update-'));
  const arquivo=path.join(dir,'status');
  const original={...process.env};
  t.after(()=>{
    for(const key of ['ZOOM_VERSAO_APP','ZOOM_ATUALIZADOR_ESTADO']){
      if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key];
    }
    fs.rmSync(dir,{recursive:true,force:true});
  });
  process.env.ZOOM_VERSAO_APP='1.0.0';
  process.env.ZOOM_ATUALIZADOR_ESTADO=arquivo;
  fs.writeFileSync(path.join(dir,'atualizacao.log'),[
    '2025-01-01T00:00:00 Atualização 1.0.0 instalada.',
    '2025-01-01T00:00:02 Versão 1.0.0 iniciada.',
    'mensagem privada'
  ].join('\n'));
  const gravar=n=>fs.writeFileSync(arquivo,['1.0.0','baixando','2025-01-01T00:00:03Z','1.1.0',n,500].join('\n'));
  gravar(213);
  assert.equal(status(false,true).historico,undefined);
  assert.equal(status(true,false).historico,undefined);
  const info=status(true,true);
  assert.equal(info.historico.length,1);
  assert.equal(info.historico[0].tipo,'instalada');
  assert.equal(info.progresso.percentual,42);
  assert(!JSON.stringify(info).includes('privada'));
  for(const n of [-1,501,'abc']){gravar(n);assert.equal(status(true,true).progresso,undefined);}
  process.env.ZOOM_VERSAO_APP='1.0.1';
  assert.equal(status(true,false).situacao,'indisponivel');
});
