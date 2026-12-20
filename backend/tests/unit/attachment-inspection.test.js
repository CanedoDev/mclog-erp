const test = require('node:test');
const assert = require('node:assert/strict');
const PDFDocument = require('pdfkit');
const { buffer } = require('node:stream/consumers');
const inspectAttachment = require('../../src/utils/attachmentInspection');

const nfe = '<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe/></NFe>';

test('A inspeção identifica os seis formatos aceitos pelo conteúdo', async () => {
  const pdf = new PDFDocument();
  const pdfContents = buffer(pdf);
  pdf.text('Documento de teste');
  pdf.end();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=', 'base64');
  const jpeg = Buffer.from([
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQ',
    'ERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQU',
    'FBQUFBQUFBQUFBQUFBT/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAA',
    'AgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6',
    'Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXG',
    'x8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREA',
    'AgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5',
    'OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPE',
    'xcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD9U6KKKAP/2Q=='
  ].join(''), 'base64');
  const webp = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');
  const fixtures = [
    [await pdfContents, 'application/pdf', '.pdf'],
    [png, 'image/png', '.png'],
    [jpeg, 'image/jpeg', '.jpg'],
    [webp, 'image/webp', '.webp'],
    [Buffer.from(nfe), 'application/xml', '.xml'],
    [Buffer.from('referência;valor\r\n"Pedido, 01";-12,30\r\n'), 'text/csv', '.csv']
  ];
  for (const [contents, mimeType, extension] of fixtures) {
    assert.deepEqual(inspectAttachment(contents), { mimeType, extension });
  }
});

test('A inspeção bloqueia tipos alheios, XML ativo, arquivos truncados e fórmulas CSV', () => {
  const fixtures = [
    Buffer.from([0x4d, 0x5a, 0, 0]),
    Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]),
    Buffer.from('#!/bin/sh\nnome,valor\n'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    Buffer.from('<documento><infNFe/></documento>'),
    Buffer.from('<!DOCTYPE NFe []>' + nfe),
    Buffer.from('<?xml-stylesheet type="text/xsl"?>' + nfe),
    Buffer.from(nfe.replace('<infNFe/>', '<infNFe onclick="exemplo"/>')),
    Buffer.from('%PDF-1.4\n'),
    Buffer.from('id;total\n1;"  =1+1"\n')
  ];
  for (const contents of fixtures) {
    assert.throws(() => inspectAttachment(contents), { code: 'ATTACHMENT_REJECTED', statusCode: 400 });
  }
});
