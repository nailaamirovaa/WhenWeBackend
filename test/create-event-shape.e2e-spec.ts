import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Create event payload shape (e2e)', () => {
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

  it('accepts the exact body the iOS client sends and returns it in upcoming', async () => {
    const stamp = Date.now();

    const auth = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `create-shape-${stamp}`, full_name: 'Creator' })
      .expect(200);
    const token = auth.body.tokens.access_token as string;

    const group = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Shape FC', activity_type: 'football' })
      .expect(201);

    const startsAt = new Date(stamp + 3 * 24 * 60 * 60 * 1000)
      .toISOString()
      .replace(/\.\d{3}Z$/, 'Z');

    const created = await request(baseUrl)
      .post(`/api/v1/groups/${group.body.id}/events`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Football',
        starts_at: startsAt,
        time_zone: 'Asia/Baku',
        location_name: 'Neftçi Arena',
        min_players: 8,
        waitlist_enabled: false,
      });

    // eslint-disable-next-line no-console
    console.log('CREATE status:', created.status);
    // eslint-disable-next-line no-console
    console.log('CREATE body:', JSON.stringify(created.body, null, 2));

    expect([200, 201]).toContain(created.status);

    expect(created.body.title).toBe('Football');

    const upcoming = await request(baseUrl)
      .get('/api/v1/events?limit=50')
      .set('Authorization', `Bearer ${token}`);

    // eslint-disable-next-line no-console
    console.log('UPCOMING status:', upcoming.status);
    // eslint-disable-next-line no-console
    const listed = (upcoming.body.data as Array<{ id: string; title: string | null }>)
      .find((e) => e.id === created.body.id);
    expect(listed?.title).toBe('Football');
  });
});
