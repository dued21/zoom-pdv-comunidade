import OpusScript from 'opusscript';

// Transforma a resposta da assistente em mensagem de voz (ElevenLabs -> OGG/Opus do WhatsApp).

const TAXA = 24000; // a ElevenLabs entrega WAV 24 kHz; o Opus aceita essa taxa direto
const AMOSTRAS_QUADRO = TAXA / 50; // 20 ms
const MAX_CARACTERES = 1200;

export const vozDisponivel = () => !!process.env.ELEVENLABS_API_KEY;

// Devolve { ogg, segundos }.
export async function gerarAudio(texto) {
  const fala = textoParaFala(texto);
  if (!fala) throw new Error('nada para falar');
  const voz = process.env.ELEVENLABS_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL'; // Sarah (feminina)
  const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voz)}?output_format=wav_24000`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/wav' },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      text: fala,
      model_id: process.env.ELEVENLABS_MODEL || 'eleven_flash_v2_5',
      language_code: 'pt',
    }),
  });
  if (!resp.ok) {
    const detalhe = (await resp.text().catch(() => '')).slice(0, 200);
    throw Object.assign(new Error(`ElevenLabs respondeu ${resp.status} ${detalhe}`), { status: resp.status });
  }
  return wavParaOgg(Buffer.from(await resp.arrayBuffer()));
}

// Tira o que não se fala: emojis, asteriscos de negrito, links.
function textoParaFala(texto) {
  return String(texto || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_~`#>]/g, '')
    .replace(/\p{Extended_Pictographic}|️|‍/gu, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, MAX_CARACTERES);
}

// Lê WAV 16-bit (qualquer taxa e nº de canais), converte para mono 24 kHz e codifica em OGG/Opus.
export function wavParaOgg(wav) {
  let p = 12, taxa = 0, canais = 1, bits = 16, dados = null;
  if (wav.toString('ascii', 0, 4) !== 'RIFF') throw new Error('áudio da ElevenLabs não veio em WAV');
  while (p + 8 <= wav.length) {
    const id = wav.toString('ascii', p, p + 4);
    let tam = wav.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      canais = wav.readUInt16LE(p + 10);
      taxa = wav.readUInt32LE(p + 12);
      bits = wav.readUInt16LE(p + 22);
    }
    if (id === 'data') {
      if (tam === 0 || tam === 0xffffffff || p + 8 + tam > wav.length) tam = wav.length - p - 8; // WAV em streaming
      dados = wav.subarray(p + 8, p + 8 + tam);
      break;
    }
    p += 8 + tam + (tam % 2);
  }
  if (!dados || bits !== 16 || !taxa) throw new Error('formato de WAV não suportado');

  const n = Math.floor(dados.length / 2 / canais);
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < canais; c++) s += dados.readInt16LE((i * canais + c) * 2);
    mono[i] = s / canais / 32768;
  }
  const total = Math.floor((n * TAXA) / taxa);
  // Um quadro a mais de silêncio no fim, para o atraso do codificador não cortar a última sílaba.
  const pcm = new Int16Array(Math.ceil((total + AMOSTRAS_QUADRO) / AMOSTRAS_QUADRO) * AMOSTRAS_QUADRO);
  for (let i = 0; i < total; i++) {
    const x = (i * taxa) / TAXA, a = Math.floor(x), f = x - a;
    const v = (mono[a] || 0) * (1 - f) + (mono[a + 1] || 0) * f;
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  }

  const enc = new OpusScript(TAXA, 1, OpusScript.Application.VOIP);
  try {
    const head = Buffer.alloc(19);
    head.write('OpusHead', 0);
    head[8] = 1; // versão
    head[9] = 1; // mono
    head.writeUInt16LE(312, 10); // pre-skip (em 48 kHz)
    head.writeUInt32LE(TAXA, 12);
    const vendor = 'AtendeIA';
    const tags = Buffer.alloc(8 + 4 + vendor.length + 4);
    tags.write('OpusTags', 0);
    tags.writeUInt32LE(vendor.length, 8);
    tags.write(vendor, 12);

    const ogg = new PaginasOgg();
    ogg.pagina([head], 0, 2);
    ogg.pagina([tags], 0, 0);
    const quadros = pcm.length / AMOSTRAS_QUADRO;
    let lote = [], granulo = 0;
    for (let q = 0; q < quadros; q++) {
      const bloco = Buffer.from(pcm.buffer, q * AMOSTRAS_QUADRO * 2, AMOSTRAS_QUADRO * 2);
      lote.push(Buffer.from(enc.encode(bloco, AMOSTRAS_QUADRO)));
      granulo += 960; // a posição no Ogg/Opus é sempre contada em 48 kHz
      const ultimo = q === quadros - 1;
      if (lote.length === 50 || ultimo) {
        // Na última página, a posição marca onde a fala termina (pre-skip + amostras reais).
        ogg.pagina(lote, ultimo ? 312 + total * (48000 / TAXA) : granulo, ultimo ? 4 : 0);
        lote = [];
      }
    }
    return { ogg: ogg.buffer(), segundos: Math.max(1, Math.round(total / TAXA)) };
  } finally {
    enc.delete();
  }
}

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    t[i] = r >>> 0;
  }
  return t;
})();

class PaginasOgg {
  constructor() {
    this.partes = [];
    this.seq = 0;
    this.serial = (Math.random() * 0xffffffff) >>> 0;
  }
  pagina(pacotes, granulo, tipo) {
    const segs = [];
    for (const pk of pacotes) {
      let t = pk.length;
      while (t >= 255) { segs.push(255); t -= 255; }
      segs.push(t);
    }
    const h = Buffer.alloc(27 + segs.length);
    h.write('OggS', 0);
    h[5] = tipo;
    h.writeBigInt64LE(BigInt(granulo), 6);
    h.writeUInt32LE(this.serial, 14);
    h.writeUInt32LE(this.seq++, 18);
    h[26] = segs.length;
    segs.forEach((v, i) => (h[27 + i] = v));
    const pg = Buffer.concat([h, ...pacotes]);
    let c = 0;
    for (const x of pg) c = ((c << 8) ^ TABELA_CRC[((c >>> 24) ^ x) & 255]) >>> 0;
    pg.writeUInt32LE(c, 22);
    this.partes.push(pg);
  }
  buffer() {
    return Buffer.concat(this.partes);
  }
}
