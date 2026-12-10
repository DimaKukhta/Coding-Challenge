import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import styles from './AppShell.module.css';

export function AppShell({
  children,
  onSignOut,
  signOutPending,
  signOutFailed,
}: {
  children: ReactNode;
  onSignOut?: () => void;
  signOutPending?: boolean;
  signOutFailed?: boolean;
}) {
  return (
    <>
      <header className={styles.header}>
        <div className={styles.bar}>
          {onSignOut ? (
            <Link className={styles.brand} to="/">
              Travel Expenses
            </Link>
          ) : (
            <span className={styles.brand}>Travel Expenses</span>
          )}
          {onSignOut && (
            <Button variant="secondary" onClick={onSignOut} pending={signOutPending}>
              {signOutPending ? 'Signing out…' : 'Sign out'}
            </Button>
          )}
        </div>
      </header>
      <main className={styles.shell}>
        {signOutFailed && <Feedback tone="error">Unable to sign out. Try again.</Feedback>}
        {children}
      </main>
    </>
  );
}
