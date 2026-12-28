'use strict';
// Produz uma cópia para uma versão anterior. Nunca abre a origem para escrita.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const { descer } = require('../zoom-pdv/peliculas-db');

function reverter(origem, destino) {
  if (!origem || !destino || fs.existsSync(destino))
    throw Error('Informe o banco de origem e um arquivo de destino novo.');
  const fonte = new DatabaseSync(origem, { readOnly: true });
  try {
    fonte.prepare('SELECT chave FROM meta LIMIT 1').get();
    fonte.prepare('VACUUM INTO ?').run(destino);
  } finally {
    fonte.close();
  }
  const copia = new DatabaseSync(destino);
  try {
    copia.exec('BEGIN IMMEDIATE');
    copia.exec(descer);
    copia.exec("DELETE FROM valores WHERE chave='pelHash'");
    const chaves = copia.prepare("SELECT valor FROM meta WHERE chave='chaves'").get();
    if (chaves) {
      copia.prepare("UPDATE meta SET valor=? WHERE chave='chaves'")
        .run(JSON.stringify(JSON.parse(chaves.valor).filter(k => k !== 'pelHash')));
    }
    if (copia.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw Error('Falha de integridade. Descarte a cópia.');
    copia.exec('COMMIT');
  } finally {
    copia.close();
  }
}
if (require.main === module) {
  reverter(process.argv[2], process.argv[3]);
  console.log('Cópia verificada. Origem preservada.');
}
module.exports = reverter;
