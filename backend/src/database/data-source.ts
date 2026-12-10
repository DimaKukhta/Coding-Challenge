import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { databaseOptions } from './options';

export default new DataSource(databaseOptions(new ConfigService()));
