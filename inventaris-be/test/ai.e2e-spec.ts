import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { GEMINI_GENERATOR, type GeminiGenerator } from '../src/ai/ai.types.js';
import { AppModule } from '../src/app.module.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Gemini AI (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const runId = randomUUID();
  const email = `e2e-ai-${runId}@example.com`;
  const password = 'password123';
  let accessToken: string;

  const mockGemini: GeminiGenerator = {
    isConfigured: () => true,
    generateText: async ({ responseMimeType }) => {
      if (responseMimeType === 'application/json') {
        return JSON.stringify({
          summary: 'Ringkasan analisis stok dari mock Gemini.',
          restockPriorities: [],
          recommendations: ['Pantau stok minimum secara berkala.'],
        });
      }
      return 'Deskripsi singkat produk dari mock Gemini.';
    },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GEMINI_GENERATOR)
      .useValue(mockGemini)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    prisma = moduleFixture.get(PrismaService);

    const authRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password })
      .expect(201);
    accessToken = authRes.body.accessToken as string;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
  });

  it('GET /ai/status tanpa token -> 401', async () => {
    await request(app.getHttpServer()).get('/ai/status').expect(401);
  });

  it('GET /ai/status dengan token -> 200', async () => {
    const res = await request(app.getHttpServer())
      .get('/ai/status')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body).toEqual({
      configured: true,
      model: expect.any(String),
    });
  });

  it('POST /ai/generate-description nama kosong -> 400', async () => {
    await request(app.getHttpServer())
      .post('/ai/generate-description')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: '' })
      .expect(400);
  });

  it('POST /ai/generate-description valid -> 200 berisi description', async () => {
    const res = await request(app.getHttpServer())
      .post('/ai/generate-description')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Kopi Susu', categoryName: 'Minuman', price: 12000 })
      .expect(200);

    expect(res.body.description).toBe(
      'Deskripsi singkat produk dari mock Gemini.',
    );
  });

  it('POST /ai/analyze-inventory -> 200 berisi stats & analysis', async () => {
    const res = await request(app.getHttpServer())
      .post('/ai/analyze-inventory')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body.stats).toEqual(
      expect.objectContaining({
        totalProducts: expect.any(Number),
        totalCategories: expect.any(Number),
      }),
    );
    expect(res.body.analysis.summary).toBe(
      'Ringkasan analisis stok dari mock Gemini.',
    );
  });

  it('POST /ai/chat pertanyaan kosong -> 400', async () => {
    await request(app.getHttpServer())
      .post('/ai/chat')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ question: '' })
      .expect(400);
  });

  it('POST /ai/chat valid -> 200 berisi answer', async () => {
    const res = await request(app.getHttpServer())
      .post('/ai/chat')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ question: 'Berapa total produk sekarang?' })
      .expect(200);

    expect(res.body.answer).toBe('Deskripsi singkat produk dari mock Gemini.');
  });
});
