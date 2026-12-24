import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { AiService } from './ai.service.js';
import { AiChatDto } from './dto/ai-chat.dto.js';
import { GenerateDescriptionDto } from './dto/generate-description.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Get('status')
  getStatus() {
    return this.aiService.getStatus();
  }

  @Post('generate-description')
  @HttpCode(HttpStatus.OK)
  generateDescription(@Body() dto: GenerateDescriptionDto) {
    return this.aiService.generateDescription(dto);
  }

  @Post('analyze-inventory')
  @HttpCode(HttpStatus.OK)
  analyzeInventory() {
    return this.aiService.analyzeInventory();
  }

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  chat(@Body() dto: AiChatDto) {
    return this.aiService.chat(dto);
  }
}
