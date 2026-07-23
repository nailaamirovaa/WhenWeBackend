import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { SMS_PROVIDER } from '../src/modules/auth/sms/sms-provider.interface';
import { FakeSmsProvider } from './fake-sms.provider';
import { RedisIoAdapter } from '../src/modules/realtime/redis-io.adapter';

/**
 * Golden path (§12 acceptance criteria): phone auth -> create group -> create
 * event -> member web RSVP (tokenless) -> realtime counter update -> min
 * reached -> "confirmed" + push queued -> second group blocked with requires_pro.
 *
 * Requires a real Postgres + Redis reachable via DATABASE_URL / REDIS_URL
 * (see .env.example) — point these at a docker-compose stack or Testcontainers-
 * managed containers in CI. Uses randomized phone numbers so it's safe to run
 * against a non-empty database.
 */
describe('Golden path (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let fakeSms: FakeSmsProvider;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SMS_PROVIDER)
      .useClass(FakeSmsProvider)
      .compile();

    app = moduleRef.createNestApplication();
    fakeSms = app.get(SMS_PROVIDER);

    app.setGlobalPrefix('api/v1', {
      exclude: [
        { path: 'w/:shareSlug', method: RequestMethod.GET },
        { path: 'healthz', method: RequestMethod.GET },
        { path: 'readyz', method: RequestMethod.GET },
      ],
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );

    const redisIoAdapter = new RedisIoAdapter(app);
    await redisIoAdapter.connectToRedis();
    app.useWebSocketAdapter(redisIoAdapter);

    await app.init();
    const server = await app.listen(0);
    const address = server.address();
    baseUrl = `http://127.0.0.1:${typeof address === 'string' ? address : address.port}`;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('runs the full golden path', async () => {
    const phone = `+1555${Date.now().toString().slice(-7)}`;

    // 1. Phone auth
    await request(baseUrl).post('/api/v1/auth/phone/start').send({ phone_e164: phone }).expect(200);
    const code = fakeSms.sentCodes.get(phone);
    expect(code).toMatch(/^\d{6}$/);

    const verifyRes = await request(baseUrl)
      .post('/api/v1/auth/phone/verify')
      .send({ phone_e164: phone, code })
      .expect(200);

    const accessToken = verifyRes.body.tokens.access_token as string;
    expect(accessToken).toBeTruthy();
    expect(verifyRes.body.is_new).toBe(true);

    // 2. Create group
    const groupRes = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'E2E Football', activity_type: 'football' })
      .expect(201);
    const groupId = groupRes.body.id as string;

    // 3. Create event requiring 2 players to confirm
    const startsAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const eventRes = await request(baseUrl)
      .post(`/api/v1/groups/${groupId}/events`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ starts_at: startsAt, time_zone: 'UTC', min_players: 2, capacity: 5 })
      .expect(201);
    const eventId = eventRes.body.id as string;
    const shareSlug = eventRes.body.share_slug as string;
    expect(shareSlug).toBeTruthy();

    // 4. Public web page + realtime token
    const webPageRes = await request(baseUrl).get(`/w/${shareSlug}`).expect(200);
    expect(webPageRes.body.counts).toEqual({ going: 0, maybe: 0, not_going: 0, waiting: 0 });
    const realtimeToken = webPageRes.body.realtime_token as string;

    // 5. Subscribe to realtime before RSVPs land
    const socket: Socket = io(`${baseUrl}/realtime`, { auth: { token: realtimeToken } });
    const received: Array<{ name: string; data: any }> = [];
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', reject);
    });
    socket.on('rsvp.updated', (data) => received.push({ name: 'rsvp.updated', data }));
    socket.on('event.confirmed', (data) => received.push({ name: 'event.confirmed', data }));

    // 6. Two tokenless web RSVPs (first responder, then a second to hit min_players)
    await request(baseUrl)
      .post(`/api/v1/public/events/${shareSlug}/rsvp`)
      .send({ name: 'Jordan', response: 'going' })
      .expect(200);

    await request(baseUrl)
      .post(`/api/v1/public/events/${shareSlug}/rsvp`)
      .send({ name: 'Sam', response: 'going' })
      .expect(200);

    // 7. Realtime counter + confirmation should arrive within ~1s
    await new Promise((resolve) => setTimeout(resolve, 1000));
    socket.disconnect();

    expect(received.some((e) => e.name === 'rsvp.updated' && e.data.going === 2)).toBe(true);
    expect(received.some((e) => e.name === 'event.confirmed')).toBe(true);

    // 8. Event is confirmed via the REST read path too
    const eventDetail = await request(baseUrl)
      .get(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(eventDetail.body.status).toBe('confirmed');
    expect(eventDetail.body.counts.going).toBe(2);

    // 9. Second group is blocked behind the Pro paywall
    const secondGroupRes = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Second Group', activity_type: 'poker' })
      .expect(403);
    expect(secondGroupRes.body.error.code).toBe('requires_pro');
    expect(secondGroupRes.body.error.details.paywall_trigger).toBe('second_group');
  }, 30_000);
});
