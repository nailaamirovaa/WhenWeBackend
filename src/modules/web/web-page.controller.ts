import { Controller, Get, Header, Param, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiExcludeController } from '@nestjs/swagger';
import { WebService } from './web.service';
import { renderRsvpPage, RSVP_PAGE_SCRIPT, PublicEventView } from './web-page.renderer';

const PAGE_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data:",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self'",
].join('; ');

@ApiExcludeController()
@Controller('w')
export class WebPageController {
  constructor(private readonly webService: WebService) {}

  @Get('rsvp.js')
  @Header('Content-Type', 'application/javascript; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  rsvpScript(@Res({ passthrough: true }) res: Response): string {
    res.setHeader('Content-Security-Policy', PAGE_CSP);
    return RSVP_PAGE_SCRIPT;
  }

  @Get(':shareSlug')
  @Header('Cache-Control', 'no-store')
  async getEvent(
    @Param('shareSlug') shareSlug: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const event = await this.webService.getPublicEvent(shareSlug);

    const accept = req.headers.accept ?? '';
    if (!accept.includes('text/html')) {
      return event;
    }

    res.setHeader('Content-Security-Policy', PAGE_CSP);
    res.type('html');
    return renderRsvpPage(event as unknown as PublicEventView, shareSlug);
  }
}
