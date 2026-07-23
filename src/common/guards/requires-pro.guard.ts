import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EntitlementService } from '../entitlement/entitlement.service';
import { RequiresProException, UnauthorizedException } from '../errors/app.exception';
import { PAYWALL_TRIGGER_KEY } from '../decorators/requires-pro.decorator';

@Injectable()
export class RequiresProGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly entitlementService: EntitlementService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user?.id) {
      throw new UnauthorizedException();
    }

    const trigger =
      this.reflector.getAllAndOverride<string>(PAYWALL_TRIGGER_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'premium_action';

    const isPro = await this.entitlementService.isPro(user.id);
    if (!isPro) {
      throw new RequiresProException(trigger);
    }
    return true;
  }
}
