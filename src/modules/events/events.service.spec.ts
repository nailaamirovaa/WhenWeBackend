import { EventsService } from './events.service';

function makeDeps() {
  const prisma = {
    event: { findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    rsvp: { findMany: jest.fn() },
    waitlistEntry: { findMany: jest.fn() },
    membership: { findMany: jest.fn() },
  } as any;

  const authz = {
    requireOrganizer: jest.fn(),
    requireGroup: jest.fn(),
    requireMembership: jest.fn(),
  } as any;
  const entitlementService = { isPro: jest.fn().mockResolvedValue(false) } as any;
  const realtime = { emitToEvent: jest.fn(), emitToGroup: jest.fn() } as any;
  const notifications = { notifyUser: jest.fn() } as any;
  const config = { get: jest.fn().mockReturnValue('http://localhost:3000') } as any;
  const waitlistService = { promoteNext: jest.fn().mockResolvedValue([]) } as any;

  const service = new EventsService(
    prisma,
    authz,
    entitlementService,
    realtime,
    notifications,
    config,
    waitlistService,
  );

  return { service, prisma, authz, entitlementService, realtime, notifications, waitlistService };
}

describe('EventsService', () => {
  describe('computeCounts', () => {
    it('excludes waitlisted members from the going count', async () => {
      const { service, prisma } = makeDeps();
      prisma.rsvp.findMany.mockResolvedValue([
        { membershipId: 'm1', response: 'going' },
        { membershipId: 'm2', response: 'going' },
        { membershipId: 'm3', response: 'maybe' },
        { membershipId: 'm4', response: 'not_going' },
      ]);
      prisma.waitlistEntry.findMany.mockResolvedValue([{ membershipId: 'm2' }]);

      const counts = await service.computeCounts('event_1');

      expect(counts).toEqual({ going: 1, maybe: 1, not_going: 1, waiting: 1 });
    });
  });

  describe('recomputeStatus', () => {
    it('confirms the event once going reaches min_players', async () => {
      const { service, prisma, realtime, notifications } = makeDeps();
      prisma.event.findUnique.mockResolvedValue({
        id: 'event_1',
        groupId: 'group_1',
        status: 'open',
        capacity: null,
        minPlayers: 2,
      });
      prisma.rsvp.findMany.mockResolvedValue([
        { membershipId: 'm1', response: 'going' },
        { membershipId: 'm2', response: 'going' },
      ]);
      prisma.waitlistEntry.findMany.mockResolvedValue([]);
      prisma.membership.findMany.mockResolvedValue([{ userId: 'u1' }, { userId: 'u2' }]);

      await service.recomputeStatus('event_1');

      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: 'event_1' },
        data: { status: 'confirmed' },
      });
      expect(realtime.emitToEvent).toHaveBeenCalledWith(
        'event_1',
        'event.confirmed',
        expect.objectContaining({ going: 2 }),
      );
      expect(notifications.notifyUser).toHaveBeenCalledTimes(2);
    });

    it('drops a confirmed event back to open when going falls below min_players', async () => {
      const { service, prisma, realtime } = makeDeps();
      prisma.event.findUnique.mockResolvedValue({
        id: 'event_1',
        groupId: 'group_1',
        status: 'confirmed',
        capacity: null,
        minPlayers: 2,
      });
      prisma.rsvp.findMany.mockResolvedValue([{ membershipId: 'm1', response: 'going' }]);
      prisma.waitlistEntry.findMany.mockResolvedValue([]);

      await service.recomputeStatus('event_1');

      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: 'event_1' },
        data: { status: 'open' },
      });
      expect(realtime.emitToEvent).toHaveBeenCalledWith(
        'event_1',
        'event.updated',
        expect.objectContaining({ status: 'open' }),
      );
    });

    it('promotes waitlisted members when a capacity slot frees up', async () => {
      const { service, prisma, waitlistService } = makeDeps();
      prisma.event.findUnique.mockResolvedValue({
        id: 'event_1',
        groupId: 'group_1',
        status: 'open',
        capacity: 10,
        minPlayers: null,
      });
      prisma.rsvp.findMany
        .mockResolvedValueOnce([{ membershipId: 'm1', response: 'going' }])
        .mockResolvedValueOnce([
          { membershipId: 'm1', response: 'going' },
          { membershipId: 'm2', response: 'going' },
        ]);
      prisma.waitlistEntry.findMany
        .mockResolvedValueOnce([{ membershipId: 'm2' }])
        .mockResolvedValueOnce([]);

      await service.recomputeStatus('event_1');

      expect(waitlistService.promoteNext).toHaveBeenCalledWith('event_1', 9);
    });

    it('does nothing for cancelled or completed events', async () => {
      const { service, prisma } = makeDeps();
      prisma.event.findUnique.mockResolvedValue({ id: 'event_1', status: 'cancelled' });

      await service.recomputeStatus('event_1');

      expect(prisma.rsvp.findMany).not.toHaveBeenCalled();
      expect(prisma.event.update).not.toHaveBeenCalled();
    });
  });
});
