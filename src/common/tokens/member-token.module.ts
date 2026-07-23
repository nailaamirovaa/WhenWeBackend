import { Global, Module } from '@nestjs/common';
import { MemberTokenService } from './member-token.service';
import { SignedTokenService } from './signed-token.service';

@Global()
@Module({
  providers: [MemberTokenService, SignedTokenService],
  exports: [MemberTokenService, SignedTokenService],
})
export class MemberTokenModule {}
