import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import type { Mock } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProductsService } from './products.service.js';

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('mock error', {
    code,
    clientVersion: 'test',
  });
}

const dto = {
  name: 'Teh Botol',
  sku: 'TB-001',
  price: 5000,
  stock: 3,
  categoryId: '11111111-1111-4111-8111-111111111111',
};

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    product: {
      findMany: Mock;
      findUnique: Mock;
      create: Mock;
      update: Mock;
      delete: Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      product: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  describe('findAll', () => {
    it('tanpa filter: mengurutkan terbaru dulu & menyertakan kategori', async () => {
      prisma.product.findMany.mockResolvedValue([]);

      await service.findAll({});

      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: { categoryId: undefined, name: undefined },
        include: { category: true },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('memakai categoryId & pencarian nama (contains, tidak peka huruf besar)', async () => {
      prisma.product.findMany.mockResolvedValue([]);

      await service.findAll({ categoryId: 'cat-1', search: 'teh' });

      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: {
          categoryId: 'cat-1',
          name: { contains: 'teh', mode: 'insensitive' },
        },
        include: { category: true },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('lowStock=true hanya mengembalikan produk dengan stock <= minStock', async () => {
      prisma.product.findMany.mockResolvedValue([
        { id: '1', stock: 2, minStock: 5 }, // menipis
        { id: '2', stock: 5, minStock: 5 }, // tepat di batas -> ikut
        { id: '3', stock: 50, minStock: 5 }, // aman
      ]);

      const result = await service.findAll({ lowStock: true });

      expect(result.map((p) => p.id)).toEqual(['1', '2']);
    });

    it('lowStock tidak diberikan: semua produk dikembalikan', async () => {
      prisma.product.findMany.mockResolvedValue([
        { id: '1', stock: 2, minStock: 5 },
        { id: '3', stock: 50, minStock: 5 },
      ]);

      const result = await service.findAll({});

      expect(result).toHaveLength(2);
    });
  });

  describe('findOne', () => {
    it('mengembalikan produk beserta kategorinya', async () => {
      const product = { id: '1', name: 'Teh Botol' };
      prisma.product.findUnique.mockResolvedValue(product);

      await expect(service.findOne('1')).resolves.toEqual(product);
      expect(prisma.product.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        include: { category: true },
      });
    });

    it('melempar NotFoundException saat produk tidak ada', async () => {
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('menyimpan produk baru', async () => {
      prisma.product.create.mockResolvedValue({ id: '1', ...dto });

      const result = await service.create(dto);

      expect(prisma.product.create).toHaveBeenCalledWith({
        data: dto,
        include: { category: true },
      });
      expect(result).toEqual({ id: '1', ...dto });
    });

    it('melempar ConflictException saat SKU sudah ada (P2002)', async () => {
      prisma.product.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });

    it('melempar BadRequestException saat kategori tidak ada (P2003)', async () => {
      prisma.product.create.mockRejectedValue(prismaError('P2003'));

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('memperbarui produk yang ada', async () => {
      prisma.product.update.mockResolvedValue({ id: '1', stock: 50 });

      const result = await service.update('1', { stock: 50 });

      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { stock: 50 },
        include: { category: true },
      });
      expect(result).toEqual({ id: '1', stock: 50 });
    });

    it('melempar NotFoundException saat id tidak ada (P2025)', async () => {
      prisma.product.update.mockRejectedValue(prismaError('P2025'));

      await expect(service.update('missing', { stock: 1 })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('menghapus produk berdasarkan id', async () => {
      prisma.product.delete.mockResolvedValue({ id: '1' });

      await service.remove('1');

      expect(prisma.product.delete).toHaveBeenCalledWith({
        where: { id: '1' },
      });
    });

    it('melempar NotFoundException saat id tidak ada (P2025)', async () => {
      prisma.product.delete.mockRejectedValue(prismaError('P2025'));

      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});