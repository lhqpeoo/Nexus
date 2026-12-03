import { AppError } from '../../shared/errors.js';
import type { AiJsonGenerator } from './buyer-ai-types.js';

const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash'] as const;

function buildAiStudioUrl(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

function buildVertexExpressUrl(model: string): string {
  return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`;
}

function sanitizeApiKey(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .trim()
    .replace(/^GEMINI_API_KEY\s*=\s*/i, '')
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
  return cleaned || undefined;
}

export class GeminiClient implements AiJsonGenerator {
  private readonly key: string | undefined;

  constructor(key: string | undefined, private readonly model = 'gemini-3.5-flash-lite', private readonly fetcher: typeof fetch = fetch) {
    this.key = sanitizeApiKey(key);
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
      const makeInit = (): RequestInit => ({
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.key! },
        signal: AbortSignal.any([AbortSignal.timeout(25000), ...(signal ? [signal] : [])]),
        body: requestBody,
      });
      const candidateModels = [this.model, ...FALLBACK_MODELS.filter(m => m !== this.model)];
      let response: Response | undefined;
      let usedModel = this.model;
      for (const candidateModel of candidateModels) {
        usedModel = candidateModel;
        response = await this.fetcher(buildAiStudioUrl(candidateModel), makeInit());
        if (response.status !== 404) break;
      }
      if (response && [401, 403].includes(response.status) && this.key.startsWith('AQ.')) {
        const vertexFallback = await this.fetcher(buildVertexExpressUrl('gemini-3.5-flash-lite'), makeInit());
        if (vertexFallback.ok || vertexFallback.status === 429) {
          usedModel = 'vertex:gemini-3.5-flash-lite';
          response = vertexFallback;
        }
      }
      if (!response) throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'Chưa kết nối được trợ lý AI. Vui lòng thử lại.');
      if (!response.ok) {
        const rawErr = await response.text().catch(() => '');
        const safeErr = this.key ? rawErr.split(this.key).join('[REDACTED]') : rawErr;
        console.warn(JSON.stringify({
          level: 40,
          time: new Date().toISOString(),
          service: 'nexus-user',
          code: 'GEMINI_UPSTREAM_ERROR',
          httpStatus: response.status,
          model: usedModel,
          keyPrefix: this.key.slice(0, 6),
          keyLen: this.key.length,
          upstreamBody: safeErr.slice(0, 300),
        }));
      }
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
