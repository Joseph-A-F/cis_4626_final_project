/**
 * @file ResumeImportService.test.ts
 * @description Unit tests for client-side `ResumeImportService`.
 *
 * Purpose:
 * Verifies that `ResumeImportService.importBase64Pdf()` posts base64 PDF payloads to
 * `/api/resume/import-pdf` and returns the parsed `ResumeDocument` payload cleanly.
 *
 * How it accomplishes this:
 * 1. Mocks `globalThis.fetch` with a standard backend `{ success: true, data: ... }` envelope.
 * 2. Calls `importBase64Pdf()` and asserts request endpoint, body, and parsed response.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '../src/core/ConfigService';
import {
  readPdfFileAsBase64,
  ResumeImportService,
} from '../src/services/resume/ResumeImportService';
import { createDefaultMasterResume } from '../src/services/storage/StorageRepository';

describe('ResumeImportService Client Unit Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('should POST base64 PDF data to /api/resume/import-pdf and unwrap parsed resume', async () => {
    const sampleResume = createDefaultMasterResume();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            resume: sampleResume,
            extractedText: 'Alex Morgan...',
            parserLabel: 'Local PDF Resume Parser',
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    );

    const service = new ResumeImportService(ConfigService.getInstance());
    const result = await service.importBase64Pdf('my_resume.pdf', 'JVBERi0xLjQK');

    expect(result.resume.contact.fullName).toBe('Alex Morgan');
    expect(result.parserLabel).toBe('Local PDF Resume Parser');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchSpy.mock.calls[0];
    expect(calledUrl).toContain('/api/resume/import-pdf');
    expect(init?.method).toBe('POST');
  });

  it('should reject PDF files larger than 25 MB before encoding', async () => {
    const oversizedFile = {
      name: 'huge_resume.pdf',
      type: 'application/pdf',
      size: 26 * 1024 * 1024,
    } as File;

    await expect(readPdfFileAsBase64(oversizedFile)).rejects.toThrow(
      '25 MB PDF upload limit'
    );
  });
});
