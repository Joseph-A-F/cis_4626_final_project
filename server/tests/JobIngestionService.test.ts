/**
 * @file JobIngestionService.test.ts
 * @description Unit tests for server-side `pdfjs-dist` PDF text extraction and attachment validation.
 *
 * Purpose:
 * Verifies that `JobIngestionService` extracts Unicode text from standard PDFs, FlateDecode
 * compressed streams, and CID/Identity-H Type0 fonts with `/ToUnicode` CMaps, while rejecting
 * unsupported attachments.
 *
 * How it accomplishes this:
 * 1. Builds valid minimal PDF buffers with Type1 and CID `/ToUnicode` fonts.
 * 2. Exercises `extractTextFromPdfBuffer()` and `preprocessMessages()`.
 * 3. Asserts validation errors for unsupported image MIME types.
 */

import zlib from 'zlib';
import { describe, it, expect } from 'vitest';
import { JobIngestionService } from '../src/services/JobIngestionService.js';

function assemblePdfDocument(objects: string[]): Buffer {
  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objects.length + 1}\n`;
  body += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    const padded = String(offsets[i]).padStart(10, '0');
    body += `${padded} 00000 n \n`;
  }

  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  body += `startxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(body, 'latin1');
}

function buildStandardPdf(streamBody: string, compress: boolean): Buffer {
  const rawStream = Buffer.from(streamBody, 'latin1');
  let streamObj: string;

  if (compress) {
    const deflated = zlib.deflateSync(rawStream);
    const latinDeflated = deflated.toString('latin1');
    streamObj =
      `5 0 obj\n<< /Length ${deflated.length} /Filter /FlateDecode >>\n` +
      `stream\n${latinDeflated}\nendstream\nendobj\n`;
  } else {
    streamObj =
      `5 0 obj\n<< /Length ${rawStream.length} >>\n` +
      `stream\n${streamBody}\nendstream\nendobj\n`;
  }

  return assemblePdfDocument([
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    streamObj,
  ]);
}

function encodeShiftedCidHex(text: string, shift: number): string {
  let hex = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) + shift;
    hex += code.toString(16).padStart(4, '0');
  }
  return hex;
}

function buildCidToUnicodePdf(text: string): Buffer {
  const shift = 3;
  const mappings: string[] = [];
  const seenCodes = new Set<number>();

  for (let i = 0; i < text.length; i++) {
    const unicode = text.charCodeAt(i);
    if (seenCodes.has(unicode)) {
      continue;
    }
    seenCodes.add(unicode);
    const cidHex = (unicode + shift).toString(16).padStart(4, '0');
    const uniHex = unicode.toString(16).padStart(4, '0');
    mappings.push(`<${cidHex}> <${uniHex}>`);
  }

  const cmapBody = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    `${mappings.length} beginbfchar`,
    ...mappings,
    'endbfchar',
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');

  const cidHexString = encodeShiftedCidHex(text, shift);
  const contentStream = `BT /F1 12 Tf 40 720 Td <${cidHexString}> Tj ET`;

  return assemblePdfDocument([
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type0 /BaseFont /CustomFont /Encoding /Identity-H /DescendantFonts [5 0 R] /ToUnicode 6 0 R >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /CIDFontType2 /BaseFont /CustomFont /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(cmapBody, 'latin1')} >>\nstream\n${cmapBody}\nendstream\nendobj\n`,
    `7 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'latin1')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ]);
}

describe('JobIngestionService Unit Tests', () => {
  it('should extract text from FlateDecode PDF streams', async () => {
    const service = new JobIngestionService();
    const streamContent =
      'BT /F1 12 Tf 40 740 Td (Senior Backend Engineer) Tj 0 -18 Td [(TypeScript ) -10 (Kubernetes)] TJ ET';
    const pdfBuffer = buildStandardPdf(streamContent, true);

    const extracted = await service.extractTextFromPdfBuffer(pdfBuffer);
    expect(extracted).toContain('Senior Backend Engineer');
    expect(extracted).toContain('TypeScript Kubernetes');
  });

  it('should decode CID Identity-H PDFs with shifted glyph IDs via ToUnicode CMap', async () => {
    const service = new JobIngestionService();
    const pdfBuffer = buildCidToUnicodePdf('JAVASCRIPT CONCEPTS');

    const extracted = await service.extractTextFromPdfBuffer(pdfBuffer);
    expect(extracted).toBe('JAVASCRIPT CONCEPTS');
  });

  it('should append extracted PDF text onto incoming user messages', async () => {
    const service = new JobIngestionService();
    const rawPdf = buildStandardPdf(
      'BT /F1 12 Tf 40 720 Td (Acme Corp Hiring Node.js Engineer) Tj ET',
      false
    );

    const processed = await service.preprocessMessages([
      {
        role: 'user',
        content: 'Please review this posting.',
        attachments: [
          {
            kind: 'pdf',
            fileName: 'job.pdf',
            mimeType: 'application/pdf',
            base64Data: rawPdf.toString('base64'),
          },
        ],
      },
    ]);

    expect(processed[0].content).toContain('Please review this posting.');
    expect(processed[0].content).toContain('Acme Corp Hiring Node.js Engineer');
    expect(processed[0].attachments?.[0].extractedText).toContain('Acme Corp');
  });

  it('should reject unsupported image MIME types', async () => {
    const service = new JobIngestionService();
    await expect(
      service.processAttachment({
        kind: 'image',
        fileName: 'bad.gif',
        mimeType: 'image/gif',
        base64Data: Buffer.from('fake').toString('base64'),
      })
    ).rejects.toThrow('Unsupported image type');
  });

  it('should reject PDF attachments exceeding 25 MB and images exceeding 10 MB', async () => {
    const service = new JobIngestionService();
    const oversizedPdfBase64 = 'A'.repeat(34 * 1024 * 1024);
    const oversizedImageBase64 = 'A'.repeat(14 * 1024 * 1024);

    await expect(
      service.processAttachment({
        kind: 'pdf',
        fileName: 'huge.pdf',
        mimeType: 'application/pdf',
        base64Data: oversizedPdfBase64,
      })
    ).rejects.toThrow('25 MB PDF upload limit');

    await expect(
      service.processAttachment({
        kind: 'image',
        fileName: 'huge.png',
        mimeType: 'image/png',
        base64Data: oversizedImageBase64,
      })
    ).rejects.toThrow('10 MB image upload limit');
  });

  it('should strip optional data URL prefixes when extracting PDF text', async () => {
    const service = new JobIngestionService();
    const rawPdf = buildStandardPdf(
      'BT /F1 12 Tf 40 720 Td (Data URI Prefix OK) Tj ET',
      false
    );

    const processed = await service.processAttachment({
      kind: 'pdf',
      fileName: 'prefixed.pdf',
      mimeType: 'application/pdf',
      base64Data: `data:application/pdf;base64,${rawPdf.toString('base64')}`,
    });

    expect(processed.extractedText).toContain('Data URI Prefix OK');
  });
});
