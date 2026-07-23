import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AppleIdentityService } from './apple/apple-identity.service';
import { SMS_PROVIDER } from './sms/sms-provider.interface';
import { ConsoleSmsProvider } from './sms/console-sms.provider';
import { TwilioSmsProvider } from './sms/twilio-sms.provider';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AppleIdentityService,
    {
      provide: SMS_PROVIDER,
      useFactory: (
        config: ConfigService,
        twilio: TwilioSmsProvider,
        console_: ConsoleSmsProvider,
      ) => {
        return config.get<string>('sms.provider') === 'twilio' ? twilio : console_;
      },
      inject: [ConfigService, TwilioSmsProvider, ConsoleSmsProvider],
    },
    TwilioSmsProvider,
    ConsoleSmsProvider,
  ],
  exports: [AuthService],
})
export class AuthModule {}
