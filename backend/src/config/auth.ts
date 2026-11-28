import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { organization, bearer } from 'better-auth/plugins';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEV_FALLBACK_SECRET =
  'gatiiflow_super_secret_auth_key_2026_very_secure_string_min_32_chars';

function resolveAuthSecret(): string {
  const envSecret = process.env.BETTER_AUTH_SECRET?.trim();
  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    if (!envSecret) {
      throw new Error(
        'FATAL: BETTER_AUTH_SECRET environment variable must be set in production.',
      );
    }
    if (envSecret.length < 32) {
      throw new Error(
        'FATAL: BETTER_AUTH_SECRET must be at least 32 characters long in production.',
      );
    }
    if (
      envSecret === DEV_FALLBACK_SECRET ||
      envSecret.startsWith('dukaflow_super_secret')
    ) {
      throw new Error(
        'FATAL: BETTER_AUTH_SECRET cannot use a default development secret in production.',
      );
    }
    return envSecret;
  }

  return envSecret || DEV_FALLBACK_SECRET;
}

export const auth = betterAuth({
  secret: resolveAuthSecret(),
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:5000',
  database: prismaAdapter(prisma, {
    provider: 'postgresql',
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  plugins: [
    organization({
      allowUserToCreateOrganization: true,
    }),
    bearer(),
  ],
});
