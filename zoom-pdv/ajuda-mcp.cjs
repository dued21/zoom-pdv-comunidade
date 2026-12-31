'use strict';
// Private stdio MCP transport. Only help text is accepted, no store state or commands.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {spawn}=require('node:child_process');
const tool={name:'ajuda_pdv',description:'Ajuda do Zoom PDV em português',inputSchema:{type:'object',properties:{pergunta:{type:'string',maxLength:1400}},required:['pergunta'],additionalProperties:false}};
function ask(q){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zoom-ajuda-'));
 const env={};
 for(const k of ['SystemRoot','PATH','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOMEDRIVE','HOMEPATH','ProgramData','ProgramFiles','ComSpec']) if(process.env[k]) env[k]=process.env[k];
 return new Promise((resolve,reject)=>{
 const root=path.join(env.LOCALAPPDATA||dir,'OpenAI','Codex','bin');
 const cli=fs.existsSync(root)?fs.readdirSync(root).filter(n=>/^[a-f0-9]{16}$/.test(n)).map(n=>path.join(root,n,'codex.exe')).filter(f=>fs.existsSync(f)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0]:null;
 const p=spawn(cli||(process.platform==='win32'?'codex.exe':'codex'),['exec','--ignore-user-config','--ephemeral','--skip-git-repo-check','--no-subagents','--sandbox','read-only','--disable','shell_tool','--disable','plugins','--disable','apps','--web-search','disabled','-c','project_doc_max_bytes=0','--output-last-message','answer.txt','-'],{env,cwd:dir,windowsHide:true,stdio:['pipe','ignore','pipe']});
 const timer=setTimeout(()=>p.kill(),80000);
 p.on('error',reject);
 p.stderr.resume();
 p.stdin.on('error',()=>{});
 p.stdin.end('Ajude a equipe do Zoom PDV. Responda em português em até 100 palavras. Não use ferramentas, arquivos ou comandos. Sem acesso a dados ou ações da loja. Não peça dados pessoais ou credenciais. Para falha local abra Zoom PDV pelo atalho no notebook. Para falha central confira Tailscale e PC principal. Preserve a aba e use Sincronização > Tentar sincronizar. Não repita pagamentos. Se não souber, peça detalhes sem inventar.\n'+q);
 p.on('close',code=>{clearTimeout(timer);if(code!==0)return reject(Error('Codex indisponível'));
 try{const a=fs.readFileSync(path.join(dir,'answer.txt'),'utf8').trim();if(!a)throw Error();resolve(a.replace(/^\[Aero\]\s*(?:бро,\s*)?/iu,'').slice(0,5000))}catch(e){reject(e)}});
 }).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
}
if(require.main===module){
 require('node:readline').createInterface({input:process.stdin}).on('line',async line=>{
 const {id,method,params}=JSON.parse(line);
 if(id==null)return;
 const send=o=>console.log(JSON.stringify({jsonrpc:'2.0',id,...o}));
 if(method==='initialize')return send({result:{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'zoom-ajuda',version:'1.0.0'}}});
 if(method==='tools/list')return send({result:{tools:[tool]}});
 if(method==='ping')return send({result:{}});
 if(method!=='tools/call')return send({error:{code:-32601,message:'Unknown method'}});
 const q=params?.arguments?.pergunta;
 if(params?.name!==tool.name||typeof q!=='string'||!q.trim()||q.length>1400)return send({error:{code:-32602,message:'Invalid arguments'}});
 try{send({result:{content:[{type:'text',text:await ask(q)}]}})}catch{send({result:{isError:true,content:[{type:'text',text:'Codex indisponível no PC principal. Confira a instalação e o login.'}]}})}
 });
}
