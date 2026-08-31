import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Group next_event (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppleIdentityService)
      .useClass(FakeAppleIdentityService)
      .compile();

    app = moduleRef.createNestApplication();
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

    await app.init();
    const server = await app.listen(0);
    const address = server.address();
    baseUrl = `http://127.0.0.1:${typeof address === 'string' ? address : address.port}`;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exposes the created event as next_event with counts and member_count', async () => {
    const stamp = Date.now();

    const auth = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `next-event-${stamp}`, full_name: 'Next Event User' })
      .expect(200);
    const token = auth.body.tokens.access_token as string;

    const group = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Next Event FC', activity_type: 'football' })
      .expect(201);
    const groupId = group.body.id as string;

    const before = await request(baseUrl)
      .get('/api/v1/groups')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const groupBefore = (before.body as Array<{ id: string; next_event: unknown }>)
      .find((g) => g.id === groupId);
    expect(groupBefore?.next_event).toBeNull();

    const startsAt = new Date(stamp + 2 * 86_400_000).toISOString();
    const event = await request(baseUrl)
      .post(`/api/v1/groups/${groupId}/events`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Football', starts_at: startsAt, time_zone: 'Asia/Baku', min_players: 8 })
      .expect(201);

    await request(baseUrl)
      .post(`/api/v1/events/${event.body.id}/rsvp`)
      .set('Authorization', `Bearer ${token}`)
      .send({ response: 'going' })
      .expect(200);

    const after = await request(baseUrl)
      .get('/api/v1/groups')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const groupAfter = (after.body as Array<{
      id: string;
      member_count: number;
      next_event: { id: string; title: string; counts: { going: number } } | null;
    }>).find((g) => g.id === groupId);

    expect(groupAfter?.next_event).not.toBeNull();
    expect(groupAfter?.next_event?.id).toBe(event.body.id);
    expect(groupAfter?.next_event?.title).toBe('Football');

    expect(groupAfter?.next_event?.counts?.going).toBe(1);

    expect(groupAfter?.member_count).toBe(1);
  });
});
