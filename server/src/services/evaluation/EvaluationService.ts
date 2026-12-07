/**
 * @file EvaluationService.ts
 * @description Domain service coordinating evaluation persona presets and interaction log access.
 *
 * Purpose:
 * Decouples HTTP request handling in `EvaluationController` from preset construction and
 * file-backed JSON logging in `EvaluationLogService`.
 *
 * How it accomplishes this:
 * 1. Serves fresh copies of the persona presets defined in `EvaluationPersonaPresets`.
 * 2. Validates and records UI interaction events via `EvaluationLogService`.
 * 3. Exposes recent JSON log entries and the log file path for inspection.
 */

import { BaseService } from '../BaseService.js';
import { ConfigService } from '../../core/ConfigService.js';
import {
  EvaluationLogRecord,
  EvaluationPersonaPreset,
  EvaluationUserInteractionInput,
  EvaluationUserInteractionLog,
} from '../../types/evaluation.js';
import { EvaluationLogService } from './EvaluationLogService.js';
import { buildEvaluationPersonaPresets } from './EvaluationPersonaPresets.js';

/**
 * Contract for evaluation domain services supporting controller dependency injection and testing.
 */
export interface IEvaluationService {
  /** Returns all server-defined user persona presets. */
  getPersonas(): EvaluationPersonaPreset[];
  /** Finds a single persona preset by ID, or `null` if missing. */
  getPersonaById(id: string): EvaluationPersonaPreset | null;
  /** Records a client UI interaction into the JSON evaluation log. */
  recordInteraction(input: EvaluationUserInteractionInput): EvaluationUserInteractionLog;
  /** Reads recent evaluation log entries and returns the backing log file path. */
  getRecentLogs(limit?: number): { logs: EvaluationLogRecord[]; logFilePath: string };
}

/**
 * Service providing evaluation persona presets and JSON interaction logging.
 */
export class EvaluationService extends BaseService implements IEvaluationService {
  private readonly logService: EvaluationLogService;

  /**
   * Initializes the evaluation service with a shared `EvaluationLogService`.
   */
  constructor(
    config: ConfigService = ConfigService.getInstance(),
    logService?: EvaluationLogService
  ) {
    super();
    if (logService) {
      this.logService = logService;
    } else {
      this.logService = new EvaluationLogService(config);
    }
  }

  /**
   * Returns fresh copies of all evaluation persona presets.
   */
  public getPersonas(): EvaluationPersonaPreset[] {
    return buildEvaluationPersonaPresets();
  }

  /**
   * Looks up a single persona preset by ID.
   */
  public getPersonaById(id: string): EvaluationPersonaPreset | null {
    const personas = buildEvaluationPersonaPresets();
    const match = personas.find((preset) => preset.id === id);
    if (match) {
      return match;
    }
    return null;
  }

  /**
   * Logs a client UI interaction event into the JSON evaluation log file.
   */
  public recordInteraction(input: EvaluationUserInteractionInput): EvaluationUserInteractionLog {
    return this.logService.logUserInteraction(input);
  }

  /**
   * Returns recent evaluation log entries along with the backing JSONL file path.
   */
  public getRecentLogs(limit: number = 50): {
    logs: EvaluationLogRecord[];
    logFilePath: string;
  } {
    return {
      logs: this.logService.readRecentLogs(limit),
      logFilePath: this.logService.getLogFilePath(),
    };
  }
}
