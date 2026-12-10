import { isIP } from 'node:net';
import type { ConfigService } from '@nestjs/config';

export function buildVersionSetting(config: ConfigService): string {
  const configuredVersion = config.get<string>('BUILD_VERSION')?.trim();
  if (configuredVersion) {
    return configuredVersion;
  }
  const { version } = require('../../../package.json') as { version: string };
  return version;
}

export function requiredSetting(config: ConfigService, name: string): string {
  const value = config.get<string>(name);
  if (!value) {
    throw new Error(`${name} is required. Set it in the environment or in the .env file.`);
  }
  return value;
}

export function portSetting(config: ConfigService, name: string, defaultValue?: string): number {
  const value = config.get<string>(name) ?? defaultValue;
  if (value === undefined) {
    throw new Error(`${name} is required. Set it in the environment or in the .env file.`);
  }
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`);
  }
  return port;
}

function positiveIntegerSetting(config: ConfigService, name: string, defaultValue: string): number {
  const value = config.get<string>(name) ?? defaultValue;
  const integer = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(integer) || integer < 1) {
    throw new Error(`${name} must be a positive safe integer.`);
  }
  return integer;
}

export function signInRateLimitSettings(config: ConfigService) {
  return {
    limit: positiveIntegerSetting(config, 'SIGN_IN_RATE_LIMIT', '10'),
    ttl: positiveIntegerSetting(config, 'SIGN_IN_RATE_WINDOW_MS', '60000'),
  };
}

export function trustedProxySetting(config: ConfigService): false | string[] {
  const value = config.get<string>('TRUSTED_PROXY_IPS')?.trim();
  if (!value) return false;

  const addresses = value.split(',').map((address) => address.trim());
  if (addresses.some((address) => !isIP(address) || address.includes('%'))) {
    throw new Error('TRUSTED_PROXY_IPS must be a comma-separated list of IPv4 or IPv6 addresses.');
  }
  return addresses;
}
