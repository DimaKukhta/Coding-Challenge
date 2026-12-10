import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  downloadReceipt,
  removeReceipt,
  uploadReceipt,
  type Expense,
  type Receipt,
} from '../../api/reports';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import { prepareReceipt } from './prepareReceipt';
import styles from './Expenses.module.css';
import workspace from './Workspace.module.css';

export function ExpenseReceipts({
  expense,
  reportId,
  token,
  editable,
}: {
  expense: Expense;
  reportId: string;
  token: string;
  editable: boolean;
}) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['report', reportId] }),
      queryClient.invalidateQueries({ queryKey: ['report-history', reportId] }),
    ]);
  const upload = useMutation({
    mutationFn: async ({ file, receiptId }: { file: File; receiptId?: string }) =>
      uploadReceipt(token, reportId, expense.id, await prepareReceipt(file), file.name, receiptId),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeReceipt(token, reportId, expense.id, id),
    onSuccess: refresh,
  });
  const download = useMutation({
    mutationFn: async ({ id, originalName }: Receipt) => {
      const blob = await downloadReceipt(token, reportId, expense.id, id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = originalName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const busy = upload.isPending || remove.isPending || download.isPending;
  if (!editable && !expense.receipts.length) return null;

  function fileInput(label: string, receiptId?: string) {
    return (
      <Field
        label={label}
        error={upload.variables?.receiptId === receiptId ? upload.error?.message : undefined}
      >
        <input
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          disabled={busy || (!receiptId && expense.receipts.length >= 5)}
          onChange={(event) => {
            const [file] = event.currentTarget.files ?? [];
            event.currentTarget.value = '';
            if (file && !busy) {
              remove.reset();
              download.reset();
              upload.mutate({ file, receiptId });
            }
          }}
        />
      </Field>
    );
  }

  return (
    <div className={styles.receiptSection}>
      <h4>Receipts</h4>
      {expense.receipts.length > 0 && (
        <ul className={styles.receipts} role="list" aria-label="Receipts">
          {expense.receipts.map((receipt) => (
            <li key={receipt.id}>
              <div className={workspace.actions}>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    upload.reset();
                    remove.reset();
                    download.mutate(receipt);
                  }}
                >
                  Download {receipt.originalName}
                </Button>
              </div>
              {editable && (
                <>
                  {fileInput(`Replace ${receipt.originalName}`, receipt.id)}
                  <div className={workspace.actions}>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => {
                        if (!busy && window.confirm(`Remove receipt “${receipt.originalName}”?`)) {
                          upload.reset();
                          download.reset();
                          remove.mutate(receipt.id);
                        }
                      }}
                    >
                      Remove {receipt.originalName}
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && fileInput(`Add receipt for ${expense.description}`)}
      {editable && expense.receipts.length >= 5 && (
        <p>Each expense can have up to five receipts.</p>
      )}
      {upload.isPending && <Feedback tone="status">Uploading receipt…</Feedback>}
      {remove.isPending && <Feedback tone="status">Removing receipt…</Feedback>}
      {download.isPending && <Feedback tone="status">Downloading receipt…</Feedback>}
      {remove.error && <Feedback tone="error">{remove.error.message}</Feedback>}
      {download.error && <Feedback tone="error">{download.error.message}</Feedback>}
    </div>
  );
}
