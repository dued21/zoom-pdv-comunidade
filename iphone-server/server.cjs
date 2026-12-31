'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {subscription,watch}=require('./push.cjs');
const root=process.argv[2];
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const config=JSON.parse(fs.readFileSync(path.join(root,'config.json')));
if(!config.owner||!/^([a-z0-9-]+\.)+ts\.net:9443$/.test(config.host))throw Error('Confira o endereço');
const db=new DatabaseSync(path.join(config.data,'zoom-pdv.db'),{readOnly:true});
const file=path.join(root,'push.json');
const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{keys:require('web-push').generateVAPIDKeys(),devices:{},sessions:{}};
function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(state),{mode:0o600});fs.renameSync(file+'.tmp',file)}
watch(db,config,state,save);
let attempts=[];
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Frame-Options','DENY');
 const answer=(code,data,type='application/json')=>{if(res.headersSent)return res.destroy();res.writeHead(code,{'Content-Type':type+'; charset=utf-8'});res.end(typeof data==='string'?data:JSON.stringify(data))};
 try{
   const h=req.headers,method=req.method;
   if(h.host!==config.host||h['tailscale-user-login']!==config.owner||h['tailscale-funnel-request']||!h['x-forwarded-for'])return answer(403,{});
   if((method!=='GET'||h.origin)&&h.origin!=='https://'+config.host)return answer(403,{});
   if(!/^\/[\w./-]*(\?[^#]*)?$/.test(req.url)||req.url.includes('..')||req.url.startsWith('//'))return answer(400,{});
   const u=req.url.split('?')[0];
   const id=hash((h.cookie||'').match(/(?:^|; )__Host-pdv=([a-f0-9]{64})/)?.[1]||'');
   const operator=state.sessions[id];
   const valid=operator?.expires>Date.now()&&db.prepare("select 1 from users where id=? and json_extract(dados,'$.papel')='admin' and coalesce(json_extract(dados,'$.ativo'),1)=1").get(operator.uid);
   if(u==='/manifest.webmanifest')return answer(200,{name:'Zoom PDV',short_name:'Zoom PDV',start_url:'/',display:'standalone',icons:[{src:'/iphone.png',type:'image/png',sizes:'180x180'}]});
   if(u==='/iphone.png'){res.writeHead(200,{'Content-Type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,'iphone.png')))}
   if(u==='/'&&!valid)return answer(200,read('entry.html'),'text/html');
   if(u.startsWith('/iphone/')){
     if(method!=='POST'||!h['content-type']?.startsWith('application/json'))return answer(405,{});
     let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>5000)return answer(413,{})}
     const body=JSON.parse(raw);
     if(u==='/iphone/pair'){
       attempts=attempts.filter(t=>t>Date.now()-300000);
       if(attempts.length>=5)return answer(429,{});
       attempts.push(Date.now());
       const admin=db.prepare("select id from users where json_extract(dados,'$.papel')='admin' and coalesce(json_extract(dados,'$.ativo'),1)=1 and cast(json_extract(dados,'$.pin') as text)=?").get(String(body.pin));
       if(!admin||!/^\d{4,12}$/.test(body.pin))return answer(403,{});
       attempts=[];
       const token=crypto.randomBytes(32).toString('hex');
       for(const [key,s] of Object.entries(state.sessions))if(s.expires<=Date.now()){delete state.sessions[key];delete state.devices[key]}
       state.sessions[hash(token)]={uid:admin.id,expires:Date.now()+2592000000};save();
       res.setHeader('Set-Cookie','__Host-pdv='+token+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000');
       return answer(200,{ok:true});
     }
     if(!valid)return answer(401,{});
     if(u==='/iphone/web'&&subscription(body)){
       for(const [key,item] of Object.entries(state.devices))if(item.endpoint===body.endpoint)delete state.devices[key];
       state.devices[id]={endpoint:body.endpoint,keys:body.keys};
     }
     else if(u==='/iphone/apns'&&config.apns&&/^[a-f0-9]{64,200}$/.test(body.token)){
       for(const [key,item] of Object.entries(state.devices))if(item.token===body.token)delete state.devices[key];
       state.devices[id]={token:body.token};
     }
     else if(u==='/iphone/off')delete state.devices[id];
     else return answer(400,{});
     save();return answer(200,{ok:true});
   }
   if(!valid)return answer(401,{erro:'Abra novamente o endereço da loja para vincular.'});
   if(u==='/iphone.js')return answer(200,read('client.js').replace('VAPID_PUBLIC',state.keys.publicKey),'application/javascript');
   if(/^\/api\/(info|nova-chave|banco|protecao|chave|tunel|sistema-atualizacao|google|migrar|diag|iphone|loja\/pix\/credencial)/.test(u))return answer(403,{});
   const headers={host:config.host,'x-forwarded-for':'mobile','x-chave':JSON.parse(fs.readFileSync(path.join(config.data,'servidor.json'))).chave};
   for(const k of ['user-agent','x-zoom','x-zoom-sessao','x-aparelho','x-usuario','x-zoom-aba','content-type','content-length','if-match','if-none-match','accept','range'])if(h[k])headers[k]=h[k];
   const p=http.request({host:'127.0.0.1',port:config.port||5180,path:req.url,method,headers,timeout:105000},r=>{
     if(['/', '/index.html','/offline-pdv.js'].includes(u)&&r.statusCode===200){
       let data='';r.setEncoding('utf8');r.on('data',x=>data+=x);r.on('end',()=>{
         if(u==='/offline-pdv.js')return answer(200,data+'\n'+read('worker.js'),'application/javascript');
         return answer(200,data.replace('</head>','<script>localStorage.setItem("zoom-pdv-chave","dispositivo")</script></head>').replace('href="icone.svg"','href="/iphone.png"').replace('</body>','<script src="/iphone.js"></script></body>'),'text/html');
       });return;
     }
     res.writeHead(r.statusCode,r.headers);r.pipe(res);
   });
   p.on('timeout',()=>p.destroy());p.on('error',()=>answer(502,{erro:'Abra o PDV no PC principal.'}));req.pipe(p);
 }catch{answer(400,{erro:'Pedido inválido.'})}
}).listen(config.listen||5194,'127.0.0.1');
