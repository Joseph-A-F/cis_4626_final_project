/**
 * @file EvaluationService.test.ts
 * @description Unit tests for client-side `EvaluationService` persona fetching and interaction logging.
 *
 * Purpose:
 * Verifies that `EvaluationService` fetches server persona presets and posts UI interactions
 * without throwing when backend logging fails.
 *
 * How it accomplishes this:
 * 1. Stubs `globalThis.fetch` for `GET /api/evaluation/personas` and `POST /api/evaluation/interaction`.
 * 2. Asserts parsed preset payloads and best-effort error resilience.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../src/core/ConfigService';
import { EvaluationService } from '../src/services/EvaluationService';

describe('EvaluationService Client Unit Tests', () => {
  let service: EvaluationService;

  beforeEach(() => {
    service = new EvaluationService(ConfigService.getInstance());
    vi.restoreAllMocks();
  });

  it('fetches persona presets from GET /api/evaluation/personas', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            personas: [
              {
                id: 'marathon-applier',
                label: 'Marathon Applier',
                shortTag: 'Persona 1',
                summary: 'Test summary',
                targetCompany: 'Veloce Labs',
                targetRoleTitle: 'Product Engineer',
                jobDescriptionText: 'TypeScript and Python',
                initialReviewPrompt: 'Review my resume',
                masterResume: {
                  id: 'master-resume',
                  title: 'Master Resume',
                  contact: { fullName: 'Jordan', email: 'j@example.com', links: [] },
                  sections: [],
                  gaps: [],
                  updatedAt: '2026-12-07T00:00:00.000Z',
                },
              },
            ],
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    );

    const personas = await service.getPersonas();
    expect(personas).toHaveLength(1);
    expect(personas[0].id).toBe('marathon-applier');
    expect(personas[0].targetCompany).toBe('Veloce Labs');
  });

  it('posts UI interaction events and tolerates offline logging errors', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { recorded: {} } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await service.logInteraction({
      profileMode: 'persona',
      personaId: 'marathon-applier',
      action: 'persona_switched',
      targetId: 'marathon-applier',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline'));
    await expect(
      service.logInteraction({
        profileMode: 'user',
        action: 'marked_applied',
      })
    ).resolves.toBeUndefined();
  });
});
