import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AppleIdentityService } from './apple/apple-identity.service';
import { GoogleIdentityService } from './google/google-identity.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, AppleIdentityService, GoogleIdentityService],
  exports: [AuthService],
})
export class AuthModule {}
