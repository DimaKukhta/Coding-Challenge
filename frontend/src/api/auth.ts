import { api, ApiError, apiNoContent } from './client';

export interface Account {
  id: string;
  email: string;
  role: 'employee' | 'accountant';
  office: 'Europe/London' | 'Europe/Minsk';
}

export interface Session {
  token: string;
  account: Account;
}

interface Credentials {
  email: string;
  password: string;
}

export function signIn(credentials: Credentials) {
  return api<Session>('/auth/sign-in', { method: 'POST', body: JSON.stringify(credentials) });
}

export function getAccount(token: string) {
  return api<Account>('/auth/me', {}, token);
}

export async function signOut(token: string): Promise<void> {
  try {
    await apiNoContent('/auth/sign-out', { method: 'POST' }, token);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
}
