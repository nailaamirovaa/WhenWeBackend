import { EntitlementService } from './entitlement.service';

function makePrismaMock() {
  return {
    user: { findUnique: jest.fn() },
    group: { count: jest.fn() },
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
    it('returns true when the user has isPro set', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user_1', isPro: true });
      await expect(service.isPro('user_1')).resolves.toBe(true);
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 'user_1' } });
    });

    it('returns false when the user has isPro false', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user_1', isPro: false });
      await expect(service.isPro('user_1')).resolves.toBe(false);
    });

    it('returns false when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.isPro('missing_user')).resolves.toBe(false);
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
