import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { REDIS_CLIENT } from '../../common/redis/redis.module';
import { APNS_PROVIDER, ApnsProvider } from './apns/apns-provider.interface';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';

export type NotificationCategory =
  | 'new_game_posted'
  | 'rsvp_changes'
  | 'game_confirmed'
  | 'day_before_nudge'
  | 'weekly_recurring_ask'
  | 'waitlist_promoted'
  | 'attendance_check';

const CATEGORY_COPY: Record<NotificationCategory, { title: string; body: (d: any) => string }> = {
  new_game_posted: { title: 'New game posted', body: () => 'A new event was just posted.' },
  rsvp_changes: { title: 'RSVP update', body: (d) => `${d.going ?? '?'} going so far.` },
  game_confirmed: { title: 'Game on! ⚡️', body: () => "You've hit the minimum — it's happening." },
  day_before_nudge: { title: 'Tomorrow’s game', body: () => "Don't forget to RSVP." },
  weekly_recurring_ask: { title: 'Same time this week?', body: () => 'RSVP for this week’s game.' },
  waitlist_promoted: {
    title: "You're in!",
    body: () => 'A spot opened up and you were promoted off the waitlist.',
  },
  attendance_check: { title: 'Did you make it?', body: () => 'Let us know if you showed up.' },
};

const BYPASS_QUIET_HOURS: Set<NotificationCategory> = new Set(['game_confirmed']);

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('NotificationsService');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APNS_PROVIDER) private readonly apnsProvider: ApnsProvider,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @InjectQueue('notifications') private readonly queue: Queue,
  ) {}

  async registerDevice(userId: string, dto: RegisterDeviceDto) {
    return this.prisma.pushDevice.upsert({
      where: { userId_deviceId: { userId, deviceId: dto.device_id } },
      update: {
        apnsToken: dto.apns_token,
        bundleEnv: dto.environment,
        active: true,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        apnsToken: dto.apns_token,
        deviceId: dto.device_id,
        bundleEnv: dto.environment,
      },
    });
  }

  async removeDevice(userId: string, deviceId: string) {
    await this.prisma.pushDevice.updateMany({
      where: { id: deviceId, userId },
      data: { active: false },
    });
  }

  async getPreferences(userId: string) {
    return this.getOrCreatePreferences(userId);
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    await this.getOrCreatePreferences(userId);
    return this.prisma.notificationPreference.update({
      where: { userId },
      data: {
        newGamePosted: dto.new_game_posted,
        rsvpChanges: dto.rsvp_changes,
        gameConfirmed: dto.game_confirmed,
        dayBeforeNudge: dto.day_before_nudge,
        weeklyRecurringAsk: dto.weekly_recurring_ask,
        attendanceCheck: dto.attendance_check,
        quietStart: dto.quiet_start,
        quietEnd: dto.quiet_end,
      },
    });
  }

  async notifyUser(
    userId: string,
    category: NotificationCategory,
    data: Record<string, unknown> = {},
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;

    const pref = await this.getOrCreatePreferences(userId);
    if (!this.isCategoryEnabled(pref, category)) {
      await this.log(userId, category, data, 'skipped_preference');
      return;
    }

    const dedupeKey = data.event_id ? `${category}:${data.event_id}` : undefined;
    if (dedupeKey) {
      const set = await this.redis.set(`notify:dedupe:${dedupeKey}`, '1', 'EX', 30, 'NX');
      if (set === null) {
        await this.log(userId, category, data, 'skipped_dedupe', dedupeKey);
        return;
      }
    }

    const bypass = BYPASS_QUIET_HOURS.has(category);
    const quietDelayMs = bypass
      ? 0
      : this.msUntilQuietHoursEnd(pref.quietStart, pref.quietEnd, user.timeZone);

    if (quietDelayMs > 0) {
      await this.queue.add(
        'deferred-send',
        { userId, category, data },
        { delay: quietDelayMs, removeOnComplete: true, removeOnFail: true },
      );
      await this.log(userId, category, data, 'deferred', dedupeKey);
      return;
    }

    await this.sendNow(userId, category, data, dedupeKey);
  }

  async sendNow(
    userId: string,
    category: NotificationCategory,
    data: Record<string, unknown>,
    dedupeKey?: string,
  ) {
    const devices = await this.prisma.pushDevice.findMany({ where: { userId, active: true } });
    const copy = CATEGORY_COPY[category];
    const eventId = (data.event_id as string) ?? '';

    for (const device of devices) {
      try {
        await this.apnsProvider.send(device.apnsToken, device.bundleEnv, {
          title: copy.title,
          body: copy.body(data),
          category,
          deepLink: eventId ? `whenwe://event/${eventId}` : 'whenwe://',
          collapseId: dedupeKey,
          bypassQuietHours: BYPASS_QUIET_HOURS.has(category),
        });
      } catch (err) {
        this.logger.warn(`Push failed for device ${device.id}: ${(err as Error).message}`);
      }
    }

    await this.log(userId, category, data, 'sent', dedupeKey);
  }

  private async getOrCreatePreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  private isCategoryEnabled(pref: { [key: string]: any }, category: NotificationCategory): boolean {
    const map: Partial<Record<NotificationCategory, boolean>> = {
      new_game_posted: pref.newGamePosted,
      rsvp_changes: pref.rsvpChanges,
      game_confirmed: pref.gameConfirmed,
      day_before_nudge: pref.dayBeforeNudge,
      weekly_recurring_ask: pref.weeklyRecurringAsk,
      attendance_check: pref.attendanceCheck,
    };
    return map[category] ?? true; // waitlist_promoted etc. always allowed
  }

  private msUntilQuietHoursEnd(quietStart: string, quietEnd: string, timeZone: string): number {
    const now = new Date();
    const localMinutes = this.localMinutesOfDay(now, timeZone);
    const startMinutes = this.toMinutes(quietStart);
    const endMinutes = this.toMinutes(quietEnd);

    const inQuietHours =
      startMinutes <= endMinutes
        ? localMinutes >= startMinutes && localMinutes < endMinutes
        : localMinutes >= startMinutes || localMinutes < endMinutes;

    if (!inQuietHours) return 0;

    const minutesUntilEnd =
      localMinutes < endMinutes ? endMinutes - localMinutes : 1440 - localMinutes + endMinutes;
    return minutesUntilEnd * 60_000;
  }

  private localMinutesOfDay(date: Date, timeZone: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    }).formatToParts(date);
    const hour = parseInt(parts.find((p) => p.type === 'hour')!.value, 10) % 24;
    const minute = parseInt(parts.find((p) => p.type === 'minute')!.value, 10);
    return hour * 60 + minute;
  }

  private toMinutes(hhmm: string): number {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  private async log(
    userId: string,
    category: string,
    payload: Record<string, unknown>,
    result: string,
    dedupeKey?: string,
  ) {
    await this.prisma.notificationLog.create({
      data: { userId, category, payload: payload as Prisma.InputJsonValue, result, dedupeKey },
    });
  }
}
