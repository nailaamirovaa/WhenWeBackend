import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { nanoid } from 'nanoid';
import { PrismaService } from '../../common/prisma/prisma.service';
import { GroupAuthzService } from '../../common/authz/group-authz.service';
import { EntitlementService } from '../../common/entitlement/entitlement.service';
import { NotFoundException } from '../../common/errors/app.exception';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { WaitlistService } from '../waitlist/waitlist.service';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { buildPage, decodeCursor } from '../../common/pagination/pagination';

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: GroupAuthzService,
    private readonly entitlementService: EntitlementService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    @Inject(forwardRef(() => WaitlistService)) private readonly waitlistService: WaitlistService,
  ) {}

  async create(groupId: string, userId: string, dto: CreateEventDto) {
    await this.authz.requireOrganizer(groupId, userId);
    const group = await this.authz.requireGroup(groupId);

    const isPro = await this.entitlementService.isPro(userId);
    const waitlistEnabled = !!dto.waitlist_enabled && isPro;

    const repeatEvent = await this.detectRepeatEvent(groupId, new Date(dto.starts_at));

    const event = await this.prisma.event.create({
      data: {
        groupId,
        title: dto.title,
        activityType: group.activityType,
        startsAt: new Date(dto.starts_at),
        timeZone: dto.time_zone,
        durationMin: dto.duration_min ?? 90,
        locationName: dto.location_name,
        locationAddress: dto.location_address,
        lat: dto.lat,
        lng: dto.lng,
        notes: dto.notes,
        capacity: dto.capacity,
        minPlayers: dto.min_players,
        waitlistEnabled,
        status: 'open',
        createdBy: userId,
        shareSlug: nanoid(12),
      },
    });

    this.realtime.emitToGroup(groupId, 'event.updated', { event_id: event.id, reason: 'created' });
    await this.broadcastNewEvent(event.id, groupId);

    return {
      ...event,
      share_card: this.shareCardPayload(event),
      ...(repeatEvent ? { paywall_trigger: 'repeat_event', suggest_recurring: true } : {}),
    };
  }

  async get(eventId: string, userId: string) {
    await this.requireViewAccess(eventId, userId);
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event');

    const counts = await this.computeCounts(eventId);
    const rsvps = await this.prisma.rsvp.findMany({
      where: { eventId },
      include: { membership: true },
    });

    return {
      ...event,
      counts,
      rsvps,
      share_card: this.shareCardPayload(event),
    };
  }

  async listUpcomingForUser(userId: string, pagination: PaginationQueryDto) {
    const cursor = decodeCursor(pagination.cursor);
    const events = await this.prisma.event.findMany({
      where: {
        deletedAt: null,
        status: { in: ['open', 'confirmed'] },
        startsAt: { gte: cursor ? new Date(cursor) : new Date() },
        group: { memberships: { some: { userId, status: 'active' } } },
      },
      orderBy: { startsAt: 'asc' },
      take: pagination.limit + 1,
    });
    return buildPage(events, pagination.limit, (e) => e.startsAt);
  }

  async getPendingAttendance(userId: string) {
    const rsvps = await this.prisma.rsvp.findMany({
      where: {
        response: 'going',
        attended: null,
        membership: { userId },
        event: { status: 'completed', deletedAt: null },
      },
      include: { event: true },
      orderBy: { event: { startsAt: 'desc' } },
    });

    return rsvps.map((r) => ({
      event_id: r.event.id,
      title: r.event.title,
      starts_at: r.event.startsAt,
      location_name: r.event.locationName,
    }));
  }

  async update(eventId: string, userId: string, dto: UpdateEventDto) {
    const event = await this.requireOrganizerAccess(eventId, userId);
    const updated = await this.prisma.event.update({
      where: { id: eventId },
      data: {
        title: dto.title,
        startsAt: dto.starts_at ? new Date(dto.starts_at) : undefined,
        timeZone: dto.time_zone,
        durationMin: dto.duration_min,
        locationName: dto.location_name,
        locationAddress: dto.location_address,
        lat: dto.lat,
        lng: dto.lng,
        notes: dto.notes,
        capacity: dto.capacity,
        minPlayers: dto.min_players,
      },
    });
    this.realtime.emitToEvent(eventId, 'event.updated', { event_id: eventId });
    this.realtime.emitToGroup(event.groupId, 'event.updated', { event_id: eventId });
    await this.recomputeStatus(eventId);
    return updated;
  }

  async cancel(eventId: string, userId: string) {
    await this.requireOrganizerAccess(eventId, userId);
    const event = await this.prisma.event.update({
      where: { id: eventId },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });
    this.realtime.emitToEvent(eventId, 'event.updated', { event_id: eventId, status: 'cancelled' });
    return event;
  }

  async complete(eventId: string, userId: string) {
    await this.requireOrganizerAccess(eventId, userId);
    const event = await this.prisma.event.update({
      where: { id: eventId },
      data: { status: 'completed', completedAt: new Date() },
    });
    this.realtime.emitToEvent(eventId, 'event.updated', { event_id: eventId, status: 'completed' });
    return event;
  }

  async requireViewAccess(eventId: string, userId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) throw new NotFoundException('Event');
    await this.authz.requireMembership(event.groupId, userId);
    return event;
  }

  async requireOrganizerAccess(eventId: string, userId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) throw new NotFoundException('Event');
    await this.authz.requireOrganizer(event.groupId, userId);
    return event;
  }

  async computeCounts(eventId: string) {
    const [rsvps, waitingEntries] = await Promise.all([
      this.prisma.rsvp.findMany({ where: { eventId } }),
      this.prisma.waitlistEntry.findMany({ where: { eventId, state: 'waiting' } }),
    ]);
    const waitingIds = new Set(waitingEntries.map((w) => w.membershipId));

    const going = rsvps.filter(
      (r) => r.response === 'going' && !waitingIds.has(r.membershipId),
    ).length;
    const maybe = rsvps.filter((r) => r.response === 'maybe').length;
    const notGoing = rsvps.filter((r) => r.response === 'not_going').length;

    return { going, maybe, not_going: notGoing, waiting: waitingEntries.length };
  }

  async recomputeStatus(eventId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.status === 'cancelled' || event.status === 'completed') return;

    let counts = await this.computeCounts(eventId);

    if (event.capacity && counts.going < event.capacity && counts.waiting > 0) {
      const freeSlots = event.capacity - counts.going;
      await this.waitlistService.promoteNext(eventId, freeSlots);
      counts = await this.computeCounts(eventId);
    }

    this.realtime.emitToEvent(eventId, 'rsvp.updated', {
      event_id: eventId,
      ...counts,
      status: event.status,
    });

    if (!event.minPlayers) return;

    if (counts.going >= event.minPlayers && event.status !== 'confirmed') {
      await this.prisma.event.update({ where: { id: eventId }, data: { status: 'confirmed' } });
      this.realtime.emitToEvent(eventId, 'event.confirmed', { event_id: eventId, ...counts });
      await this.notifyGroup(event.groupId, eventId, 'game_confirmed');
    } else if (counts.going < event.minPlayers && event.status === 'confirmed') {
      await this.prisma.event.update({ where: { id: eventId }, data: { status: 'open' } });
      this.realtime.emitToEvent(eventId, 'event.updated', {
        event_id: eventId,
        ...counts,
        status: 'open',
      });
    }
  }

  shareCardPayload(event: {
    id: string;
    title: string | null;
    startsAt: Date;
    locationName: string | null;
    shareSlug: string;
  }) {
    const base = this.config.get<string>('apiBaseUrl');
    return {
      title: event.title,
      starts_at: event.startsAt,
      location_name: event.locationName,
      deep_link: `whenwe://event/${event.id}`,
      share_url: `${base}/w/${event.shareSlug}`,
      og_image_url: `${base}/og/event/${event.shareSlug}.png`,
    };
  }

  private async detectRepeatEvent(groupId: string, startsAt: Date): Promise<boolean> {
    const weekday = startsAt.getUTCDay();
    const hour = startsAt.getUTCHours();

    const recent = await this.prisma.event.findMany({
      where: {
        groupId,
        recurringSeriesId: null,
        createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    return recent.some(
      (e) => e.startsAt.getUTCDay() === weekday && Math.abs(e.startsAt.getUTCHours() - hour) <= 1,
    );
  }

  private async broadcastNewEvent(eventId: string, groupId: string) {
    const memberships = await this.prisma.membership.findMany({
      where: { groupId, status: 'active', userId: { not: null } },
    });
    for (const m of memberships) {
      if (m.userId)
        await this.notifications.notifyUser(m.userId, 'new_game_posted', { event_id: eventId });
    }
  }

  private async notifyGroup(groupId: string, eventId: string, category: 'game_confirmed') {
    const memberships = await this.prisma.membership.findMany({
      where: { groupId, status: 'active', userId: { not: null } },
    });
    for (const m of memberships) {
      if (m.userId) await this.notifications.notifyUser(m.userId, category, { event_id: eventId });
    }
  }
}
