import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Eye, Plus, ShieldCheck } from 'lucide-react';
import { facilityService } from '../../services/accountService';
import { bloodService } from '../../services/emergencyService';
import { ApiError } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useSelectedFacility } from '../../hooks/useSelectedFacility';
import { BloodStatusBadge } from '../../components/emergency/StatusBadges';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { bloodGroupLabels } from '../../lib/roles';
import { formatDateTime, formatRelativeTime } from '../../lib/format';
import type { BloodGroupRow } from '../../types/api';

/** Parses a non-negative whole number of units; returns null for anything else. */
export function parseUnits(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return n <= 100_000 ? n : null;
}

function GroupRow({ bankId, row }: { bankId: number; row: BloodGroupRow }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [units, setUnits] = useState(row.reported && row.units !== null ? String(row.units) : '');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const label = bloodGroupLabels[row.bloodGroup];

  const save = useMutation({
    mutationFn: (n: number) => bloodService.setUnits(bankId, row.bloodGroup, n, note.trim() || undefined),
    onSuccess: (r) => {
      toast.success(`${label}: ${r.units} unit(s) saved`);
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['blood-bank', bankId] });
      void queryClient.invalidateQueries({ queryKey: ['blood-history', bankId] });
      void queryClient.invalidateQueries({ queryKey: ['my-blood-banks'] });
      void queryClient.invalidateQueries({ queryKey: ['my-hospitals'] });
    },
    onError: (e: Error) => {
      setError(e instanceof ApiError ? (e.fieldErrors.units ?? e.message) : e.message);
      toast.error(e.message);
    },
  });

  const submit = () => {
    const n = parseUnits(units);
    if (n === null) {
      setError('Enter a whole number of units (0 or more)');
      return;
    }
    setError(null);
    save.mutate(n);
  };

  return (
    <tr className="align-top">
      <th scope="row" className="py-3 pr-4 text-left text-lg font-bold text-rose-700">{label}</th>
      <td className="py-3 pr-4">
        {row.reported ? <BloodStatusBadge status={row.status} /> : <Badge>Not reported</Badge>}
        {row.reported && <p className="mt-1 text-[11px] text-slate-500">Verified {formatRelativeTime(row.lastVerifiedAt)}</p>}
      </td>
      <td className="py-3 pr-4">
        <input
          aria-label={`Units of ${label}`}
          inputMode="numeric"
          value={units}
          onChange={(e) => setUnits(e.target.value)}
          aria-invalid={Boolean(error)}
          className={`w-24 rounded-lg border px-2 py-1.5 text-sm ${error ? 'border-rose-400' : 'border-slate-300'}`}
        />
        {error && <p className="mt-1 text-xs text-rose-600" role="alert">{error}</p>}
      </td>
      <td className="py-3 pr-4">
        <input aria-label={`Note for ${label}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} placeholder="Optional note" className="w-full min-w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
      </td>
      <td className="py-3 text-right">
        <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={submit} disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save'}
        </button>
      </td>
    </tr>
  );
}

function BloodHistory({ bankId }: { bankId: number }) {
  const [page, setPage] = useState(1);
  const history = useQuery({ queryKey: ['blood-history', bankId, page], queryFn: () => bloodService.history(bankId, page), placeholderData: keepPreviousData });
  if (history.isLoading) return <LoadingState />;
  if (history.isError) return <ErrorState message={history.error.message} onRetry={() => void history.refetch()} />;
  if (!history.data || history.data.items.length === 0) return <p className="text-sm text-slate-500">No changes recorded yet.</p>;
  const { items, meta } = history.data;
  return (
    <>
      <ul className="divide-y divide-slate-100 text-sm">
        {items.map((h) => (
          <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
            <span>
              <span className="font-semibold text-rose-700">{bloodGroupLabels[h.bloodGroup]}</span>{' '}
              {h.previousUnits} → <span className="font-semibold">{h.newUnits}</span>
              {h.note && <span className="text-slate-500"> · {h.note}</span>}
            </span>
            <span className="text-xs text-slate-500">
              {h.changedBy?.name ?? 'Unknown'} · {formatDateTime(h.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      {meta.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-xs">
          <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {meta.totalPages}</span>
          <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}

export function BloodStockPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const banks = useQuery({ queryKey: ['my-blood-banks'], queryFn: facilityService.myBloodBanks });
  const { selected, select, waiting } = useSelectedFacility(banks.data, 'bank', banks.isFetching);
  const detail = useQuery({ queryKey: ['blood-bank', selected?.id], queryFn: () => bloodService.bank(selected!.id), enabled: Boolean(selected) });

  const verify = useMutation({
    mutationFn: () => bloodService.verify(selected!.id),
    onSuccess: (r) => {
      toast.success(`${r.verifiedGroups} blood group(s) confirmed as unchanged`);
      void queryClient.invalidateQueries({ queryKey: ['blood-bank', selected?.id] });
      void queryClient.invalidateQueries({ queryKey: ['blood-history', selected?.id] });
      void queryClient.invalidateQueries({ queryKey: ['my-blood-banks'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reported = detail.data?.inventory.filter((r) => r.reported).length ?? 0;

  return (
    <PageContainer>
      <PageHeader
        title="Blood stock"
        description="Report the units your blood bank currently holds for each group. Updates are logged with your name and time."
        actions={
          <Link to="/operator/blood-banks/new" className="btn-secondary">
            <Plus className="h-4 w-4" aria-hidden /> Register blood bank
          </Link>
        }
      />
      <p className="mb-6 flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
        Only aggregate unit counts are stored. Never enter donor names or other personal details in notes.
      </p>
      {(banks.isLoading || waiting) && <LoadingState label="Loading your blood banks…" />}
      {banks.isError && <ErrorState message={banks.error.message} onRetry={() => void banks.refetch()} />}
      {banks.data?.length === 0 && (
        <EmptyState
          title="No blood banks registered"
          description="Register a blood bank to start reporting units. It appears publicly after administrator approval."
          action={<Link to="/operator/blood-banks/new" className="btn-primary mt-2">Register blood bank</Link>}
        />
      )}
      {selected && (
        <div className="space-y-6">
          {banks.data!.length > 1 && (
            <label className="block text-sm font-medium text-slate-700">
              Blood bank
              <select value={selected.id} onChange={(e) => select(Number(e.target.value))} className="mt-1 block w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {banks.data!.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>
          )}
          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-navy-900">{selected.name}</h2>
                <p className="text-xs text-slate-500">
                  {selected.status === 'APPROVED' ? 'Visible in public blood search.' : selected.status === 'PENDING' ? 'Awaiting administrator approval — not yet public.' : selected.status === 'SUSPENDED' ? 'Suspended by an administrator — hidden from the public.' : 'Rejected — edit the details to resubmit.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to={`/operator/blood-banks/${selected.id}/edit`} className="btn-secondary px-3 py-1.5 text-xs">Edit details</Link>
                {selected.status === 'APPROVED' && (
                  <Link to={`/blood-banks/${selected.id}`} className="btn-secondary px-3 py-1.5 text-xs">
                    <Eye className="h-3.5 w-3.5" aria-hidden /> Public page
                  </Link>
                )}
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => verify.mutate()} disabled={verify.isPending || reported === 0} title={reported === 0 ? 'Report at least one group first' : undefined}>
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden /> {verify.isPending ? 'Confirming…' : 'Confirm all unchanged'}
                </button>
              </div>
            </div>
            {detail.isLoading && <LoadingState />}
            {detail.isError && <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />}
            {detail.data && (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Group</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Units</th>
                      <th className="py-2 pr-4">Note</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.data.inventory.map((row) => (
                      <GroupRow key={`${detail.data.id}-${row.bloodGroup}-${row.reported ? row.lastVerifiedAt : 'new'}`} bankId={detail.data.id} row={row} />
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-slate-500">
                  “Low” is {detail.data.config.lowUnits} units or fewer. Reports older than {detail.data.config.staleHours} hours show as unverified to the public; use “Confirm all unchanged” when counts have not moved.
                </p>
              </div>
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold text-navy-900">Change history</h2>
            <BloodHistory bankId={selected.id} />
          </section>
        </div>
      )}
    </PageContainer>
  );
}

