export default () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  apiBaseUrl: process.env.API_BASE_URL ?? 'http://localhost:3000',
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

  sms: {
    provider: process.env.SMS_PROVIDER ?? 'console',
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID,
      authToken: process.env.TWILIO_AUTH_TOKEN,
      verifyServiceSid: process.env.TWILIO_VERIFY_SERVICE_SID,
      fromNumber: process.env.TWILIO_FROM_NUMBER,
    },
    otpTtlMinutes: parseInt(process.env.OTP_TTL_MINUTES ?? '10', 10),
    otpMaxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS ?? '5', 10),
    otpResendCooldownSeconds: parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS ?? '30', 10),
  },

  apple: {
    clientId: process.env.APPLE_CLIENT_ID ?? 'com.whenwe.app',
    keysUrl: process.env.APPLE_KEYS_URL ?? 'https://appleid.apple.com/auth/keys',
    issuer: process.env.APPLE_ISSUER ?? 'https://appleid.apple.com',
  },

  apns: {
    provider: process.env.APNS_PROVIDER ?? 'console',
    keyId: process.env.APNS_KEY_ID,
    teamId: process.env.APNS_TEAM_ID,
    bundleId: process.env.APNS_BUNDLE_ID ?? 'com.whenwe.app',
    privateKeyPath: process.env.APNS_PRIVATE_KEY_PATH,
    production: process.env.APNS_PRODUCTION === 'true',
  },

  appStore: {
    issuerId: process.env.APPSTORE_ISSUER_ID,
    keyId: process.env.APPSTORE_KEY_ID,
    privateKeyPath: process.env.APPSTORE_PRIVATE_KEY_PATH,
    bundleId: process.env.APPSTORE_BUNDLE_ID ?? 'com.whenwe.app',
    environment: process.env.APPSTORE_ENVIRONMENT ?? 'Sandbox',
    rootCertsPath: process.env.APPSTORE_ROOT_CERTS_PATH,
    products: {
      proAnnual: process.env.PRODUCT_PRO_ANNUAL ?? 'whenwe.pro.annual',
      proMonthly: process.env.PRODUCT_PRO_MONTHLY ?? 'whenwe.pro.monthly',
      eventPass: process.env.PRODUCT_EVENT_PASS ?? 'whenwe.eventpass',
    },
    trialDays: parseInt(process.env.PRO_TRIAL_DAYS ?? '14', 10),
  },

  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? '60', 10),
  },
});
