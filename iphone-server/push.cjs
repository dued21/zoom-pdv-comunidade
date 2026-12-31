'use strict';
const crypto=require('node:crypto'),https2=require('node:http2'),fs=require('node:fs');
const web=require('web-push');
function apple(cfg,token,text){
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=enc({alg:'ES256',kid:cfg.keyId})+'.'+enc({iss:cfg.teamId,iat:Math.floor(Date.now()/1000)});
 const sig=crypto.sign('sha256',Buffer.from(jwt),{key:fs.readFileSync(cfg.keyFile),dsaEncoding:'ieee-p1363'}).toString('base64url');
 return new Promise((resolve,reject)=>{
   const c=https2.connect(cfg.sandbox?'https://api.sandbox.push.apple.com':'https://api.push.apple.com');
   const end=e=>{c.destroy();reject(e)};
   c.setTimeout(12000,()=>end(Error('timeout')));
   c.on('error',end);
   const r=c.request({':method':'POST',':path':'/3/device/'+token,authorization:'bearer '+jwt+'.'+sig,'apns-topic':cfg.bundle,'apns-push-type':'alert'});
   r.on('error',end);
   r.on('response',h=>{c.close();resolve(h[':status'])});
   r.resume();r.end(JSON.stringify({aps:{alert:{title:'Zoom PDV',body:text},sound:'default'}}));
 });
}
function subscription(x){
 return /^https:\/\/web\.push\.apple\.com\/[A-Za-z0-9._~%+-]{10,2048}$/.test(x?.endpoint)&&
 /^[\w-]{86,90}=?$/.test(x?.keys?.p256dh)&&/^[\w-]{22}={0,2}$/.test(x?.keys?.auth);
}
function changes(db){
 const m={};
 for(const r of db.prepare("select id,json_extract(dados,'$.status') status from vendas").all())m['v'+r.id]=r.status;
 return m;
}
function diff(before,now){
 if(!before)return [];
 const result=[];
 for(const [id,status] of Object.entries(now)){
   if(before[id]===status)continue;
   if(status==='ok')result.push('Nova venda confirmada na loja.');
   else if(before[id]==='ok'&&status==='cancelada')result.push('Uma venda foi cancelada.');
 }
 return result;
}
function watch(db,config,state,save){
 const send=async text=>{
   for(const [id,sub] of Object.entries(state.devices)){
     try{
       if(!(state.sessions[id]?.expires>Date.now()))continue;
       let code;
       if(sub.token){if(!config.apns)continue;code=await apple(config.apns,sub.token,text)}
       else code=(await web.sendNotification(sub,JSON.stringify({text}),{TTL:600,timeout:12000,vapidDetails:{subject:'https://'+config.host,...state.keys}})).statusCode;
       if(code===410){delete state.devices[id];save()}
       else if(code>=300)console.warn('Push',code);
     }catch(e){
       if([404,410].includes(e.statusCode)){delete state.devices[id];save()}
       else console.warn('Falha de entrega',e.statusCode||'rede');
     }
   }
 };
 let revision,queue=Promise.resolve();
 function poll(){
   try{
     const v=db.prepare('pragma data_version').get().data_version;
     if(revision===v)return;
     const now=changes(db),messages=diff(state.last,now);
     state.last=now;save();revision=v;
     for(const msg of messages)queue=queue.then(()=>send(msg)).catch(()=>console.warn('Push indisponível'));
   }catch{console.warn('Leitura do PDV indisponível')}
 }
 poll();return setInterval(poll,5000);
}
module.exports={subscription,watch,diff,changes};
