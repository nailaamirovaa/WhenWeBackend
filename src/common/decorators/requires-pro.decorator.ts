import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RequiresProGuard } from '../guards/requires-pro.guard';

export const PAYWALL_TRIGGER_KEY = 'paywall_trigger';

/**
 * Marks an endpoint as Pro-only. `trigger` is echoed back in the 403 body
 * as `paywall_trigger` so the client can show the right contextual paywall.
 */
export function RequiresPro(trigger: string) {
  return applyDecorators(
    SetMetadata(PAYWALL_TRIGGER_KEY, trigger),
    UseGuards(JwtAuthGuard, RequiresProGuard),
  );
}
