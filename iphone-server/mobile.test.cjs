const test=require('node:test'),assert=require('node:assert/strict');
const {changes,diff,subscription}=require('./push.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
test('uma venda, sem replay, cancelamento',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("create table vendas(id text,dados text)");
 const old=changes(db);
 db.prepare('insert into vendas values (?,?)').run('abc',JSON.stringify({status:'ok'}));
 const now=changes(db);
 assert.deepEqual(diff(null,now),[]);
 assert.equal(diff(old,now).length,1);
 assert.deepEqual(diff(now,now),[]);
 assert.match(diff(now,{vabc:'cancelada'})[0],/cancelada/);
 db.close();
});
test('destino Apple somente',()=>{
 const keys={auth:'a'.repeat(22),p256dh:'b'.repeat(87)};
 assert.ok(subscription({endpoint:'https://web.push.apple.com/0123456789',keys}));
 assert.ok(!subscription({endpoint:'https://example.org/0123456789',keys}));
});
test('vínculo, isolamento de dispositivo, sessão e proxy',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pdv-ios-'));
 const db=new DatabaseSync(path.join(dir,'zoom-pdv.db'));
 db.exec('create table vendas(id text,dados text);create table users(id text,dados text)');
 db.prepare('insert into users values (?,?)').run('1',JSON.stringify({papel:'admin',pin:'9876'}));db.close();
 const host='pc.test.ts.net:9443';
 const backend=require('node:http').createServer((req,res)=>{
   assert.equal(req.headers['x-chave'],'fixture');
   assert.ok(req.headers['x-forwarded-for']);
   res.end('<head></head><body></body>');
 });
 await new Promise(r=>backend.listen(0,'127.0.0.1',r));
 fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({owner:'test',host,data:dir,listen:59142,port:backend.address().port}));
 fs.writeFileSync(path.join(dir,'servidor.json'),JSON.stringify({chave:'fixture'}));
 const p=require('node:child_process').spawn(process.execPath,[path.join(__dirname,'server.cjs'),dir],{windowsHide:true,stdio:'inherit'});
 t.after(async()=>{backend.close();await new Promise(r=>{p.once('close',r);if(!p.kill())r()});fs.rmSync(dir,{recursive:true,force:true})});
 const call=(url,body,headers={})=>new Promise((resolve,reject)=>{
 const r=require('node:http').request({host:'127.0.0.1',port:59142,path:url,method:body?'POST':'GET',headers:{host,'tailscale-user-login':'test','x-forwarded-for':'test',origin:'https://'+host,'content-type':'application/json',...headers}},res=>{
 let text='';res.on('data',d=>text+=d);res.on('end',()=>resolve({code:res.statusCode,text,cookie:res.headers['set-cookie']?.[0]?.split(';')[0]}))
 });r.on('error',reject);r.end(body?JSON.stringify(body):undefined)});
 for(let i=0;i<50;i++){try{await call('/');break}catch{await new Promise(r=>setTimeout(r,100))}}
 assert.equal((await call('/',null,{'tailscale-user-login':'other'})).code,403);
 assert.equal((await call('/api/estado')).code,401);
 assert.equal((await call('/iphone/pair',{pin:'1234'})).code,403);
 const {cookie}=await call('/iphone/pair',{pin:'9876'});assert.ok(cookie);
 assert.equal((await call('/api/info',null,{cookie})).code,403);
 assert.match((await call('/',null,{cookie})).text,/iphone.js/);
 assert.equal((await call('/iphone/web',{endpoint:'invalid'},{cookie})).code,400);
 assert.equal((await call('/iphone/off',{},{cookie})).code,200);
});
