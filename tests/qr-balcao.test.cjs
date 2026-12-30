const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validarProvedor,criarServicoPix,adaptadorMercadoPago,caixaBalcao}=require('../zoom-pdv/pix-integrado');
const c={id:'e'.repeat(32),caixaQR:'CAIXA01',valor:1990};
const criar=()=>({id:'ORD01TESTE123456',type:'qr',config:{qr:{mode:'dynamic',external_pos_id:c.caixaQR}},
  status:'processed',status_detail:'accredited',currency:'BRL',total_amount:'19.90',external_reference:c.id,
  transactions:{payments:[{amount:'19.90',paid_amount:'19.90',status:'processed',status_detail:'accredited',payment_method:{id:'pix'}}]}});
test('QR presencial só confirma Pix integral e acreditado para o caixa e a venda certos',()=>{
  assert.equal(validarProvedor(c,criar()).status,'approved');
  for(const alteracao of [{payment_method:{id:'master'}},{payment_method:{}},{paid_amount:'19.89'},{status_detail:'pending'}]){
    const o=criar();Object.assign(o.transactions.payments[0],alteracao);
    assert.equal(validarProvedor(c,o).status,'conferir');
  }
  for(const alteracao of [{currency:'USD'},{external_reference:'errada'},{config:{}},{total_amount:'20.00'}]){
    assert.throws(()=>validarProvedor(c,{...criar(),...alteracao}));
  }
  const o=criar();o.transactions.refunds=[{}];
  assert.equal(validarProvedor(c,o).status,'refunded');
});
test('QR não solicita pagador, mantém idempotência e bloqueia segunda cobrança',async()=>{
  let estado={},chamadas=0;
  const mp=adaptadorMercadoPago('ficticio',async(url,opt)=>{
    chamadas++;
    const body=JSON.parse(opt.body);
    assert.equal(url,'https://api.mercadopago.com/v1/orders');
    assert.equal(body.payer,undefined);
    assert.equal(opt.headers['X-Idempotency-Key'],c.id);
    assert.equal(body.total_amount,'19.90');
    return Response.json({...body,currency:'BRL',id:'ORD01TESTE123456',status:'created',type_response:{qr_data:'0002010014BR.GOV.BCB.PIX'}});
  },c.caixaQR);
  const s=criarServicoPix({estado:()=>estado,salvar:x=>estado=x,integracao:()=>mp});
  const venda={id:c.id,valor:1990,total:1990,checkoutId:'f'.repeat(32),itens:[{prodId:3,qtd:1,preco:1990}]};
  const op={id:1};
  assert.equal((await s.criar(venda,op)).status,'pending');
  await s.criar(venda,op);
  await assert.rejects(s.criar({...venda,id:'a'.repeat(32)},op));
  assert.equal(chamadas,1);
});
test('Configuração preserva caixa avulso e exige escolha diante de várias lojas',async()=>{
  let criados=0;
  const lista=[{store_id:'101',status:'active',config:{qr:{operating_mode:'standalone'}}}];
  const mock=async(url,opt)=>{
    if(!opt.body)return Response.json({data:lista});
    criados++;
    const item=JSON.parse(opt.body);
    assert.equal(item.config.qr.operating_mode,'pdv');
    lista.push({...item,status:'active'});
    return Response.json(lista.at(-1));
  };
  assert.equal((await caixaBalcao('fake','listarQR',null,mock)).criar,true);
  await caixaBalcao('fake','criarQR',null,mock);
  await assert.rejects(caixaBalcao('fake','criarQR',null,mock));
  lista[1].store_id='102';lista[1].config.qr.operating_mode='standalone';
  await assert.rejects(caixaBalcao('fake','criarQR',null,mock));
  assert.equal(criados,1);
});
