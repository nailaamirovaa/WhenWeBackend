import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Availability save (e2e)', () => {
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

  it('saves all 21 slots and reads them back', async () => {
    const auth = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `availability-${Date.now()}`, full_name: 'Availability User' })
      .expect(200);
    const token = auth.body.tokens.access_token as string;

    const slots = ['am', 'pm', 'eve'];
    const states = ['free', 'maybe', 'busy'];
    const entries = [];
    for (let weekday = 0; weekday <= 6; weekday++) {
      for (let s = 0; s < slots.length; s++) {
        entries.push({
          weekday,
          slot: slots[s],
          state: states[(weekday + s) % states.length],
        });
      }
    }
    expect(entries).toHaveLength(21);

    await request(baseUrl)
      .put('/api/v1/users/me/availability')
      .set('Authorization', `Bearer ${token}`)
      .send({ entries })
      .expect(200);

    const read = await request(baseUrl)
      .get('/api/v1/users/me/availability')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const saved = (Array.isArray(read.body) ? read.body : read.body.entries) as Array<{
      weekday: number;
      slot: string;
      state: string;
    }>;

    expect(saved).toHaveLength(21);

    const monEve = saved.find((e) => e.weekday === 1 && e.slot === 'eve');
    const expected = entries.find((e) => e.weekday === 1 && e.slot === 'eve');
    expect(monEve?.state).toBe(expected!.state);
  });

  it('404s the POST the client was previously sending', async () => {
    const auth = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `availability-post-${Date.now()}`, full_name: 'Post User' })
      .expect(200);
    const token = auth.body.tokens.access_token as string;

    await request(baseUrl)
      .post('/api/v1/users/me/availability')
      .set('Authorization', `Bearer ${token}`)
      .send({ entries: [] })
      .expect(404);
  });
});
