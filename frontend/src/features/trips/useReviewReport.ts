import { useMutation, useQueryClient } from '@tanstack/react-query';
import { reviewReport, type ReviewAction } from '../../api/reports';

export function useReviewReport(token: string, id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      action,
      revision,
      reason,
    }: {
      action: ReviewAction;
      revision: number;
      reason?: string;
    }) => reviewReport(token, id, action, revision, reason),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['report', id] }),
        client.invalidateQueries({ queryKey: ['report-history', id] }),
        client.invalidateQueries({ queryKey: ['trips'] }),
        client.invalidateQueries({ queryKey: ['archived-draft-comments'] }),
      ]);
    },
  });
}
