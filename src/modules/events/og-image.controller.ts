import {
  Controller,
  Get,
  Header,
  NotFoundException as NestNotFound,
  Param,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiExcludeController } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Server-rendered share card image for the WhatsApp/social OG tag.
 * NOTE (see DECISIONS.md): this renders a self-contained SVG rather than a
 * rasterized PNG — adding a native rasterizer (sharp/resvg) is a drop-in swap
 * behind this same route once that dependency is approved for the deploy target.
 */
@ApiExcludeController()
@Controller('og')
export class OgImageController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('event/:slug')
  @Header('Cache-Control', 'public, max-age=300')
  async render(@Param('slug') slugParam: string, @Res() res: Response) {
    const slug = slugParam.replace(/\.png$/i, '');
    const event = await this.prisma.event.findUnique({ where: { shareSlug: slug } });
    if (!event) throw new NestNotFound('Event not found');

    const title = event.title ?? `${event.activityType} game`;
    const when = event.startsAt.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: event.timeZone,
    });
    const where = event.locationName ?? '';

    const svg = `
      <svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
        <rect width="1200" height="630" fill="#111827"/>
        <text x="60" y="220" font-family="sans-serif" font-size="56" fill="#ffffff" font-weight="700">${this.escape(title)}</text>
        <text x="60" y="300" font-family="sans-serif" font-size="36" fill="#9CA3AF">${this.escape(when)}</text>
        <text x="60" y="360" font-family="sans-serif" font-size="32" fill="#9CA3AF">${this.escape(where)}</text>
        <text x="60" y="560" font-family="sans-serif" font-size="28" fill="#6366F1">WhenWe</text>
      </svg>`.trim();

    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svg);
  }

  private escape(value: string): string {
    return value.replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
  }
}
