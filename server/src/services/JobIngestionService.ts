/**
 * @file JobIngestionService.ts
 * @description Validates and extracts line-structured text from uploaded PDFs using `pdfjs-dist` and normalizes image attachments.
 *
 * Purpose:
 * Enables the backend to transcribe uploaded job posting PDFs and candidate resume PDFs accurately
 * on the server (including CID/Identity-H fonts, `ToUnicode` CMaps, and compressed object streams)
 * while preparing validated image payloads for vision models.
 *
 * How it accomplishes this:
 * 1. Validates attachment MIME types, kinds, and decoded payload sizes.
 * 2. Loads PDF buffers with `pdfjs-dist` (`cMapUrl`, `standardFontDataUrl`, workerless Node mode).
 * 3. Groups positioned `TextItem` runs by visual Y-coordinate row and sorts left-to-right by X-coordinate,
 *    preserving wide column jumps (`|`) and line breaks cleanly.
 */

import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextItem } from 'pdfjs-dist/types/src/display/api.js';
import { BaseService } from './BaseService.js';
import { ChatAttachment, ChatInputMessage } from '../types/llm.js';

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_PDF_MIME = 'application/pdf';
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const LINE_Y_TOLERANCE = 3.0;
const WORD_SPACE_GAP = 1.5;
const COLUMN_SEPARATOR_GAP = 28.0;

const nodeRequire = createRequire(import.meta.url);
const pdfjsRootDir = path.dirname(nodeRequire.resolve('pdfjs-dist/package.json'));
const PDFJS_CMAP_URL = `${pathToFileURL(path.join(pdfjsRootDir, 'cmaps')).href}/`;
const PDFJS_STANDARD_FONT_URL = `${pathToFileURL(path.join(pdfjsRootDir, 'standard_fonts')).href}/`;

interface PositionedTextRun {
  str: string;
  x: number;
  y: number;
  width: number;
}

interface LineBucket {
  baselineY: number;
  runs: PositionedTextRun[];
}

/**
 * Service handling server-side PDF text extraction and screenshot attachment validation.
 */
export class JobIngestionService extends BaseService {
  /**
   * Validates and enriches attachments across all incoming chat messages.
   */
  public async preprocessMessages(messages: ChatInputMessage[]): Promise<ChatInputMessage[]> {
    const output: ChatInputMessage[] = [];

    for (const message of messages) {
      if (!message.attachments || message.attachments.length === 0) {
        output.push(message);
        continue;
      }

      const processedAttachments: ChatAttachment[] = [];
      const extractedTextBlocks: string[] = [];

      for (const attachment of message.attachments) {
        const processed = await this.processAttachment(attachment);
        processedAttachments.push(processed);

        if (processed.kind === 'pdf') {
          if (processed.extractedText && processed.extractedText.trim()) {
            extractedTextBlocks.push(
              `[Extracted Job Posting PDF: ${processed.fileName}]\n${processed.extractedText}`
            );
          } else {
            extractedTextBlocks.push(
              `[Attached Job Posting PDF: ${processed.fileName} — no selectable text found; may be a scanned PDF]`
            );
          }
        }
      }

      let combinedContent = message.content;
      if (extractedTextBlocks.length > 0) {
        const joinedBlocks = extractedTextBlocks.join('\n\n');
        combinedContent = `${message.content}\n\n${joinedBlocks}`;
      }

      output.push({
        ...message,
        content: combinedContent,
        attachments: processedAttachments,
      });
    }

    return output;
  }

  /**
   * Validates a single attachment and extracts plain text when `kind === 'pdf'`.
   */
  public async processAttachment(attachment: ChatAttachment): Promise<ChatAttachment> {
    this.validateAttachment(attachment);

    if (attachment.kind === 'pdf') {
      const normalizedBase64 = this.stripDataUrlPrefix(attachment.base64Data);
      const pdfBuffer = Buffer.from(normalizedBase64, 'base64');
      if (pdfBuffer.length === 0) {
        throw new Error(`Attachment "${attachment.fileName}" decoded to an empty PDF file.`);
      }
      const extractedText = await this.extractTextFromPdfBuffer(pdfBuffer);
      return {
        ...attachment,
        base64Data: normalizedBase64,
        extractedText,
      };
    }

    return attachment;
  }

  /**
   * Extracts line-structured Unicode text from a PDF buffer using `pdfjs-dist`.
   */
  public async extractTextFromPdfBuffer(pdfBuffer: Buffer): Promise<string> {
    const loadingTask = getDocument({
      data: new Uint8Array(pdfBuffer),
      cMapUrl: PDFJS_CMAP_URL,
      cMapPacked: true,
      standardFontDataUrl: PDFJS_STANDARD_FONT_URL,
      useWorkerFetch: false,
      verbosity: VerbosityLevel.ERRORS,
    });

    try {
      const pdfDoc = await loadingTask.promise;
      const pageTexts: string[] = [];

      for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
        const page = await pdfDoc.getPage(pageNumber);
        try {
          const textContent = await page.getTextContent();
          const pageLines = this.reconstructPageLines(textContent.items);
          if (pageLines.length > 0) {
            pageTexts.push(pageLines.join('\n'));
          }
        } finally {
          page.cleanup();
        }
      }

      const combined = pageTexts.join('\n\n');
      const normalizedNewlines = combined.replace(/\n{3,}/g, '\n\n');
      return normalizedNewlines.trim();
    } finally {
      const destroyPromise = loadingTask.destroy();
      await destroyPromise.catch(() => {});
    }
  }

  /**
   * Reconstructs reading-order lines from positioned PDF.js text items on a single page.
   */
  private reconstructPageLines(items: Array<TextItem | { type: string }>): string[] {
    const runs: PositionedTextRun[] = [];

    for (const item of items) {
      if (!this.isTextItem(item)) {
        continue;
      }
      if (!item.str) {
        continue;
      }
      const x = Number(item.transform[4]) || 0;
      const y = Number(item.transform[5]) || 0;
      const width = Number(item.width) || 0;
      runs.push({
        str: item.str,
        x,
        y,
        width,
      });
    }

    if (runs.length === 0) {
      return [];
    }

    const buckets: LineBucket[] = [];
    for (const run of runs) {
      const matchingBucket = this.findMatchingLineBucket(buckets, run.y);
      if (matchingBucket) {
        matchingBucket.runs.push(run);
      } else {
        buckets.push({
          baselineY: run.y,
          runs: [run],
        });
      }
    }

    buckets.sort((a, b) => b.baselineY - a.baselineY);

    const lines: string[] = [];
    for (const bucket of buckets) {
      bucket.runs.sort((a, b) => a.x - b.x);
      const line = this.joinLineRuns(bucket.runs);
      if (line) {
        lines.push(line);
      }
    }

    return lines;
  }

  /**
   * Type guard distinguishing PDF.js `TextItem` objects from `TextMarkedContent` markers.
   */
  private isTextItem(item: TextItem | { type: string }): item is TextItem {
    return 'str' in item && typeof item.str === 'string' && Array.isArray(item.transform);
  }

  /**
   * Finds an existing Y-coordinate row bucket within tolerance for the given baseline.
   */
  private findMatchingLineBucket(buckets: LineBucket[], y: number): LineBucket | null {
    for (const bucket of buckets) {
      if (Math.abs(bucket.baselineY - y) <= LINE_Y_TOLERANCE) {
        return bucket;
      }
    }
    return null;
  }

  /**
   * Joins horizontally sorted text runs on a single visual row, preserving spaces and wide column breaks.
   */
  private joinLineRuns(runs: PositionedTextRun[]): string {
    let lineText = '';
    let previousRightEdge: number | null = null;
    let previousHadText = false;

    for (const run of runs) {
      const segment = run.str;
      const currentHasText = segment.trim().length > 0;

      if (previousRightEdge !== null && previousHadText && currentHasText) {
        const gap = run.x - previousRightEdge;
        const endsWithSpace = /\s$/.test(lineText);
        const startsWithSpace = /^\s/.test(segment);

        if (gap >= COLUMN_SEPARATOR_GAP) {
          lineText = `${lineText.trimEnd()} | ${segment.trimStart()}`;
          previousRightEdge = run.x + run.width;
          previousHadText = true;
          continue;
        }

        if (!endsWithSpace && !startsWithSpace && gap >= WORD_SPACE_GAP) {
          lineText += ' ';
        }
      }

      lineText += segment;
      if (currentHasText || run.width > 0) {
        previousRightEdge = run.x + run.width;
      }
      if (currentHasText) {
        previousHadText = true;
      }
    }

    const collapsed = lineText.replace(/[ \t]+/g, ' ');
    return collapsed.trim();
  }

  /**
   * Strips an optional `data:<mime>;base64,` URI prefix from base64 attachment payloads.
   */
  private stripDataUrlPrefix(rawBase64: string): string {
    const trimmed = rawBase64.trim();
    const commaIndex = trimmed.indexOf(',');
    if (trimmed.startsWith('data:') && commaIndex !== -1) {
      const base64Section = trimmed.slice(commaIndex + 1);
      return base64Section.trim();
    }
    return trimmed;
  }

  /**
   * Validates MIME type, attachment kind, and decoded byte size.
   */
  private validateAttachment(attachment: ChatAttachment): void {
    if (!attachment.base64Data || typeof attachment.base64Data !== 'string') {
      throw new Error(`Attachment "${attachment.fileName}" is missing base64 data.`);
    }

    const normalizedBase64 = this.stripDataUrlPrefix(attachment.base64Data);
    const estimatedBytes = Math.floor((normalizedBase64.length * 3) / 4);

    if (attachment.kind === 'pdf') {
      if (estimatedBytes > MAX_PDF_BYTES) {
        throw new Error(
          `Attachment "${attachment.fileName}" exceeds the 25 MB PDF upload limit.`
        );
      }
      if (attachment.mimeType !== ALLOWED_PDF_MIME) {
        throw new Error(`Invalid PDF MIME type "${attachment.mimeType}".`);
      }
      return;
    }

    if (attachment.kind === 'image') {
      if (estimatedBytes > MAX_IMAGE_BYTES) {
        throw new Error(
          `Attachment "${attachment.fileName}" exceeds the 10 MB image upload limit.`
        );
      }
      if (!ALLOWED_IMAGE_MIMES.has(attachment.mimeType)) {
        throw new Error(
          `Unsupported image type "${attachment.mimeType}". Allowed: PNG, JPEG, WebP.`
        );
      }
      return;
    }

    throw new Error(`Unsupported attachment kind "${String(attachment.kind)}".`);
  }
}
