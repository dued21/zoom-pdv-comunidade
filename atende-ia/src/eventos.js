import { EventEmitter } from 'node:events';

// Barramento de eventos em tempo real (um canal por empresa), usado pelo painel via SSE.
export const barramento = new EventEmitter();
barramento.setMaxListeners(0);

export function emitir(empresaId, tipo, dados) {
  barramento.emit(`empresa:${empresaId}`, { tipo, dados });
}
