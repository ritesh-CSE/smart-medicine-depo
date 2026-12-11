import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, History, Pencil, Plus } from 'lucide-react';
import { inventoryService } from '../../services/medicineService';
import { ApiError } from '../../lib/api';
import { useMyPharmacy } from '../../hooks/useMyPharmacy';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/FormField';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { PharmacyPicker } from '../../components/facility/PharmacyPicker';
import { MedicineAutocomplete } from '../../components/medicine/MedicineAutocomplete';
import { FreshnessNote, StockStatusBadge, formatPrice, stockLabels } from '../../components/medicine/StockBadge';
import { formatDateTime } from '../../lib/format';
import type { InventoryChangeType, InventoryPayload, MedicineSuggestion, OwnerInventoryItem, StockStatus } from '../../types/api';

interface FormState {
  quantity: string;
  price: string;
  lowStockThreshold: string;
  batchNumber: string;
  expiryDate: string;
  isAvailable: boolean;
  note: string;
}

const emptyForm: FormState = { quantity: '', price: '', lowStockThreshold: '10', batchNumber: '', expiryDate: '', isAvailable: true, note: '' };

function toForm(item: OwnerInventoryItem): FormState {
  return {
    quantity: String(item.quantity),
    price: String(item.price),
    lowStockThreshold: String(item.lowStockThreshold),
    batchNumber: item.batchNumber ?? '',
    expiryDate: item.expiryDate ? item.expiryDate.slice(0, 10) : '',
    isAvailable: item.isAvailable,
    note: '',
  };
}

/** Client-side checks mirror the API's rules; the API remains the source of truth. */
function validate(form: FormState): { payload?: InventoryPayload; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const quantity = Number(form.quantity);
  const price = Number(form.price);
  const threshold = Number(form.lowStockThreshold);
  if (form.quantity === '' || !Number.isInteger(quantity) || quantity < 0) errors.quantity = 'Enter a whole number, 0 or more';
  if (form.price === '' || !Number.isFinite(price) || price < 0) errors.price = 'Enter a price of 0 or more';
  else if (Math.round(price * 100) !== price * 100) errors.price = 'At most 2 decimal places';
  if (!Number.isInteger(threshold) || threshold < 0) errors.lowStockThreshold = 'Enter a whole number, 0 or more';
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    payload: {
      quantity,
      price,
      lowStockThreshold: threshold,
      batchNumber: form.batchNumber.trim() || null,
      expiryDate: form.expiryDate || null,
      isAvailable: form.isAvailable,
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
    },
  };
}

function StockForm({ form, setForm, errors, showNote }: { form: FormState; setForm: (f: FormState) => void; errors: Record<string, string>; showNote?: boolean }) {
  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="Quantity (units)" type="number" min={0} step={1} value={form.quantity} onChange={set('quantity')} error={errors.quantity} required />
      <TextField label="Price per unit (₹)" type="number" min={0} step="0.01" value={form.price} onChange={set('price')} error={errors.price} required />
      <TextField label="Low-stock threshold" type="number" min={0} step={1} value={form.lowStockThreshold} onChange={set('lowStockThreshold')} error={errors.lowStockThreshold} hint="At or below this quantity the item shows as Low stock" />
      <TextField label="Batch number" value={form.batchNumber} onChange={set('batchNumber')} error={errors.batchNumber} maxLength={40} />
      <TextField label="Batch expiry date" type="date" value={form.expiryDate} onChange={set('expiryDate')} error={errors.expiryDate} hint="Expired batches are shown as out of stock" />
      <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
        <input type="checkbox" checked={form.isAvailable} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
        Available for sale
      </label>
      {showNote && (
        <div className="sm:col-span-2">
          <TextField label="Note (optional)" value={form.note} onChange={set('note')} maxLength={255} hint="Saved in the change history, e.g. “Shelf count after delivery”" />
        </div>
      )}
    </div>
  );
}

const changeLabels: Record<InventoryChangeType, string> = {
  CREATED: 'Listed',
  RESTOCK: 'Restocked',
  QUANTITY_ADJUSTMENT: 'Quantity adjusted',
  PRICE_CHANGE: 'Price changed',
  BATCH_UPDATE: 'Batch updated',
  MARKED_UNAVAILABLE: 'Marked unavailable',
  MARKED_AVAILABLE: 'Marked available',
  VERIFIED: 'Verified',
};

function HistoryList({ pharmacyId, inventoryId }: { pharmacyId: number; inventoryId?: number }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['inventory-history', pharmacyId, inventoryId, page],
    queryFn: () => inventoryService.history({ pharmacyId, inventoryId, page, pageSize: 10 }),
  });
  if (isLoading) return <LoadingState label="Loading history…" />;
  if (isError) return <ErrorState message={error.message} />;
  if (!data?.items.length) return <EmptyState title="No changes recorded yet" />;
  return (
    <div>
      <ol className="divide-y divide-slate-100 text-sm">
        {data.items.map((h) => (
          <li key={h.id} className="py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-navy-900">
                {changeLabels[h.changeType]}
                {!inventoryId && <span className="font-normal text-slate-600"> · {h.medicine.name} {h.medicine.strength}</span>}
              </span>
              <span className="text-xs text-slate-500">{formatDateTime(h.createdAt)}</span>
            </div>
            <p className="text-xs text-slate-600">
              Qty {h.previousQuantity ?? '–'} → {h.newQuantity}
              {h.newPrice !== null && h.previousPrice !== h.newPrice && <> · price {h.previousPrice !== null ? formatPrice(h.previousPrice) : '–'} → {formatPrice(h.newPrice)}</>}
              {h.changedBy && <> · by {h.changedBy.name}</>}
            </p>
            {h.note && <p className="text-xs italic text-slate-500">“{h.note}”</p>}
          </li>
        ))}
      </ol>
      {data.meta.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between text-xs">
          <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
          <span>Page {page} of {data.meta.totalPages}</span>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={page >= data.meta.totalPages} onClick={() => setPage(page + 1)}>Older</button>
        </div>
      )}
    </div>
  );
}

export function InventoryPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { pharmacies, selected, select, isLoading: loadingPharmacies, isError: pharmaciesError, error: pharmaciesErr } = useMyPharmacy();
  const pharmacyId = selected?.id;

  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StockStatus | ''>('');
  const [adding, setAdding] = useState(false);
  const [medicine, setMedicine] = useState<MedicineSuggestion | null>(null);
  const [editing, setEditing] = useState<OwnerInventoryItem | null>(null);
  const [historyFor, setHistoryFor] = useState<OwnerInventoryItem | 'all' | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const inventory = useQuery({
    queryKey: ['my-inventory', pharmacyId],
    queryFn: () => inventoryService.mine(pharmacyId!),
    enabled: Boolean(pharmacyId),
    refetchInterval: 60_000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['my-inventory', pharmacyId] });
    void queryClient.invalidateQueries({ queryKey: ['my-pharmacies'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory-history', pharmacyId] });
  };
  const onApiError = (e: Error) => {
    if (e instanceof ApiError && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
    toast.error(e instanceof ApiError && e.code === 'CONFLICT' ? 'This medicine is already listed. Edit the existing entry instead.' : e.message);
  };

  const create = useMutation({
    mutationFn: (payload: InventoryPayload) => inventoryService.create({ ...payload, pharmacyId: pharmacyId!, medicineId: medicine!.id }),
    onSuccess: (row) => {
      toast.success(`${row.medicine.name} listed`);
      setAdding(false);
      refresh();
    },
    onError: onApiError,
  });
  const update = useMutation({
    mutationFn: (payload: InventoryPayload) => inventoryService.update(editing!.id, payload),
    onSuccess: (row) => {
      toast.success(`${row.medicine.name} updated: ${stockLabels[row.status]}`);
      setEditing(null);
      refresh();
    },
    onError: onApiError,
  });
  const verify = useMutation({
    mutationFn: (id: number) => inventoryService.verify(id),
    onSuccess: (row) => {
      toast.success(`${row.medicine.name} confirmed as current`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openAdd = () => {
    setForm(emptyForm);
    setErrors({});
    setMedicine(null);
    setAdding(true);
  };
  const openEdit = (item: OwnerInventoryItem) => {
    setForm(toForm(item));
    setErrors({});
    setEditing(item);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { payload, errors: errs } = validate(form);
    if (adding && !medicine) errs.medicine = 'Choose a medicine from the suggestions';
    setErrors(errs);
    if (!payload || Object.keys(errs).length) return;
    if (adding) create.mutate(payload);
    else update.mutate(payload);
  };

  const rows = useMemo(() => {
    const text = filter.trim().toLowerCase();
    return (inventory.data?.items ?? []).filter(
      (r) => (!statusFilter || r.status === statusFilter) && (!text || `${r.medicine.name} ${r.medicine.genericName} ${r.medicine.brandName}`.toLowerCase().includes(text)),
    );
  }, [inventory.data, filter, statusFilter]);
  const summary = inventory.data?.meta.summary;
  const busy = create.isPending || update.isPending;

  return (
    <PageContainer>
      <PageHeader
        title="Inventory"
        description="Keep stock current: every save or “Confirm current” refreshes the verification time shown to the public."
        actions={
          selected && (
            <>
              <button type="button" className="btn-secondary" onClick={() => setHistoryFor('all')}>
                <History className="h-4 w-4" aria-hidden /> History
              </button>
              <button type="button" className="btn-primary" onClick={openAdd}>
                <Plus className="h-4 w-4" aria-hidden /> Add medicine
              </button>
            </>
          )
        }
      />
      {loadingPharmacies && <LoadingState />}
      {pharmaciesError && <ErrorState message={pharmaciesErr.message} />}
      {!loadingPharmacies && !pharmaciesError && pharmacies.length === 0 && (
        <EmptyState
          title="Register a pharmacy first"
          description="Inventory belongs to a pharmacy. Register yours; it becomes publicly searchable after administrator approval."
          action={<Link to="/owner/pharmacies/new" className="btn-primary mt-2">Register pharmacy</Link>}
        />
      )}

      {selected && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <PharmacyPicker pharmacies={pharmacies} selectedId={selected.id} onSelect={select} />
            {selected.status !== 'APPROVED' && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {selected.name} is {selected.status.toLowerCase()}. You can prepare its inventory, but it will not appear in public search until approved.
              </p>
            )}
          </div>

          {summary && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <button type="button" onClick={() => setStatusFilter('')} className={`card p-3 text-left ${statusFilter === '' ? 'ring-2 ring-teal-400' : ''}`}>
                <span className="block text-xs text-slate-500">All items</span>
                <span className="text-xl font-bold text-navy-900">{summary.totalItems}</span>
              </button>
              {(['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK', 'UNVERIFIED_STALE'] as StockStatus[]).map((s) => (
                <button key={s} type="button" onClick={() => setStatusFilter(statusFilter === s ? '' : s)} className={`card p-3 text-left ${statusFilter === s ? 'ring-2 ring-teal-400' : ''}`} aria-pressed={statusFilter === s}>
                  <span className="block text-xs text-slate-500">{stockLabels[s]}</span>
                  <span className="text-xl font-bold text-navy-900">{summary[s]}</span>
                </button>
              ))}
            </div>
          )}

          <div className="card p-5">
            <label className="block max-w-sm text-xs text-slate-600">
              <span className="sr-only">Filter</span>
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by medicine name" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            {inventory.isLoading && <LoadingState label="Loading inventory…" />}
            {inventory.isError && <ErrorState message={inventory.error.message} onRetry={() => void inventory.refetch()} />}
            {inventory.data && rows.length === 0 && (
              <div className="mt-4">
                <EmptyState title={inventory.data.items.length ? 'No items match the filter' : 'No medicines listed yet'} description={inventory.data.items.length ? undefined : 'Use “Add medicine” to list your first item.'} />
              </div>
            )}
            {rows.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Medicine</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Qty</th>
                      <th className="py-2 pr-4">Price</th>
                      <th className="py-2 pr-4">Batch / expiry</th>
                      <th className="py-2 pr-4">Last verified</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-4">
                          <span className="font-medium text-navy-900">{r.medicine.name}</span>
                          <span className="block text-xs text-slate-500">
                            {r.medicine.genericName} · {r.medicine.strength}
                          </span>
                        </td>
                        <td className="py-2 pr-4">
                          <div className="flex flex-col items-start gap-1">
                            <StockStatusBadge status={r.status} />
                            {r.expired && <Badge tone="red">Batch expired</Badge>}
                            {r.expiringSoon && <Badge tone="amber">Expires soon</Badge>}
                          </div>
                        </td>
                        <td className="py-2 pr-4">
                          {r.quantity}
                          <span className="block text-xs text-slate-400">low ≤ {r.lowStockThreshold}</span>
                        </td>
                        <td className="py-2 pr-4">{formatPrice(r.price)}</td>
                        <td className="py-2 pr-4 text-xs text-slate-600">
                          {r.batchNumber ?? '–'}
                          <span className="block">{r.expiryDate ? r.expiryDate.slice(0, 10) : 'No expiry set'}</span>
                        </td>
                        <td className="py-2 pr-4">
                          <FreshnessNote lastVerifiedAt={r.lastVerifiedAt} freshness={r.freshness} />
                        </td>
                        <td className="py-2">
                          <div className="flex justify-end gap-1">
                            <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => verify.mutate(r.id)} disabled={verify.isPending} title="Confirm the figures are still correct">
                              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Confirm current
                            </button>
                            <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => openEdit(r)} aria-label={`Edit ${r.medicine.name}`}>
                              <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                            </button>
                            <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => setHistoryFor(r)} aria-label={`History for ${r.medicine.name}`}>
                              <History className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={adding || Boolean(editing)} title={adding ? 'Add medicine to inventory' : `Update ${editing?.medicine.name ?? ''}`} onClose={() => (adding ? setAdding(false) : setEditing(null))}>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {adding && (
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">Medicine</p>
              {medicine ? (
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span>
                    <strong>{medicine.name}</strong> · {medicine.genericName} {medicine.strength}
                  </span>
                  <button type="button" className="text-xs text-teal-700 hover:underline" onClick={() => setMedicine(null)}>
                    Change
                  </button>
                </div>
              ) : (
                <MedicineAutocomplete placeholder="Type to find a catalogue medicine" onSelect={setMedicine} onSearch={() => setErrors({ ...errors, medicine: 'Choose a medicine from the suggestions' })} />
              )}
              {errors.medicine && <p className="mt-1 text-xs font-medium text-rose-600">{errors.medicine}</p>}
              <p className="mt-1 text-xs text-slate-500">Only catalogue medicines can be listed. Ask an administrator to add a missing product.</p>
            </div>
          )}
          <StockForm form={form} setForm={setForm} errors={errors} showNote={!adding} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => (adding ? setAdding(false) : setEditing(null))}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Saving…' : adding ? 'Add to inventory' : 'Save changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(historyFor) && Boolean(pharmacyId)} title={historyFor === 'all' ? `Change history · ${selected?.name ?? ''}` : `History · ${historyFor?.medicine.name ?? ''}`} onClose={() => setHistoryFor(null)}>
        {pharmacyId && historyFor && <HistoryList pharmacyId={pharmacyId} inventoryId={historyFor === 'all' ? undefined : historyFor.id} />}
      </Modal>
    </PageContainer>
  );
}
