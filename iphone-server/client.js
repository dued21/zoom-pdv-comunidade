(()=>{
 const key='VAPID_PUBLIC';
 const post=async(path,data)=>{
  const r=await fetch('/iphone/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!r.ok)throw Error();
 };
 function setup(){
   const el=document.getElementById('sync-conexao');
   if(!el||document.getElementById('iphone-alertas'))return;
   const box=document.createElement('section');
   box.id='iphone-alertas';box.className='sect';
   box.innerHTML='<h3>Alertas de vendas</h3><p class="muted small">Avisos sem nomes ou valores. O PC principal precisa ficar ligado.</p><button class="btn primary">Ativar avisos</button> <button class="btn">Desativar</button><p role="status"></p>';
   el.after(box);
   const [on,off]=box.querySelectorAll('button'),status=box.lastElementChild;
   if(!('PushManager' in window)||!('Notification' in window)||!navigator.serviceWorker){
      on.hidden=true;status.textContent='Use o sino no app assinado ou abra o PDV pela Tela de Início do Safari.';
   }
   on.onclick=async()=>{
    try{
     if(await Notification.requestPermission()!=='granted'){status.textContent='Permita avisos nos Ajustes do iPhone.';return}
     const reg=await navigator.serviceWorker.ready;
     const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
     await post('web',sub);
     status.textContent='Avisos ativados neste iPhone.';
    }catch{status.textContent='Não foi possível ativar. Confira a conexão e o vínculo.'}
   };
   off.onclick=async()=>{
    try{
     await post('off',{});
     const reg=await navigator.serviceWorker?.getRegistration();
     const sub=await reg?.pushManager?.getSubscription();
     await sub?.unsubscribe();status.textContent='Avisos desativados.';
    }catch{status.textContent='Confira a conexão e tente novamente.'}
   };
 }
 new MutationObserver(setup).observe(document.body,{subtree:true,childList:true});setup();
})();
