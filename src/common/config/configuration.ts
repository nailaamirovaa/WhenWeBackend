export default () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  apiBaseUrl:
    process.env.API_BASE_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000',
  webRsvpOrigin: process.env.WEB_RSVP_ORIGIN ?? 'http://localhost:5173',

  database: {
    url: process.env.DATABASE_URL,
  },

  redis: {
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret',
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshTtlDays: parseInt(process.env.JWT_REFRESH_TTL_DAYS ?? '30', 10),
  },

  tokens: {
    memberTokenSecret: process.env.MEMBER_TOKEN_SECRET ?? 'dev-member-token-secret',
    shareTokenSecret: process.env.SHARE_TOKEN_SECRET ?? 'dev-share-token-secret',
  },

  apple: {
    clientId: process.env.APPLE_CLIENT_ID ?? 'com.whenwe.app',
    keysUrl: process.env.APPLE_KEYS_URL ?? 'https://appleid.apple.com/auth/keys',
    issuer: process.env.APPLE_ISSUER ?? 'https://appleid.apple.com',
  },

  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    keysUrl: process.env.GOOGLE_KEYS_URL ?? 'https://www.googleapis.com/oauth2/v3/certs',
  },

  apns: {
    provider: process.env.APNS_PROVIDER ?? 'console',
    keyId: process.env.APNS_KEY_ID,
    teamId: process.env.APNS_TEAM_ID,
    bundleId: process.env.APNS_BUNDLE_ID ?? 'com.whenwe.app',
    privateKeyPath: process.env.APNS_PRIVATE_KEY_PATH,
    production: process.env.APNS_PRODUCTION === 'true',
  },

  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? '60', 10),
  },
});
