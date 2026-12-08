const realFetch = globalThis.fetch;
const cobrancas = new Map();
globalThis.fetch = async (url, opcoes) => {
  if (!String(url).startsWith('https://api.mercadopago.com/v1/payments')) return realFetch(url, opcoes);
  if (opcoes.headers.Authorization !== 'Bearer teste-mercado-pago') throw new Error('Credencial fictícia ausente');
  if (opcoes.method === 'POST') {
    const corpo = JSON.parse(opcoes.body);
    if (opcoes.headers['X-Idempotency-Key'] !== corpo.external_reference) return new Response('', { status: 400 });
    const id = String(100000 + cobrancas.size);
    const inicial = { id, external_reference: corpo.external_reference, payment_method_id: 'pix', currency_id: 'BRL',
      transaction_amount: corpo.transaction_amount, status: 'pending',
      point_of_interaction: { transaction_data: { qr_code: 'pix-exemplo-integracao' } } };
    cobrancas.set(id, inicial);
    return Response.json(inicial);
  }
  const id = String(url).split('/').at(-1);
  const inicial = cobrancas.get(id);
  return inicial ? Response.json({ ...inicial, status: 'approved' }) : new Response('', { status: 404 });
};
