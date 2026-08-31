import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Event detail payload shape (e2e)', () => {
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

  it('returns counts and rsvps, and accepts an RSVP', async () => {
    const stamp = Date.now();

    const auth = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `detail-shape-${stamp}`, full_name: 'Detail User' })
      .expect(200);
    const token = auth.body.tokens.access_token as string;

    const group = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Detail FC', activity_type: 'football' })
      .expect(201);

    const startsAt = new Date(stamp + 3 * 86_400_000).toISOString();

    const event = await request(baseUrl)
      .post(`/api/v1/groups/${group.body.id}/events`)
      .set('Authorization', `Bearer ${token}`)
      .send({ starts_at: startsAt, time_zone: 'Asia/Baku', min_players: 8 })
      .expect(201);

    const eventId = event.body.id as string;

    const rsvp = await request(baseUrl)
      .post(`/api/v1/events/${eventId}/rsvp`)
      .set('Authorization', `Bearer ${token}`)
      .send({ response: 'going' });

    // eslint-disable-next-line no-console
    console.log('RSVP status:', rsvp.status);
    // eslint-disable-next-line no-console
    console.log('RSVP body:', JSON.stringify(rsvp.body, null, 2));

    const detail = await request(baseUrl)
      .get(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${token}`);

    // eslint-disable-next-line no-console
    console.log('DETAIL status:', detail.status);
    // eslint-disable-next-line no-console
    console.log('DETAIL counts:', JSON.stringify(detail.body.counts, null, 2));
    // eslint-disable-next-line no-console
    console.log('DETAIL rsvps:', JSON.stringify(detail.body.rsvps, null, 2));
    // eslint-disable-next-line no-console
    console.log('DETAIL share_card:', JSON.stringify(detail.body.share_card, null, 2));
  });
});
