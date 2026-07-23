import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WaitlistService } from './waitlist.service';
import { EventsService } from '../events/events.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';

@ApiTags('waitlist')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('events/:id/waitlist')
export class WaitlistController {
  constructor(
    private readonly waitlistService: WaitlistService,
    private readonly eventsService: EventsService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Param('id') eventId: string) {
    await this.eventsService.requireViewAccess(eventId, user.id);
    return this.waitlistService.list(eventId);
  }

  @Post('promote')
  async promote(@CurrentUser() user: AuthenticatedUser, @Param('id') eventId: string) {
    await this.eventsService.requireOrganizerAccess(eventId, user.id);
    const promoted = await this.waitlistService.promoteNext(eventId, 1);
    await this.eventsService.recomputeStatus(eventId);
    return promoted;
  }
}
