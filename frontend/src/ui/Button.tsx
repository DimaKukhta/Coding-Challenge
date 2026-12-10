import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import styles from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'destructive';

export function Button({
  className,
  variant = 'primary',
  pending = false,
  disabled,
  ...props
}: ComponentProps<'button'> & { variant?: Variant; pending?: boolean }) {
  return (
    <button
      {...props}
      aria-busy={pending || undefined}
      disabled={disabled || pending}
      className={[styles.button, styles[variant], className].filter(Boolean).join(' ')}
    />
  );
}

export function ButtonLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} className={[styles.button, className].filter(Boolean).join(' ')} />;
}
