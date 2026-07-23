import { applyDecorators, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RequiresEventUnlockGuard } from '../guards/requires-event-unlock.guard';

export function RequiresEventUnlock() {
  return applyDecorators(UseGuards(JwtAuthGuard, RequiresEventUnlockGuard));
}
