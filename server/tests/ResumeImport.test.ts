/**
 * @file ResumeImport.test.ts
 * @description Unit and integration tests for `ResumeImportService` and `ResumeImportController`.
 *
 * Purpose:
 * Verifies multi-line PDF text extraction, heuristic resume section parsing (contact, Summary,
 * Experience, Projects, Skills, Education, and custom sections), and `/api/resume/import-pdf` HTTP behavior.
 *
 * How it accomplishes this:
 * 1. Constructs a valid compressed FlateDecode multi-line resume PDF buffer.
 * 2. Exercises `ResumeImportService.importFromPdf()` and `parseWithHeuristics()` without external AI keys.
 * 3. Mounts `ResumeImportController` in `ServerApp` and validates 200 and 400 responses via `supertest`.
 */

import zlib from 'zlib';
import path from 'path';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ServerApp } from '../src/core/ServerApp.js';
import { ConfigService } from '../src/core/ConfigService.js';
import { LlmService } from '../src/services/LlmService.js';
import { ResumeImportService } from '../src/services/ResumeImportService.js';
import { ResumeImportController } from '../src/controllers/ResumeImportController.js';

function buildMultiLineResumePdfBuffer(): Buffer {
  const lines = [
    'Jordan Rivera',
    'jordan.rivera@example.com | 555-321-9876 | Austin, TX | github.com/jrivera',
    'Summary',
    'Full-stack TypeScript engineer building accessible React and Node.js systems.',
    'Experience',
    'Software Engineer | CloudScale Inc | May 2024 - Present',
    '- Built streaming SSE endpoints and automated Vitest suites.',
    'Technical Skills',
    'Languages: TypeScript, Python, SQL',
    'Certifications',
    'AWS Certified Developer - Associate',
  ];

  const streamOps = ['BT', '/F1 11 Tf', '40 760 Td'];
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) {
      streamOps.push('0 -16 Td');
    }
    const withBackslashes = lines[i].replace(/\\/g, '\\\\');
    const withOpenParens = withBackslashes.replace(/\(/g, '\\(');
    const escaped = withOpenParens.replace(/\)/g, '\\)');
    streamOps.push(`(${escaped}) Tj`);
  }
  streamOps.push('ET');

  const compressed = zlib.deflateSync(Buffer.from(streamOps.join('\n'), 'latin1'));
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n${compressed.toString('latin1')}\nendstream\nendobj\n`,
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += obj;
  }
  const xrefOffset = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(body, 'latin1');
}

describe('ResumeImportService & ResumeImportController Tests', () => {
  it('should extract and structure a multi-line resume PDF into configurable sections', async () => {
    const config = {
      mockTempDir: path.resolve(process.cwd(), 'temp/test_resume_import'),
    } as ConfigService;
    const mockOnlyLlm = new LlmService(config, {
      modelIds: ['mock:mock-resume-agent-v1'],
      mockDelayMs: 0,
    });
    const service = new ResumeImportService(config, mockOnlyLlm);
    const pdfBuffer = buildMultiLineResumePdfBuffer();

    const result = await service.importFromPdf({
      kind: 'pdf',
      fileName: 'jordan_resume.pdf',
      mimeType: 'application/pdf',
      base64Data: pdfBuffer.toString('base64'),
    });

    expect(result.resume.contact.fullName).toBe('Jordan Rivera');
    expect(result.resume.contact.email).toBe('jordan.rivera@example.com');
    expect(result.resume.contact.links).toContain('github.com/jrivera');

    const headings = result.resume.sections.map((s) => s.heading);
    expect(headings).toContain('Summary');
    expect(headings).toContain('Experience');
    expect(headings).toContain('Technical Skills');
    expect(headings).toContain('Certifications');

    const expSection = result.resume.sections.find((s) => s.category === 'experience');
    expect(expSection?.items[0].title).toBe('Software Engineer');
    expect(expSection?.items[0].subtitle).toBe('CloudScale Inc');
    expect(expSection?.items[0].bullets[0].text).toContain('Built streaming SSE endpoints');
  });

  it('should structure wrapped bullets, open-ended dates, projects, awards, and interests accurately', () => {
    const config = {
      mockTempDir: path.resolve(process.cwd(), 'temp/test_resume_heuristics'),
    } as ConfigService;
    const mockOnlyLlm = new LlmService(config, {
      modelIds: ['mock:mock-resume-agent-v1'],
      mockDelayMs: 0,
    });
    const service = new ResumeImportService(config, mockOnlyLlm);

    const sampleText = [
      'JOSEPH FIORE',
      'pippo.fiore@gmail.com • (267) 398-9087 • Philadelphia, PA • https://github.com/Joseph-A-F • US Citizen',
      'EDUCATION',
      'Temple University, Computer Science | 2023 — Expected May 2027',
      '• Bachelor of Science',
      '• Classes:Intro to Problem Solving & Programming Python,',
      'Data Structures, Intro to Machine Learning',
      'TECHNICAL SKILLS',
      '• Languages: Java(Proficient), C# (Proficient), HTML',
      '(Familiar), CSS (Familiar)',
      'WORK EXPERIENCE',
      'Temple University Human-Computer Interaction Lab | January 2026 -',
      '• Implemented new automated testing using Playwright',
      'PROJECTS',
      'Hipp.io (Temple Human-Computer Interaction Lab) | Typescript, Javascript, Websocket',
      '• Moved logging database from on-premise PostgreSQL to Firebase cloud infrastructure, which is flexible for the needs',
      'of the research project',
      'Bubble File Manager | Typescript, Javascript, Electron',
      '• File Browser that presents files in a Whiteboard like infinite canvas interface.',
      'AWARDS/HONORS',
      "Temple College of Science and Technology Dean's List | Spring 2025, Spring 2024, Fall 2023, Fall 2025",
      'Eagle Scout | 2022',
      '• Led a team of people to restore tombstones from a local historic church.',
      'INTERESTS/HOBBIES',
      'UX Development, Graphics Programming, Game Development, Digital Art',
    ].join('\n');

    const parsed = service.parseWithHeuristics(sampleText, 'Joseph_Fiore_Resume.pdf');

    expect(parsed.contact.fullName).toBe('JOSEPH FIORE');
    expect(parsed.contact.email).toBe('pippo.fiore@gmail.com');
    expect(parsed.contact.location).toBe('Philadelphia, PA');
    expect(parsed.contact.links).toContain('https://github.com/Joseph-A-F');

    const edu = parsed.sections.find((s) => s.category === 'education');
    expect(edu?.items[0].bullets).toHaveLength(2);
    expect(edu?.items[0].bullets[1].text).toContain('Data Structures, Intro to Machine Learning');

    const skills = parsed.sections.find((s) => s.category === 'skills');
    expect(skills?.items).toHaveLength(1);
    expect(skills?.items[0].title).toBe('Languages');
    expect(skills?.items[0].bullets[0].text).toContain('(Familiar), CSS (Familiar)');

    const exp = parsed.sections.find((s) => s.category === 'experience');
    expect(exp?.items[0].title).toBe('Temple University Human-Computer Interaction Lab');
    expect(exp?.items[0].dateRange).toBe('January 2026 -');

    const projects = parsed.sections.find((s) => s.category === 'projects');
    expect(projects?.items).toHaveLength(2);
    expect(projects?.items[0].subtitle).toBe('Typescript, Javascript, Websocket');
    expect(projects?.items[0].bullets[0].text).toContain('of the research project');
    expect(projects?.items[1].title).toBe('Bubble File Manager');

    const awards = parsed.sections.find((s) => s.heading === 'AWARDS/HONORS');
    expect(awards?.items).toHaveLength(2);
    expect(awards?.items[1].title).toBe('Eagle Scout');
    expect(awards?.items[1].dateRange).toBe('2022');

    const interests = parsed.sections.find((s) => s.heading === 'INTERESTS/HOBBIES');
    expect(interests?.layout).toBe('prose');
  });

  it('POST /api/resume/import-pdf should parse valid PDFs and reject invalid bodies', async () => {
    const config = {
      mockTempDir: path.resolve(process.cwd(), 'temp/test_resume_import_http'),
    } as ConfigService;
    const mockOnlyLlm = new LlmService(config, {
      modelIds: ['mock:mock-resume-agent-v1'],
      mockDelayMs: 0,
    });
    const service = new ResumeImportService(config, mockOnlyLlm);
    const serverApp = new ServerApp();
    serverApp.registerController(new ResumeImportController(service));

    const badReq = request(serverApp.getApp());
    const badPost = badReq.post('/api/resume/import-pdf');
    const badSend = badPost.send({});
    const badRes = await badSend.expect(400);
    expect(badRes.body.success).toBe(false);

    const pdfBuffer = buildMultiLineResumePdfBuffer();
    const goodReq = request(serverApp.getApp());
    const goodPost = goodReq.post('/api/resume/import-pdf');
    const goodSend = goodPost.send({
      fileName: 'resume.pdf',
      mimeType: 'application/pdf',
      base64Data: pdfBuffer.toString('base64'),
    });
    const goodRes = await goodSend.expect(200);

    expect(goodRes.body.success).toBe(true);
    expect(goodRes.body.data.resume.contact.fullName).toBe('Jordan Rivera');
    expect(goodRes.body.data.resume.sections.length).toBeGreaterThanOrEqual(4);
  });
});
