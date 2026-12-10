import 'reflect-metadata';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { ConfigService } from '@nestjs/config';
import { DataSource, QueryFailedError } from 'typeorm';
import { databaseOptions } from '../database/options';
import {
  AccountInputError,
  createAccount,
  parseEmail,
  parsePassword,
  type AccountDetails,
} from './accounts';

function commandAccount(args: string[]): AccountDetails {
  const usage =
    'Specify --email <address> --role <employee|accountant> --office <Europe/London|Europe/Minsk>.';
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        email: { type: 'string' },
        role: { type: 'string' },
        office: { type: 'string' },
      },
    }));
  } catch {
    throw new AccountInputError(usage);
  }
  const { email, role, office } = values;
  if (email === undefined || role === undefined || office === undefined) {
    throw new AccountInputError(usage);
  }
  if (role !== 'employee' && role !== 'accountant') {
    throw new AccountInputError('Role must be employee or accountant.');
  }
  if (office !== 'Europe/London' && office !== 'Europe/Minsk') {
    throw new AccountInputError('Office must be Europe/London or Europe/Minsk.');
  }
  return { email: parseEmail(email, '--email'), role, office };
}

async function readPassword(): Promise<string> {
  const input = process.stdin;
  const terminal = Boolean(input.isTTY);
  // readline handles terminal editing, while its echo goes to a private sink.
  const output = new Writable({ write: (_chunk, _encoding, done) => done() });
  const lines = createInterface({ input, output, terminal });
  if (terminal) {
    process.stderr.write('Password: ');
  }
  try {
    const [password] = await new Promise<[string?]>((resolve, reject) => {
      lines.once('line', (line) => resolve([line]));
      lines.once('close', () => resolve([]));
      lines.once('SIGINT', () => lines.close());
      lines.once('error', reject);
    });
    return parsePassword(password ?? '', 'Enter the password via standard input.');
  } finally {
    lines.close();
    if (terminal) {
      process.stderr.write('\n');
    }
  }
}

async function main(): Promise<void> {
  const account = commandAccount(process.argv.slice(2));
  const database = new DataSource(databaseOptions(new ConfigService()));
  const password = await readPassword();
  await database.initialize();
  try {
    await createAccount(database.manager, { ...account, password });
    console.log('Account created.');
  } finally {
    await database.destroy();
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error && !(error instanceof QueryFailedError)
      ? error.message
      : 'Could not create the account. Check the PostgreSQL connection and migrations.';
  console.error(message);
  process.exitCode = 1;
});
