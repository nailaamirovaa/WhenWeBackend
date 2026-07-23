import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BillingService } from './billing.service';
import { VerifyTransactionDto } from './dto/verify-transaction.dto';
import { RedeemEventPassDto } from './dto/redeem-event-pass.dto';
import { AppleWebhookDto } from './dto/apple-webhook.dto';

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verify(@CurrentUser() user: AuthenticatedUser, @Body() dto: VerifyTransactionDto) {
    return this.billingService.verifyTransaction(user.id, dto.signed_transaction);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('entitlements')
  entitlements(@CurrentUser() user: AuthenticatedUser) {
    return this.billingService.getEntitlements(user.id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('event-pass/redeem')
  @HttpCode(HttpStatus.OK)
  redeem(@CurrentUser() user: AuthenticatedUser, @Body() dto: RedeemEventPassDto) {
    return this.billingService.redeemEventPass(user.id, dto.transaction_id, dto.event_id);
  }

  // Called directly by Apple — no user auth, signature is the authentication.
  @Post('webhooks/apple')
  @HttpCode(HttpStatus.OK)
  async webhook(@Body() dto: AppleWebhookDto) {
    await this.billingService.handleAppleWebhook(dto.signedPayload);
    return { received: true };
  }
}
