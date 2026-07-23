import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { JwtService } from '@nestjs/jwt';
import { AnalyticsService } from './analytics.service';
import { AnalyticsEventDto } from './dto/analytics-event.dto';
import { AnalyticsBatchDto } from './dto/analytics-batch.dto';

@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly jwtService: JwtService,
  ) {}

  @Post('events')
  @HttpCode(HttpStatus.CREATED)
  async ingest(@Body() dto: AnalyticsEventDto, @Req() req: Request) {
    const userId = await this.tryGetUserId(req);
    return this.analyticsService.ingest(userId, dto);
  }

  @Post('events/batch')
  @HttpCode(HttpStatus.CREATED)
  async ingestBatch(@Body() dto: AnalyticsBatchDto, @Req() req: Request) {
    const userId = await this.tryGetUserId(req);
    return this.analyticsService.ingestBatch(userId, dto.events);
  }

  // Accepts an optional bearer token (app) but never requires one (works for web too).
  private async tryGetUserId(req: Request): Promise<string | undefined> {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return undefined;
    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(header.slice(7));
      return payload.sub;
    } catch {
      return undefined;
    }
  }
}
