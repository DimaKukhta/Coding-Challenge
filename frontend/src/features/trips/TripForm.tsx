import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { createReport, updateReport, type Report, type TripInput } from '../../api/reports';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import styles from './ReportForm.module.css';

const tripSchema = z
  .object({
    destination: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    notes: z.string(),
  })
  .refine((trip) => !trip.startDate || !trip.endDate || trip.startDate <= trip.endDate, {
    path: ['endDate'],
    message: 'End date must be on or after the start date.',
  });

export function TripForm({
  token,
  report,
  onCreated,
}: {
  token: string;
  report?: Report;
  onCreated?: (reportId: string) => void;
}) {
  const client = useQueryClient();
  const fields = useForm({
    resolver: zodResolver(tripSchema),
    defaultValues: {
      destination: report?.destination ?? '',
      startDate: report?.startDate ?? '',
      endDate: report?.endDate ?? '',
      notes: report?.notes ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (trip: TripInput) =>
      report ? updateReport(token, report.id, trip) : createReport(token, trip),
    onSuccess: async (saved) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['trips'] }),
        client.invalidateQueries({ queryKey: ['report', saved.id] }),
        client.invalidateQueries({ queryKey: ['report-history', saved.id] }),
      ]);
      if (!report) onCreated?.(saved.id);
    },
  });
  return (
    <form
      className={styles.fields}
      onSubmit={fields.handleSubmit((trip) => {
        if (!save.isPending) save.mutate(trip);
      })}
    >
      <Field label="Destination">
        <input {...fields.register('destination')} />
      </Field>
      <div className={styles.dateFields}>
        <Field label="Start date">
          <input type="date" {...fields.register('startDate')} />
        </Field>
        <Field label="End date" error={fields.formState.errors.endDate?.message}>
          <input type="date" {...fields.register('endDate')} />
        </Field>
      </div>
      <Field label="Notes">
        <textarea {...fields.register('notes')} />
      </Field>
      <Button variant={report ? 'secondary' : 'primary'} pending={save.isPending}>
        {save.isPending ? 'Saving draft…' : 'Save draft'}
      </Button>
      {save.isSuccess && <Feedback tone="status">Trip details saved.</Feedback>}
      {save.isError && <Feedback tone="error">{save.error.message}</Feedback>}
    </form>
  );
}
