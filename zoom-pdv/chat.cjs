'use strict';
const {spawn}=require('node:child_process');
let busy=false, times=[];
module.exports=async function chat(q){
 if(typeof q!=='string'||!q.trim()||q.length>1400)throw Error('Pergunta inválida.');
 if(/APP_USR-|sk-[\w-]{15,}|\b\d{11,}\b|\b(?:pin|senha|token)\s*[:=]?\s*\d+/i.test(q))throw Error('Remova dados pessoais e credenciais.');
 times=times.filter(t=>Date.now()-t<60000);
 if(busy||times.length>=5)throw Error('Assistente ocupado. Aguarde um momento.');
 busy=true;times.push(Date.now());
 try{return await new Promise((resolve,reject)=>{
   const p=spawn(process.execPath,[require.resolve('./ajuda-mcp.cjs')],{windowsHide:true,stdio:['pipe','pipe','ignore']});
   const fail=()=>reject(Error('Assistente indisponível. Confira o Codex no PC principal.'));
   const timer=setTimeout(()=>{p.kill();fail()},88000);
   p.once('error',fail);p.stdin.on('error',fail);
   p.once('close',()=>{clearTimeout(timer);fail()});
   function send(method,params,id){p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')}
   require('node:readline').createInterface({input:p.stdout}).on('line',line=>{
     try{
       const m=JSON.parse(line);
       if(m.id===1&&m.result?.capabilities?.tools){
         send('notifications/initialized',{});
         send('tools/call',{name:'ajuda_pdv',arguments:{pergunta:q}},2);
         p.stdin.end();
       }else if(m.id===2&&m.result?.content?.[0]?.text&&!m.result.isError)resolve(m.result.content[0].text);
       else fail();
     }catch{fail()}
   });
   send('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'zoom-pdv',version:'1.0.0'}},1);
 })}finally{busy=false}
};
