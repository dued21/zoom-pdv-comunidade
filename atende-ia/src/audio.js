import { OggOpusDecoder } from 'ogg-opus-decoder';

// Transcreve áudio do WhatsApp (OGG/Opus).
// 1º ElevenLabs Scribe (mais preciso em português, aceita OGG direto).
// Reserva: modelo da NVIDIA que entende áudio (não aceita OGG, então vira WAV 16 kHz mono).

const MODELO = process.env.NVIDIA_MODEL_AUDIO || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
const MAX_SEGUNDOS = 120;
const TAXA = 16000;

const MODELO_SCRIBE = process.env.ELEVENLABS_STT_MODEL || 'scribe_v2';

export const transcricaoDisponivel = () => !!(process.env.ELEVENLABS_API_KEY || process.env.NVIDIA_API_KEY);

// Devolve { texto, cortado } ou null se não conseguiu.
export async function transcreverAudio(ogg) {
  if (!transcricaoDisponivel()) return null;
  const { wav, segundos } = await oggParaWav(ogg);
  if (!segundos) return null;
  const cortado = segundos >= MAX_SEGUNDOS;

  if (process.env.ELEVENLABS_API_KEY) {
    try {
      // Áudio longo vai só nos 2 primeiros minutos (o WAV já vem cortado).
      const texto = await transcreverScribe(cortado ? wav : ogg, cortado ? 'audio/wav' : 'audio/ogg');
      return texto ? { texto, cortado } : null;
    } catch (e) {
      if (!process.env.NVIDIA_API_KEY) throw e;
      console.warn('[audio] ElevenLabs falhou, tentando NVIDIA:', e?.status || '', e?.message);
    }
  }
  if (!process.env.NVIDIA_API_KEY) return null;
  return transcreverNvidia(wav, cortado);
}

async function transcreverScribe(arquivo, tipo) {
  const form = new FormData();
  form.append('model_id', MODELO_SCRIBE);
  form.append('language_code', 'por');
  form.append('tag_audio_events', 'false');
  form.append('file', new Blob([arquivo], { type: tipo }), tipo === 'audio/wav' ? 'audio.wav' : 'audio.ogg');
  const resp = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY },
    body: form,
    signal: AbortSignal.timeout(60000),
  });
  if (!resp.ok) throw Object.assign(new Error(`ElevenLabs transcrição ${resp.status}`), { status: resp.status });
  const j = await resp.json();
  return String(j.text || '').trim();
}

async function transcreverNvidia(wav, cortado) {
  const resp = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 1024,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text:
                'Transcreva o áudio em português do Brasil, palavra por palavra. É um cliente falando com uma loja de celulares ' +
                '(podem aparecer modelos como Galaxy A16, iPhone 13, Redmi Note). Responda só com o texto falado, sem comentários. ' +
                'Se não houver fala, responda apenas: (sem fala)',
            },
            { type: 'input_audio', input_audio: { data: wav.toString('base64'), format: 'wav' } },
          ],
        },
      ],
    }),
  });
  if (!resp.ok) throw Object.assign(new Error(`transcrição falhou (${resp.status})`), { status: resp.status });
  const j = await resp.json();
  const texto = String(j.choices?.[0]?.message?.content || '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .trim();
  if (!texto || /^\(sem fala\)$/i.test(texto)) return null;
  return { texto, cortado };
}

async function oggParaWav(ogg) {
  const dec = new OggOpusDecoder();
  await dec.ready;
  let r;
  try {
    r = await dec.decodeFile(new Uint8Array(ogg));
  } finally {
    dec.free();
  }
  const { channelData, sampleRate } = r;
  if (!channelData?.length || !channelData[0].length) return { segundos: 0 };

  // Junta os canais em mono e reduz para 16 kHz (média de cada bloco).
  const passo = sampleRate / TAXA;
  const total = Math.min(Math.floor(channelData[0].length / passo), MAX_SEGUNDOS * TAXA);
  const pcm = Buffer.alloc(total * 2);
  for (let i = 0; i < total; i++) {
    const ini = Math.floor(i * passo), fim = Math.max(ini + 1, Math.floor((i + 1) * passo));
    let soma = 0, n = 0;
    for (const canal of channelData) for (let k = ini; k < fim && k < canal.length; k++) { soma += canal[k]; n++; }
    const v = Math.max(-1, Math.min(1, n ? soma / n : 0));
    pcm.writeInt16LE(Math.round(v * 32767), i * 2);
  }

  const cab = Buffer.alloc(44);
  cab.write('RIFF', 0);
  cab.writeUInt32LE(36 + pcm.length, 4);
  cab.write('WAVEfmt ', 8);
  cab.writeUInt32LE(16, 16);
  cab.writeUInt16LE(1, 20); // PCM
  cab.writeUInt16LE(1, 22); // mono
  cab.writeUInt32LE(TAXA, 24);
  cab.writeUInt32LE(TAXA * 2, 28);
  cab.writeUInt16LE(2, 32);
  cab.writeUInt16LE(16, 34);
  cab.write('data', 36);
  cab.writeUInt32LE(pcm.length, 40);
  return { wav: Buffer.concat([cab, pcm]), segundos: total / TAXA };
}
