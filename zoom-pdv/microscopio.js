'use strict';

const microscopio = (() => {
  const media = navigator.mediaDevices;
  const mensagemInicial = 'Conecte o microscópio por USB, selecione a câmera e clique em Ligar câmera.';
  const ajustesIniciais = { zoom: 1, brilho: 100, escala: 1, nitidez: 0, giro: 0, espelho: false };
  const ajustes = { ...ajustesIniciais };
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const base = document.createElement('canvas');
  const contextoBase = base.getContext('2d', { alpha: false });
  let painel, visor, contexto, stream, quadro, geracao = 0;
  let camera = '', resolucao = '1920', mensagem = mensagemInicial, abrindo = false;
  let restricoes = {};
  let evidencia;
  const rotaAoVivo = '/api/microscopio/ao-vivo';
  let aoVivo = null;

  const render = () => `
    <div class="micro-bancada">
      <svg class="micro-filtro" width="0" height="0" aria-hidden="true" focusable="false">
        <defs><filter id="micro-filtro-nitidez" color-interpolation-filters="sRGB">
          <feConvolveMatrix data-micro="matriz-nitidez" order="3" kernelMatrix="0 0 0 0 1 0 0 0 0"
            divisor="1" edgeMode="duplicate" preserveAlpha="true"/>
        </filter></defs>
      </svg>
      <section class="micro-imagem" aria-label="${traduzirTextoHtml("Imagem do microscópio")}">
        <header><span>${traduzirTextoHtml("Visor")}</span><output data-micro="res"></output></header>
        <canvas data-micro="visor" hidden aria-label="${traduzirTextoHtml("Imagem ao vivo")}" role="img"></canvas>
        <div class="micro-vazio" data-micro="vazio">${icon('microscope')}<span>${traduzirTextoHtml("Câmera desligada")}</span></div>
      </section>
      <section class="micro-controles" aria-label="${traduzirTextoHtml("Controles do microscópio")}">
        <h2>${traduzirTextoHtml("Câmera")}</h2>
        <div class="field" data-micro="vinculo-os" hidden><label for="micro-os">Ordem de serviço</label><select id="micro-os" data-micro="os"></select></div>
        <div class="field" data-micro="etapa-os" hidden><label for="micro-fase">Etapa da foto</label><select id="micro-fase" data-micro="fase"><option value="entrada">Entrada · antes</option><option value="saida">Saída · depois</option></select></div>
        <div class="field"><label for="micro-camera">${traduzirTextoHtml("Dispositivo de vídeo")}</label>
          <select id="micro-camera" data-micro="camera"><option value="">${traduzirTextoHtml("Automático (prioriza microscópio USB)")}</option></select></div>
        <div class="field"><label for="micro-resolucao">${traduzirTextoHtml("Resolução preferida")}</label>
          <select id="micro-resolucao" data-micro="resolucao">
            <option value="640">640 × 480</option><option value="1280">1280 × 720</option>
            <option value="1920">1920 × 1080</option>
          </select></div>
        <div class="micro-botoes">
          <button class="btn primary" data-micro="ligar">${traduzirTextoHtml("Ligar câmera")}</button>
          <button class="btn" data-micro="listar">${traduzirTextoHtml("Atualizar lista")}</button>
        </div>
        <p data-micro="estado" role="status"></p>
        <h2>${traduzirTextoHtml("Imagem")}</h2>
        <label class="micro-faixa" for="micro-zoom"><span>${traduzirTextoHtml("Zoom digital")}</span><output data-micro="zoom-valor"></output>
          <input type="range" id="micro-zoom" data-micro="zoom" min="1" max="5" step="0.1"></label>
        <label class="micro-faixa" for="micro-brilho"><span>${traduzirTextoHtml("Brilho da imagem")}</span><output data-micro="brilho-valor"></output>
          <input type="range" id="micro-brilho" data-micro="brilho" min="40" max="180" step="5"></label>
        <div class="field"><label for="micro-escala">${traduzirTextoHtml("Ampliação de resolução")}</label>
          <select id="micro-escala" data-micro="escala">
            <option value="1">${traduzirTextoHtml("Resolução da câmera")}</option>
            <option value="1.5">1,5×</option><option value="2">2×</option>
          </select></div>
        <label class="micro-faixa" for="micro-nitidez"><span>${traduzirTextoHtml("Nitidez")}</span><output data-micro="nitidez-valor"></output>
          <input type="range" id="micro-nitidez" data-micro="nitidez" min="0" max="100" step="5"></label>
        <div class="micro-botoes">
          <button class="btn" data-micro="girar">${traduzirTextoHtml("Girar 90°")}</button>
          <button class="btn" data-micro="espelhar" aria-pressed="false">${traduzirTextoHtml("Espelhar")}</button>
          <button class="btn" data-micro="repor">${traduzirTextoHtml("Restaurar")}</button>
        </div>
        <div data-micro="nativos" class="micro-nativos" hidden></div>
        <div class="micro-botoes micro-saida">
          <button class="btn primary" data-micro="foto" disabled>${traduzirTextoHtml("Capturar foto")}</button>
          <button class="btn" data-micro="foto-os" disabled>Capturar para OS</button>
          <button class="btn" data-micro="tela" disabled>${traduzirTextoHtml("Tela cheia")}</button>
          <button class="btn" data-micro="compartilhar" disabled>${traduzirTextoHtml("Ver no celular")}</button>
        </div>
        <div class="sect" data-micro="evidencia" hidden>
          <h2>Foto para a ordem de serviço</h2>
          <canvas data-micro="anotacao" aria-label="Foto para marcar pontos da inspeção"></canvas>
          <p class="muted small">Toque ou clique na foto para marcar um ponto.</p>
          <div class="field"><label for="micro-nota">Observação</label><input id="micro-nota" data-micro="nota" maxlength="240"></div>
          <div class="micro-botoes"><button class="btn" data-micro="desfazer-marca">Desfazer marca</button>
            <button class="btn primary" data-micro="salvar-os">Salvar na OS</button><button class="btn" data-micro="cancelar-os">Cancelar</button></div>
        </div>
        <div class="micro-compartilhar" data-micro="compartilhamento" hidden>
          <p data-micro="aviso-celular" role="status"></p>
          <label data-micro="escolher-rede" hidden for="micro-rede">${traduzirTextoHtml("Rede do notebook")}</label>
          <select id="micro-rede" data-micro="rede" hidden></select>
          <div data-micro="qr-celular"></div>
        </div>
      </section>
    </div>`;

  const item = nome => painel?.querySelector(`[data-micro="${nome}"]`);
  const faixaDisponivel = valor => Number.isFinite(valor?.min) && Number.isFinite(valor?.max) && valor.max > valor.min;
  const ativo = () => stream?.getVideoTracks()[0];
  const listarCameras = async () => (await media.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId);
  const idMicroscopio = async () => {
    try {
      const cameras = await listarCameras();
      return (cameras.find(cam => /\bST301\b/i.test(cam.label)) ||
        cameras.find(cam => /\bmicrosc[oó]p(?:e|io)\b/i.test(cam.label)))?.deviceId;
    } catch {
      return undefined;
    }
  };
  function atualizarEstado() {
    if (!painel) return;
    item('estado').textContent = mensagem;
    item('ligar').textContent = stream ? 'Desligar câmera' : abrindo ? 'Cancelar abertura' : 'Ligar câmera';
    item('ligar').disabled = !media?.getUserMedia;
    item('camera').disabled = item('resolucao').disabled = item('listar').disabled = !!stream || abrindo;
    item('compartilhar').disabled = !srv.local || !stream || visor.hidden || (!!aoVivo && !aoVivo.codigo);
    item('compartilhar').textContent = aoVivo?.codigo ? 'Parar transmissão' : 'Ver no celular';
    item('foto-os').disabled = !srv.on || !['admin', 'tecnico'].includes(user?.papel) || !stream || visor.hidden || !item('os').value;
  }

  function parar(aviso = mensagemInicial) {
    ++geracao;
    pararAoVivo();
    abrindo = false;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    if (quadro !== undefined) {
      if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(quadro);
      else cancelAnimationFrame(quadro);
      quadro = undefined;
    }
    mensagem = aviso;
    if (!painel) return;
    fecharEvidencia();
    visor.hidden = true;
    visor.width = visor.height = 0;
    base.width = base.height = 0;
    item('vazio').hidden = false;
    item('res').textContent = '';
    item('foto').disabled = item('tela').disabled = true;
    item('nativos').hidden = true;
    item('nativos').replaceChildren();
    atualizarEstado();
    if (aviso === mensagemInicial) painel = visor = contexto = null;
  }

  async function listar() {
    const destino = item('camera');
    if (!media?.enumerateDevices || !destino) return;
    try {
      const cameras = await listarCameras();
      if (destino !== item('camera')) return;
      const atual = ativo();
      const emUso = atual?.getSettings().deviceId;
      destino.replaceChildren(new Option('Automático (prioriza microscópio USB)', ''));
      for (const [i, cam] of cameras.entries()) {
        destino.add(new Option(cam.label || `Câmera ${i + 1}`, cam.deviceId));
      }
      if (emUso && !cameras.some(cam => cam.deviceId === emUso)) destino.add(new Option(atual.label || 'Câmera em uso', emUso));
      if (!emUso && !cameras.some(cam => cam.deviceId === camera)) camera = '';
      destino.value = emUso || camera;
    } catch {
      if (destino === item('camera') && !stream && !abrindo) {
        mensagem = 'Não foi possível listar as câmeras. Confira a permissão de câmera no Windows.';
        atualizarEstado();
      }
    }
  }

  function atualizarAjustes() {
    item('zoom').value = ajustes.zoom;
    item('brilho').value = ajustes.brilho;
    item('escala').value = ajustes.escala;
    item('nitidez').value = ajustes.nitidez;
    item('zoom-valor').textContent = `${ajustes.zoom.toLocaleString('pt-BR')}×`;
    item('brilho-valor').textContent = `${ajustes.brilho}%`;
    item('nitidez-valor').textContent = `${ajustes.nitidez}%`;
    const realce = ajustes.nitidez * 0.005;
    item('matriz-nitidez').setAttribute('kernelMatrix', `0 ${-realce} 0 ${-realce} ${1 + 4 * realce} ${-realce} 0 ${-realce} 0`);
    item('espelhar').setAttribute('aria-pressed', String(ajustes.espelho));
    desenhar();
  }

  function desenhar() {
    if (!visor || !stream || video.readyState < 2 || !video.videoWidth) return;
    const w = video.videoWidth, h = video.videoHeight;
    const vertical = ajustes.giro % 180 !== 0;
    const largura = vertical ? h : w, altura = vertical ? w : h;
    const escala = Math.max(1, Math.min(ajustes.escala, 2560 / Math.max(w, h), Math.sqrt(3686400 / (w * h))));
    const saidaLargura = Math.round(largura * escala), saidaAltura = Math.round(altura * escala);
    if (visor.width !== saidaLargura || visor.height !== saidaAltura || visor.hidden) {
      visor.width = saidaLargura;
      visor.height = saidaAltura;
      contexto.imageSmoothingQuality = 'high';
      visor.hidden = false;
      item('vazio').hidden = true;
      item('foto').disabled = false;
      item('tela').disabled = !painel.querySelector('.micro-imagem').requestFullscreen;
      atualizarEstado();
    }
    const tamanho = `${w} × ${h} px`;
    const descricao = escala === 1 ? tamanho : `${tamanho} → ${saidaLargura} × ${saidaAltura} px`;
    const indicador = item('res');
    if (indicador.textContent !== descricao) indicador.textContent = descricao;

    const filtrar = ajustes.nitidez > 0 && typeof contexto.filter === 'string';
    const destino = filtrar ? contextoBase : contexto;
    if (filtrar && (base.width !== largura || base.height !== altura)) {
      base.width = largura;
      base.height = altura;
    }
    destino.save();
    const fator = filtrar ? 1 : escala;
    destino.translate(destino.canvas.width / 2, destino.canvas.height / 2);
    destino.scale((ajustes.espelho ? -1 : 1) * ajustes.zoom * fator, ajustes.zoom * fator);
    destino.rotate(ajustes.giro * Math.PI / 180);
    destino.filter = ajustes.brilho === 100 ? 'none' : `brightness(${ajustes.brilho}%)`;
    destino.drawImage(video, -w / 2, -h / 2);
    destino.restore();
    if (filtrar) {
      contexto.save();
      contexto.filter = 'url(#micro-filtro-nitidez)';
      contexto.drawImage(base, 0, 0, saidaLargura, saidaAltura);
      contexto.restore();
    }
  }

  function atualizarQuadro() {
    if (!stream) return;
    desenhar();
    quadro = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(atualizarQuadro) : requestAnimationFrame(atualizarQuadro);
  }

  function pedirAoVivo(method, sessao, body, keepalive = false) {
    const headers = sessao?.codigo ? { 'x-micro-codigo': sessao.codigo } : {};
    return api(rotaAoVivo, { method, body, headers, tipo: 'image/jpeg', keepalive, signal: AbortSignal.timeout(5000) });
  }

  function pararAoVivo(aviso = '') {
    const sessao = aoVivo;
    aoVivo = null;
    if (sessao) {
      clearTimeout(sessao.timer);
      if (sessao.codigo) void pedirAoVivo('DELETE', sessao, undefined, true).catch(() => {});
    }
    if (!painel) return;
    item('qr-celular').replaceChildren();
    item('rede').hidden = item('escolher-rede').hidden = true;
    item('compartilhamento').hidden = !aviso;
    item('aviso-celular').textContent = aviso;
    atualizarEstado();
  }

  function qrAoVivo() {
    const origem = item('rede').value;
    if (!aoVivo?.codigo || !origem) return;
    const url = origem + '/microscopio/ao-vivo#' + aoVivo.codigo;
    item('qr-celular').innerHTML = qrSVG(url, 192, 'QR Code do microscópio');
  }

  async function enviarAoVivo(sessao) {
    if (aoVivo !== sessao || !stream || !visor?.width) return;
    const tamanho = Math.min(1, 960 / Math.max(visor.width, visor.height));
    const largura = Math.max(1, Math.round(visor.width * tamanho));
    const altura = Math.max(1, Math.round(visor.height * tamanho));
    const imagem = sessao.imagem;
    if (imagem.width !== largura) imagem.width = largura;
    if (imagem.height !== altura) imagem.height = altura;
    sessao.contexto.drawImage(visor, 0, 0, largura, altura);
    let espera = 1000;
    try {
      let blob = await new Promise(resolve => imagem.toBlob(resolve, 'image/jpeg', .75));
      if (blob?.size > 320 * 1024) blob = await new Promise(resolve => imagem.toBlob(resolve, 'image/jpeg', .55));
      if (aoVivo !== sessao) return;
      if (!blob || blob.size > 320 * 1024) throw new Error();
      const r = await pedirAoVivo('PUT', sessao, blob);
      if (aoVivo !== sessao) return;
      if (r.status === 410) { pararAoVivo('A transmissão expirou. Gere outro QR Code para continuar.'); return; }
      if (!r.ok) throw new Error();
      const { assistindo } = await r.json();
      if (aoVivo !== sessao) return;
      espera = assistindo ? 160 : 1000;
      item('aviso-celular').textContent = assistindo
        ? 'Celular conectado. Mantenha esta aba aberta.'
        : 'No mesmo Wi-Fi, escaneie o QR Code com a câmera do celular.';
    } catch {
      if (aoVivo !== sessao) return;
      item('aviso-celular').textContent = 'Transmissão interrompida. Tentando reconectar…';
    }
    sessao.timer = setTimeout(() => enviarAoVivo(sessao), espera);
  }

  async function alternarAoVivo() {
    if (aoVivo) { pararAoVivo(); return; }
    if (!srv.local || !stream || visor.hidden) return;
    const sessao = { imagem: document.createElement('canvas') };
    sessao.contexto = sessao.imagem.getContext('2d', { alpha: false });
    aoVivo = sessao;
    item('compartilhamento').hidden = false;
    item('aviso-celular').textContent = 'Preparando QR Code…';
    atualizarEstado();
    try {
      const r = await pedirAoVivo('POST');
      const j = await r.json();
      if (!r.ok) throw new Error(j.erro);
      sessao.codigo = j.codigo;
      if (aoVivo !== sessao) { void pedirAoVivo('DELETE', sessao, undefined, true).catch(() => {}); return; }
      const rede = item('rede');
      rede.replaceChildren(...j.enderecos.map(a => new Option(a.ip, a.origem)));
      rede.hidden = item('escolher-rede').hidden = j.enderecos.length < 2;
      qrAoVivo();
      atualizarEstado();
      void enviarAoVivo(sessao);
    } catch (e) {
      if (aoVivo === sessao) pararAoVivo(e.message || 'Não foi possível iniciar a transmissão.');
    }
  }

  function montarNativos(track) {
    const caixa = item('nativos');
    caixa.replaceChildren();
    caixa.hidden = true;
    if (!track?.getCapabilities) return;
    const caps = track.getCapabilities();
    const cfg = track.getSettings();
    const campos = [
      ['focusDistance', 'Foco manual', caps.focusMode?.includes('manual')],
      ['zoom', 'Zoom da câmera', true],
      ['torch', 'LED do microscópio', Array.isArray(caps.torch) ? caps.torch.includes(true) : caps.torch === true],
    ];
    for (const [chave, titulo, disponivel] of campos) {
      const led = chave === 'torch';
      const faixa = caps[chave];
      if (!disponivel || (!led && !faixaDisponivel(faixa))) continue;
      const label = document.createElement('label');
      const input = document.createElement('input');
      label.textContent = titulo;
      label.className = led ? 'micro-led' : 'micro-faixa';
      input.type = led ? 'checkbox' : 'range';
      input.dataset.controle = chave;
      if (led) input.checked = cfg[chave] === true;
      else {
        input.min = faixa.min;
        input.max = faixa.max;
        input.step = faixa.step > 0 ? faixa.step : 'any';
        input.value = cfg[chave] ?? faixa.min;
      }
      input.addEventListener('change', async () => {
        if (track !== ativo()) return;
        const valor = led ? input.checked : Number(input.value);
        const nova = { ...restricoes, [chave]: valor };
        if (chave === 'focusDistance') nova.focusMode = 'manual';
        const controles = [...caixa.querySelectorAll('input')];
        controles.forEach(campo => { campo.disabled = true; });
        try {
          await track.applyConstraints({ advanced: [nova] });
          if (track !== ativo()) return;
          const aplicado = track.getSettings()[chave];
          const confere = led ? aplicado === valor : Number.isFinite(aplicado) && Math.abs(aplicado - valor) <= Math.max((faixa.step || 0) / 2, 0.00001);
          if (!confere) throw new Error();
          restricoes = nova;
          mensagem = `Câmera ligada · ${track.label || 'Dispositivo de vídeo'}`;
        } catch {
          if (track !== ativo()) return;
          mensagem = `A câmera não confirmou o ajuste de ${titulo.toLocaleLowerCase('pt-BR')}.`;
        }
        if (painel && track === ativo()) {
          const valores = track.getSettings();
          for (const campo of controles) {
            const atual = valores[campo.dataset.controle];
            if (campo.type === 'checkbox') campo.checked = atual === true;
            else if (Number.isFinite(atual)) campo.value = atual;
            campo.disabled = false;
          }
          atualizarEstado();
        }
      });
      label.append(input);
      caixa.append(label);
    }
    if (caixa.childElementCount) {
      const titulo = document.createElement('h2');
      titulo.textContent = 'Controles da câmera';
      caixa.prepend(titulo);
      caixa.hidden = false;
    }
  }

  async function ligar() {
    if (stream || abrindo) {
      parar('Câmera desligada.');
      void listar();
      return;
    }
    const pedido = ++geracao;
    abrindo = true;
    mensagem = 'Abrindo câmera…';
    atualizarEstado();
    const larg = Number(resolucao);
    const abrir = id => media.getUserMedia({
      audio: false, video: {
        width: { ideal: larg }, height: { ideal: larg === 640 ? 480 : larg * 9 / 16 },
        ...(id ? { deviceId: { exact: id } } : {}),
      },
    });
    try {
      const preferida = camera || await idMicroscopio();
      if (pedido !== geracao) return;
      let novo = await abrir(preferida);
      if (!preferida && pedido === geracao) {
        // Após a permissão, o navegador pode liberar os nomes dos dispositivos.
        const detectada = await idMicroscopio();
        if (pedido === geracao && detectada && detectada !== novo.getVideoTracks()[0]?.getSettings().deviceId) {
          novo.getTracks().forEach(track => track.stop());
          novo = await abrir(detectada);
        }
      }
      if (pedido !== geracao) {
        novo.getTracks().forEach(track => track.stop());
        return;
      }
      stream = novo;
      restricoes = {};
      const track = ativo();
      track.addEventListener('ended', () => {
        if (stream !== novo) return;
        parar('A câmera foi desconectada. Reconecte o USB e atualize a lista.');
        void listar();
      }, { once: true });
      video.srcObject = novo;
      await video.play();
      if (pedido !== geracao) return;
      abrindo = false;
      mensagem = `Câmera ligada · ${track.label || 'Dispositivo de vídeo'}`;
      atualizarEstado();
      montarNativos(track);
      atualizarQuadro();
      void listar();
    } catch (erro) {
      if (pedido !== geracao) return;
      const avisos = {
        NotAllowedError: 'Permita o uso da câmera no Zoom PDV e nas configurações de privacidade do Windows.',
        NotFoundError: 'Nenhuma câmera disponível. Conecte o microscópio por USB e atualize a lista.',
        NotReadableError: 'A câmera está indisponível. Feche outros programas que possam estar usando o dispositivo.',
        OverconstrainedError: 'A câmera selecionada não está disponível. Atualize a lista e selecione novamente.',
      };
      parar(avisos[erro.name] || 'Falha ao abrir a câmera. Reconecte o microscópio e tente novamente.');
      void listar();
    }
  }

  function capturar() {
    const pedido = geracao;
    if (visor.hidden) return;
    visor.toBlob(blob => {
      if (!blob || pedido !== geracao) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const data = new Date();
      const local = new Date(data.getTime() - data.getTimezoneOffset() * 60000);
      link.download = `microscopio-${local.toISOString().slice(0, 23).replace(/[:.]/g, '-')}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  }

  function fecharEvidencia() {
    evidencia = null;
    item('evidencia').hidden = true;
    const foto = item('anotacao');
    foto.width = foto.height = 0;
  }

  function desenharEvidencia() {
    const foto = item('anotacao'), ctx = foto.getContext('2d');
    ctx.drawImage(evidencia.original, 0, 0);
    const raio = Math.max(7, Math.round(Math.max(foto.width, foto.height) * 0.018));
    for (const [x, y] of evidencia.marcas) {
      ctx.beginPath();
      ctx.arc(x, y, raio, 0, 2 * Math.PI);
      ctx.strokeStyle = '#18181b'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = '#ff5964'; ctx.lineWidth = 3; ctx.stroke();
    }
  }

  function atualizarOrdens() {
    const abertas = (state.os || []).filter(o => !['Entregue', 'Cancelada'].includes(o.status));
    const os = item('os'), escolhida = os.value;
    const permitido = srv.on && ['admin', 'tecnico'].includes(user?.papel);
    item('vinculo-os').hidden = item('etapa-os').hidden = !permitido;
    os.replaceChildren(new Option('Selecione a ordem', ''), ...abertas.map(o => new Option(`OS nº ${o.num} · ${aparelhoTxt(o)}`, o.id)));
    if (abertas.some(o => String(o.id) === escolhida)) os.value = escolhida;
  }

  function capturarOS() {
    if (visor.hidden || evidencia?.salvando || !item('os').value) return;
    const foto = item('anotacao'), original = document.createElement('canvas');
    const escala = Math.min(1, 1600 / Math.max(visor.width, visor.height));
    foto.width = original.width = Math.max(1, Math.round(visor.width * escala));
    foto.height = original.height = Math.max(1, Math.round(visor.height * escala));
    original.getContext('2d').drawImage(visor, 0, 0, foto.width, foto.height);
    evidencia = { original, marcas: [] };
    item('nota').value = '';
    item('evidencia').hidden = false;
    item('salvar-os').disabled = false;
    desenharEvidencia();
    item('nota').focus();
  }

  async function salvarEvidencia() {
    if (!evidencia || evidencia.salvando) return;
    const captura = evidencia;
    const osId = Number(item('os').value), fase = item('fase').value, nota = item('nota').value;
    captura.salvando = true;
    item('salvar-os').disabled = true;
    try {
      if (!captura.nome) {
        const blob = await new Promise(resolve => item('anotacao').toBlob(resolve, 'image/jpeg', .88));
        if (!blob || evidencia !== captura) return;
        const r = await api('/api/os-foto', { method: 'POST', body: blob, tipo: blob.type, signal: AbortSignal.timeout(15000) });
        const upload = await r.json();
        if (!r.ok) throw new Error(upload.erro || 'Não foi possível enviar a foto.');
        captura.nome = upload.nome;
      }
      await operarLoja('os-foto/microscopio', { osId, fase, nome: captura.nome, nota }, true);
      if (evidencia === captura) fecharEvidencia();
      toast('Foto do microscópio salva na OS.', 'ok');
    } catch (erro) {
      if (evidencia === captura) {
        captura.salvando = false;
        item('salvar-os').disabled = false;
        toast(erro.message, 'warn');
      }
    }
  }

  function montar() {
    const novoPainel = document.querySelector('.micro-bancada');
    if (painel) {
      novoPainel.replaceWith(painel);
      atualizarOrdens(); atualizarEstado();
      return;
    }
    painel = novoPainel;
    visor = item('visor');
    contexto = visor.getContext('2d', { alpha: false });
    if (!media?.getUserMedia) mensagem = 'Abra o Zoom PDV neste computador para acessar a câmera USB.';
    item('camera').onchange = e => { camera = e.target.value; };
    item('resolucao').value = resolucao;
    item('resolucao').onchange = e => { resolucao = e.target.value; };
    item('ligar').onclick = ligar;
    item('listar').onclick = listar;
    item('zoom').oninput = e => { ajustes.zoom = Number(e.target.value); atualizarAjustes(); };
    item('brilho').oninput = e => { ajustes.brilho = Number(e.target.value); atualizarAjustes(); };
    item('escala').onchange = e => { ajustes.escala = Number(e.target.value); atualizarAjustes(); };
    item('nitidez').oninput = e => { ajustes.nitidez = Number(e.target.value); atualizarAjustes(); };
    item('girar').onclick = () => { ajustes.giro = (ajustes.giro + 90) % 360; atualizarAjustes(); };
    item('espelhar').onclick = () => { ajustes.espelho = !ajustes.espelho; atualizarAjustes(); };
    item('repor').onclick = () => { Object.assign(ajustes, ajustesIniciais); atualizarAjustes(); };
    item('foto').onclick = capturar;
    item('os').onchange = atualizarEstado;
    item('foto-os').onclick = capturarOS;
    item('cancelar-os').onclick = () => { if (!evidencia?.salvando) fecharEvidencia(); };
    item('salvar-os').onclick = salvarEvidencia;
    item('desfazer-marca').onclick = () => {
      if (!evidencia || evidencia.salvando) return;
      evidencia.marcas.pop(); evidencia.nome = null; desenharEvidencia();
    };
    item('anotacao').onclick = e => {
      if (!evidencia || evidencia.salvando || evidencia.marcas.length >= 20) return;
      const foto = e.currentTarget, r = foto.getBoundingClientRect();
      evidencia.marcas.push([(e.clientX - r.left) * foto.width / r.width, (e.clientY - r.top) * foto.height / r.height]);
      evidencia.nome = null;
      desenharEvidencia();
    };
    item('compartilhar').onclick = alternarAoVivo;
    item('rede').onchange = qrAoVivo;
    item('tela').onclick = async () => {
      try { await painel.querySelector('.micro-imagem').requestFullscreen(); }
      catch { mensagem = 'Tela cheia indisponível nesta janela.'; atualizarEstado(); }
    };
    atualizarOrdens();
    atualizarEstado();
    atualizarAjustes();
    montarNativos(ativo());
    void listar();
  }

  window.addEventListener('pagehide', () => parar());
  window.addEventListener('pageshow', e => { if (e.persisted && document.querySelector('.micro-bancada')) montar(); });
  media?.addEventListener('devicechange', () => { if (painel) void listar(); });

  return { render, montar, parar };
})();
