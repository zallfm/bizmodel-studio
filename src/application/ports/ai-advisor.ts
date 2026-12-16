/**
 * AI Advisor Port for BYOK LLM Providers.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { AiAdvisoryRequest } from '../../domain/index.js';

export interface AiAdvisorCompletion {
  content: string;
  provider: string;
  model: string;
  tokensUsed?: number | undefined;
}

export interface AiAdvisorPort {
  isConfigured(): boolean;
  advise(
    request: AiAdvisoryRequest,
    systemPrompt: string,
    userPrompt: string,
  ): Promise<AiAdvisorCompletion>;
}
