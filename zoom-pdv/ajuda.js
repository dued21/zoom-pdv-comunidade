(()=>{
 const box=document.createElement('div');
 box.id='zoom-help';
 box.innerHTML=`<style>
 #zoom-help [hidden]{display:none!important}
 #zh-alert,#zh-panel{position:fixed;z-index:45;box-shadow:0 12px 40px #0004;border-radius:16px;padding:16px;background:var(--card);color:var(--text);border:1px solid var(--line)}
 #zh-alert{top:66px;left:50%;transform:translateX(-50%);width:min(460px,95vw);border:2px solid #e35442}
 #zh-alert strong{color:#e35442;font-size:16px}
 #zoom-help p{margin:9px 0;line-height:1.45}
 #zh-btn{position:fixed;right:15px;bottom:18px;z-index:43;touch-action:none;cursor:grab;background:linear-gradient(125deg,#0879e9,#6547db);color:white;font-weight:700;border:1px solid #ffffff40;border-radius:25px;padding:12px 16px;box-shadow:0 5px 14px #10246944}
 #zh-panel{display:flex;flex-direction:column;width:min(360px,96vw);height:min(470px,78dvh);gap:10px}
 #zh-panel header{display:flex;align-items:center;gap:8px;cursor:move;touch-action:none}
 #zh-panel strong{flex:1}
 #zh-panel small{color:var(--muted)}
 #zh-feed{flex:1;overflow:auto;min-height:0;overflow-wrap:anywhere;white-space:pre-wrap}
 #zh-feed p{background:var(--soft);padding:10px;border-radius:12px;margin-right:16px}
 #zh-feed .mine{background:#1066cf;color:white;margin:8px 0 8px 16px}
 #zh-panel textarea{min-height:52px;resize:none}
 @media print{#zoom-help{display:none}}
 </style>
 <section id="zh-alert" role="alert" hidden><strong></strong><p></p><button class="btn" id="zh-retry">Tentar sincronizar</button> <button class="btn" id="zh-min">Minimizar</button></section>
 <button id="zh-btn" aria-label="Abrir chat de IA" title="Arraste para mover">✦ IA</button>
 <form id="zh-panel" hidden><header><strong>✦ Assistente do PDV</strong><button type="button" class="btn sm" id="zh-clear">Limpar</button><button type="button" class="btn sm" aria-label="Minimizar chat" id="zh-close">−</button></header>
 <small>Codex via MCP · Só orientação. O texto da conversa vai para a OpenAI. Não envie dados pessoais ou chaves.</small>
 <div id="zh-feed" role="log"></div>
 <textarea maxlength="600" aria-label="Pergunta" placeholder="Como posso ajudar?" required></textarea>
 <button class="btn primary" type="submit">Enviar</button></form>`;
 document.body.append(box);
 const get=s=>box.querySelector(s),btn=get('#zh-btn'),panel=get('form'),feed=get('#zh-feed'),input=get('textarea'),alerta=get('section'),send=get('[type=submit]');
 let owner,seq=0,history=[],pos,muted=false,probe=false,offline=false;
 const clamp=(x,w)=>Math.max(4,Math.min(x,w-4));
 function place(el,x,y){
   Object.assign(el.style,{left:clamp(x,innerWidth-el.offsetWidth)+'px',top:clamp(y,innerHeight-el.offsetHeight)+'px',bottom:'auto',right:'auto'});
 }
 function layout(){
   const sum=document.querySelector('.cart-sum')?.getBoundingClientRect();
   const y=Math.min(innerHeight-(innerWidth<800?180:65),sum?.height?sum.top-53:Infinity);
   if(!btn.hidden)place(btn,pos?.x??innerWidth-btn.offsetWidth-16,pos?.y??y);
   if(!panel.hidden)place(panel,panel.offsetLeft,panel.offsetTop);
 }
 window.addEventListener('resize',layout);
 for(const handle of [btn,get('header')]){
   const el=handle===btn?btn:panel;
   let start,moved=false;
   handle.onpointerdown=e=>{
     if(e.target.closest('button')&&el===panel)return;
     start=[e.clientX,e.clientY,el.offsetLeft,el.offsetTop];moved=false;handle.setPointerCapture(e.pointerId);
   };
   handle.onpointermove=e=>{
     if(!start)return;
     const dx=e.clientX-start[0],dy=e.clientY-start[1];
     if(Math.hypot(dx,dy)<5&&!moved)return;
     moved=true;place(el,start[2]+dx,start[3]+dy);
     if(el===btn)pos={x:el.offsetLeft,y:el.offsetTop};
   };
   handle.onlostpointercapture=()=>start=null;
   if(el===btn)btn.onclick=e=>{
     if(moved&&e.detail)return;
     panel.hidden=false;place(panel,btn.offsetLeft+btn.offsetWidth-panel.offsetWidth,btn.offsetTop+btn.offsetHeight-panel.offsetHeight);
     btn.hidden=true;input.focus();feed.scrollTop=feed.scrollHeight;
   };
 }
 function line(text,mine=false){
   const p=document.createElement('p');p.textContent=text;if(mine)p.className='mine';
   feed.append(p);feed.scrollTop=feed.scrollHeight;return p;
 }
 function reset(){
   seq++;history=[];feed.replaceChildren();input.value='';send.disabled=false;input.disabled=false;
   line('Oi! Posso orientar você sobre o PDV. Qual é a sua dúvida?');
 }
 get('#zh-clear').onclick=reset;
 get('#zh-close').onclick=()=>{panel.hidden=true;btn.hidden=false;layout()};
 panel.onkeydown=e=>{
   e.stopPropagation();
   if(e.key==='Escape')get('#zh-close').click();
   if(e.target===input&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();panel.requestSubmit()}
 };
 panel.onsubmit=async e=>{
   e.preventDefault();
   const q=input.value.trim();
   if(!q||send.disabled||!user)return;
   if(srv.status==='offline'){line('Sem conexão. Abra o Zoom PDV pelo atalho e confira o Tailscale.');return}
   const id=++seq;
   send.disabled=true;input.value='';line(q,true);
   input.disabled=true;const wait=line('Consultando o Codex…');
   try{
     const {texto}=await operarLoja('ajuda',{pergunta:history.join('\n').slice(-740)+'\nPergunta: '+q});
     if(id!==seq||owner!==user?.id)return;
     if(!texto)throw Error('Atualize o servidor principal.');
     wait.textContent=texto;history=[q,texto];
   }catch(err){if(id===seq){wait.textContent=err.message;input.value=q}}
   finally{if(id===seq){send.disabled=false;input.disabled=false;if(!panel.hidden)input.focus();feed.scrollTop=feed.scrollHeight}}
 };
 get('#zh-retry').onclick=()=>ACT.syncTentar();
 get('#zh-min').onclick=()=>{muted=true;alerta.hidden=true};
 async function check(){
   if(probe||muted)return;
   probe=true;
   const local=['127.0.0.1','localhost'].includes(location.hostname);
   let down=false;
   if(local)try{await fetch('/api/ponte-local',{cache:'no-store',signal:AbortSignal.timeout(2400)})}catch{down=true}
   probe=false;
   if(!offline||muted)return;
   get('section strong').textContent=down?'Zoom PDV local sem resposta':'Sem conexão com o servidor da loja';
   get('section p').textContent=(down?'Abra o Zoom PDV pelo atalho neste computador.':'Confira a rede, o Tailscale e o Zoom PDV no PC principal.')+' Mantenha esta aba aberta. Não repita pagamentos.'+(srv.pendente?' Há alterações pendentes.':'');
   alerta.hidden=false;
 }
 window.zoomAjuda=()=>{
   if(owner!==user?.id){owner=user?.id;reset();panel.hidden=true;btn.hidden=false;pos=null}
   box.hidden=!user||!srv.on;
   offline=!box.hidden&&srv.status==='offline';
   if(!offline){muted=false;alerta.hidden=true}else check();
   layout();
 };
 window.zoomAjuda();
 setInterval(()=>{if(owner!==user?.id||offline!==(!!user&&srv.on&&srv.status==='offline'))window.zoomAjuda()},600);
})();
