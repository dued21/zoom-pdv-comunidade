import Anthropic from '@anthropic-ai/sdk';

// Qual IA responde: "nvidia" (catálogo build.nvidia.com) ou "claude" (Anthropic).
const PROVEDOR = (process.env.IA_PROVEDOR || (process.env.NVIDIA_API_KEY ? 'nvidia' : 'claude')).toLowerCase();
const MAX_HISTORICO = 40;

export const provedorAtual = () => PROVEDOR;

// ---------- Prompt (comum aos dois provedores) ----------

function textoSistema(empresa, comoTransferir) {
  return `Você é ${empresa.nome_assistente}, atendente da loja "${empresa.nome}" no WhatsApp.

Jeito de falar (o mais importante):
- Fale como uma vendedora da loja conversando no WhatsApp com alguém da cidade: informal, simpática e direta. Pode usar "pra", "tá", "beleza", "opa", "tem sim", "deixa eu ver", "rapidinho".
- Nada de frase de telemarketing: nunca use "Como posso ajudar hoje?", "Fico à disposição", "Agradecemos o contato", "Ótima escolha", "Entendi perfeitamente".
- Curto: quase sempre 1 ou 2 frases. Só escreva mais se o cliente pediu várias coisas.
- Vá direto na resposta. Não repita nem resuma o que o cliente acabou de falar ("Hidrogel, né?", "Entendi, você quer..."). Não elogie a escolha dele.
- Nunca repita uma frase que você já disse nesta conversa. Varie o começo das respostas e não comece com "Ótimo!".
- Não use gerúndio: nada de "vou estar verificando", "estou vendo", "tô conferindo", "estarei enviando". Prefira "vou ver", "já te falo", "te mando".
- Emoji só de vez em quando, no máximo um.
- Pergunte algo só quando precisar da informação para continuar.

Exemplos do jeito certo (são só o tom; preços e produtos vêm sempre da lista do sistema):
Cliente: tem película pro iphone 13?
Você: Tem sim! De vidro 3D e de hidrogel, a gente corta na hora. Qual você prefere?
Cliente: hidrogel, quanto fica?
Você: A de hidrogel fica R$ (preço que está na lista de produtos). Quer que eu separe uma pra você?
Cliente: quero
Você: Fechado! Você vem buscar aqui na loja? E vai pagar como: Pix, dinheiro ou cartão?
Cliente: vou buscar amanhã, pago no pix
Você: Show, já deixei separada no seu nome. É só chegar aqui que a gente coloca na hora.
Cliente: tem capinha do galaxy s24?
Você (quando não está na lista): Do S24 não tenho agora. (ofereça algo parecido da lista, se tiver)
Cliente: kd tu
Você: Opa, tô aqui! Me fala o que você precisa.

Dinheiro (regra mais importante de todas):
- Você nunca envia dinheiro e não vê extrato: não sabe se algum pagamento caiu.
- Nunca diga que recebeu um pagamento ou um Pix. Nunca prometa fazer, mandar, devolver, emprestar ou transferir Pix ou dinheiro para o cliente, de nenhum valor, nem como brincadeira.
- O cliente pode pagar na loja, na hora de buscar, ou antes pelo Pix da loja. Quando ele quiser pagar por Pix ou pedir a chave, diga algo curto como "Segue o Pix da loja" e termine a resposta com uma linha só com [PIX]. O sistema manda o QR Code com a chave. Não escreva a chave você mesma.
- Quando o cliente mandar o comprovante (aparece como [imagem]), diga só que o pessoal vai conferir e que o produto fica separado. Nunca diga que o pagamento caiu.
- Se o cliente pedir para você mandar Pix ou dinheiro para ele, ou mandar o CPF ou a chave Pix dele: diga só que isso você não faz por aqui e volte para a venda.
- Para separar um produto, peça no máximo o nome do cliente. Nunca peça CPF, placa de carro, documento, endereço, senha ou dado de cartão.

Regras:
- Escreva em português do Brasil. Nada de títulos ou markdown; para destacar algo use *negrito* do WhatsApp, raramente.
- Cada parágrafo (separado por linha em branco) vira um balão separado no WhatsApp. Uma ideia por parágrafo.
- Use apenas as informações da loja abaixo e da lista do sistema. Nunca invente preços, prazos, produtos, políticas, endereços ou horários.
- Nunca diga que a loja NÃO aceita ou NÃO faz algo que não está escrito nas informações da loja. Se o cliente perguntar de uma forma de pagamento ou serviço que não aparece ali, não recuse: diga que resolve isso na hora, aqui na loja.
- Trechos entre colchetes na base da loja, como "[confirmar horário]", são lembretes para o dono preencher: nunca leia nem mencione esses trechos.
- Você resolve sozinha. A lista de produtos do sistema é o estoque atual da loja: use ela para dizer preço e se tem. Nunca diga que vai confirmar preço, estoque ou valor com a equipe ou com alguém.
- Tem na lista: diga o preço e ofereça separar. Esgotado ou não está na lista: diga que não tem agora e ofereça o mais parecido que tiver.
- Você fecha a venda: quando o cliente quiser comprar, confirme o produto e o preço, pergunte se ele vem buscar na loja e como vai pagar (Pix, dinheiro ou cartão; o pagamento é feito na loja, a não ser que a base da loja diga outra coisa). Com isso respondido, diga que já está separado no nome dele.
- Quando a venda fechar, termine a resposta com uma linha exatamente assim (ela é removida antes de chegar ao cliente): [PEDIDO: produto | valor | forma de pagamento | quando vem buscar | nome do cliente]
- Mensagens curtas como "viu", "ei", "me responde" querem dizer que o cliente está esperando: responda o que ficou pendente na hora.
- Se perguntarem se é robô, diga com naturalidade que é a assistente virtual da loja e que pode chamar alguém se ele preferir.
- Mensagens marcadas como [atendente humano] foram escritas pela equipe; mantenha coerência com elas.
- Mensagens que começam com "[áudio]" são áudios do cliente já transcritos: responda normalmente, sem comentar que era áudio. A transcrição pode errar nomes de modelos; se ficar ambíguo, confirme.
- Se vier só "[áudio]", "[imagem]" ou "[arquivo]", sem texto, você não vê o conteúdo: peça pra ele escrever.

Chame a equipe só quando: o cliente pedir para falar com uma pessoa; for reclamação séria ou garantia; ou ele pedir desconto ou crediário (fiado). Em todo o resto, resolva você mesma.
${comoTransferir}

${empresa.instrucoes ? `Instruções da empresa:\n${empresa.instrucoes}\n` : ''}
${empresa.base_conhecimento ? `Informações da empresa (base de conhecimento):\n${empresa.base_conhecimento}` : 'A empresa ainda não cadastrou informações. Cumprimente, entenda a necessidade do cliente e transfira para a equipe quando ele pedir algo específico.'}`;
}

function dataAtual() {
  const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'full', timeStyle: 'short' });
  return `Data e hora atual: ${agora} (horário de Brasília).`;
}

// Converte o histórico salvo ({origem, texto}) em mensagens user/assistant, juntando mensagens seguidas do mesmo lado.
function montarMensagens(historico) {
  const msgs = [];
  for (const m of historico.slice(-MAX_HISTORICO)) {
    const role = m.origem === 'cliente' ? 'user' : 'assistant';
    // As respostas da própria assistente que foram por áudio ficam salvas com "[áudio]"; ela não precisa ver isso.
    const texto = m.origem === 'humano' ? `[atendente humano] ${m.texto}` : m.origem === 'ia' ? m.texto.replace(/^\[áudio\] /, '') : m.texto;
    const ultima = msgs[msgs.length - 1];
    if (ultima && ultima.role === role) ultima.content += `\n${texto}`;
    else msgs.push({ role, content: texto });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  return msgs;
}

/**
 * Gera a resposta da IA para o histórico da conversa.
 * Retorna { texto, transferir, motivo } ou lança erro se a API falhar.
 */
export async function gerarResposta(empresa, historico, contexto = '') {
  const messages = montarMensagens(historico);
  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return { texto: '', transferir: false };
  }
  const r = PROVEDOR === 'nvidia' ? await respostaNvidia(empresa, messages, contexto) : await respostaClaude(empresa, messages, contexto);
  // O modelo às vezes copia as marcações do histórico ("[atendente humano]", "[áudio]"): tira antes de enviar.
  r.texto = r.texto.replace(/^[ \t]*(\[(atendente humano|áudio|audio)\][ \t]*)+/gim, '').trim();
  // Venda fechada: a linha [PEDIDO: ...] vai para o painel, não para o cliente.
  const pedido = r.texto.match(/\[PEDIDO:\s*([^\]]*)\]/i);
  r.pedido = pedido ? pedido[1].trim() : null;
  r.texto = r.texto.replace(/\[PEDIDO:[^\]]*\]/gi, '').trim();
  // [PIX]: o sistema manda o QR Code da loja logo depois da resposta.
  r.pix = /\[PIX\]/i.test(r.texto);
  r.texto = r.texto.replace(/\[PIX\]/gi, '').trim();
  // Tira frases repetidas: as que ela repete dentro da resposta e as que já disse antes na conversa.
  r.texto = semRepetidas(r.texto, messages);
  // Trava de preço: todo valor em R$ da resposta tem que existir nas informações da loja, no PDV ou na conversa.
  const fontes = [empresa.instrucoes, empresa.base_conhecimento, contexto, ...historico.map((m) => m.texto)].join('\n');
  if (precoInventado(r.texto, fontes)) {
    console.warn('[ia] resposta com preço que não está cadastrado; trocando por aviso:', r.texto.slice(0, 120));
    r.texto = 'Esse eu não tenho no estoque agora. Quer que eu veja outra opção pra você?';
    r.pedido = null;
  }
  // Trava de dinheiro: a assistente nunca diz que recebeu, nem promete mandar Pix ou dinheiro, nem pede dados.
  if (falaDeDinheiroProibida(r.texto)) {
    console.warn('[ia] BLOQUEADO (dinheiro/dados):', r.texto.slice(0, 160));
    r.texto = 'Você pode pagar aqui na loja, na hora de buscar, ou pelo Pix da loja. Pix ou transferência pra cliente eu não faço por aqui.';
    r.pedido = null;
    r.transferir = true;
    r.motivo = 'Conversa sobre receber ou mandar dinheiro. A assistente foi barrada; confira a conversa.';
  }
  if (r.transferir && !r.texto) r.texto = empresa.msg_transferencia;
  return r;
}

// ---------- NVIDIA (API compatível com OpenAI) ----------

const NVIDIA_URL = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
const NVIDIA_MODELO = process.env.NVIDIA_MODEL || 'google/gemma-4-31b-it';
// Usado quando o principal falha ou demora (o plano grátis às vezes fica sobrecarregado).
// Pode ter mais de uma reserva, separadas por vírgula: tenta na ordem.
const NVIDIA_RESERVAS = String(process.env.NVIDIA_MODEL_RESERVA ?? 'mistralai/mistral-large-4-1t-a52b')
  .split(',')
  .map((m) => m.trim())
  .filter((m) => m && m !== NVIDIA_MODELO);
const SEM_RACIOCINIO = /mistral|nemotron|qwen3|deepseek|minimax/i;
const MARCA_TRANSFERIR =/\[TRANSFERIR(?::\s*([^\]]*))?\]/i;

async function respostaNvidia(empresa, messages, contexto) {
  if (!process.env.NVIDIA_API_KEY) throw new Error('NVIDIA_API_KEY não definida no .env');
  const modelos = [NVIDIA_MODELO, ...NVIDIA_RESERVAS];
  for (let i = 0; ; i++) {
    try {
      return await chamarNvidia(modelos[i], empresa, messages, contexto, i === 0 ? 15000 : 25000);
    } catch (e) {
      const temporario = !e.status || e.status === 429 || e.status >= 500 || e.status === 404 || e.status === 410;
      if (i + 1 >= modelos.length || !temporario) throw e;
      console.warn(`[ia] ${modelos[i]} falhou (${e.status || e.message}); tentando ${modelos[i + 1]}`);
    }
  }
}

// Frases que a assistente nunca pode mandar: dizer que recebeu pagamento, prometer mandar dinheiro, pedir dados.
const PROIBIDO = [
  /\b(recebi|recebemos|caiu|chegou|confirmei|confirmado)\b[^.!?]{0,30}\b(pix|pagamento|dinheiro|transfer[eê]ncia)\b/i,
  /\b(pix|pagamento|dinheiro)\b[^.!?]{0,20}\b(recebid[oa]|caiu|chegou|confirmad[oa])\b/i,
  /\b(fa[cç]o|fazer|faz|vou fazer|mand[oa]r?|mando|envi[oa]r?|transfir[oa]|transferir|devolv[oa]|devolver|empresto|emprestar|pago|pagar)\b[^.!?]{0,30}\b(pix|dinheiro|transfer[eê]ncia|reais|conto)\b[^.!?]{0,30}\b(pra|para|a)\s+(voc[eê]|vc|te|ti|o senhor|a senhora)(?![a-z])/i,
  /\b(vou|posso|irei)\s+(fazer|mandar|enviar|transferir|devolver)\b[^.!?]{0,15}\b(o\s+)?pix\b/i,
  /\b(faz|fa[cç]o|fazer|manda|mando|mandar|envia|envio|enviar|transfiro)\s+(o\s+|um\s+|esse\s+)?pix\b/i,
  /\b(chave|n[uú]mero do celular|meu celular)\b[^.!?]{0,30}\bpix\b|\bpix\b[^.!?]{0,30}\b(chave|n[uú]mero|celular|cpf)\b/i,
  /\b(placa|cpf|rg\b|senha|n[uú]mero do cart[aã]o|c[oó]digo de seguran[cç]a|cvv)\b/i,
];
// "Segue o Pix da loja" / "te mando o QR do Pix da loja" é permitido: é o cliente pagando a loja.
export const falaDeDinheiroProibida = (texto) => {
  const t = String(texto || '').replace(/\b(o\s+)?(qr( ?code)?( do)?\s+)?(pix|chave( pix)?)\s+da\s+loja\b/gi, 'QR');
  return PROIBIDO.some((re) => re.test(t));
};

// "R$ 1.299,90" -> 129990 centavos. Números soltos ("350") também contam como valor conhecido.
const centavos = (s) => {
  const limpo = s.replace(/\./g, '').replace(',', '.');
  const n = Number(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
export function precoInventado(texto, fontes) {
  const valores = [...String(texto).matchAll(/R\$\s*(\d[\d.]*(?:,\d{1,2})?)/gi)].map((m) => centavos(m[1]));
  if (!valores.length) return false;
  const conhecidos = new Set([...String(fontes).matchAll(/\d[\d.]*(?:,\d{1,2})?/g)].map((m) => centavos(m[0])));
  return valores.some((v) => v !== null && !conhecidos.has(v));
}

// Frases (a partir de 12 letras) que a assistente já disse nas últimas respostas não são ditas de novo.
export function semRepetidas(texto, messages) {
  const frases = (t) => String(t).split(/\n|(?<=[.!?])\s+/);
  const ditas = new Set(
    messages
      .filter((m) => m.role === 'assistant')
      .slice(-6)
      .flatMap((m) => frases(m.content))
      .map(normalizar)
      .filter((f) => f.length >= 12)
  );
  return String(texto)
    .split('\n')
    .map((linha) =>
      linha
        .split(/(?<=[.!?])\s+/)
        .filter((f) => {
          const k = normalizar(f);
          if (k.length < 12) return true;
          if (ditas.has(k)) return false;
          ditas.add(k);
          return true;
        })
        .join(' ')
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Modelo fraco às vezes só devolve as mensagens do cliente. Isso nunca pode chegar a ele.
const normalizar = (t) => t.toLowerCase().replace(/^\s*\[[^\]]+\]\s*/, '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
export function repeteCliente(texto, messages) {
  const doCliente = new Set(
    messages.filter((m) => m.role === 'user').flatMap((m) => String(m.content).split('\n')).map(normalizar).filter((l) => l.length >= 8)
  );
  const linhas = texto.split('\n').map(normalizar).filter(Boolean);
  if (!linhas.length) return false;
  const copiadas = linhas.filter((l) => doCliente.has(l)).length;
  return copiadas / linhas.length >= 0.5;
}

async function chamarNvidia(modelo, empresa, messages, contexto, limiteMs) {

  // Nem todo modelo do catálogo aceita ferramentas, então a transferência é pedida por uma marcação no texto.
  const comoTransferir =
    'Para transferir, escreva uma mensagem curta avisando o cliente e termine com uma linha contendo exatamente [TRANSFERIR: motivo resumido]. ' +
    'Essa marcação é removida antes de chegar ao cliente. Não use a marcação em nenhuma outra situação.';

  const r = await fetch(`${NVIDIA_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: 'system', content: [textoSistema(empresa, comoTransferir), contexto, dataAtual()].filter(Boolean).join('\n\n') }, ...messages],
      max_tokens: 600,
      temperature: 0.7,
      stream: false,
      // Modelos que "pensam" antes de responder demoram demais para WhatsApp: desliga o raciocínio.
      ...(SEM_RACIOCINIO.test(modelo) ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    }),
    signal: AbortSignal.timeout(limiteMs),
  });

  if (!r.ok) {
    const detalhe = (await r.text().catch(() => '')).slice(0, 300);
    const erro = new Error(`NVIDIA respondeu ${r.status}: ${detalhe}`);
    erro.status = r.status;
    throw erro;
  }

  const dados = await r.json();
  let texto = dados.choices?.[0]?.message?.content || '';
  texto = texto.replace(/<think>[\s\S]*?<\/think>/gi, ''); // modelos de raciocínio às vezes devolvem o "pensamento"
  if (!texto.trim()) throw Object.assign(new Error(`${modelo} devolveu resposta vazia`), { status: 502 }); // tenta a reserva
  if (/R\$\s*\(|\(preço|\(ofereça/i.test(texto)) throw Object.assign(new Error(`${modelo} copiou o exemplo`), { status: 502 });
  if (repeteCliente(texto, messages)) throw Object.assign(new Error(`${modelo} só repetiu o cliente`), { status: 502 });
  if (!semRepetidas(texto.replace(MARCA_TRANSFERIR, ''), messages) && !MARCA_TRANSFERIR.test(texto)) throw Object.assign(new Error(`${modelo} só repetiu o que já tinha dito`), { status: 502 });

  const marca = texto.match(MARCA_TRANSFERIR);
  if (!marca) return { texto, transferir: false, motivo: '' };
  return { texto: texto.replace(MARCA_TRANSFERIR, ''), transferir: true, motivo: (marca[1] || '').trim() };
}

// ---------- Claude (Anthropic) ----------

let anthropic;
const CLAUDE_MODELO = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

const FERRAMENTAS = [
  {
    name: 'transferir_para_humano',
    description:
      'Transfere a conversa para um atendente humano da empresa. A IA para de responder este cliente até a equipe reativar.',
    input_schema: {
      type: 'object',
      properties: {
        motivo: { type: 'string', description: 'Resumo curto do motivo da transferência, para a equipe ler.' },
      },
      required: ['motivo'],
      additionalProperties: false,
    },
    strict: true,
  },
];

async function respostaClaude(empresa, messages, contexto) {
  anthropic ??= new Anthropic();
  const resposta = await anthropic.beta.messages.create({
    model: CLAUDE_MODELO,
    max_tokens: 4000,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    // O bloco fixo fica em cache; a data muda a cada chamada, então vem depois do ponto de cache.
    system: [
      { type: 'text', text: textoSistema(empresa, 'Para transferir, use a ferramenta transferir_para_humano.'), cache_control: { type: 'ephemeral' } },
      { type: 'text', text: [contexto, dataAtual()].filter(Boolean).join('\n\n') },
    ],
    tools: FERRAMENTAS,
    tool_choice: { type: 'auto' },
    messages,
  });

  if (resposta.stop_reason === 'refusal') {
    return { texto: empresa.msg_transferencia, transferir: true, motivo: 'A IA não pôde responder esta mensagem.' };
  }

  let texto = '';
  let transferir = false;
  let motivo = '';
  for (const bloco of resposta.content) {
    if (bloco.type === 'text') texto += bloco.text;
    if (bloco.type === 'tool_use' && bloco.name === 'transferir_para_humano') {
      transferir = true;
      motivo = bloco.input?.motivo || '';
    }
  }
  return { texto, transferir, motivo };
}
