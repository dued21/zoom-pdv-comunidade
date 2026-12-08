const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: aguardar } = require('node:timers/promises');
const { test } = require('node:test');

test('banco novo, SQLite e visor com acesso separado', { timeout: 20000 }, async () => {
    const dados = await fs.mkdtemp(path.join(os.tmpdir(), 'zoom-pdv-teste-'));
    const porta = 57377;
    const raiz = 'http://127.0.0.1:' + porta;
    const filho = spawn(process.execPath, ['zoom-pdv/server.js'], {
        env: { ...process.env, ZOOM_DADOS: dados, ZOOM_PORTA: String(porta), ZOOM_MICRO_LAN: '0', ZOOM_WHATSAPP_IA: '0' },
        stdio: 'ignore',
    });
    const saiu = once(filho, 'exit');
    async function consulta(rota, opcoes) {
        return fetch(raiz + rota, { ...opcoes, signal: AbortSignal.timeout(2500) });
    }
    try {
        let ping;
        for (let n = 0; n < 60 && !ping; n++) {
            assert.equal(filho.exitCode, null, 'O servidor de teste parou.');
            try {
                const r = await consulta('/api/ping');
                if (r.ok) ping = await r.json();
            } catch {}
            if (!ping) await aguardar(75);
        }
        assert.equal(ping?.app, 'zoom-pdv');
        assert.equal(ping.temDados, false);
        assert.equal((await consulta('/api/estado', { headers: { 'x-forwarded-for': '192.0.2.5' } })).status, 403);
        assert.equal((await consulta('/api/microscopio/ao-vivo', { method: 'POST', headers: { 'x-zoom': '1' } })).status, 409);
        const resposta = await consulta('/api/estado', {
            method: 'PUT', headers: { 'x-zoom': '1', 'content-type': 'application/json' },
            body: JSON.stringify({ baseRev: 0, state: { produtos: [], clientes: [], vendas: [] } }),
        });
        assert.equal(resposta.status, 200);
        const estado = await (await consulta('/api/estado')).json();
        assert.equal(estado.rev, 1);
        assert.deepEqual(estado.state.produtos, []);
        assert.equal((await consulta('/microscopio/ao-vivo')).status, 200);
    } finally {
        if (filho.exitCode === null && !filho.signalCode) filho.kill();
        await saiu;
        await fs.rm(dados, { recursive: true, force: true });
    }
});
