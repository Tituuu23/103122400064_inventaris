import { Module } from '@nestjs/common';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { GEMINI_GENERATOR } from './ai.types.js';
import { GeminiClient } from './gemini.client.js';

@Module({
  controllers: [AiController],
  providers: [
    AiService,
    GeminiClient,
    {
      provide: GEMINI_GENERATOR,
      useExisting: GeminiClient,
    },
  ],
  exports: [AiService],
})
export class AiModule {}
