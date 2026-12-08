'use strict';

const rota = '/api/microscopio/ao-vivo';
const estado = document.querySelector('#micro-celular-estado');
const imagem = document.querySelector('#micro-celular-imagem');
const codigo = location.hash.slice(1);
let quadro = '', url = '', finalizado = false, emAndamento = false, timer;

function limpar() {
  quadro = '';
  if (url) URL.revokeObjectURL(url);
  url = '';
  imagem.removeAttribute('src');
  imagem.hidden = true;
}

async function buscar() {
  if (finalizado || emAndamento || document.hidden) return;
  emAndamento = true;
  const controle = new AbortController();
  const limite = setTimeout(() => controle.abort(), 4500);
  let espera = 170;
  try {
    const r = await fetch(rota, {
      headers: { 'x-micro-codigo': codigo, 'x-micro-quadro': quadro },
      cache: 'no-store', signal: controle.signal,
    });
    if ([403, 410].includes(r.status)) {
      finalizado = true;
      limpar();
      estado.textContent = r.status === 410
        ? 'Transmissão encerrada. Gere outro QR Code no notebook.'
        : 'Conecte o celular ao mesmo Wi-Fi do notebook.';
      return;
    }
    if (!r.ok) throw new Error();
    if (r.status === 200) {
      const blob = await r.blob();
      if (document.hidden) return;
      const anterior = url;
      url = URL.createObjectURL(blob);
      quadro = r.headers.get('x-micro-quadro') || '';
      imagem.src = url;
      imagem.hidden = false;
      if (anterior) URL.revokeObjectURL(anterior);
      estado.textContent = 'Ao vivo';
    } else if (!quadro) estado.textContent = 'Aguardando imagem do microscópio…';
  } catch {
    limpar();
    estado.textContent = 'Conexão interrompida. Tentando reconectar…';
    espera = 1200;
  } finally {
    clearTimeout(limite);
    emAndamento = false;
    if (!finalizado && !document.hidden) timer = setTimeout(buscar, espera);
  }
}

if (/^[0-9a-f]{32}$/.test(codigo)) {
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer);
    if (document.hidden) limpar();
    else void buscar();
  });
  window.addEventListener('pagehide', () => { clearTimeout(timer); limpar(); });
  window.addEventListener('pageshow', () => { clearTimeout(timer); void buscar(); });
  void buscar();
} else estado.textContent = 'Abra o QR Code gerado na aba Microscópio do notebook.';
