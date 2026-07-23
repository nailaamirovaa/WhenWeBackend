import { EntitlementService } from './entitlement.service';

function makePrismaMock() {
  return {
    subscription: { findFirst: jest.fn() },
    event: { findUnique: jest.fn() },
    eventPass: { findFirst: jest.fn() },
    group: { count: jest.fn() },
    user: { update: jest.fn() },
  } as any;
}

describe('EntitlementService', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let service: EntitlementService;

  beforeEach(() => {
    prisma = makePrismaMock();
    service = new EntitlementService(prisma);
  });

  describe('isPro', () => {
    it('returns true when an active/trial/grace subscription is not expired', async () => {
      prisma.subscription.findFirst.mockResolvedValue({ id: 'sub_1' });
      await expect(service.isPro('user_1')).resolves.toBe(true);
      expect(prisma.subscription.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'user_1',
            status: { in: ['trial', 'active', 'grace'] },
          }),
        }),
      );
    });

    it('returns false when no matching subscription exists', async () => {
      prisma.subscription.findFirst.mockResolvedValue(null);
      await expect(service.isPro('user_1')).resolves.toBe(false);
    });
  });

  describe('eventUnlocked', () => {
    it('returns false when the event does not exist', async () => {
      prisma.event.findUnique.mockResolvedValue(null);
      await expect(service.eventUnlocked('missing_event')).resolves.toBe(false);
    });

    it('returns true when the group owner is Pro, without checking for an event pass', async () => {
      prisma.event.findUnique.mockResolvedValue({ group: { ownerId: 'owner_1' } });
      prisma.subscription.findFirst.mockResolvedValue({ id: 'sub_1' });

      await expect(service.eventUnlocked('event_1')).resolves.toBe(true);
      expect(prisma.eventPass.findFirst).not.toHaveBeenCalled();
    });

    it('falls back to a valid event pass when the owner is not Pro', async () => {
      prisma.event.findUnique.mockResolvedValue({ group: { ownerId: 'owner_1' } });
      prisma.subscription.findFirst.mockResolvedValue(null);
      prisma.eventPass.findFirst.mockResolvedValue({ id: 'pass_1' });

      await expect(service.eventUnlocked('event_1')).resolves.toBe(true);
    });

    it('returns false when the owner is not Pro and there is no valid event pass', async () => {
      prisma.event.findUnique.mockResolvedValue({ group: { ownerId: 'owner_1' } });
      prisma.subscription.findFirst.mockResolvedValue(null);
      prisma.eventPass.findFirst.mockResolvedValue(null);

      await expect(service.eventUnlocked('event_1')).resolves.toBe(false);
    });
  });

  describe('activeGroupCount', () => {
    it('counts only non-archived, non-deleted groups owned by the user', async () => {
      prisma.group.count.mockResolvedValue(1);
      await expect(service.activeGroupCount('user_1')).resolves.toBe(1);
      expect(prisma.group.count).toHaveBeenCalledWith({
        where: { ownerId: 'user_1', archivedAt: null, deletedAt: null },
      });
    });
  });
});
