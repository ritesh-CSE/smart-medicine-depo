import { useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { medicineService } from '../../services/medicineService';
import { ApiError } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { SelectField, TextField } from '../../components/ui/FormField';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { dosageLabel } from '../../components/medicine/StockBadge';
import type { DosageForm, MedicinePayload, MedicineSummary } from '../../types/api';

const DOSAGE_FORMS: DosageForm[] = ['TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'INJECTION', 'INHALER', 'CREAM', 'DROPS', 'POWDER', 'SPRAY', 'OTHER'];

type Form = Omit<MedicinePayload, 'categoryId' | 'description'> & { categoryId: string; description: string };
const blank: Form = { name: '', genericName: '', brandName: '', categoryId: '', dosageForm: 'TABLET', strength: '', manufacturer: '', requiresPrescription: false, isRare: false, description: '', isActive: true };

const fromMedicine = (m: MedicineSummary): Form => ({
  name: m.name,
  genericName: m.genericName,
  brandName: m.brandName,
  categoryId: String(m.category.id),
  dosageForm: m.dosageForm,
  strength: m.strength,
  manufacturer: m.manufacturer,
  requiresPrescription: m.requiresPrescription,
  isRare: m.isRare,
  description: m.description ?? '',
  isActive: m.isActive,
});

export function AdminMedicinesPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [editing, setEditing] = useState<MedicineSummary | 'new' | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const categories = useQuery({ queryKey: ['categories'], queryFn: medicineService.categories });
  const list = useQuery({
    queryKey: ['admin-medicines', page, q, categoryId],
    queryFn: () => medicineService.list({ page, pageSize: 20, q: q.trim() || undefined, categoryId: categoryId ? Number(categoryId) : undefined, includeInactive: true }),
    placeholderData: keepPreviousData,
  });

  const save = useMutation({
    mutationFn: (payload: MedicinePayload) => (editing === 'new' ? medicineService.create(payload) : medicineService.update((editing as MedicineSummary).id, payload)),
    onSuccess: (m) => {
      toast.success(editing === 'new' ? `${m.name} added to the catalogue` : `${m.name} updated`);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-medicines'] });
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (e: Error) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      toast.error(e.message);
    },
  });

  const open = (target: MedicineSummary | 'new') => {
    setForm(target === 'new' ? blank : fromMedicine(target));
    setErrors({});
    setEditing(target);
  };

  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 2) errs.name = 'At least 2 characters';
    if (form.genericName.trim().length < 2) errs.genericName = 'At least 2 characters';
    if (!form.brandName.trim()) errs.brandName = 'Required';
    if (!form.categoryId) errs.categoryId = 'Choose a category';
    if (!form.strength.trim()) errs.strength = 'Required, e.g. 500 mg';
    if (form.manufacturer.trim().length < 2) errs.manufacturer = 'Required';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    save.mutate({
      ...form,
      name: form.name.trim(),
      genericName: form.genericName.trim(),
      brandName: form.brandName.trim(),
      strength: form.strength.trim(),
      manufacturer: form.manufacturer.trim(),
      categoryId: Number(form.categoryId),
      description: form.description.trim() || null,
    });
  };

  const categoryOptions = [{ value: '', label: 'Choose…' }, ...(categories.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))];

  return (
    <PageContainer>
      <PageHeader
        title="Medicine catalogue"
        description="Pharmacies can only list medicines from this catalogue. Deactivating a medicine hides it from search without deleting history."
        actions={
          <button type="button" className="btn-primary" onClick={() => open('new')}>
            <Plus className="h-4 w-4" aria-hidden /> Add medicine
          </button>
        }
      />
      <div className="card p-5">
        <div className="flex flex-wrap gap-3">
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, brand or generic"
            aria-label="Search catalogue"
            className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            aria-label="Filter by category"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All categories</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.medicineCount})
              </option>
            ))}
          </select>
        </div>
        {list.isLoading && <LoadingState />}
        {list.isError && <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />}
        {list.data && list.data.items.length === 0 && <div className="mt-4"><EmptyState title="No medicines match" /></div>}
        {list.data && list.data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Medicine</th>
                  <th className="py-2 pr-4">Generic</th>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Flags</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((m) => (
                  <tr key={m.id} className={m.isActive ? '' : 'opacity-60'}>
                    <td className="py-2 pr-4">
                      <span className="font-medium text-navy-900">{m.name}</span>
                      <span className="block text-xs text-slate-500">
                        {m.brandName} · {m.strength} · {dosageLabel(m.dosageForm)} · {m.manufacturer}
                      </span>
                    </td>
                    <td className="py-2 pr-4">{m.genericName}</td>
                    <td className="py-2 pr-4">{m.category.name}</td>
                    <td className="py-2 pr-4">
                      <div className="flex flex-wrap gap-1">
                        {m.isRare && <Badge tone="navy">Rare</Badge>}
                        {m.requiresPrescription && <Badge>Rx</Badge>}
                        {!m.isActive && <Badge tone="red">Inactive</Badge>}
                      </div>
                    </td>
                    <td className="py-2 text-right">
                      <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => open(m)} aria-label={`Edit ${m.name}`}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.data.meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-center gap-3 text-xs">
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <span>Page {page} of {list.data.meta.totalPages} · {list.data.meta.total} medicines</span>
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page >= list.data.meta.totalPages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal open={editing !== null} wide title={editing === 'new' ? 'Add medicine' : `Edit ${editing?.name ?? ''}`} onClose={() => setEditing(null)}>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <TextField label="Product name" value={form.name} onChange={set('name')} error={errors.name} required />
          <TextField label="Generic name" value={form.genericName} onChange={set('genericName')} error={errors.genericName} required />
          <TextField label="Brand name" value={form.brandName} onChange={set('brandName')} error={errors.brandName} required />
          <TextField label="Manufacturer" value={form.manufacturer} onChange={set('manufacturer')} error={errors.manufacturer} required />
          <SelectField label="Category" value={form.categoryId} onChange={set('categoryId')} error={errors.categoryId} options={categoryOptions} />
          <SelectField label="Dosage form" value={form.dosageForm} onChange={set('dosageForm')} options={DOSAGE_FORMS.map((d) => ({ value: d, label: dosageLabel(d) }))} />
          <TextField label="Strength" value={form.strength} onChange={set('strength')} error={errors.strength} required placeholder="e.g. 500 mg" />
          <div className="flex flex-col justify-end gap-2 text-sm text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.requiresPrescription} onChange={(e) => setForm({ ...form, requiresPrescription: e.target.checked })} /> Prescription required</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.isRare} onChange={(e) => setForm({ ...form, isRare: e.target.checked })} /> Rare / hard-to-find</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active (visible in search)</label>
          </div>
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            Description (optional)
            <textarea value={form.description} onChange={set('description')} maxLength={2000} rows={3} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
