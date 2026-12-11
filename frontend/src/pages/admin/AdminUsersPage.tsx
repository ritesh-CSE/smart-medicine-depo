import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService, type AdminUserFilters } from '../../services/accountService';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { SelectField, TextField } from '../../components/ui/FormField';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';
import { roleLabels } from '../../lib/roles';
import { formatRelativeTime } from '../../lib/format';
import { toApiError } from '../../lib/api';
import type { Role, User } from '../../types/api';

const PAGE_SIZE = 10;

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<AdminUserFilters>({ page: 1, pageSize: PAGE_SIZE, search: '', role: '', status: '' });
  const [target, setTarget] = useState<User | null>(null);
  const [reason, setReason] = useState('');

  // Debounce the free-text search.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((f) => (f.search === searchInput ? f : { ...f, search: searchInput, page: 1 })), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['admin-users', filters],
    queryFn: () => adminService.users(filters),
    placeholderData: keepPreviousData,
  });

  const toggle = useMutation({
    mutationFn: ({ id, isActive, reason: why }: { id: number; isActive: boolean; reason?: string }) => adminService.setUserStatus(id, isActive, why),
    onSuccess: (updated) => {
      toast.success(`${updated.name} has been ${updated.isActive ? 'activated' : 'deactivated'}`);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      setTarget(null);
      setReason('');
    },
    onError: (err) => toast.error(toApiError(err).message),
  });

  const meta = data?.meta;

  return (
    <PageContainer>
      <PageHeader title="User management" description="Search accounts and enable or disable access. Disabled users are signed out on their next request." />

      <div className="card mb-4 grid gap-4 p-4 sm:grid-cols-3">
        <TextField label="Search name or email" type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
        <SelectField
          label="Role"
          value={filters.role}
          onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value as Role | '', page: 1 }))}
          options={[{ value: '', label: 'All roles' }, ...(Object.keys(roleLabels) as Role[]).map((r) => ({ value: r, label: roleLabels[r] }))]}
        />
        <SelectField
          label="Status"
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as AdminUserFilters['status'], page: 1 }))}
          options={[
            { value: '', label: 'Any status' },
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Disabled' },
          ]}
        />
      </div>

      {isLoading && <LoadingState label="Loading users…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && data.items.length === 0 && <EmptyState title="No users match these filters" />}
      {data && data.items.length > 0 && (
        <div className={`card overflow-x-auto ${isFetching ? 'opacity-70' : ''}`}>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Last login</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{u.name}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">{roleLabels[u.role]}</td>
                  <td className="px-4 py-3">{u.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{u.lastLoginAt ? formatRelativeTime(u.lastLoginAt) : 'Never'}</td>
                  <td className="px-4 py-3 text-right">
                    {u.id === me?.id ? (
                      <span className="text-xs text-slate-400">You</span>
                    ) : (
                      <button
                        type="button"
                        className={u.isActive ? 'btn-secondary px-3 py-1.5 text-rose-700' : 'btn-secondary px-3 py-1.5'}
                        onClick={() => (u.isActive ? setTarget(u) : toggle.mutate({ id: u.id, isActive: true }))}
                        disabled={toggle.isPending}
                      >
                        {u.isActive ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {meta && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
              <span>
                Page {meta.page} of {meta.totalPages} · {meta.total} users
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary px-3 py-1.5"
                  disabled={meta.page <= 1}
                  onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn-secondary px-3 py-1.5"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(target)}
        title="Disable this account?"
        description={
          <>
            <strong>{target?.name}</strong> ({target?.email}) will be signed out and unable to log in until re-enabled.
          </>
        }
        confirmLabel="Disable account"
        tone="danger"
        busy={toggle.isPending}
        onCancel={() => {
          setTarget(null);
          setReason('');
        }}
        onConfirm={() => target && toggle.mutate({ id: target.id, isActive: false, reason: reason.trim() || undefined })}
      >
        <div className="mt-4">
          <TextField label="Reason (recorded in the audit log)" value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} />
        </div>
      </ConfirmDialog>
    </PageContainer>
  );
}
