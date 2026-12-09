'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { test } = require('node:test');
const { criar } = require('../zoom-pdv/drive-backup');

test('Drive autoriza com PKCE e confirma o pacote antes de marcar a cópia', async t => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'zoom-drive-'));
  t.after(() => fs.rmSync(dados, { recursive: true, force: true }));
  const db = { rev: 1, state: {} };
  let escolha, urlErrada = false, pacoteRecebido = 0;
  const restauro = { preparar(pasta) { fs.writeFileSync(path.join(pasta, 'manifesto.json'), '{"fixture":true}'); } };
  const json = data => Response.json(data);
  const drive = criar({ dados, porta: 48900, db, restauro, requisitar: async (url, op) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      if (op.body.get('grant_type') === 'refresh_token') {
        assert.equal(op.body.get('refresh_token'), 'refresh-ficticio');
        return json({ access_token: 'acesso-ficticio' });
      }
      assert.equal(createHash('sha256').update(op.body.get('code_verifier')).digest('base64url'), escolha.searchParams.get('code_challenge'));
      return json({ refresh_token: 'refresh-ficticio', scope: 'https://www.googleapis.com/auth/drive.file' });
    }
    assert.equal(op.headers.Authorization, 'Bearer acesso-ficticio');
    if (url.startsWith('https://www.googleapis.com/drive/v3/files?')) return json({ files: pacoteRecebido ? [{ id: 'backup-1' }] : [] });
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files') && op.method !== 'PUT') {
      assert.equal(op.method, pacoteRecebido ? 'PATCH' : 'POST');
      return new Response(null, { headers: { location: urlErrada ? 'https://example.invalid/upload/drive/v3/files' :
        'https://www.googleapis.com/upload/drive/v3/files?upload_id=ficticio' } });
    }
    assert.equal(new URL(url).origin, 'https://www.googleapis.com');
    assert.equal(op.method, 'PUT');
    const partes = [];
    for await (const parte of op.body) partes.push(parte);
    const pacote = Buffer.concat(partes);
    assert.equal(pacote.length, Number(op.headers['Content-Length']));
    assert.match(gunzipSync(pacote).toString(), /\{"fixture":true\}/);
    pacoteRecebido++;
    return json({ id: 'backup-1', size: String(pacote.length) });
  } });
  escolha = new URL(drive.conectar({ client_id: 'ficticio.apps.googleusercontent.com', client_secret: 'ficticio' }));
  assert.equal(escolha.origin, 'https://accounts.google.com');
  assert.equal(escolha.searchParams.get('redirect_uri'), 'http://127.0.0.1:48900/google-drive/retorno');
  assert.equal(await drive.retorno(new URLSearchParams({ state: 'errado', code: 'ficticio' })), false);
  const parametros = new URLSearchParams({ state: escolha.searchParams.get('state'), code: 'ficticio' });
  assert.equal(await drive.retorno(parametros), true);
  assert.equal(await drive.retorno(parametros), false);
  assert.equal(drive.info().conectado, true);
  assert.equal(JSON.stringify(drive.info()).includes('ficticio'), false);

  assert.deepEqual(await drive.copiar(), { ok: true });
  const ultima = drive.info().ultima;
  assert.ok(ultima);
  assert.deepEqual(await drive.copiar(), { ok: true });
  assert.equal(pacoteRecebido, 1);
  db.rev++;
  urlErrada = true;
  assert.equal((await drive.copiar()).ok, false);
  assert.equal(drive.info().ultima, ultima);
  urlErrada = false;
  assert.deepEqual(await drive.copiar(), { ok: true });
  assert.equal(pacoteRecebido, 2);
  assert.deepEqual(fs.readdirSync(dados), ['google-drive-privado.json']);
  assert.deepEqual(drive.desligar(), { ok: true });
  assert.deepEqual(fs.readdirSync(dados), []);
});
