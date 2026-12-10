import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  addExpense,
  currencies,
  getReportOptions,
  updateExpense,
  type Expense,
  type ExpenseInput,
} from '../../api/reports';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import styles from './ReportForm.module.css';

const expenseSchema = z.object({
  paidOn: z.string().min(1, 'Enter the payment date.'),
  description: z.string().trim().min(1, 'Enter a description.'),
  amount: z
    .string()
    .regex(
      /^(?=.*[1-9])\d{1,12}(?:\.\d{1,2})?$/,
      'Enter a positive amount with up to two decimal places.',
    ),
  currency: z.enum(currencies),
});

export function ExpenseForm({
  token,
  id,
  expense,
  onSaved,
}: {
  token: string;
  id: string;
  expense?: Expense;
  onSaved?: () => void;
}) {
  const client = useQueryClient();
  const options = useQuery({
    queryKey: ['report-options'],
    queryFn: () => getReportOptions(token),
  });
  const fields = useForm<z.infer<typeof expenseSchema>>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      paidOn: expense?.paidOn ?? '',
      description: expense?.description ?? '',
      amount: expense?.amount ?? '',
      currency: expense?.currency ?? 'GBP',
    },
  });
  const save = useMutation({
    mutationFn: (input: ExpenseInput) =>
      expense ? updateExpense(token, id, expense.id, input) : addExpense(token, id, input),
    onSuccess: async () => {
      if (!expense) fields.reset();
      await Promise.all([
        client.invalidateQueries({ queryKey: ['report', id] }),
        client.invalidateQueries({ queryKey: ['report-history', id] }),
      ]);
      onSaved?.();
    },
  });
  const { errors } = fields.formState;
  return (
    <form
      className={styles.fields}
      onSubmit={fields.handleSubmit((input) => {
        if (!save.isPending && options.data) save.mutate(input);
      })}
    >
      <h3>{expense ? 'Edit expense' : 'Add expense'}</h3>
      <Field label="Description" error={errors.description?.message}>
        <input {...fields.register('description')} />
      </Field>
      <Field label="Payment date" error={errors.paidOn?.message}>
        <input type="date" max={options.data?.today} {...fields.register('paidOn')} />
      </Field>
      <div className={styles.expenseFields}>
        <Field label="Amount" error={errors.amount?.message}>
          <input inputMode="decimal" {...fields.register('amount')} />
        </Field>
        <Field label="Currency" error={errors.currency?.message}>
          <select {...fields.register('currency')}>
            {options.data?.currencies.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </Field>
      </div>
      <Button variant="secondary" pending={save.isPending} disabled={!options.data}>
        {save.isPending ? 'Saving expense…' : expense ? 'Save expense' : 'Add expense'}
      </Button>
      {options.isPending && <Feedback tone="status">Loading expense options…</Feedback>}
      {options.isError && <Feedback tone="error">{options.error.message}</Feedback>}
      {save.isError && <Feedback tone="error">{save.error.message}</Feedback>}
    </form>
  );
}
