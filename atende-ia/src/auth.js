import crypto from 'node:crypto';

const SEGREDO = process.env.SESSION_SECRET || 'troque-este-segredo-em-producao';
const VALIDADE_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

export function hashSenha(senha) {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(senha, sal, 64).toString('hex');
  return `${sal}:${hash}`;
}

export function conferirSenha(senha, armazenado) {
  const [sal, hash] = armazenado.split(':');
  const teste = crypto.scryptSync(senha, sal, 64);
  return crypto.timingSafeEqual(teste, Buffer.from(hash, 'hex'));
}

function assinar(texto) {
  return crypto.createHmac('sha256', SEGREDO).update(texto).digest('base64url');
}

export function criarToken(empresaId) {
  const corpo = Buffer.from(JSON.stringify({ id: empresaId, exp: Date.now() + VALIDADE_MS })).toString('base64url');
  return `${corpo}.${assinar(corpo)}`;
}

export function lerToken(token) {
  if (!token || !token.includes('.')) return null;
  const [corpo, assinatura] = token.split('.');
  const esperado = assinar(corpo);
  if (assinatura.length !== esperado.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(assinatura), Buffer.from(esperado))) return null;
  try {
    const dados = JSON.parse(Buffer.from(corpo, 'base64url').toString());
    return dados.exp > Date.now() ? dados.id : null;
  } catch {
    return null;
  }
}

function lerCookie(req, nome) {
  const cabecalho = req.headers.cookie || '';
  for (const parte of cabecalho.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function definirCookie(res, token) {
  const opcoes = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${VALIDADE_MS / 1000}`];
  if (process.env.NODE_ENV === 'production') opcoes.push('Secure');
  res.setHeader('Set-Cookie', `sessao=${token}; ${opcoes.join('; ')}`);
}

export function limparCookie(res) {
  res.setHeader('Set-Cookie', 'sessao=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

// Middleware: exige login e coloca req.empresaId
export function exigirLogin(req, res, next) {
  const id = lerToken(lerCookie(req, 'sessao'));
  if (!id) return res.status(401).json({ erro: 'Faça login para continuar.' });
  req.empresaId = id;
  next();
}
