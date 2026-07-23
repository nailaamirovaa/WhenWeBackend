import { Controller, Get, Param } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { WebService } from './web.service';

/** Public, tokenless mobile web RSVP page data (§5.3). Excluded from the /api/v1 prefix — see main.ts. */
@ApiExcludeController()
@Controller('w')
export class WebPageController {
  constructor(private readonly webService: WebService) {}

  @Get(':shareSlug')
  getEvent(@Param('shareSlug') shareSlug: string) {
    return this.webService.getPublicEvent(shareSlug);
  }
}
