import { Fragment, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { adminOpsService, type AuditFilters } from '../../services/adminOpsService';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { roleLabels } from '../../lib/roles';
import { formatDateTime } from '../../lib/format';

export function AdminAuditPage() {
  const [filters, setFilters] = useState<AuditFilters>({ page: 1, pageSize: 25 });
  const [expanded, setExpanded] = useState<number | null>(null);
  const facets = useQuery({ queryKey: ['audit-facets'], queryFn: adminOpsService.auditFacets });
  const logs = useQuery({ queryKey: ['audit-logs', filters], queryFn: () => adminOpsService.auditLogs(filters), placeholderData: keepPreviousData });

  const set = (patch: Partial<AuditFilters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  // Date inputs give local days; send the whole local day as a range.
  const dayStart = (d: string) => (d ? new Date(`${d}T00:00:00`).toISOString() : undefined);
  const dayEnd = (d: string) => (d ? new Date(`${d}T23:59:59.999`).toISOString() : undefined);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  return (
    <PageContainer>
      <PageHeader title="Audit log" description="Registrations, stock and bed changes, approvals, predictions and admin actions, newest first. The log is read-only." />
      <div className="card p-5">
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="text-xs font-medium text-slate-600">
            Action
            <select value={filters.action ?? ''} onChange={(e) => set({ action: e.target.value || undefined })} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">All actions</option>
              {facets.data?.actions.map((a) => <option key={a.value} value={a.value}>{a.value} ({a.count})</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Entity
            <select value={filters.entityType ?? ''} onChange={(e) => set({ entityType: e.target.value || undefined })} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">All entities</option>
              {facets.data?.entityTypes.map((a) => <option key={a.value} value={a.value}>{a.value} ({a.count})</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Entity id
            <input value={filters.entityId ?? ''} onChange={(e) => set({ entityId: e.target.value.trim() || undefined })} className="mt-1 block w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">
            From
            <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); set({ from: dayStart(e.target.value) }); }} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">
            To
            <input type="date" value={to} onChange={(e) => { setTo(e.target.value); set({ to: dayEnd(e.target.value) }); }} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
        </div>
        {logs.isLoading && <LoadingState />}
        {logs.isError && <ErrorState message={logs.error.message} onRetry={() => void logs.refetch()} />}
        {logs.data && logs.data.items.length === 0 && <div className="mt-4"><EmptyState title="No audit entries match" /></div>}
        {logs.data && logs.data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">When</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Entity</th>
                  <th className="py-2 pr-4">Actor</th>
                  <th className="py-2 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.data.items.map((row) => (
                  <Fragment key={row.id}>
                    <tr>
                      <td className="whitespace-nowrap py-2 pr-4 text-xs text-slate-600">{formatDateTime(row.createdAt)}</td>
                      <td className="py-2 pr-4 font-mono text-xs font-semibold text-navy-700">{row.action}</td>
                      <td className="py-2 pr-4 text-xs">{row.entityType}{row.entityId ? ` #${row.entityId}` : ''}</td>
                      <td className="py-2 pr-4 text-xs">{row.actor ? `${row.actor.name} (${roleLabels[row.actor.role]})` : 'System / anonymous'}</td>
                      <td className="py-2 text-right">
                        {row.details != null && (
                          <button type="button" className="text-xs font-medium text-teal-700 hover:underline" aria-expanded={expanded === row.id} onClick={() => setExpanded(expanded === row.id ? null : row.id)}>
                            {expanded === row.id ? 'Hide' : 'Show'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {expanded === row.id && (
                      <tr>
                        <td colSpan={5} className="bg-slate-50 px-3 py-2">
                          <pre className="overflow-x-auto whitespace-pre-wrap text-xs text-slate-700">{JSON.stringify(row.details, null, 2)}</pre>
                          {row.ipAddress && <p className="mt-1 text-[11px] text-slate-500">IP {row.ipAddress}</p>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
            <div className="mt-4 flex items-center justify-center gap-3 text-xs">
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={(filters.page ?? 1) <= 1} onClick={() => set({ page: (filters.page ?? 1) - 1 })}>Previous</button>
              <span>Page {filters.page} of {logs.data.meta.totalPages} · {logs.data.meta.total} entries</span>
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={(filters.page ?? 1) >= logs.data.meta.totalPages} onClick={() => set({ page: (filters.page ?? 1) + 1 })}>Next</button>
            </div>
          </div>
        )}
      </div>
    </PageContainer>
  );
}
