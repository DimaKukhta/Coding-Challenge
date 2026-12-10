import type { Report } from '../../api/reports';
import styles from './ReportStatus.module.css';

export function ReportStatus({ status }: { status: Report['status'] }) {
  return <span className={`${styles.badge} ${styles[status]}`}>{status}</span>;
}
