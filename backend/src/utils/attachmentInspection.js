const { parse } = require('csv-parse/sync');
const { SaxesParser } = require('saxes');

const pdfSignature = Buffer.from('%PDF-');
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');
const riffSignature = Buffer.from('RIFF');
const utf8 = new TextDecoder('utf-8', { fatal: true });
const invoiceNamespace = 'http://www.portalfiscal.inf.br/nfe';

function matches(buffer, signature) {
  return buffer.subarray(0, signature.length).equals(signature);
}

function validPdf(contents) {
  const text = contents.toString('latin1');
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(text) || !/%%EOF[\t\n\f\r ]*$/.test(text.slice(-1024))) return false;
  const names = text.replace(/#([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return !/\/(?:JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData|GoToR|Encrypt)(?=$|[\0\s()<>\[\]{}/%])/i.test(names);
}

function validNfe(text) {
  const fail = () => { throw new Error('XML fora do formato NF-e permitido.'); };
  const parser = new SaxesParser({ xmlns: true });
  let root;
  let depth = 0;
  let invoiceDepth;
  let hasInvoiceInfo = false;
  parser.on('doctype', fail);
  parser.on('processinginstruction', fail);
  parser.on('xmldecl', ({ encoding }) => {
    if (encoding && encoding.toLowerCase() !== 'utf-8') fail();
  });
  parser.on('opentag', tag => {
    depth++;
    if (depth > 128 || /^(script|svg|html|iframe|object|embed)$/i.test(tag.local) ||
        Object.values(tag.attributes).some(attribute => /^on[a-z]+$/i.test(attribute.local))) fail();
    if (depth === 1) {
      root = tag.local;
      if (tag.uri !== invoiceNamespace || !['NFe', 'nfeProc'].includes(root)) fail();
    }
    if (tag.uri !== invoiceNamespace) return;
    if (tag.local === 'NFe' && (depth === 1 || (depth === 2 && root === 'nfeProc'))) invoiceDepth = depth;
    if (tag.local === 'infNFe' && depth === invoiceDepth + 1) hasInvoiceInfo = true;
  });
  parser.on('closetag', () => {
    if (depth === invoiceDepth) invoiceDepth = undefined;
    depth--;
  });
  try {
    parser.write(text).close();
    return hasInvoiceInfo;
  } catch {
    return false;
  }
}

function safeCsvCell(cell) {
  if (/<\s*\/?\s*(?:script|svg|iframe|html)\b/i.test(cell)) return false;
  const value = cell.trimStart();
  return !/^[=+\-@]/.test(value) || /^[+-]\d+(?:[.,]\d+)?(?:e[+-]?\d+)?$/i.test(value.trimEnd());
}

function validCsv(text) {
  let hasValidDialect = false;
  for (const delimiter of [',', ';']) {
    let rows = 0;
    let safe = true;
    try {
      parse(text, {
        delimiter, skip_empty_lines: true, max_record_size: 256 * 1024,
        on_record(record) {
          if (record.length < 2) throw new Error('Registro de CSV sem delimitador.');
          safe &&= record.every(safeCsvCell);
          rows++;
          return null;
        }
      });
    } catch {
      continue;
    }
    if (!safe) return false;
    hasValidDialect ||= rows > 0;
  }
  return hasValidDialect;
}

function detectFormat(contents) {
  if (matches(contents, pdfSignature)) return validPdf(contents) && ['application/pdf', '.pdf'];
  if (matches(contents, jpegSignature)) {
    return matches(contents.subarray(-2), Buffer.from([0xff, 0xd9])) && ['image/jpeg', '.jpg'];
  }
  if (matches(contents, pngSignature)) {
    const hasHeader = contents.length >= 45 && contents.readUInt32BE(8) === 13 && contents.toString('ascii', 12, 16) === 'IHDR';
    return hasHeader && matches(contents.subarray(-12), pngEnd) && ['image/png', '.png'];
  }
  if (matches(contents, riffSignature)) {
    const validWebp = contents.length >= 20 && contents.readUInt32LE(4) === contents.length - 8 &&
      contents.toString('ascii', 8, 12) === 'WEBP' && ['VP8 ', 'VP8L', 'VP8X'].includes(contents.toString('ascii', 12, 16));
    return validWebp && ['image/webp', '.webp'];
  }

  let text;
  try { text = utf8.decode(contents); } catch { return false; }
  if (!text.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text) || /^\s*#!/.test(text)) return false;
  if (text.trimStart().startsWith('<')) return validNfe(text) && ['application/xml', '.xml'];
  return validCsv(text) && ['text/csv', '.csv'];
}

function inspectAttachment(contents) {
  const format = detectFormat(contents);
  if (!format) {
    throw Object.assign(new Error('Formato de documento não aceito ou conteúdo inseguro.'), {
      statusCode: 400, code: 'ATTACHMENT_REJECTED'
    });
  }
  const [mimeType, extension] = format;
  return { mimeType, extension };
}

module.exports = inspectAttachment;
