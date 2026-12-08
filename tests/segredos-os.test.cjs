const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { publicEncrypt, createPublicKey, constants } = require('node:crypto');
const { criar } = require('../zoom-pdv/segredos-os');

test('protege senha de OS com RSA, elimina os campos públicos e expira a credencial', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'zoom-segredo-'));
  try {
    const arquivo = path.join(pasta, 'local.pem');
    const cofre = criar(arquivo);
    const original = { tipo: 'padrao', pontos: [1, 2, 3, 6, 9] };
    const chave = createPublicKey({ key: cofre.chavePublica(), format: 'jwk' });
    const envelope = publicEncrypt({ key: chave, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(JSON.stringify(original))).toString('base64');
    const estado = { os: [{ id: 1, status: 'Aberta', aparelho: { senhaEnvelope: envelope } }] };
    cofre.proteger(estado, null, { papel: 'vendedor' });
    const aparelho = estado.os[0].aparelho;
    assert.deepEqual(Object.keys(aparelho), ['senhaPrivada']);
    assert.equal(aparelho.senhaPrivada.envelope, envelope);
    assert.deepEqual(cofre.estadoPublico(estado).os[0].aparelho, { senhaGuardada: true });
    assert.deepEqual(criar(arquivo).acesso(estado.os[0]), original);
    assert.throws(() => cofre.proteger({ os: [{ id: 2, aparelho: { senhaEnvelope: envelope } }] }, estado,
      { papel: 'estoque' }), /perfil/);
    const expira = aparelho.senhaPrivada.expira;
    assert.equal(cofre.precisaLimpar(estado, expira), true);
    const copia = structuredClone(estado);
    cofre.proteger(copia, estado, null, expira);
    assert.deepEqual(copia.os[0].aparelho, {});
    const entregue = structuredClone(estado);
    entregue.os[0].status = 'Entregue';
    assert.equal(cofre.acesso(entregue.os[0]), null);
    cofre.proteger(entregue, estado);
    assert.deepEqual(entregue.os[0].aparelho, {});
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
