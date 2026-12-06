/**
 * @file ResumeImportService.ts
 * @description Frontend client service for uploading a current resume PDF and applying it to the resume view.
 *
 * Purpose:
 * Encapsulates base64 FileReader conversion and `/api/resume/import-pdf` API calls behind an
 * OOP service layer consistent with `ApiClient` and `ChatService`.
 *
 * How it accomplishes this:
 * 1. Validates `.pdf` file selection and encodes file bytes to base64 via `readPdfAsBase64()`.
 * 2. Sends `{ fileName, mimeType, base64Data }` to `POST /api/resume/import-pdf` via `ApiClient`.
 * 3. Returns the parsed `ResumeDocument`, extracted text, and parser label.
 */

import { ApiClient } from '../../core/ApiClient';
import { ConfigService } from '../../core/ConfigService';
import { ResumeDocument } from '../../types/resume';

/**
 * Response payload returned by `POST /api/resume/import-pdf`.
 */
export interface ResumeImportResponse {
  /** Parsed resume document ready to populate the Master or Tailored resume view. */
  resume: ResumeDocument;
  /** Plain text extracted from the uploaded PDF. */
  extractedText: string;
  /** Label identifying the AI provider or local parser used. */
  parserLabel: string;
}

const MAX_RESUME_PDF_BYTES = 25 * 1024 * 1024;

/**
 * Reads a browser `File` into a base64 string (without data URL prefix).
 */
export function readPdfFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    if (!isPdf) {
      reject(new Error('Please select a valid .pdf resume file.'));
      return;
    }

    if (file.size > MAX_RESUME_PDF_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      reject(
        new Error(
          `"${file.name}" (${mb} MB) exceeds the 25 MB PDF upload limit.`
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      let dataUrl = '';
      if (typeof reader.result === 'string') {
        dataUrl = reader.result;
      }
      const commaIndex = dataUrl.indexOf(',');
      let base64 = dataUrl;
      if (commaIndex !== -1) {
        base64 = dataUrl.slice(commaIndex + 1);
      }
      if (!base64) {
        reject(new Error('Selected PDF file appears to be empty.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => {
      reject(new Error('Failed to read the selected PDF file.'));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Frontend service calling `/api/resume/import-pdf` to parse a candidate's existing resume PDF.
 */
export class ResumeImportService {
  private readonly apiClient: ApiClient;

  /**
   * Initializes the import service with an optional injected `ApiClient`.
   */
  constructor(
    configService: ConfigService = ConfigService.getInstance(),
    apiClient?: ApiClient
  ) {
    if (apiClient) {
      this.apiClient = apiClient;
    } else {
      this.apiClient = new ApiClient(configService);
    }
  }

  /**
   * Uploads and parses a browser `File` object into a structured `ResumeDocument`.
   */
  public async importPdfFile(file: File): Promise<ResumeImportResponse> {
    const base64Data = await readPdfFileAsBase64(file);
    return this.importBase64Pdf(file.name, base64Data);
  }

  /**
   * Sends a base64-encoded PDF payload to `/api/resume/import-pdf`.
   */
  public async importBase64Pdf(
    fileName: string,
    base64Data: string
  ): Promise<ResumeImportResponse> {
    return this.apiClient.post<ResumeImportResponse>('/api/resume/import-pdf', {
      fileName,
      mimeType: 'application/pdf',
      base64Data,
    });
  }
}
