// Integração com o Zoom PDV (somente leitura).
// O PDV roda no mesmo computador; pelo endereço local ele libera a leitura sem chave.
// Nada aqui grava no PDV.

const PDV_URL = (process.env.PDV_URL || '').replace(/\/$/, '');
const MAX_PRODUTOS = 400;
// PDV_USAR_EXEMPLOS=1: a assistente também vende os produtos marcados como exemplo no PDV.
const USAR_EXEMPLOS = process.env.PDV_USAR_EXEMPLOS === '1';
const produtoAVenda = (p) => p.ativo !== false && (USAR_EXEMPLOS || !p.exemplo) && p.categoria !== 'Peças';

let cache = { rev: null, state: null, lidoEm: 0 };
let ultimoErro = '';

export const pdvLigado = () => !!PDV_URL;

async function pegar(caminho) {
  const r = await fetch(PDV_URL + caminho, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`PDV respondeu ${r.status}`);
  return r.json();
}

// Busca o estado do PDV, baixando tudo de novo só quando algo mudou lá (rev diferente).
async function estado() {
  if (!PDV_URL) return null;
  try {
    const { rev } = await pegar('/api/rev');
    if (rev !== cache.rev || !cache.state) {
      const dados = await pegar('/api/estado');
      cache = { rev: dados.rev, state: dados.state, lidoEm: Date.now() };
    }
    ultimoErro = '';
  } catch (e) {
    ultimoErro = e.name === 'TimeoutError' || e.cause?.code === 'ECONNREFUSED' ? 'PDV fechado ou não encontrado' : e.message;
  }
  return cache.state; // se o PDV caiu, usa a última leitura
}

// ---------- Formatação ----------

const brl = (centavos) => ((centavos || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('pt-BR') : '');
const soma = (lista, f) => (lista || []).reduce((t, x) => t + (f(x) || 0), 0);
const totalOS = (o) => Math.max(0, soma(o.servicos, (s) => s.valor) + soma(o.pecas, (p) => (p.valor || 0) * (p.qtd || 1)) - (o.desconto || 0));

// Chave para comparar telefones: DDD + últimos 8 dígitos (o WhatsApp às vezes tira o 9 da frente).
export function chaveTelefone(t) {
  let d = String(t || '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

const OS_ATIVA = (o) => o.status !== 'Entregue' && o.status !== 'Cancelada';
const TRINTA_DIAS = 30 * 24 * 60 * 60 * 1000;

// ---------- Contexto para a IA ----------

/**
 * Monta o texto com os dados do PDV para a IA.
 * `telefone` é o número do WhatsApp do cliente (só dígitos), usado para achar as OS dele.
 */
export async function contextoPdv(telefone) {
  const s = await estado();
  if (!s) return '';
  const partes = ['Dados do sistema da loja (Zoom PDV), atualizados automaticamente. Eles valem mais que a base de conhecimento quando houver diferença.'];

  const loja = s.config?.loja || {};
  const linhasLoja = [
    loja.nome && `Loja: ${loja.nome}`,
    loja.endereco && `Endereço: ${loja.endereco}${loja.cidade ? `, ${loja.cidade}` : ''}`,
    !loja.endereco && loja.cidade && `Cidade: ${loja.cidade}`,
    loja.telefone && `Telefone: ${loja.telefone}`,
    loja.instagram && `Instagram: ${loja.instagram}`,
    s.config?.garantiaVenda && `Garantia dos produtos vendidos: ${s.config.garantiaVenda} dias`,
    s.config?.garantiaOS && `Garantia dos consertos: ${s.config.garantiaOS} dias`,
  ].filter(Boolean);
  if (linhasLoja.length) partes.push(linhasLoja.join('\n'));

  // Produtos à venda: sem custo, sem quantidade exata e sem peças de conserto.
  const produtos = (s.produtos || [])
    .filter((p) => produtoAVenda(p) && p.preco > 0)
    .sort((a, b) => (b.estoque > 0) - (a.estoque > 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
  if (produtos.length) {
    const lista = produtos
      .slice(0, MAX_PRODUTOS)
      .map((p) => `- ${p.nome}${p.categoria ? ` (${p.categoria})` : ''} | ${brl(p.preco)} | ${p.estoque > 0 ? (p.estoque <= 2 ? 'últimas unidades' : 'disponível') : 'esgotado'}`);
    partes.push(
      `Produtos à venda (nome | preço | situação):\n${lista.join('\n')}` +
        (produtos.length > MAX_PRODUTOS ? `\n(lista resumida: a loja tem ${produtos.length} produtos)` : '') +
        '\nRegras dos produtos: informe preço e disponibilidade só com base nesta lista. Não diga a quantidade em estoque. ' +
        'Produto esgotado: diga que acabou e ofereça o mais parecido que estiver disponível. ' +
        'Produto que não está na lista: diga que não tem no momento e ofereça uma alternativa da lista, se houver. ' +
        'Nunca diga que vai confirmar preço ou estoque com a equipe: a lista é o estoque atual da loja. ' +
        'Preço de conserto: use a base de conhecimento; se não estiver lá, diga que o orçamento é grátis e convide para trazer o aparelho.'
    );
  }

  // Consertos do próprio cliente, achado pelo número do WhatsApp.
  const chave = chaveTelefone(telefone);
  const cliente = chave && (s.clientes || []).find((c) => !c.exemplo && chaveTelefone(c.telefone) === chave);
  if (!cliente) {
    partes.push(
      'Este número de WhatsApp não foi encontrado no cadastro de clientes. Se perguntar sobre um conserto, peça o número da OS e o nome, e transfira para a equipe. ' +
        'Nunca informe dados de ordens de serviço, compras ou cadastro de nenhuma pessoa.'
    );
  } else {
    const agora = Date.now();
    const ordens = (s.os || [])
      .filter((o) => o.clienteId === cliente.id && (OS_ATIVA(o) || agora - new Date(o.entregueEm || o.data).getTime() < TRINTA_DIAS))
      .sort((a, b) => (b.id || 0) - (a.id || 0))
      .slice(0, 5);
    const linhas = ordens.map((o) => {
      const ap = o.aparelho || {};
      const aparelho = [ap.marca, ap.modelo, ap.cor].filter(Boolean).join(' ') || ap.tipo || 'aparelho';
      const total = totalOS(o);
      return [
        `- OS nº ${o.num || o.id}: ${aparelho}`,
        o.defeito && `defeito informado: ${o.defeito}`,
        `situação: ${o.status}`,
        o.previsao && OS_ATIVA(o) && `previsão de entrega: ${dataBR(o.previsao)}`,
        total ? `valor: ${brl(total)}` : 'valor: a definir após análise',
        o.status === 'Entregue' && o.entregueEm && `entregue em ${dataBR(o.entregueEm)}`,
      ]
        .filter(Boolean)
        .join(' | ');
    });
    partes.push(
      `Este cliente está cadastrado na loja como "${cliente.nome}" (identificado pelo número do WhatsApp).\n` +
        (linhas.length ? `Ordens de serviço dele:\n${linhas.join('\n')}` : 'Ele não tem ordens de serviço recentes.') +
        '\nRegras dos consertos: use estas informações quando ele perguntar do aparelho. Situação "Pronta": avise que pode buscar no horário da loja. ' +
        '"Aguardando aprovação": diga que o orçamento está pronto e transfira para a equipe combinar. Reclamação, atraso ou garantia: transfira. ' +
        'Nunca fale de ordens de serviço ou dados de outras pessoas.'
    );
  }

  return partes.join('\n\n');
}

// Resumo para mostrar no painel.
export async function statusPdv() {
  if (!PDV_URL) return { ligado: false };
  const s = await estado();
  return {
    ligado: true,
    conectado: !!s && !ultimoErro,
    erro: ultimoErro || null,
    endereco: PDV_URL,
    produtos: s ? (s.produtos || []).filter(produtoAVenda).length : 0,
    consertos: s ? (s.os || []).filter(OS_ATIVA).length : 0,
    lidoEm: cache.lidoEm ? new Date(cache.lidoEm).toISOString() : null,
  };
}

export const _teste = { chaveTelefone, totalOS };
