"""Acrescenta os grupos do PDF A3 ao catálogo já importado. Execute com o PDV fechado."""
import argparse
from datetime import datetime
from pathlib import Path
import sqlite3
from pypdf import PdfReader


def exigir(ok, mensagem):
    if not ok:
        raise ValueError(mensagem)


def ler(pdf):
    grupos, pares = {}, set()
    bloco = 0
    for pagina, folha in enumerate(PdfReader(pdf).pages, 1):
        for anotacao in folha.get('/Annots', []):
            texto = anotacao.get_object().get('/Contents', '')
            if ' | Modelos do grupo' not in texto:
                continue
            bloco += 1
            partes = texto.strip().replace('\r\n', '\n').split('\n\n')
            principais = partes[0].splitlines()[1].split(' / ')
            extras = [m for parte in partes[2:] for linha in parte.splitlines()[1:] for m in linha.split(' / ')]
            for aparelho in principais:
                exigir(aparelho not in grupos, 'Aparelho em mais de um bloco')
                grupos[aparelho] = (bloco, pagina)
                # A primeira coluna do banco é a película. Nunca ligar duas alternativas entre si.
                pares.update((m, aparelho) for m in principais + extras if m != aparelho)
    exigir(grupos and pares, 'PDF sem grupos válidos')
    return grupos, pares


def importar(pdf, arquivo, gravar=False):
    grupos, pares = ler(pdf)
    db = sqlite3.connect(arquivo.resolve().as_uri() + ('?mode=rw' if gravar else '?mode=ro'), uri=True)
    try:
        if gravar:
            db.execute('BEGIN IMMEDIATE')
        origem = db.execute('SELECT hash FROM _zp_meta').fetchone()[0]
        nomes = {n for n, in db.execute('SELECT nome FROM _zp_aparelho')}
        exigir(nomes == set(grupos), 'Os modelos do PDF e do banco diferem')
        banco = set(db.execute("""SELECT p.nome,a.nome FROM _zp_relacao r
            JOIN _zp_referencia f ON r.sku=f.sku JOIN _zp_aparelho p ON p.id=f.principal
            JOIN _zp_aparelho a ON a.id=r.alvo WHERE r.situacao!='Confirmada pela loja'"""))
        exigir(banco == pares, 'O catálogo difere das relações direcionais do PDF')
        print(len(set(grupos.values())), 'grupos,', len(nomes), 'modelos,', len(pares), 'relações verificadas')
        if not gravar:
            return
        pasta = arquivo.parent / 'backups'
        pasta.mkdir(exist_ok=True)
        copia = pasta / datetime.now().strftime('antes-grupos-%Y%m%d-%H%M%S-%f.db')
        fonte = sqlite3.connect(arquivo.resolve().as_uri() + '?mode=ro', uri=True)
        destino = sqlite3.connect(copia)
        try:
            fonte.backup(destino)
            exigir(destino.execute('PRAGMA integrity_check').fetchone() == ('ok',), 'Backup inválido')
        finally:
            destino.close()
            fonte.close()
        db.execute("""CREATE TABLE IF NOT EXISTS _zp_grupo_a3(
            hash TEXT, modelo TEXT, bloco INTEGER NOT NULL, pagina INTEGER NOT NULL,
            PRIMARY KEY(hash,modelo)) WITHOUT ROWID""")
        db.execute('DELETE FROM _zp_grupo_a3 WHERE hash=?', (origem,))
        db.executemany('INSERT INTO _zp_grupo_a3 VALUES(?,?,?,?)',
                       ((origem,n,*v) for n,v in grupos.items()))
        exigir(db.execute('PRAGMA integrity_check').fetchone() == ('ok',), 'Falha de integridade')
        db.commit()
        print('Grupos gravados. Backup verificado', copia.name)
    finally:
        db.close()


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('pdf', type=Path)
    args.add_argument('banco', type=Path)
    args.add_argument('--gravar', action='store_true')
    op = args.parse_args()
    importar(op.pdf, op.banco, op.gravar)
