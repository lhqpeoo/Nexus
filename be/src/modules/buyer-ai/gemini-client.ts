import { AppError } from '../../shared/errors.js';
import type { AiJsonGenerator } from './buyer-ai-types.js';

const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'] as const;

function buildEndpointUrl(key: string, model: string): string {
  const encodedModel = encodeURIComponent(model);
  if (key.startsWith('AQ.')) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`;
}

export class GeminiClient implements AiJsonGenerator {
  private readonly key: string | undefined;

  constructor(key: string | undefined, private readonly model = 'gemini-2.5-flash', private readonly fetcher: typeof fetch = fetch) {
    const trimmed = key?.trim();
    this.key = trimmed || undefined;
  }
  get configured() { return Boolean(this.key); }

  async generate(instruction: string, input: unknown, schema: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    if (!this.key) throw new AppError(503, 'AI_NOT_CONFIGURED', 'Trợ lý AI chưa sẵn sàng. Vui lòng thử lại sau.');
    try {
      const requestBody = JSON.stringify({
        systemInstruction: { parts: [{ text: instruction }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 4096, responseMimeType: 'application/json', responseSchema: schema },
      });
      const candidateModels = [this.model, ...FALLBACK_MODELS.filter(m => m !== this.model)];
      let response: Response | undefined;
      for (const candidateModel of candidateModels) {
        response = await this.fetcher(buildEndpointUrl(this.key, candidateModel), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.key },
          signal: AbortSignal.any([AbortSignal.timeout(25000), ...(signal ? [signal] : [])]),
          body: requestBody,
        });
        if (response.status !== 404) break;
      }
      if (!response) throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'Chưa kết nối được trợ lý AI. Vui lòng thử lại.');
      if (response.status === 429) throw new AppError(429, 'AI_QUOTA_EXCEEDED', 'Trợ lý AI đang bận hoặc đã đạt giới hạn sử dụng. Vui lòng thử lại sau.');
      if ([400, 401, 403, 404].includes(response.status)) throw new AppError(503, 'AI_PROVIDER_CONFIGURATION', 'Trợ lý AI tạm thời chưa sẵn sàng. Vui lòng thử lại sau.');
      if (!response.ok) throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'Chưa kết nối được trợ lý AI. Vui lòng thử lại.');
      const body = await response.json() as { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
      const candidate = body.candidates?.[0];
      if (!candidate || (candidate.finishReason && candidate.finishReason !== 'STOP')) {
        throw new AppError(502, 'AI_NO_REPLY', 'AI chưa tạo được câu trả lời đầy đủ. Bạn thử hỏi ngắn gọn hơn nhé.');
      }
      const text = candidate.content?.parts?.filter(p => !p.thought).map(p => p.text ?? '').join('') ?? '';
      return JSON.parse(text);
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) {
        throw new AppError(504, 'AI_TIMEOUT', 'Trợ lý AI phản hồi quá lâu. Vui lòng thử lại.');
      }
      // Provider errors and payloads can contain credentials or user prompts. Never forward them.
      throw new AppError(502, 'AI_INVALID_REPLY', 'Không nhận được phản hồi hợp lệ từ trợ lý AI. Vui lòng thử lại.');
    }
  }
}
