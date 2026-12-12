import { ConfigService } from '@nestjs/config';

const DEV_FALLBACK_SECRET = 'inventaris-dev-jwt-secret-change-in-env';

export function resolveJwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET');
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (config.get<string>('NODE_ENV') === 'production') {
    throw new Error(
      'JWT_SECRET environment variable is required in production',
    );
  }
  return DEV_FALLBACK_SECRET;
}
