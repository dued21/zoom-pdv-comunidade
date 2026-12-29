'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { salvarFalta } = require('../zoom-pdv/gestao-estoque');
const ctx = { operador: { id: 1 }, data:'2026-01-01T00:00:00Z' };
const item = { id:'b'.repeat(32), versao:0, situacao:'pendente', nome:'Tela', qtd:1, obs:'' };
test('Falta sem fornecedor, repetição de envio e conflito com outro computador', () => {
  const estado = {};
  const primeira = salvarFalta(estado,item,ctx).registro;
  assert.equal(salvarFalta(estado,item,ctx).mudou,false);
  const novo = salvarFalta(estado,{...primeira,qtd:2},ctx).registro;
  assert.throws(()=>salvarFalta(estado,{...primeira,qtd:5},ctx),e=>e.status===409);
  assert.deepEqual(estado.faltasCompra,[novo]);
  assert.equal(estado.auditoria.length,2);
  assert.equal(estado.auditoria[0].depois.qtd,1);
});
test('Rejeita quantidades inválidas e duplicatas, distingue modelos e permite nova compra', () => {
  const estado = {};
  for (const qtd of [0,1.2,-1,1000001]) assert.throws(()=>salvarFalta(estado,{...item,qtd},ctx),e=>e.status===400);
  const primeiro = salvarFalta(estado,item,ctx).registro;
  const outro = {...item,id:'d'.repeat(32),nome:' tela '};
  assert.throws(()=>salvarFalta(estado,outro,ctx),e=>e.status===409);
  salvarFalta(estado,{...outro,id:'c'.repeat(32),obs:'A15'},ctx);
  salvarFalta(estado,{...primeiro,situacao:'comprado'},ctx);
  salvarFalta(estado,outro,ctx);
  assert.equal(estado.faltasCompra.length,3);
});
