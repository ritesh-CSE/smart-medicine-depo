import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MapPin, PauseCircle, PlayCircle, XCircle } from 'lucide-react';
import { adminOpsService } from '../../services/adminOpsService';
import { ApiError } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { ApprovalBadge, Badge } from '../../components/ui/Badge';
import { FacilityMap } from '../../components/map/FacilityMap';
import { facilityColors } from '../../components/map/mapTypes';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { formatDateTime, formatRelativeTime } from '../../lib/format';
import type { AdminFacility, ApprovalStatus, FacilityKind } from '../../types/api';

const TYPES: { value: FacilityKind; label: string }[] = [
  { value: 'pharmacy', label: 'Pharmacies' },
  { value: 'hospital', label: 'Hospitals' },
  { value: 'blood_bank', label: 'Blood banks' },
];
const STATUSES: (ApprovalStatus | '')[] = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', ''];
type Decision = Exclude<ApprovalStatus, 'PENDING'>;
const actionLabel: Record<Decision, string> = { APPROVED: 'Approve', REJECTED: 'Reject', SUSPENDED: 'Suspend' };

function ReviewPanel({ facility, onDone }: { facility: AdminFacility; onDone: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const detail = useQuery({ queryKey: ['admin-facility', facility.type, facility.id], queryFn: () => adminOpsService.facility(facility.type, facility.id), placeholderData: facility });
  const f = detail.data ?? facility;
  // Actions appear once the detail (with allowed transitions) has loaded.
  const allowed = (detail.isPlaceholderData ? [] : (f.allowedTransitions ?? [])) as Decision[];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-facilities'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-facility', facility.type, facility.id] });
    void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };
  const decide = useMutation({
    mutationFn: (status: Decision) => adminOpsService.setStatus(f.type, f.id, status, reason.trim() || undefined),
    onSuccess: (r) => {
      toast.success(`${r.name}: ${r.status.toLowerCase()}. The owner has been notified in-app.`);
      invalidate();
      onDone();
    },
    onError: (e: Error) => {
      setError(e instanceof ApiError ? (e.fieldErrors.reason ?? e.message) : e.message);
    },
  });
  const location = useMutation({
    mutationFn: (verified: boolean) => adminOpsService.setLocationVerified(f.type, f.id, verified),
    onSuccess: (r) => {
      toast.success(r.locationVerified ? 'Location marked as verified' : 'Location marked as unverified');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (status: Decision) => {
    if (status !== 'APPROVED' && reason.trim().length < 5) {
      setError('Give the owner a reason of at least 5 characters');
      return;
    }
    setError(null);
    decide.mutate(status);
  };

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <ApprovalBadge status={f.status} />
        {f.isDemo && <Badge tone="navy">Demo data</Badge>}
        <Badge tone={f.locationVerified ? 'green' : 'amber'}>{f.locationVerified ? 'Location verified' : 'Location unverified'}</Badge>
      </div>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div><dt className="text-xs text-slate-500">{f.identifier.label}</dt><dd className="font-mono">{f.identifier.value}</dd></div>
        <div><dt className="text-xs text-slate-500">Registered</dt><dd>{formatDateTime(f.createdAt)}</dd></div>
        <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Address</dt><dd>{f.address}, {f.city}, {f.state} {f.pincode}</dd></div>
        <div><dt className="text-xs text-slate-500">Facility phone / email</dt><dd>{f.phone}{f.email ? ` · ${f.email}` : ''}</dd></div>
        <div><dt className="text-xs text-slate-500">Submitted by</dt><dd>{f.owner.name} · {f.owner.email}{!f.owner.isActive && ' (account disabled)'}</dd></div>
        <div><dt className="text-xs text-slate-500">Coordinates</dt><dd className="font-mono">{f.latitude.toFixed(6)}, {f.longitude.toFixed(6)}</dd></div>
        {f.reviewedAt && <div><dt className="text-xs text-slate-500">Last review</dt><dd>{f.reviewedBy?.name ?? 'Unknown'} · {formatDateTime(f.reviewedAt)}</dd></div>}
        {f.rejectionReason && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Reason given</dt><dd>{f.rejectionReason}</dd></div>}
      </dl>
      <FacilityMap label={`Submitted location of ${f.name}`} height={200} markers={[{ key: 'f', latitude: f.latitude, longitude: f.longitude, title: f.name, subtitle: f.address, color: facilityColors[f.type], locationVerified: f.locationVerified }]} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => location.mutate(!f.locationVerified)} disabled={location.isPending}>
          <MapPin className="h-3.5 w-3.5" aria-hidden /> {f.locationVerified ? 'Mark location unverified' : 'Mark location verified'}
        </button>
        <span className="text-xs text-slate-500">Verify only after checking the pin against the address (for example on a map or by a site visit).</span>
      </div>
      {allowed.length > 0 ? (
        <div className="space-y-2 border-t border-slate-100 pt-4">
          {allowed.some((s) => s !== 'APPROVED') && (
            <label className="block text-sm font-medium text-slate-700">
              Reason for the owner (required to reject or suspend)
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} rows={2} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </label>
          )}
          {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {allowed.map((s) => {
              const Icon = s === 'APPROVED' ? (f.status === 'SUSPENDED' ? PlayCircle : CheckCircle2) : s === 'REJECTED' ? XCircle : PauseCircle;
              return (
                <button key={s} type="button" disabled={decide.isPending} onClick={() => submit(s)} className={s === 'APPROVED' ? 'btn-primary' : 'btn-secondary text-rose-700'}>
                  <Icon className="h-4 w-4" aria-hidden /> {s === 'APPROVED' && f.status === 'SUSPENDED' ? 'Reinstate' : actionLabel[s]}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">
          {detail.isPlaceholderData ? 'Loading review actions…' : f.status === 'REJECTED' ? 'Rejected facilities return to the queue when the owner edits and resubmits them.' : 'No review action available.'}
        </p>
      )}
    </div>
  );
}

export function AdminApprovalsPage() {
  const [params, setParams] = useSearchParams();
  const type = (TYPES.find((t) => t.value === params.get('type'))?.value ?? 'pharmacy') as FacilityKind;
  const status = (params.has('status') ? params.get('status') : 'PENDING') as ApprovalStatus | '';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AdminFacility | null>(null);

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next);
    setPage(1);
  };

  const list = useQuery({
    queryKey: ['admin-facilities', type, status, search, page],
    queryFn: () => adminOpsService.facilities({ type, status: status || undefined, search: search.trim() || undefined, page, pageSize: 20 }),
    placeholderData: keepPreviousData,
  });

  return (
    <PageContainer>
      <PageHeader title="Facility approvals" description="New pharmacies, hospitals and blood banks stay out of public search until approved here. Owners are notified in-app of every decision." />
      <div className="card p-5">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Facility type">
          {TYPES.map((t) => (
            <button key={t.value} type="button" role="tab" aria-selected={type === t.value} onClick={() => set('type', t.value)} className={`rounded-full border px-3 py-1.5 text-sm font-medium ${type === t.value ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
              {t.label}
              {list.data && list.data.meta.pendingByType[t.value] > 0 && <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-xs text-navy-900">{list.data.meta.pendingByType[t.value]}</span>}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <select aria-label="Status" value={status} onChange={(e) => set('status', e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s ? `${s[0]}${s.slice(1).toLowerCase()}` : 'All statuses'}</option>
            ))}
          </select>
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name or city" aria-label="Search facilities" className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        {list.isLoading && <LoadingState />}
        {list.isError && <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />}
        {list.data && list.data.items.length === 0 && <div className="mt-4"><EmptyState title={status === 'PENDING' ? 'Nothing waiting for review' : 'No facilities match'} /></div>}
        {list.data && list.data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Facility</th>
                  <th className="py-2 pr-4">Owner</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Submitted</th>
                  <th className="py-2 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2 pr-4">
                      <span className="font-medium text-navy-900">{f.name}</span>
                      <span className="block text-xs text-slate-500">{f.city} · {f.identifier.label} {f.identifier.value}</span>
                    </td>
                    <td className="py-2 pr-4 text-xs">{f.owner.name}<span className="block text-slate-500">{f.owner.email}</span></td>
                    <td className="py-2 pr-4">
                      <div className="flex flex-wrap gap-1">
                        <ApprovalBadge status={f.status} />
                        {!f.locationVerified && <Badge tone="amber">Pin unverified</Badge>}
                      </div>
                    </td>
                    <td className="py-2 pr-4 text-xs text-slate-500">{formatRelativeTime(f.createdAt)}</td>
                    <td className="py-2 text-right">
                      <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setOpen(f)} aria-label={`Review ${f.name}`}>Review</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.data.meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-center gap-3 text-xs">
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <span>Page {page} of {list.data.meta.totalPages}</span>
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page >= list.data.meta.totalPages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            )}
          </div>
        )}
      </div>
      <Modal open={open !== null} wide title={open ? `Review: ${open.name}` : ''} onClose={() => setOpen(null)}>
        {open && <ReviewPanel key={`${open.type}-${open.id}`} facility={open} onDone={() => setOpen(null)} />}
      </Modal>
    </PageContainer>
  );
}
