import {
  type ArgumentMetadata,
  BadRequestException,
  Injectable,
  ValidationPipe,
} from '@nestjs/common';

@Injectable()
export class StrictJsonBodyPipe extends ValidationPipe {
  constructor() {
    super({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      exceptionFactory: ([error]) =>
        new BadRequestException(
          Object.values(error?.constraints ?? {})[0] ?? 'Invalid request body.',
        ),
    });
  }

  override async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Request body must be an object.');
    }
    // Nest and class-transformer can drop these keys before whitelist validation runs.
    if (
      Object.keys(value).some((key) => key === 'prototype' || Object.hasOwn(Object.prototype, key))
    ) {
      throw new BadRequestException('Request body contains an undeclared field.');
    }
    return super.transform(value, metadata) as Promise<unknown>;
  }
}
