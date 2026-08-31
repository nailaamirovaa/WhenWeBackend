import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Group overlap (e2e)', () => {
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

  it('reflects members availability in free_count', async () => {
    const stamp = Date.now();

    const signIn = async (t: string, n: string) => {
      const r = await request(baseUrl)
        .post('/api/v1/auth/apple')
        .send({ identity_token: t, full_name: n })
        .expect(200);
      return r.body.tokens.access_token as string;
    };

    const organizer = await signIn(`overlap-org-${stamp}`, 'Overlap Organizer');

    const group = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${organizer}`)
      .send({ name: 'Overlap FC', activity_type: 'football' })
      .expect(201);
    const groupId = group.body.id as string;
    const inviteCode = group.body.invite_code as string;

    const mkEntries = (freeSlot: { weekday: number; slot: string }) => {
      const out = [];
      for (let weekday = 0; weekday <= 6; weekday++) {
        for (const slot of ['am', 'pm', 'eve']) {
          out.push({
            weekday,
            slot,
            state:
              weekday === freeSlot.weekday && slot === freeSlot.slot ? 'free' : 'busy',
          });
        }
      }
      return out;
    };

    await request(baseUrl)
      .put('/api/v1/users/me/availability')
      .set('Authorization', `Bearer ${organizer}`)
      .send({ entries: mkEntries({ weekday: 1, slot: 'eve' }) })
      .expect(200);

    const member = await signIn(`overlap-member-${stamp}`, 'Overlap Member');
    await request(baseUrl)
      .post(`/api/v1/groups/join/${inviteCode}`)
      .set('Authorization', `Bearer ${member}`)
      .expect(201);

    await request(baseUrl)
      .put('/api/v1/users/me/availability')
      .set('Authorization', `Bearer ${member}`)
      .send({ entries: mkEntries({ weekday: 1, slot: 'eve' }) })
      .expect(200);

    const overlap = await request(baseUrl)
      .get(`/api/v1/groups/${groupId}/overlap`)
      .set('Authorization', `Bearer ${organizer}`)
      .expect(200);

    const cells = overlap.body as Array<{
      weekday: number;
      slot: string;
      free_count: number;
    }>;

    expect(cells).toHaveLength(21);

    const monEve = cells.find((c) => c.weekday === 1 && c.slot === 'eve');
    expect(monEve?.free_count).toBe(2);

    const others = cells.filter((c) => !(c.weekday === 1 && c.slot === 'eve'));
    expect(others.every((c) => c.free_count === 0)).toBe(true);
  });
});
