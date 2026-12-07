/**
 * @file EvaluationService.ts
 * @description Frontend service fetching server evaluation persona presets and logging UI interactions.
 *
 * Purpose:
 * Isolates `/api/evaluation` HTTP calls from React components so `App.tsx` and workspace views
 * can load persona templates and record user actions cleanly without blocking offline flows.
 *
 * How it accomplishes this:
 * 1. Calls `GET /api/evaluation/personas` via `ApiClient` to retrieve `EvaluationPersonaPreset[]`.
 * 2. Sends best-effort `POST /api/evaluation/interaction` payloads for JSON trace logging.
 */

import { ApiClient } from '../core/ApiClient';
import { ConfigService } from '../core/ConfigService';
import {
  EvaluationInteractionPayload,
  EvaluationPersonaPreset,
} from '../types/evaluation';

/**
 * Client service for evaluation persona presets and UI interaction logging.
 */
export class EvaluationService {
  private readonly apiClient: ApiClient;

  /**
   * Initializes the evaluation service with an `ApiClient` instance.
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
   * Fetches all server-defined user persona presets.
   */
  public async getPersonas(): Promise<EvaluationPersonaPreset[]> {
    const result = await this.apiClient.get<{ personas?: EvaluationPersonaPreset[] }>(
      '/api/evaluation/personas'
    );
    if (result.personas) {
      return result.personas;
    }
    return [];
  }

  /**
   * Records a client UI interaction in the server JSON evaluation log on a best-effort basis.
   */
  public async logInteraction(payload: EvaluationInteractionPayload): Promise<void> {
    try {
      await this.apiClient.post<{ recorded?: unknown }>('/api/evaluation/interaction', payload);
    } catch {
      // Ignore logging failures when backend is temporarily unreachable.
    }
  }
}
