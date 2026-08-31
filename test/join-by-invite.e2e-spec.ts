import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Join by invite code (e2e)', () => {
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

  const signIn = async (token: string, fullName: string) => {
    const res = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: token, full_name: fullName })
      .expect(200);
    return res.body.tokens.access_token as string;
  };

  it('lets an invited user join, and is idempotent', async () => {
    const stamp = Date.now();

    const organizerToken = await signIn(`join-organizer-${stamp}`, 'Invite Organizer');

    const groupRes = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({ name: 'Invite Test FC', activity_type: 'football' })
      .expect(201);

    const groupId = groupRes.body.id as string;
    const inviteCode = groupRes.body.invite_code as string;
    expect(inviteCode).toBeTruthy();

    const preview = await request(baseUrl)
      .get(`/api/v1/groups/join/${inviteCode}`)
      .expect(200);

    expect(preview.body.id).toBe(groupId);
    expect(preview.body.name).toBe('Invite Test FC');
    const membersBefore = preview.body.member_count as number;

    await request(baseUrl)
      .post(`/api/v1/groups/join/${inviteCode}`)
      .expect(401);

    const joinerToken = await signIn(`join-member-${stamp}`, 'Invited Member');

    const joined = await request(baseUrl)
      .post(`/api/v1/groups/join/${inviteCode}`)
      .set('Authorization', `Bearer ${joinerToken}`)
      .expect(201);

    expect(joined.body.group_id ?? joined.body.groupId).toBe(groupId);

    const list = await request(baseUrl)
      .get('/api/v1/groups')
      .set('Authorization', `Bearer ${joinerToken}`)
      .expect(200);

    const ids = (list.body as Array<{ id: string }>).map((g) => g.id);
    expect(ids).toContain(groupId);

    const previewAfter = await request(baseUrl)
      .get(`/api/v1/groups/join/${inviteCode}`)
      .expect(200);
    expect(previewAfter.body.member_count).toBe(membersBefore + 1);

    const again = await request(baseUrl)
      .post(`/api/v1/groups/join/${inviteCode}`)
      .set('Authorization', `Bearer ${joinerToken}`)
      .expect(201);

    expect(again.body.id).toBe(joined.body.id);

    const previewFinal = await request(baseUrl)
      .get(`/api/v1/groups/join/${inviteCode}`)
      .expect(200);
    expect(previewFinal.body.member_count).toBe(membersBefore + 1);
  });

  it('404s an unknown invite code', async () => {
    const token = await signIn(`join-unknown-${Date.now()}`, 'Nobody');

    await request(baseUrl).get('/api/v1/groups/join/nope-not-real').expect(404);

    await request(baseUrl)
      .post('/api/v1/groups/join/nope-not-real')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });
});
