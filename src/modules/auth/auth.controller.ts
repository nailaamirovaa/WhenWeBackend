import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { PhoneStartDto } from './dto/phone-start.dto';
import { PhoneVerifyDto } from './dto/phone-verify.dto';
import { AppleAuthDto } from './dto/apple-auth.dto';
import { RefreshDto } from './dto/refresh.dto';
import { LogoutDto } from './dto/logout.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Throttle({ default: { limit: 3, ttl: 60 } })
  @Post('phone/start')
  @HttpCode(HttpStatus.OK)
  startPhone(@Body() dto: PhoneStartDto) {
    return this.authService.startPhoneVerification(dto.phone_e164);
  }

  @Throttle({ default: { limit: 5, ttl: 60 } })
  @Post('phone/verify')
  @HttpCode(HttpStatus.OK)
  verifyPhone(@Body() dto: PhoneVerifyDto, @Req() req: Request) {
    return this.authService.verifyPhoneCode(dto.phone_e164, dto.code, {
      deviceId: dto.device_id,
      platform: dto.platform,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('apple')
  @HttpCode(HttpStatus.OK)
  apple(@Body() dto: AppleAuthDto, @Req() req: Request) {
    return this.authService.authenticateWithApple(dto.identity_token, dto.full_name, {
      deviceId: dto.device_id,
      platform: dto.platform,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    return this.authService.refresh(dto.refresh_token, { userAgent: req.headers['user-agent'] });
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() dto: LogoutDto) {
    await this.authService.logout(dto.refresh_token);
  }
}
