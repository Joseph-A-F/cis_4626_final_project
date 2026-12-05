/**
 * @file PromptTemplateRenderer.ts
 * @description Utility class that interpolates `{{PLACEHOLDER}}` variables into user-authored prompt templates.
 *
 * Purpose:
 * Keeps placeholder substitution clean, predictable, and null-safe across `ChatService` and
 * `ResumeImportService` while respecting blank templates without injecting hidden defaults.
 *
 * How it accomplishes this:
 * Replaces `{{KEY}}` tokens using an explicit lookup map and returns trimmed rendered strings.
 */

/**
 * Key-value map of placeholder names to their runtime string values.
 */
export type PromptVariables = Record<string, string>;

/**
 * Stateless template renderer for prompt files in `server/src/prompts/`.
 */
export class PromptTemplateRenderer {
  /**
   * Substitutes `{{KEY}}` placeholders in `template` using `variables`.
   * Returns `''` when `template` is empty or whitespace-only.
   */
  public render(template: string, variables: PromptVariables = {}): string {
    const trimmedTemplate = template.trim();
    if (!trimmedTemplate) {
      return '';
    }

    let output = template;
    const entries = Object.entries(variables);
    for (const [key, value] of entries) {
      const token = `{{${key}}}`;
      const segments = output.split(token);
      output = segments.join(value);
    }

    return output.trim();
  }
}
