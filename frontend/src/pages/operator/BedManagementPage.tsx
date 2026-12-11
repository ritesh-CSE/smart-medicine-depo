import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Eye, Plus } from 'lucide-react';
import { facilityService } from '../../services/accountService';
import { bedService } from '../../services/emergencyService';
import { ApiError } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useSelectedFacility } from '../../hooks/useSelectedFacility';
import { BedStatusBadge } from '../../components/emergency/StatusBadges';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { formatDateTime, formatRelativeTime } from '../../lib/format';
import type { BedCategory, HospitalBedDetail } from '../../types/api';

const MAX_BEDS = 10_000;

/** Validates a total/occupied pair the same way the server and the database CHECK constraint do. */
export function validateBeds(total: string, occupied: string): { errors: { total?: string; occupied?: string }; values?: { total: number; occupied: number } } {
  const errors: { total?: string; occupied?: string } = {};
  const t = /^\d+$/.test(total.trim()) ? Number(total.trim()) : NaN;
  const o = /^\d+$/.test(occupied.trim()) ? Number(occupied.trim()) : NaN;
  if (!Number.isInteger(t) || t > MAX_BEDS) errors.total = 'Whole number, 0 or more';
  if (!Number.isInteger(o) || o > MAX_BEDS) errors.occupied = 'Whole number, 0 or more';
  if (!errors.total && !errors.occupied && o > t) errors.occupied = 'Cannot exceed total beds';
  return Object.keys(errors).length ? { errors } : { errors, values: { total: t, occupied: o } };
}

function CategoryRow({ hospitalId, category, bed }: { hospitalId: number; category: BedCategory; bed?: HospitalBedDetail }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [total, setTotal] = useState(bed ? String(bed.totalBeds) : '');
  const [occupied, setOccupied] = useState(bed?.occupiedBeds != null ? String(bed.occupiedBeds) : '');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ total?: string; occupied?: string }>({});

  const check = validateBeds(total, occupied);
  const preview = check.values ? check.values.total - check.values.occupied : null;

  const save = useMutation({
    mutationFn: (v: { total: number; occupied: number }) => bedService.setBeds(hospitalId, category.id, v.total, v.occupied, note.trim() || undefined),
    onSuccess: (r) => {
      toast.success(`${category.name}: ${r.availableBeds} of ${r.totalBeds} beds free`);
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      void queryClient.invalidateQueries({ queryKey: ['bed-history', hospitalId] });
      void queryClient.invalidateQueries({ queryKey: ['my-hospitals'] });
    },
    onError: (e: Error) => {
      if (e instanceof ApiError) setErrors({ total: e.fieldErrors.totalBeds, occupied: e.fieldErrors.occupiedBeds });
      toast.error(e.message);
    },
  });

  const submit = () => {
    setErrors(check.errors);
    if (check.values) save.mutate(check.values);
  };

  return (
    <tr className="align-top">
      <th scope="row" className="py-3 pr-4 text-left font-medium text-slate-800">
        {category.name}
        {category.description && <span className="block text-xs font-normal text-slate-500">{category.description}</span>}
      </th>
      <td className="py-3 pr-4">
        {bed ? <BedStatusBadge status={bed.status} /> : <Badge>Not reported</Badge>}
        {bed && <p className="mt-1 text-[11px] text-slate-500">Updated {formatRelativeTime(bed.lastUpdatedAt)}</p>}
      </td>
      <td className="py-3 pr-4">
        <input aria-label={`Total ${category.name} beds`} inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} aria-invalid={Boolean(errors.total)} className={`w-20 rounded-lg border px-2 py-1.5 text-sm ${errors.total ? 'border-rose-400' : 'border-slate-300'}`} />
        {errors.total && <p className="mt-1 text-xs text-rose-600" role="alert">{errors.total}</p>}
      </td>
      <td className="py-3 pr-4">
        <input aria-label={`Occupied ${category.name} beds`} inputMode="numeric" value={occupied} onChange={(e) => setOccupied(e.target.value)} aria-invalid={Boolean(errors.occupied)} className={`w-20 rounded-lg border px-2 py-1.5 text-sm ${errors.occupied ? 'border-rose-400' : 'border-slate-300'}`} />
        {errors.occupied && <p className="mt-1 text-xs text-rose-600" role="alert">{errors.occupied}</p>}
      </td>
      <td className="py-3 pr-4 text-center font-semibold text-teal-700" aria-label={`Free ${category.name} beds`}>{preview ?? '–'}</td>
      <td className="py-3 pr-4">
        <input aria-label={`Note for ${category.name}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} placeholder="Optional note" className="w-full min-w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
      </td>
      <td className="py-3 text-right">
        <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={submit} disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save'}
        </button>
      </td>
    </tr>
  );
}

function BedHistory({ hospitalId }: { hospitalId: number }) {
  const [page, setPage] = useState(1);
  const history = useQuery({ queryKey: ['bed-history', hospitalId, page], queryFn: () => bedService.history(hospitalId, page), placeholderData: keepPreviousData });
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
              <span className="font-medium">{h.category.name}</span>: free {h.previousAvailable} → <span className="font-semibold">{h.newAvailable}</span>{' '}
              <span className="text-slate-500">
                (occupied {h.newOccupied}/{h.newTotal}){h.note && ` · ${h.note}`}
              </span>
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

export function BedManagementPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const mine = useQuery({ queryKey: ['my-hospitals'], queryFn: facilityService.myHospitals });
  const { selected, select, waiting } = useSelectedFacility(mine.data?.hospitals, 'hospital', mine.isFetching);
  const categories = useQuery({ queryKey: ['bed-categories'], queryFn: bedService.categories, staleTime: 10 * 60_000 });
  const detail = useQuery({ queryKey: ['hospital', selected?.id], queryFn: () => bedService.hospital(selected!.id), enabled: Boolean(selected) });

  const verify = useMutation({
    mutationFn: () => bedService.verify(selected!.id),
    onSuccess: (r) => {
      toast.success(`${r.verifiedCategories} ward(s) confirmed as unchanged`);
      void queryClient.invalidateQueries({ queryKey: ['hospital', selected?.id] });
      void queryClient.invalidateQueries({ queryKey: ['bed-history', selected?.id] });
      void queryClient.invalidateQueries({ queryKey: ['my-hospitals'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const hospitals = mine.data?.hospitals ?? [];

  return (
    <PageContainer>
      <PageHeader
        title="Bed availability"
        description="Enter total and occupied beds per ward. Free beds are calculated for you, and occupied can never exceed total."
        actions={
          <Link to="/operator/hospitals/new" className="btn-secondary">
            <Plus className="h-4 w-4" aria-hidden /> Register hospital
          </Link>
        }
      />
      {(mine.isLoading || waiting) && <LoadingState label="Loading your hospitals…" />}
      {mine.isError && <ErrorState message={mine.error.message} onRetry={() => void mine.refetch()} />}
      {mine.data && hospitals.length === 0 && (
        <EmptyState
          title="No hospitals registered"
          description="Register your hospital to start reporting beds. It appears publicly after administrator approval."
          action={<Link to="/operator/hospitals/new" className="btn-primary mt-2">Register hospital</Link>}
        />
      )}
      {selected && (
        <div className="space-y-6">
          {hospitals.length > 1 && (
            <label className="block text-sm font-medium text-slate-700">
              Hospital
              <select value={selected.id} onChange={(e) => select(Number(e.target.value))} className="mt-1 block w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </label>
          )}
          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-navy-900">{selected.name}</h2>
                <p className="text-xs text-slate-500">
                  {selected.status === 'APPROVED' ? 'Visible in public bed search.' : selected.status === 'PENDING' ? 'Awaiting administrator approval — not yet public.' : selected.status === 'SUSPENDED' ? 'Suspended by an administrator — hidden from the public.' : 'Rejected — edit the details to resubmit.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to={`/operator/hospitals/${selected.id}/edit`} className="btn-secondary px-3 py-1.5 text-xs">Edit details</Link>
                {selected.status === 'APPROVED' && (
                  <Link to={`/hospitals/${selected.id}`} className="btn-secondary px-3 py-1.5 text-xs">
                    <Eye className="h-3.5 w-3.5" aria-hidden /> Public page
                  </Link>
                )}
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => verify.mutate()} disabled={verify.isPending || !detail.data?.beds.length} title={detail.data?.beds.length ? undefined : 'Report at least one ward first'}>
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden /> {verify.isPending ? 'Confirming…' : 'Confirm all unchanged'}
                </button>
              </div>
            </div>
            {(detail.isLoading || categories.isLoading) && <LoadingState />}
            {detail.isError && <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />}
            {categories.isError && <ErrorState message={categories.error.message} onRetry={() => void categories.refetch()} />}
            {detail.data && categories.data && (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Ward</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Total</th>
                      <th className="py-2 pr-4">Occupied</th>
                      <th className="py-2 pr-4 text-center">Free</th>
                      <th className="py-2 pr-4">Note</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {categories.data.map((c) => {
                      const bed = detail.data.beds.find((b) => b.category.id === c.id);
                      return <CategoryRow key={`${detail.data.id}-${c.id}-${bed?.lastUpdatedAt ?? 'new'}`} hospitalId={detail.data.id} category={c} bed={bed} />;
                    })}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-slate-500">
                  Counts older than {detail.data.config.staleHours} hours show as unverified to the public. Use “Confirm all unchanged” when nothing has moved.
                </p>
              </div>
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold text-navy-900">Change history</h2>
            <BedHistory hospitalId={selected.id} />
          </section>
        </div>
      )}
    </PageContainer>
  );
}
