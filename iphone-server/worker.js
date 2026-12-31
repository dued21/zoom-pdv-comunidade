self.addEventListener('push',event=>{
 let body='Confira as vendas da loja.';
 try{body=event.data.json().text||body}catch{}
 event.waitUntil(self.registration.showNotification('Zoom PDV',{body,icon:'/iphone.png'}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  if(windows.length)return windows[0].focus();
  return self.clients.openWindow('/');
 })());
});
