import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react';
import { notificationService } from '../services/accountService';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../components/ui/States';
import { Badge } from '../components/ui/Badge';
import { useToast } from '../components/ui/Toast';
import { formatRelativeTime } from '../lib/format';
import { toApiError } from '../lib/api';
import type { NotificationType } from '../types/api';

const typeLabels: Record<NotificationType, string> = {
  STOCK_UPDATED: 'Stock updated',
  AVAILABILITY_CHANGED: 'Availability',
  SHORTAGE_RISK: 'Shortage risk',
  APPROVAL_STATUS: 'Approval',
  RESTOCK_NEEDED: 'Restock needed',
  SYSTEM: 'System',
};

export function NotificationsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['notifications', 'list', page, unreadOnly],
    queryFn: () => notificationService.list({ page, pageSize: 15, unreadOnly }),
    placeholderData: keepPreviousData,
  });

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const markOne = useMutation({ mutationFn: notificationService.markRead, onSuccess: refresh, onError: (e) => toast.error(toApiError(e).message) });
  const markAll = useMutation({
    mutationFn: notificationService.markAllRead,
    onSuccess: (result) => {
      toast.success(result.updated ? `Marked ${result.updated} as read` : 'Nothing to mark');
      refresh();
    },
    onError: (e) => toast.error(toApiError(e).message),
  });

  return (
    <PageContainer>
      <PageHeader
        title="Notifications"
        description={data ? `${data.meta.unreadCount} unread` : undefined}
        actions={
          <button type="button" className="btn-secondary" onClick={() => markAll.mutate()} disabled={markAll.isPending || !data?.meta.unreadCount}>
            <CheckCheck className="h-4 w-4" aria-hidden /> Mark all read
          </button>
        }
      />
      <label className="mb-4 inline-flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-slate-300 text-teal-600"
          checked={unreadOnly}
          onChange={(e) => {
            setUnreadOnly(e.target.checked);
            setPage(1);
          }}
        />
        Show unread only
      </label>

      {isLoading && <LoadingState label="Loading notifications…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && data.items.length === 0 && <EmptyState title={unreadOnly ? 'No unread notifications' : 'No notifications yet'} />}
      {data && data.items.length > 0 && (
        <ul className="card divide-y divide-slate-100">
          {data.items.map((n) => (
            <li key={n.id} className={`flex items-start justify-between gap-4 px-5 py-4 ${n.isRead ? '' : 'bg-teal-50/40'}`}>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`font-medium ${n.isRead ? 'text-slate-700' : 'text-navy-900'}`}>{n.title}</p>
                  <Badge tone={n.type === 'SHORTAGE_RISK' || n.type === 'RESTOCK_NEEDED' ? 'amber' : 'slate'}>{typeLabels[n.type]}</Badge>
                </div>
                <p className="mt-1 text-sm text-slate-600">{n.message}</p>
                <p className="mt-1 text-xs text-slate-500">{formatRelativeTime(n.createdAt)}</p>
              </div>
              {!n.isRead && (
                <button type="button" className="btn-secondary shrink-0 px-3 py-1.5 text-xs" onClick={() => markOne.mutate(n.id)} disabled={markOne.isPending}>
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && data.meta.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
          <span>
            Page {data.meta.page} of {data.meta.totalPages}
          </span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary px-3 py-1.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5" disabled={page >= data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
