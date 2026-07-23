import { NotificationsService } from './notifications.service';

function makeDeps(overrides: { hour: number; quietStart?: string; quietEnd?: string }) {
  const fixedNow = new Date(Date.UTC(2024, 0, 1, overrides.hour, 0, 0));
  jest.useFakeTimers().setSystemTime(fixedNow);

  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', timeZone: 'UTC' }) },
    notificationPreference: {
      upsert: jest.fn().mockResolvedValue({
        newGamePosted: true,
        rsvpChanges: true,
        gameConfirmed: true,
        dayBeforeNudge: true,
        weeklyRecurringAsk: true,
        quietStart: overrides.quietStart ?? '22:00',
        quietEnd: overrides.quietEnd ?? '08:00',
      }),
    },
    pushDevice: {
      findMany: jest.fn().mockResolvedValue([{ id: 'd1', apnsToken: 'tok', bundleEnv: 'sandbox' }]),
    },
    notificationLog: { create: jest.fn() },
  } as any;

  const apnsProvider = { send: jest.fn() };
  const redis = { set: jest.fn().mockResolvedValue('OK') };
  const queue = { add: jest.fn() };

  const service = new NotificationsService(prisma, apnsProvider as any, redis as any, queue as any);
  return { service, prisma, apnsProvider, redis, queue };
}

describe('NotificationsService quiet hours', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends immediately outside quiet hours', async () => {
    const { service, apnsProvider, queue } = makeDeps({ hour: 12 }); // noon UTC, quiet 22:00-08:00
    await service.notifyUser('u1', 'rsvp_changes', { event_id: 'e1', going: 3 });

    expect(apnsProvider.send).toHaveBeenCalledTimes(1);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('defers delivery during quiet hours for a normal category', async () => {
    const { service, apnsProvider, queue } = makeDeps({ hour: 23 }); // 23:00 UTC, inside 22:00-08:00
    await service.notifyUser('u1', 'rsvp_changes', { event_id: 'e1', going: 3 });

    expect(apnsProvider.send).not.toHaveBeenCalled();
    expect(queue.add).toHaveBeenCalledWith(
      'deferred-send',
      expect.objectContaining({ userId: 'u1', category: 'rsvp_changes' }),
      expect.objectContaining({ delay: expect.any(Number) }),
    );
  });

  it('bypasses quiet hours for the time-sensitive game_confirmed category', async () => {
    const { service, apnsProvider, queue } = makeDeps({ hour: 23 });
    await service.notifyUser('u1', 'game_confirmed', { event_id: 'e1' });

    expect(apnsProvider.send).toHaveBeenCalledTimes(1);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('skips sending when the user has disabled that category', async () => {
    const { service, prisma, apnsProvider } = makeDeps({ hour: 12 });
    prisma.notificationPreference.upsert.mockResolvedValue({
      newGamePosted: true,
      rsvpChanges: false,
      gameConfirmed: true,
      dayBeforeNudge: true,
      weeklyRecurringAsk: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });

    await service.notifyUser('u1', 'rsvp_changes', { event_id: 'e1' });

    expect(apnsProvider.send).not.toHaveBeenCalled();
  });
});
