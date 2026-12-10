import type { ReactNode } from 'react';
import styles from './Feedback.module.css';

export function Feedback({ children, tone }: { children: ReactNode; tone: 'error' | 'status' }) {
  return (
    <p
      className={tone === 'error' ? styles.error : styles.status}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {children}
    </p>
  );
}
