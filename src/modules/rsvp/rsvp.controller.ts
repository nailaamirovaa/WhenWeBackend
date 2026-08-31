import { Body, Controller, HttpCode, HttpStatus, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { IdempotencyKey } from '../../common/decorators/idempotency-key.decorator';
import { GroupAuthzService } from '../../common/authz/group-authz.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotFoundException } from '../../common/errors/app.exception';
import { RsvpService } from './rsvp.service';
import { RsvpDto } from './dto/rsvp.dto';
import { MarkAttendanceDto } from './dto/mark-attendance.dto';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';

@ApiTags('rsvp')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('events/:id/rsvp')
export class RsvpController {
  constructor(
    private readonly rsvpService: RsvpService,
    private readonly authz: GroupAuthzService,
    private readonly prisma: PrismaService,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async rsvp(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') eventId: string,
    @Body() dto: RsvpDto,
    @IdempotencyKey() idempotencyKey?: string,
  ) {
    const cached = await this.idempotencyService.getCached('rsvp', idempotencyKey);
    if (cached) return cached;

    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) throw new NotFoundException('Event');

    const membership = await this.authz.requireMembership(event.groupId, user.id);
    const result = await this.rsvpService.upsertRsvp(
      eventId,
      membership.id,
      dto.response,
      dto.guest_count ?? 0,
      'app',
    );

    await this.idempotencyService.store('rsvp', idempotencyKey, result);
    return result;
  }

  @Patch('attendance')
  async markAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') eventId: string,
    @Body() dto: MarkAttendanceDto,
  ) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) throw new NotFoundException('Event');

    const membership = await this.authz.requireMembership(event.groupId, user.id);
    return this.rsvpService.markAttendance(eventId, membership.id, dto.attended);
  }
}
