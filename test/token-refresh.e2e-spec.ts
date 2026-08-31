import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Token refresh (e2e)', () => {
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

  it('exchanges a refresh token for a usable access token', async () => {
    const authRes = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `refresh-${Date.now()}`, full_name: 'Refresh User' })
      .expect(200);

    const refreshToken = authRes.body.tokens.refresh_token as string;
    expect(refreshToken).toBeTruthy();

    const refreshed = await request(baseUrl)
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: refreshToken })
      .expect(200);

    expect(typeof refreshed.body.access_token).toBe('string');
    expect(refreshed.body.access_token.length).toBeGreaterThan(0);
    expect(typeof refreshed.body.expires_in).toBe('number');

    const me = await request(baseUrl)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${refreshed.body.access_token}`)
      .expect(200);

    expect(me.body.id).toBeTruthy();
  });

  it('rejects a malformed refresh token with 401', async () => {
    await request(baseUrl)
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: 'not-a-real-token' })
      .expect(401);
  });
});
