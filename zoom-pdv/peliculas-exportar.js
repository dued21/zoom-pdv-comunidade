'use strict';
const PelExport = (() => {
  function tabela(cab, linhas) {
    return `<table class="t"><thead><tr>${cab.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((x) => `<td>${esc(String(x ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  // ZIP sem compressão para arquivos OOXML pequenos, sem depender de CDN.
  function zip(arquivos) {
    const bytes = [],
      indice = [],
      enc = new TextEncoder();
    const u16 = (n) => [n & 255, (n >>> 8) & 255],
      u32 = (n) => [...u16(n), ...u16(n >>> 16)];
    let pos = 0;
    for (const [nome, xml] of Object.entries(arquivos)) {
      const key = enc.encode(nome),
        data = enc.encode(xml);
      let crc = -1;
      for (const byte of data) {
        crc ^= byte;
        for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
      const meta = [
        20,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        33,
        0,
        ...u32(~crc),
        ...u32(data.length),
        ...u32(data.length),
        ...u16(key.length),
        0,
        0,
      ];
      const head = Uint8Array.from([80, 75, 3, 4, ...meta, ...key]);
      bytes.push(head, data);
      indice.push(80, 75, 1, 2, 20, 0, ...meta, ...Array(10).fill(0), ...u32(pos), ...key);
      pos += head.length + data.length;
    }
    const n = Object.keys(arquivos).length;
    return new Blob(
      [
        ...bytes,
        Uint8Array.from(indice),
        Uint8Array.from([
          80,
          75,
          5,
          6,
          0,
          0,
          0,
          0,
          ...u16(n),
          ...u16(n),
          ...u32(indice.length),
          ...u32(pos),
          0,
          0,
        ]),
      ],
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
    );
  }
  function excel(rows) {
    const ns = 'http://schemas.openxmlformats.org/',
      rel = ns + 'officeDocument/2006/relationships',
      sheet = ns + 'spreadsheetml/2006/main';
    const link = (tipo, dest) =>
      `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${tipo}" Target="${dest}"/></Relationships>`;
    const xml = rows
      .map(
        (r) =>
          '<row>' +
          r
            .map((x) =>
              typeof x === 'number'
                ? `<c><v>${x}</v></c>`
                : `<c t="inlineStr"><is><t>${esc(String(x ?? '').replace(/[\x00-\x1f]/g, ' '))}</t></is></c>`
            )
            .join('') +
          '</row>'
      )
      .join('');
    return zip({
      '[Content_Types].xml': `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
      '_rels/.rels': link('officeDocument', 'xl/workbook.xml'),
      'xl/workbook.xml': `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Películas" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': link('worksheet', 'worksheets/sheet1.xml'),
      'xl/worksheets/sheet1.xml': `<worksheet xmlns="${sheet}"><cols><col min="1" max="8" width="32" customWidth="1"/></cols><sheetData>${xml}</sheetData></worksheet>`,
    });
  }
  function pdf(titulo, cab, linhas) {
    const objs = [
      '',
      '<< /Type /Catalog /Pages 2 0 R >>',
      '',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ];
    const pages = [];
    const texto = (s, x, y, tam = 10) =>
      `BT /F1 ${tam} Tf ${x} ${y} Td (${String(s)
        .replace(/[^ -~À-ÿ]/g, ' ')
        .replace(/[()\\]/g, '\\$&')}) Tj ET\n`;
    const largura = 770 / cab.length,
      limite = Math.floor(largura / 8);
    let page = '',
      y;
    function iniciar() {
      page =
        '0.10 0.22 0.43 rg 0 512 842 83 re f 1 1 1 rg\n' +
        texto('ZOOM PDV   /   PELÍCULAS', 36, 563, 10) +
        texto(titulo, 36, 533, 19) +
        texto(new Date().toLocaleDateString('pt-BR') + '     /     ' + (pages.length + 1), 675, 544, 11) +
        '0.10 0.22 0.43 rg\n';
      cab.forEach((x, j) => (page += texto(x, 36 + j * largura, 485, 10)));
      y = 460;
    }
    function fechar() {
      const id = objs.length;
      pages.push(id + ' 0 R');
      objs.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`,
        `<< /Length ${page.length} >>\nstream\n${page}endstream`
      );
    }
    iniciar();
    for (const linha of linhas) {
      const cols = linha.map(
        (x) =>
          String(x ?? '')
            .replace(/\s+/g, ' ')
            .match(new RegExp('.{1,' + limite + '}', 'g')) || ['']
      );
      for (let i = 0; i < Math.max(...cols.map((c) => c.length)); i++) {
        if (y < 34) {
          fechar();
          iniciar();
        }
        cols.forEach((c, j) => (page += texto(c[i] || '', 36 + j * largura, y, 9)));
        y -= 13;
      }
      y -= 6;
    }
    fechar();
    objs[2] = `<< /Type /Pages /Kids [${pages.join(' ')}] /Count ${pages.length} >>`;
    let file = '%PDF-1.4\n',
      xref = '0000000000 65535 f \n';
    for (let i = 1; i < objs.length; i++) {
      xref += String(file.length).padStart(10, '0') + ' 00000 n \n';
      file += i + ' 0 obj\n' + objs[i] + '\nendobj\n';
    }
    file += `xref\n0 ${objs.length}\n${xref}trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF`;
    return new Blob([Uint8Array.from(file, (c) => c.charCodeAt(0))], { type: 'application/pdf' });
  }
  function baixar(formato, titulo, cab, linhas) {
    const rows = [cab, ...linhas];
    const cell = (x) =>
      '"' +
      String(x ?? '')
        .replace(/^\s*[=+@-]/, "'$&")
        .replace(/"/g, '""') +
      '"';
    const blob =
      formato === 'PDF'
        ? pdf(titulo, cab, linhas)
        : formato === 'Excel'
          ? excel(rows)
          : new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], {
              type: 'text/csv;charset=utf-8',
            });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Películas - ' + titulo + '.' + { PDF: 'pdf', Excel: 'xlsx', CSV: 'csv' }[formato];
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return { tabela, baixar };
})();
