import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { EntitlementService } from '../entitlement/entitlement.service';
import { RequiresProException, ValidationException } from '../errors/app.exception';

@Injectable()
export class RequiresEventUnlockGuard implements CanActivate {
  constructor(private readonly entitlementService: EntitlementService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const eventId = request.params?.id ?? request.params?.eventId;
    if (!eventId) {
      throw new ValidationException('Event id is required.');
    }

    const unlocked = await this.entitlementService.eventUnlocked(eventId);
    if (!unlocked) {
      throw new RequiresProException(
        'premium_action',
        'This event needs an Event Pass or a Pro organizer.',
      );
    }
    return true;
  }
}
