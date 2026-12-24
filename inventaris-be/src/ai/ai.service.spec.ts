import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import type { Mock } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from './ai.service.js';
import { GEMINI_GENERATOR } from './ai.types.js';

describe('AiService', () => {
  let service: AiService;
  let prisma: {
    category: { findMany: Mock };
    product: { findMany: Mock };
  };
  let config: { get: Mock };
  let gemini: { isConfigured: Mock; generateText: Mock };

  beforeEach(async () => {
    prisma = {
      category: { findMany: vi.fn() },
      product: { findMany: vi.fn() },
    };
    config = { get: vi.fn().mockReturnValue(undefined) };
    gemini = {
      isConfigured: vi.fn().mockReturnValue(true),
      generateText: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: config },
        { provide: GEMINI_GENERATOR, useValue: gemini },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
  });

  describe('getStatus', () => {
    it('mengembalikan status konfigurasi dan model default', () => {
      expect(service.getStatus()).toEqual({
        configured: true,
        model: 'gemini-2.5-flash',
      });
    });

    it('menggunakan GEMINI_MODEL dari env jika tersedia', () => {
      config.get.mockReturnValue('gemini-2.5-pro');
      gemini.isConfigured.mockReturnValue(false);

      expect(service.getStatus()).toEqual({
        configured: false,
        model: 'gemini-2.5-pro',
      });
    });
  });

  describe('generateDescription', () => {
    it('menghasilkan deskripsi bersih tanpa tanda kutip pembungkus', async () => {
      gemini.generateText.mockResolvedValue(
        '"Teh botol segar kemasan 350ml cocok untuk stok minuman harian."',
      );

      const res = await service.generateDescription({
        name: 'Teh Botol',
        sku: 'TB-001',
        categoryName: 'Minuman',
        price: 5000,
      });

      expect(res).toEqual({
        description:
          'Teh botol segar kemasan 350ml cocok untuk stok minuman harian.',
        model: 'gemini-2.5-flash',
      });
      expect(gemini.generateText).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gemini-2.5-flash',
          prompt: expect.stringContaining('Teh Botol'),
        }),
      );
    });
  });

  describe('analyzeInventory', () => {
    const sampleCategories = [
      { id: 'c1', name: 'Minuman', _count: { products: 2 } },
    ];
    const sampleProducts = [
      {
        id: 'p1',
        name: 'Teh Botol',
        sku: 'TB-001',
        price: 5000,
        stock: 2,
        minStock: 5,
        category: { name: 'Minuman' },
      },
      {
        id: 'p2',
        name: 'Air Mineral',
        sku: 'AM-001',
        price: 3000,
        stock: 0,
        minStock: 10,
        category: { name: 'Minuman' },
      },
    ];

    it('menghitung statistik akurat dan mem-parsing JSON analisis Gemini', async () => {
      prisma.category.findMany.mockResolvedValue(sampleCategories);
      prisma.product.findMany.mockResolvedValue(sampleProducts);
      gemini.generateText.mockResolvedValue(
        JSON.stringify({
          summary: 'Dua produk minuman membutuhkan restock segera.',
          restockPriorities: [
            {
              name: 'Air Mineral',
              sku: 'AM-001',
              currentStock: 0,
              minStock: 10,
              suggestedOrder: 20,
              reason: 'Stok habis',
            },
          ],
          recommendations: ['Segera pesan ulang Air Mineral dan Teh Botol.'],
        }),
      );

      const res = await service.analyzeInventory();

      expect(res.stats).toEqual({
        totalProducts: 2,
        totalCategories: 1,
        totalUnits: 2,
        totalInventoryValue: 10000,
        lowStockCount: 2,
        outOfStockCount: 1,
      });
      expect(res.analysis.summary).toBe(
        'Dua produk minuman membutuhkan restock segera.',
      );
      expect(res.analysis.restockPriorities).toHaveLength(1);
      expect(res.analysis.recommendations).toHaveLength(1);
    });

    it('fallback aman jika Gemini mengembalikan teks non-JSON', async () => {
      prisma.category.findMany.mockResolvedValue([]);
      prisma.product.findMany.mockResolvedValue([]);
      gemini.generateText.mockResolvedValue('Gudang masih kosong.');

      const res = await service.analyzeInventory();

      expect(res.analysis).toEqual({
        summary: 'Gudang masih kosong.',
        restockPriorities: [],
        recommendations: [],
      });
    });
  });

  describe('chat', () => {
    it('mengirim konteks inventaris ke systemInstruction dan mengembalikan jawaban', async () => {
      prisma.category.findMany.mockResolvedValue([]);
      prisma.product.findMany.mockResolvedValue([]);
      gemini.generateText.mockResolvedValue(
        'Saat ini belum ada produk di inventaris.',
      );

      const res = await service.chat({ question: 'Ada berapa produk?' });

      expect(res.answer).toBe('Saat ini belum ada produk di inventaris.');
      expect(res.model).toBe('gemini-2.5-flash');
      expect(gemini.generateText).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: 'Ada berapa produk?',
          systemInstruction: expect.stringContaining(
            'DATA INVENTARIS LANGSUNG',
          ),
        }),
      );
    });
  });
});
