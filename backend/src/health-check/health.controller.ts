import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { buildVersionSetting } from '../config/environment';

@Controller('health')
export class HealthController {
  private readonly buildVersion: string;

  constructor(
    @Inject(DataSource) private readonly database: DataSource,
    config: ConfigService,
  ) {
    this.buildVersion = buildVersionSetting(config);
  }

  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get(['/', 'ready'])
  async ready(): Promise<{ status: 'ok' }> {
    try {
      // Check connectivity without depending on any application table.
      await this.database.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException('The database is unavailable.');
    }
  }

  @Get('version')
  version(): { version: string } {
    return { version: this.buildVersion };
  }
}
