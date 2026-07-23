import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotFoundException } from '../../common/errors/app.exception';
import { MemberTokenService } from '../../common/tokens/member-token.service';
import { SignedTokenService } from '../../common/tokens/signed-token.service';
import { EventsService } from '../events/events.service';
import { RsvpService } from '../rsvp/rsvp.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { PublicRsvpDto } from './dto/public-rsvp.dto';
import { InstallIntentDto } from './dto/install-intent.dto';

const REALTIME_TOKEN_TTL_SECONDS = 30 * 60;

@Injectable()
export class WebService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly rsvpService: RsvpService,
    private readonly memberTokenService: MemberTokenService,
    private readonly signedTokenService: SignedTokenService,
    private readonly analyticsService: AnalyticsService,
  ) {}

  async getPublicEvent(shareSlug: string) {
    const event = await this.findEventBySlug(shareSlug);
    const counts = await this.eventsService.computeCounts(event.id);
    const group = await this.prisma.group.findUnique({ where: { id: event.groupId } });

    return {
      id: event.id,
      title: event.title,
      activity_type: event.activityType,
      starts_at: event.startsAt,
      time_zone: event.timeZone,
      duration_min: event.durationMin,
      location_name: event.locationName,
      location_address: event.locationAddress,
      status: event.status,
      capacity: event.capacity,
      counts,
      group: group ? { name: group.name, emoji: group.emoji } : null,
      share_card: this.eventsService.shareCardPayload(event),
      realtime_token: this.signedTokenService.sign(
        { event_id: event.id },
        REALTIME_TOKEN_TTL_SECONDS,
      ),
    };
  }

  async submitRsvp(shareSlug: string, dto: PublicRsvpDto, incomingMemberToken?: string) {
    const event = await this.findEventBySlug(shareSlug);
    const tokenToVerify = dto.member_token ?? incomingMemberToken;

    let membershipId: string | undefined;
    if (tokenToVerify) {
      try {
        const payload = this.memberTokenService.verify(tokenToVerify);
        if (payload.event_id === event.id) {
          const membership = await this.prisma.membership.findUnique({
            where: { id: payload.membership_id },
          });
          if (membership && membership.status === 'active') {
            membershipId = membership.id;
          }
        }
      } catch {
        // fall through — treat as a first-time responder
      }
    }

    if (!membershipId) {
      const membership = await this.prisma.membership.create({
        data: {
          groupId: event.groupId,
          displayName: dto.name,
          role: 'member',
          joinedVia: 'link',
        },
      });
      membershipId = membership.id;
    }

    const rsvp = await this.rsvpService.upsertRsvp(
      event.id,
      membershipId,
      dto.response,
      dto.guest_count ?? 0,
      'web',
    );

    const memberToken = this.memberTokenService.sign({
      membership_id: membershipId,
      event_id: event.id,
      group_id: event.groupId,
    });

    const counts = await this.eventsService.computeCounts(event.id);
    return { rsvp, member_token: memberToken, counts };
  }

  async logInstallIntent(shareSlug: string, dto: InstallIntentDto) {
    const event = await this.findEventBySlug(shareSlug);
    await this.analyticsService.ingest(undefined, {
      name: 'install_intent',
      props: { share_slug: shareSlug, event_id: event.id, source: dto.source ?? 'web_rsvp' },
      client_ts: new Date().toISOString(),
    });
    return { logged: true };
  }

  private async findEventBySlug(shareSlug: string) {
    const event = await this.prisma.event.findUnique({ where: { shareSlug } });
    if (!event || event.deletedAt) throw new NotFoundException('Event');
    return event;
  }
}
