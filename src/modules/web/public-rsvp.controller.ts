import { Body, Controller, HttpCode, HttpStatus, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { WebService } from './web.service';
import { PublicRsvpDto } from './dto/public-rsvp.dto';
import { InstallIntentDto } from './dto/install-intent.dto';
import { parseCookies } from '../../common/util/cookies';

const MEMBER_TOKEN_COOKIE = 'whenwe_member_token';

@ApiTags('public')
@Controller('public/events')
export class PublicRsvpController {
  constructor(private readonly webService: WebService) {}

  @Throttle({ default: { limit: 10, ttl: 60 } })
  @Post(':shareSlug/rsvp')
  @HttpCode(HttpStatus.OK)
  async rsvp(
    @Param('shareSlug') shareSlug: string,
    @Body() dto: PublicRsvpDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = parseCookies(req.headers.cookie);
    const result = await this.webService.submitRsvp(shareSlug, dto, cookies[MEMBER_TOKEN_COOKIE]);

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

    res.cookie(MEMBER_TOKEN_COOKIE, result.member_token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      maxAge: 1000 * 60 * 60 * 24 * 180,
    });

    return result;
  }

  @Throttle({ default: { limit: 20, ttl: 60 } })
  @Post(':shareSlug/install-intent')
  @HttpCode(HttpStatus.OK)
  installIntent(@Param('shareSlug') shareSlug: string, @Body() dto: InstallIntentDto) {
    return this.webService.logInstallIntent(shareSlug, dto);
  }
}
