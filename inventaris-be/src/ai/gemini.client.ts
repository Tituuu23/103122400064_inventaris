import { GoogleGenAI } from '@google/genai';
import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GeminiGenerateParams, GeminiGenerator } from './ai.types.js';

@Injectable()
export class GeminiClient implements GeminiGenerator {
  private readonly logger = new Logger(GeminiClient.name);
  private client: GoogleGenAI | null = null;
  private cachedKey: string | null = null;

  constructor(private readonly config: ConfigService) {}

  private resolveApiKey(): string | null {
    const key = this.config.get<string>('GEMINI_API_KEY')?.trim();
    return key && key.length > 0 ? key : null;
  }

  isConfigured(): boolean {
    return this.resolveApiKey() !== null;
  }

  private getClient(): GoogleGenAI {
    const apiKey = this.resolveApiKey();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'GEMINI_API_KEY belum dikonfigurasi di server (.env)',
      );
    }

    if (!this.client || this.cachedKey !== apiKey) {
      this.client = new GoogleGenAI({ apiKey });
      this.cachedKey = apiKey;
    }

    return this.client;
  }

  async generateText(params: GeminiGenerateParams): Promise<string> {
    const ai = this.getClient();

    try {
      const response = await ai.models.generateContent({
        model: params.model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: params.responseMimeType,
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new BadGatewayException(
          'Gemini tidak mengembalikan respons teks',
        );
      }

      return text;
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      const status =
        typeof error === 'object' &&
        error !== null &&
        'status' in error &&
        typeof (error as { status: unknown }).status === 'number'
          ? (error as { status: number }).status
          : undefined;

      this.logger.error(
        `Gemini API gagal (status=${status ?? 'unknown'}): ${error instanceof Error ? error.message : 'Unknown error'}`,
      );

      if (status === 429) {
        throw new HttpException(
          'Kuota permintaan Gemini API sedang penuh. Coba lagi beberapa saat lagi.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      if (status === 401 || status === 403) {
        throw new BadGatewayException(
          'GEMINI_API_KEY tidak valid atau tidak memiliki izin akses model.',
        );
      }

      throw new BadGatewayException(
        'Gagal menghubungi layanan Gemini AI. Periksa koneksi atau konfigurasi API key.',
      );
    }
  }
}
