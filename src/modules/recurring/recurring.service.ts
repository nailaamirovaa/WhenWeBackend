import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { GroupAuthzService } from '../../common/authz/group-authz.service';
import { NotFoundException, ValidationException } from '../../common/errors/app.exception';
import { CreateRecurringDto } from './dto/create-recurring.dto';
import { nextOccurrences } from './recurrence.util';

@Injectable()
export class RecurringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: GroupAuthzService,
  ) {}

  async create(groupId: string, userId: string, dto: CreateRecurringDto) {
    await this.authz.requireOrganizer(groupId, userId);

    if (!dto.rrule && (!dto.weekdays?.length || !dto.time)) {
      throw new ValidationException('Provide either an rrule or weekdays + time.');
    }

    const spec = {
      rrule: dto.rrule,
      weekdays: dto.weekdays ?? [],
      time: dto.time,
      interval: dto.interval ?? 1,
      timeZone: dto.time_zone,
    };
    const preview = nextOccurrences(spec, new Date(), 3);

    const series = await this.prisma.recurringSeries.create({
      data: {
        groupId,
        rrule: dto.rrule,
        weekdays: dto.weekdays ?? [],
        time: dto.time,
        interval: dto.interval ?? 1,
        timeZone: dto.time_zone,
        template: dto.template as any,
        askOffset: dto.ask_offset ?? '3d',
        active: true,
        nextRunAt: preview[0] ?? null,
      },
    });

    return { ...series, preview_dates: preview };
  }

  async get(id: string, userId: string) {
    const series = await this.requireAccess(id, userId);
    const preview = nextOccurrences(
      {
        rrule: series.rrule,
        weekdays: series.weekdays,
        time: series.time,
        interval: series.interval,
        timeZone: series.timeZone,
      },
      new Date(),
      3,
    );
    return { ...series, preview_dates: preview };
  }

  async update(id: string, userId: string, dto: Partial<CreateRecurringDto>) {
    const series = await this.requireAccess(id, userId);
    const updated = await this.prisma.recurringSeries.update({
      where: { id: series.id },
      data: {
        rrule: dto.rrule,
        weekdays: dto.weekdays,
        time: dto.time,
        interval: dto.interval,
        timeZone: dto.time_zone,
        template: dto.template as any,
        askOffset: dto.ask_offset,
      },
    });
    return updated;
  }

  async stop(id: string, userId: string) {
    const series = await this.requireAccess(id, userId);
    return this.prisma.recurringSeries.update({
      where: { id: series.id },
      data: { active: false },
    });
  }

  private async requireAccess(id: string, userId: string) {
    const series = await this.prisma.recurringSeries.findUnique({ where: { id } });
    if (!series) throw new NotFoundException('Recurring series');
    await this.authz.requireOrganizer(series.groupId, userId);
    return series;
  }
}
