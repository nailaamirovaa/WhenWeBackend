import { Global, Module } from '@nestjs/common';
import { GroupAuthzService } from './group-authz.service';

@Global()
@Module({
  providers: [GroupAuthzService],
  exports: [GroupAuthzService],
})
export class GroupAuthzModule {}
