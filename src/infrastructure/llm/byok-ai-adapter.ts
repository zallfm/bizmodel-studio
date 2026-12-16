/**
 * 5-Provider BYOK AI CFO Adapter (OpenAI, Anthropic, Gemini, OpenRouter/Compat, Ollama).
 * Uses native fetch + configurable AbortController timeout (default 240s).
 * Never persists API keys to disk or leaks credentials in errors.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { AiAdvisorCompletion, AiAdvisorPort } from '../../application/index.js';
import type { AiAdvisoryRequest } from '../../domain/index.js';

export type ByokProvider =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'ollama'
  | 'openai-compatible'
  | 'openrouter';

export interface ByokAdapterConfig {
  provider?: ByokProvider | undefined;
  apiKey?: string | undefined;
  model?: string | undefined;
  baseUrl?: string | undefined;
  timeoutMs?: number | undefined;
}

const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
const DEFAULT_OPENAI_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENROUTER_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_ANTHROPIC_URL = 'https://api.anthropic.com/v1';
const DEFAULT_GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';

const DEFAULT_MODELS: Record<ByokProvider, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  gemini: 'gemini-2.0-flash',
  ollama: 'llama3.1',
  'openai-compatible': 'openai/gpt-4o-mini',
  openrouter: 'openai/gpt-4o-mini',
};

const DEFAULT_TIMEOUT_MS = 240_000;
const MIN_TIMEOUT_MS = 5_000;
const MAX_TIMEOUT_MS = 300_000;

function resolveTimeoutMs(explicitMs?: number): number {
  if (typeof explicitMs === 'number' && Number.isFinite(explicitMs)) {
    return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, explicitMs));
  }
  const envRaw = process.env.BIZMODEL_AI_TIMEOUT_MS;
  if (envRaw) {
    const parsed = Number(envRaw);
    if (Number.isFinite(parsed)) {
      return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, parsed));
    }
  }
  return DEFAULT_TIMEOUT_MS;
}

function normalizeOllamaBaseUrl(rawUrl?: string): string {
  const base = (rawUrl && rawUrl.trim() ? rawUrl.trim() : DEFAULT_OLLAMA_URL)
    .replace(/\/+$/, '')
    .replace(/\/v1$/i, '');
  return base || DEFAULT_OLLAMA_URL;
}

function stripTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, '');
}

export function normalizeOpenAiCompatUrl(baseUrl: string): string {
  const trimmed = stripTrailingSlashes(baseUrl.trim());
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

export function normalizeOpenAiModelsUrl(baseUrl: string): string {
  const trimmed = stripTrailingSlashes(baseUrl.trim()).replace(/\/chat\/completions$/i, '');
  if (/\/models$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/models`;
}

export function normalizeAnthropicUrl(baseUrl: string): string {
  const trimmed = stripTrailingSlashes(baseUrl.trim());
  if (/\/messages$/i.test(trimmed)) {
    return trimmed;
  }
  if (/\/v\d+$/i.test(trimmed)) {
    return `${trimmed}/messages`;
  }
  return `${trimmed}/v1/messages`;
}

export function normalizeAnthropicModelsUrl(baseUrl: string): string {
  const trimmed = stripTrailingSlashes(baseUrl.trim()).replace(/\/messages$/i, '');
  if (/\/models$/i.test(trimmed)) {
    return trimmed;
  }
  if (/\/v\d+$/i.test(trimmed)) {
    return `${trimmed}/models`;
  }
  return `${trimmed}/v1/models`;
}

const NON_CHAT_MODEL_RE =
  /(embed|whisper|tts|dall-e|moderation|rerank|transcribe|audio|image-gen|bge-)/i;

export function pickPreferredChatModel(models: readonly string[]): string | undefined {
  if (models.length === 0) return undefined;
  return models.find((m) => !NON_CHAT_MODEL_RE.test(m)) ?? models[0];
}

function dedupeModelIds(ids: readonly (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw?.trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function sanitizeSecretError(message: string, secret?: string): string {
  let clean = message
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  if (secret && secret.trim().length > 0) {
    clean = clean.split(secret.trim()).join('[REDACTED]');
  }
  return clean;
}

function extractOpenAiContent(message?: {
  content?: string | Array<{ type?: string; text?: string }> | null;
  reasoning_content?: string | null;
}): string | undefined {
  if (!message) return undefined;
  const rawContent = message.content;
  if (typeof rawContent === 'string' && rawContent.trim().length > 0) {
    return rawContent.trim();
  }
  if (Array.isArray(rawContent)) {
    const joined = rawContent
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n')
      .trim();
    if (joined.length > 0) {
      return joined;
    }
  }
  if (typeof message.reasoning_content === 'string' && message.reasoning_content.trim().length > 0) {
    return message.reasoning_content.trim();
  }
  return undefined;
}

export class ByokAiAdapter implements AiAdvisorPort {
  private readonly provider: ByokProvider | undefined;
  private readonly apiKey: string | undefined;
  private readonly model: string | undefined;
  private readonly baseUrl: string | undefined;
  private readonly timeoutMs: number;

  constructor(config?: ByokAdapterConfig) {
    const envProvider = process.env.BIZMODEL_AI_PROVIDER as ByokProvider | undefined;
    this.provider = config?.provider ?? (envProvider || undefined);
    this.apiKey = config?.apiKey ?? process.env.BIZMODEL_AI_API_KEY;
    this.model = config?.model ?? process.env.BIZMODEL_AI_MODEL;
    this.baseUrl = config?.baseUrl ?? process.env.BIZMODEL_AI_BASE_URL;
    this.timeoutMs = resolveTimeoutMs(config?.timeoutMs);
  }

  isConfigured(): boolean {
    if (!this.provider) {
      return Boolean(this.apiKey && this.apiKey.trim().length > 0);
    }
    if (this.provider === 'ollama') {
      return true;
    }
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  async listModels(timeoutMs = 20_000): Promise<string[]> {
    const provider: ByokProvider = this.provider ?? 'openai';
    if (provider !== 'ollama' && (!this.apiKey || this.apiKey.trim().length === 0)) {
      throw new Error(`API key is required for provider '${provider}'`);
    }

    const resolvedTimeout = resolveTimeoutMs(timeoutMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), resolvedTimeout);

    try {
      switch (provider) {
        case 'ollama': {
          const rootUrl = normalizeOllamaBaseUrl(this.baseUrl);
          const res = await fetch(`${rootUrl}/api/tags`, {
            method: 'GET',
            signal: controller.signal,
          });
          if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`ollama HTTP ${res.status}: ${text.slice(0, 200)}`);
          }
          const json = (await res.json()) as {
            models?: Array<{ name?: string; model?: string }>;
          };
          return dedupeModelIds((json.models ?? []).map((m) => m.name ?? m.model));
        }
        case 'anthropic': {
          const url = normalizeAnthropicModelsUrl(this.baseUrl?.trim() || DEFAULT_ANTHROPIC_URL);
          const res = await fetch(url, {
            method: 'GET',
            signal: controller.signal,
            headers: {
              'x-api-key': this.apiKey ?? '',
              'anthropic-version': '2023-06-01',
            },
          });
          if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`anthropic HTTP ${res.status}: ${text.slice(0, 200)}`);
          }
          const json = (await res.json()) as { data?: Array<{ id?: string }> };
          return dedupeModelIds((json.data ?? []).map((m) => m.id));
        }
        case 'gemini': {
          const base = stripTrailingSlashes(this.baseUrl?.trim() || DEFAULT_GEMINI_URL);
          const url = `${base}/models?key=${encodeURIComponent(this.apiKey ?? '')}`;
          const res = await fetch(url, {
            method: 'GET',
            signal: controller.signal,
          });
          if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`gemini HTTP ${res.status}: ${text.slice(0, 200)}`);
          }
          const json = (await res.json()) as {
            models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
          };
          const chatModels = (json.models ?? []).filter(
            (m) =>
              !Array.isArray(m.supportedGenerationMethods) ||
              m.supportedGenerationMethods.includes('generateContent'),
          );
          return dedupeModelIds(chatModels.map((m) => m.name?.replace(/^models\//, '')));
        }
        case 'openai-compatible':
        case 'openrouter':
        case 'openai':
        default: {
          const fallbackUrl =
            provider === 'openai' ? DEFAULT_OPENAI_URL : DEFAULT_OPENROUTER_URL;
          const url = normalizeOpenAiModelsUrl(this.baseUrl?.trim() || fallbackUrl);
          const res = await fetch(url, {
            method: 'GET',
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${this.apiKey ?? ''}`,
            },
          });
          if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`${provider} HTTP ${res.status}: ${text.slice(0, 200)}`);
          }
          const json = (await res.json()) as { data?: Array<{ id?: string }> };
          return dedupeModelIds((json.data ?? []).map((m) => m.id));
        }
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        throw new Error(
          `${provider} model list request timed out after ${Math.round(resolvedTimeout / 1000)}s`,
        );
      }
      const rawMsg = err instanceof Error ? err.message : String(err);
      throw new Error(sanitizeSecretError(rawMsg, this.apiKey));
    } finally {
      clearTimeout(timer);
    }
  }

  async advise(
    _request: AiAdvisoryRequest,
    systemPrompt: string,
    userPrompt: string,
  ): Promise<AiAdvisorCompletion> {
    const provider: ByokProvider = this.provider ?? 'openai';
    const modelName =
      this.model && this.model.trim().length > 0 ? this.model.trim() : DEFAULT_MODELS[provider];

    if (provider !== 'ollama' && (!this.apiKey || this.apiKey.trim().length === 0)) {
      throw new Error(`API key is required for provider '${provider}'`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      switch (provider) {
        case 'ollama':
          return await this.callOllama(modelName, systemPrompt, userPrompt, controller.signal);
        case 'anthropic':
          return await this.callAnthropic(modelName, systemPrompt, userPrompt, controller.signal);
        case 'gemini':
          return await this.callGemini(modelName, systemPrompt, userPrompt, controller.signal);
        case 'openai-compatible':
        case 'openrouter':
          return await this.callOpenAiCompat(
            provider,
            modelName,
            systemPrompt,
            userPrompt,
            controller.signal,
            this.baseUrl?.trim() || DEFAULT_OPENROUTER_URL,
          );
        case 'openai':
        default:
          return await this.callOpenAiCompat(
            'openai',
            modelName,
            systemPrompt,
            userPrompt,
            controller.signal,
            this.baseUrl?.trim() || DEFAULT_OPENAI_URL,
          );
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        throw new Error(
          `${provider} request timed out after ${Math.round(this.timeoutMs / 1000)}s`,
        );
      }
      const rawMsg = err instanceof Error ? err.message : String(err);
      throw new Error(sanitizeSecretError(rawMsg, this.apiKey));
    } finally {
      clearTimeout(timer);
    }
  }

  private async callOpenAiCompat(
    providerLabel: string,
    modelName: string,
    systemPrompt: string,
    userPrompt: string,
    signal: AbortSignal,
    baseUrl: string,
  ): Promise<AiAdvisorCompletion> {
    const url = normalizeOpenAiCompatUrl(baseUrl);
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey ?? ''}`,
      },
      body: JSON.stringify({
        model: modelName,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`${providerLabel} HTTP ${res.status}: ${text.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }> | null;
          reasoning_content?: string | null;
        };
      }>;
      usage?: { total_tokens?: number };
    };
    const content = extractOpenAiContent(json.choices?.[0]?.message);
    if (!content) {
      throw new Error(`${providerLabel} returned empty completion`);
    }

    return {
      content,
      provider: providerLabel,
      model: modelName,
      tokensUsed: json.usage?.total_tokens,
    };
  }

  private async callAnthropic(
    modelName: string,
    systemPrompt: string,
    userPrompt: string,
    signal: AbortSignal,
  ): Promise<AiAdvisorCompletion> {
    const url = normalizeAnthropicUrl(this.baseUrl?.trim() || DEFAULT_ANTHROPIC_URL);
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey ?? '',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modelName,
        max_tokens: 2048,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`anthropic HTTP ${res.status}: ${text.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const content = json.content
      ?.filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
      .trim();
    if (!content) {
      throw new Error('anthropic returned empty completion');
    }

    const tokensUsed =
      json.usage &&
      typeof json.usage.input_tokens === 'number' &&
      typeof json.usage.output_tokens === 'number'
        ? json.usage.input_tokens + json.usage.output_tokens
        : undefined;

    return {
      content,
      provider: 'anthropic',
      model: modelName,
      tokensUsed,
    };
  }

  private async callGemini(
    modelName: string,
    systemPrompt: string,
    userPrompt: string,
    signal: AbortSignal,
  ): Promise<AiAdvisorCompletion> {
    const base = stripTrailingSlashes(this.baseUrl || DEFAULT_GEMINI_URL);
    const url = `${base}/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(this.apiKey ?? '')}`;
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`gemini HTTP ${res.status}: ${text.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      usageMetadata?: { totalTokenCount?: number };
    };
    const content = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('\n')
      .trim();
    if (!content) {
      throw new Error('gemini returned empty completion');
    }

    return {
      content,
      provider: 'gemini',
      model: modelName,
      tokensUsed: json.usageMetadata?.totalTokenCount,
    };
  }

  private async callOllama(
    modelName: string,
    systemPrompt: string,
    userPrompt: string,
    signal: AbortSignal,
  ): Promise<AiAdvisorCompletion> {
    const rootUrl = normalizeOllamaBaseUrl(this.baseUrl);
    const url = `${rootUrl}/api/generate`;
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: modelName,
        prompt: `${systemPrompt}\n\n${userPrompt}`,
        stream: false,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`ollama HTTP ${res.status}: ${text.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      response?: string;
      eval_count?: number;
      prompt_eval_count?: number;
    };
    const content = json.response?.trim();
    if (!content) {
      throw new Error('ollama returned empty response');
    }

    const tokensUsed =
      typeof json.eval_count === 'number' || typeof json.prompt_eval_count === 'number'
        ? (json.eval_count ?? 0) + (json.prompt_eval_count ?? 0)
        : undefined;

    return {
      content,
      provider: 'ollama',
      model: modelName,
      tokensUsed,
    };
  }
}
