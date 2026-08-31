import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppleIdentityService } from '../src/modules/auth/apple/apple-identity.service';
import { FakeAppleIdentityService } from './fake-identity.service';

describe('Web RSVP page (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let shareSlug: string;
  let eventId: string;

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

    const stamp = Date.now();
    const auth = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `webpage-${stamp}`, full_name: 'Page Organizer' })
      .expect(200);
    const token = auth.body.tokens.access_token as string;

    const group = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Monday Football', activity_type: 'football' })
      .expect(201);

    const event = await request(baseUrl)
      .post(`/api/v1/groups/${group.body.id}/events`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Monday Football',
        starts_at: new Date(stamp + 3 * 86_400_000).toISOString(),
        time_zone: 'Asia/Baku',
        location_name: 'Neftçi Arena, Field 2',
        min_players: 8,
        capacity: 10,
      })
      .expect(201);

    shareSlug = event.body.share_slug;
    eventId = event.body.id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('serves an HTML page to a browser', async () => {
    const res = await request(baseUrl)
      .get(`/w/${shareSlug}`)
      .set('Accept', 'text/html')
      .expect(200);

    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('<!DOCTYPE html>');

    expect(res.text).toContain('Monday Football');
    expect(res.text).toContain('Neftçi Arena, Field 2');

    expect(res.text).toContain('data-r="going"');
    expect(res.text).toContain('data-r="maybe"');
    expect(res.text).toContain('data-r="not_going"');

    const script = await request(baseUrl).get('/w/rsvp.js').expect(200);
    expect(script.text).toContain('/api/v1/public/events/');
  });

  it('still returns JSON to non-browser clients', async () => {
    const res = await request(baseUrl)
      .get(`/w/${shareSlug}`)
      .set('Accept', 'application/json')
      .expect(200);

    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.id).toBe(eventId);
    expect(res.body.counts).toBeDefined();
  });

  it('accepts an RSVP from the page and updates the counts', async () => {
    const agent = request.agent(baseUrl);

    const first = await agent
      .post(`/api/v1/public/events/${shareSlug}/rsvp`)
      .send({ name: 'Emin', response: 'going' })
      .expect(200);

    expect(first.body.counts.going).toBe(1);
    expect(first.body.member_token).toBeTruthy();

    const second = await agent
      .post(`/api/v1/public/events/${shareSlug}/rsvp`)
      .send({ name: 'Emin', response: 'maybe' })
      .expect(200);

    expect(second.body.counts.going).toBe(0);
    expect(second.body.counts.maybe).toBe(1);

    await request(baseUrl)
      .post(`/api/v1/public/events/${shareSlug}/rsvp`)
      .send({ name: 'Farid', response: 'going' })
      .expect(200);

    const page = await request(baseUrl)
      .get(`/w/${shareSlug}`)
      .set('Accept', 'application/json')
      .expect(200);

    expect(page.body.counts.going).toBe(1);
    expect(page.body.counts.maybe).toBe(1);
  });

  it('escapes event text rather than injecting it', async () => {
    const stamp = Date.now();
    const auth = await request(baseUrl)
      .post('/api/v1/auth/apple')
      .send({ identity_token: `xss-${stamp}`, full_name: 'XSS Organizer' })
      .expect(200);
    const token = auth.body.tokens.access_token as string;

    const group = await request(baseUrl)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Safe Group', activity_type: 'football' })
      .expect(201);

    const nasty = '<script>alert(1)</script>';
    const event = await request(baseUrl)
      .post(`/api/v1/groups/${group.body.id}/events`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: nasty,
        starts_at: new Date(stamp + 86_400_000).toISOString(),
        time_zone: 'Asia/Baku',
      })
      .expect(201);

    const res = await request(baseUrl)
      .get(`/w/${event.body.share_slug}`)
      .set('Accept', 'text/html')
      .expect(200);

    expect(res.text).not.toContain(nasty);
    expect(res.text).toContain('&lt;script&gt;');
  });

  it('serves the page script as a same-origin file the CSP allows', async () => {
    const page = await request(baseUrl)
      .get(`/w/${shareSlug}`)
      .set('Accept', 'text/html')
      .expect(200);

    expect(page.text).not.toMatch(/<script>\s*\(function/);
    expect(page.text).toContain('<script src="/w/rsvp.js"');

    const csp = String(page.headers['content-security-policy'] ?? '');
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('upgrade-insecure-requests');

    const script = await request(baseUrl).get('/w/rsvp.js').expect(200);
    expect(script.headers['content-type']).toContain('javascript');
    expect(script.text).toContain("data-slug");
  });

  it('sets a cookie the browser will accept over plain http', async () => {
    const res = await request(baseUrl)
      .post(`/api/v1/public/events/${shareSlug}/rsvp`)
      .send({ name: 'Cookie Tester', response: 'going' })
      .expect(200);

    const setCookie = String(res.headers['set-cookie'] ?? '');
    expect(setCookie).toContain('whenwe_member_token');
    expect(setCookie).not.toMatch(/;\s*Secure/i);

    const secure = await request(baseUrl)
      .post(`/api/v1/public/events/${shareSlug}/rsvp`)
      .set('X-Forwarded-Proto', 'https')
      .send({ name: 'Cookie Tester', response: 'going' })
      .expect(200);

    expect(String(secure.headers['set-cookie'] ?? '')).toMatch(/;\s*Secure/i);
  });
});
