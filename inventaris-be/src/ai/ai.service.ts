import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  GEMINI_GENERATOR,
  type GeminiGenerator,
  type InventoryAnalysis,
  type InventoryStats,
  type RestockPriority,
} from './ai.types.js';
import { AiChatDto } from './dto/ai-chat.dto.js';
import { GenerateDescriptionDto } from './dto/generate-description.dto.js';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const MAX_CONTEXT_PRODUCTS = 200;

@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(GEMINI_GENERATOR) private readonly gemini: GeminiGenerator,
  ) {}

  private getModel(): string {
    const configured = this.config.get<string>('GEMINI_MODEL')?.trim();
    return configured && configured.length > 0
      ? configured
      : DEFAULT_GEMINI_MODEL;
  }

  getStatus() {
    return {
      configured: this.gemini.isConfigured(),
      model: this.getModel(),
    };
  }

  async generateDescription(dto: GenerateDescriptionDto) {
    const model = this.getModel();
    const details = [
      `Nama produk: ${dto.name.trim()}`,
      dto.categoryName?.trim()
        ? `Kategori: ${dto.categoryName.trim()}`
        : undefined,
      dto.sku?.trim() ? `SKU: ${dto.sku.trim()}` : undefined,
      dto.price !== undefined
        ? `Harga: Rp${dto.price.toLocaleString('id-ID')}`
        : undefined,
    ]
      .filter((line): line is string => Boolean(line))
      .join('\n');

    const raw = await this.gemini.generateText({
      model,
      systemInstruction:
        'Kamu adalah asisten manajemen inventaris toko di Indonesia. Tulis deskripsi produk yang singkat, informatif, dan profesional dalam Bahasa Indonesia (1-2 kalimat, maksimal 220 karakter). Kembalikan hanya teks deskripsi polos tanpa tanda kutip, markdown, atau bullet list.',
      prompt: `Buatkan deskripsi singkat untuk produk berikut:\n${details}`,
    });

    const description = raw.replace(/^["'`]+|["'`]+$/g, '').trim();
    return { description, model };
  }

  async analyzeInventory() {
    const model = this.getModel();
    const snapshot = await this.loadInventorySnapshot();

    const prompt = [
      'Berikut adalah ringkasan dan data stok inventaris toko saat ini (JSON):',
      JSON.stringify(snapshot),
      '',
      'Kembalikan JSON valid dengan struktur persis berikut:',
      '{',
      '  "summary": "ringkasan kondisi stok dalam 2-3 kalimat Bahasa Indonesia",',
      '  "restockPriorities": [',
      '    {',
      '      "name": "nama produk",',
      '      "sku": "sku produk",',
      '      "currentStock": 0,',
      '      "minStock": 5,',
      '      "suggestedOrder": 10,',
      '      "reason": "alasan singkat prioritas restock"',
      '    }',
      '  ],',
      '  "recommendations": ["rekomendasi praktis 1", "rekomendasi praktis 2", "rekomendasi praktis 3"]',
      '}',
      'Gunakan hanya produk yang ada di data. Jika tidak ada produk stok menipis, isi restockPriorities dengan array kosong [].',
    ].join('\n');

    const raw = await this.gemini.generateText({
      model,
      systemInstruction:
        'Kamu adalah analis inventaris ritel yang akurat dan ringkas. Gunakan Bahasa Indonesia. Jangan pernah mengarang produk, SKU, atau angka di luar data yang diberikan. Keluarkan hanya JSON valid tanpa markdown fence.',
      prompt,
      responseMimeType: 'application/json',
    });

    const analysis = this.parseAnalysis(raw);

    return {
      model,
      generatedAt: new Date().toISOString(),
      stats: snapshot.stats,
      analysis,
    };
  }

  async chat(dto: AiChatDto) {
    const model = this.getModel();
    const snapshot = await this.loadInventorySnapshot();

    const answer = await this.gemini.generateText({
      model,
      systemInstruction: [
        'Kamu adalah Asisten AI untuk aplikasi Inventaris Toko.',
        'Jawab pertanyaan pengguna secara jelas, singkat, dan akurat dalam Bahasa Indonesia berdasarkan DATA INVENTARIS LANGSUNG di bawah ini.',
        'Format harga dalam Rupiah (Rp). Jika data tidak memuat informasi yang ditanyakan, katakan jujur bahwa informasi tersebut tidak ada di data inventaris.',
        '',
        `DATA INVENTARIS LANGSUNG (JSON):`,
        JSON.stringify(snapshot),
      ].join('\n'),
      prompt: dto.question.trim(),
    });

    return {
      answer,
      model,
      generatedAt: new Date().toISOString(),
    };
  }

  private async loadInventorySnapshot() {
    const [categories, products] = await Promise.all([
      this.prisma.category.findMany({
        orderBy: { name: 'asc' },
        include: { _count: { select: { products: true } } },
      }),
      this.prisma.product.findMany({
        orderBy: { createdAt: 'desc' },
        include: { category: true },
        take: MAX_CONTEXT_PRODUCTS,
      }),
    ]);

    const stats: InventoryStats = {
      totalProducts: products.length,
      totalCategories: categories.length,
      totalUnits: products.reduce((sum, p) => sum + p.stock, 0),
      totalInventoryValue: products.reduce(
        (sum, p) => sum + p.price * p.stock,
        0,
      ),
      lowStockCount: products.filter((p) => p.stock <= p.minStock).length,
      outOfStockCount: products.filter((p) => p.stock === 0).length,
    };

    return {
      stats,
      categories: categories.map((c) => ({
        name: c.name,
        productCount: c._count.products,
      })),
      products: products.map((p) => ({
        name: p.name,
        sku: p.sku,
        category: p.category.name,
        price: p.price,
        stock: p.stock,
        minStock: p.minStock,
        isLowStock: p.stock <= p.minStock,
      })),
    };
  }

  private parseAnalysis(raw: string): InventoryAnalysis {
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    try {
      const parsed: unknown = JSON.parse(cleaned);
      if (typeof parsed === 'object' && parsed !== null) {
        const obj = parsed as Record<string, unknown>;
        const summary =
          typeof obj.summary === 'string' && obj.summary.trim().length > 0
            ? obj.summary.trim()
            : 'Analisis inventaris selesai.';

        const restockPriorities: RestockPriority[] = Array.isArray(
          obj.restockPriorities,
        )
          ? obj.restockPriorities
              .filter(
                (item): item is Record<string, unknown> =>
                  typeof item === 'object' && item !== null,
              )
              .map((item) => ({
                name: typeof item.name === 'string' ? item.name : '-',
                sku: typeof item.sku === 'string' ? item.sku : '-',
                currentStock:
                  typeof item.currentStock === 'number' ? item.currentStock : 0,
                minStock: typeof item.minStock === 'number' ? item.minStock : 0,
                suggestedOrder:
                  typeof item.suggestedOrder === 'number'
                    ? item.suggestedOrder
                    : 0,
                reason: typeof item.reason === 'string' ? item.reason : '',
              }))
          : [];

        const recommendations: string[] = Array.isArray(obj.recommendations)
          ? obj.recommendations.filter(
              (item): item is string =>
                typeof item === 'string' && item.trim().length > 0,
            )
          : [];

        return { summary, restockPriorities, recommendations };
      }
    } catch {
      // fallback ke teks mentah bila model tidak mengembalikan JSON valid
    }

    return {
      summary: cleaned,
      restockPriorities: [],
      recommendations: [],
    };
  }
}
