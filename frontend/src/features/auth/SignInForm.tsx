import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { signIn as signInRequest, type Session } from '../../api/auth';
import { ApiError } from '../../api/client';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import styles from './SignInForm.module.css';

export function SignInForm({ onSignIn }: { onSignIn: (session: Session) => void }) {
  const signIn = useMutation({
    mutationFn: signInRequest,
    onSuccess: onSignIn,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signIn.isPending) return;
    const data = new FormData(event.currentTarget);
    // Both fields are text controls, so their FormData values cannot be files.
    const email = data.get('email') as string | null;
    const password = data.get('password') as string | null;
    signIn.mutate({ email: String(email), password: String(password) });
  }
  return (
    <form onSubmit={submit} className={styles.form}>
      <h1>Sign in</h1>
      <Field label="Email">
        <input name="email" type="email" autoComplete="username" required />
      </Field>
      <Field label="Password">
        <input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button pending={signIn.isPending}>{signIn.isPending ? 'Signing in…' : 'Sign in'}</Button>
      {signIn.isError && (
        <Feedback tone="error">
          {signIn.error instanceof ApiError && signIn.error.status === 401
            ? 'Check your email and password.'
            : 'Unable to sign in. Try again.'}
        </Feedback>
      )}
    </form>
  );
}
