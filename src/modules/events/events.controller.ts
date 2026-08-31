import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { IdempotencyKey } from '../../common/decorators/idempotency-key.decorator';
import { EventsService } from './events.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';

@ApiTags('events')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  @Post('groups/:id/events')
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') groupId: string,
    @Body() dto: CreateEventDto,
    @IdempotencyKey() idempotencyKey?: string,
  ) {
    const cached = await this.idempotencyService.getCached('create-event', idempotencyKey);
    if (cached) return cached;

    const result = await this.eventsService.create(groupId, user.id, dto);
    await this.idempotencyService.store('create-event', idempotencyKey, result);
    return result;
  }

  @Get('events')
  listUpcoming(@CurrentUser() user: AuthenticatedUser, @Query() pagination: PaginationQueryDto) {
    return this.eventsService.listUpcomingForUser(user.id, pagination);
  }

  @Get('events/pending-attendance')
  getPendingAttendance(@CurrentUser() user: AuthenticatedUser) {
    return this.eventsService.getPendingAttendance(user.id);
  }

  @Get('events/:id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.eventsService.get(id, user.id);
  }

  @Patch('events/:id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateEventDto,
  ) {
    return this.eventsService.update(id, user.id, dto);
  }

  @Post('events/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.eventsService.cancel(id, user.id);
  }

  @Post('events/:id/complete')
  @HttpCode(HttpStatus.OK)
  complete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.eventsService.complete(id, user.id);
  }
}
