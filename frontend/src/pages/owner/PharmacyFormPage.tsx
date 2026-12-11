import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crosshair } from 'lucide-react';
import { pharmacyService } from '../../services/medicineService';
import { facilityService } from '../../services/accountService';
import { ApiError } from '../../lib/api';
import { parseCoordinate, useGeolocation } from '../../hooks/useGeolocation';
import { useToast } from '../../components/ui/Toast';
import { TextField } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import type { OwnedPharmacy, PharmacyPayload } from '../../types/api';

type Form = Record<'name' | 'address' | 'city' | 'state' | 'pincode' | 'latitude' | 'longitude' | 'phone' | 'email' | 'openingHours' | 'licenseNumber', string> & { is24x7: boolean };

const blank: Form = { name: '', address: '', city: '', state: '', pincode: '', latitude: '', longitude: '', phone: '', email: '', openingHours: '', licenseNumber: '', is24x7: false };

const fromPharmacy = (p: OwnedPharmacy): Form => ({
  name: p.name,
  address: p.address,
  city: p.city,
  state: p.state ?? '',
  pincode: p.pincode ?? '',
  latitude: String(p.latitude),
  longitude: String(p.longitude),
  phone: p.phone,
  email: p.email ?? '',
  openingHours: p.openingHours ?? '',
  licenseNumber: p.licenseNumber,
  is24x7: p.is24x7,
});

function validate(form: Form, isNew: boolean) {
  const errors: Record<string, string> = {};
  if (form.name.trim().length < 3) errors.name = 'At least 3 characters';
  if (form.address.trim().length < 5) errors.address = 'Enter the full street address';
  if (form.city.trim().length < 2) errors.city = 'Required';
  if (form.state.trim().length < 2) errors.state = 'Required';
  if (!/^[A-Za-z0-9 -]{4,12}$/.test(form.pincode.trim())) errors.pincode = 'Enter a valid postal code';
  if (parseCoordinate(form.latitude, 'lat') === null) errors.latitude = 'Between -90 and 90';
  if (parseCoordinate(form.longitude, 'lng') === null) errors.longitude = 'Between -180 and 180';
  if (!/^\+?[0-9][0-9\s-]{6,18}$/.test(form.phone.trim())) errors.phone = 'Digits, spaces, dashes and a leading +';
  if (form.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) errors.email = 'Enter a valid email';
  if (isNew && !/^[A-Za-z0-9/-]{4,64}$/.test(form.licenseNumber.trim())) errors.licenseNumber = 'Letters, digits, / and -';
  return errors;
}

export function PharmacyFormPage() {
  const params = useParams();
  const editId = params.id ? Number(params.id) : null;
  const isNew = editId === null;
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const geo = useGeolocation();
  const [form, setForm] = useState<Form>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mine = useQuery({ queryKey: ['my-pharmacies'], queryFn: facilityService.myPharmacies, enabled: !isNew });
  const existing = mine.data?.find((p) => p.id === editId);

  useEffect(() => {
    if (existing) setForm(fromPharmacy(existing));
  }, [existing]);

  // Only a fix requested from this form's own button fills the coordinates.
  const [locateRequested, setLocateRequested] = useState(false);
  useEffect(() => {
    if (locateRequested && geo.status === 'ready' && geo.location?.source === 'device') {
      setForm((f) => ({ ...f, latitude: geo.location!.latitude.toFixed(6), longitude: geo.location!.longitude.toFixed(6) }));
      setLocateRequested(false);
    }
  }, [locateRequested, geo.status, geo.location]);

  const save = useMutation({
    mutationFn: (payload: PharmacyPayload) => (isNew ? pharmacyService.register(payload) : pharmacyService.update(editId!, payload)),
    onSuccess: (p) => {
      toast.success(isNew ? `${p.name} submitted for administrator approval` : p.status === 'PENDING' && existing?.status === 'REJECTED' ? 'Changes saved and resubmitted for approval' : 'Pharmacy details saved');
      void queryClient.invalidateQueries({ queryKey: ['my-pharmacies'] });
      navigate('/dashboard/pharmacy');
    },
    onError: (e: Error) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      toast.error(e instanceof ApiError && e.code === 'CONFLICT' ? 'That licence number is already registered.' : e.message);
    },
  });

  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = validate(form, isNew);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const payload: PharmacyPayload = {
      name: form.name.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      pincode: form.pincode.trim(),
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
      openingHours: form.openingHours.trim() || null,
      is24x7: form.is24x7,
      ...(isNew ? { licenseNumber: form.licenseNumber.trim() } : {}),
    };
    save.mutate(payload);
  };

  if (!isNew && mine.isLoading) return <PageContainer><LoadingState /></PageContainer>;
  if (!isNew && (mine.isError || !existing)) return <PageContainer><ErrorState message="Pharmacy not found among your registrations." /></PageContainer>;

  return (
    <PageContainer>
      <PageHeader
        title={isNew ? 'Register a pharmacy' : `Edit ${existing?.name}`}
        description={isNew ? 'New pharmacies are reviewed by an administrator before they appear in public search.' : 'Changing the map coordinates marks the location as unverified until an administrator checks it again.'}
      />
      {existing?.status === 'REJECTED' && (
        <p className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Rejected{existing.rejectionReason ? `: ${existing.rejectionReason}` : ''}. Saving your corrections resubmits the pharmacy for approval.
        </p>
      )}
      <form onSubmit={submit} noValidate className="card grid gap-4 p-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField label="Pharmacy name" value={form.name} onChange={set('name')} error={errors.name} required maxLength={160} />
        </div>
        <div className="sm:col-span-2">
          <TextField label="Street address" value={form.address} onChange={set('address')} error={errors.address} required maxLength={255} />
        </div>
        <TextField label="City" value={form.city} onChange={set('city')} error={errors.city} required />
        <TextField label="State" value={form.state} onChange={set('state')} error={errors.state} required />
        <TextField label="Postal code" value={form.pincode} onChange={set('pincode')} error={errors.pincode} required />
        <TextField label="Phone" type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} required />
        <TextField label="Email (optional)" type="email" value={form.email} onChange={set('email')} error={errors.email} />
        {isNew ? (
          <TextField label="Drug licence number" value={form.licenseNumber} onChange={set('licenseNumber')} error={errors.licenseNumber} required hint="Checked by the administrator during approval" />
        ) : (
          <TextField label="Drug licence number" value={form.licenseNumber} disabled hint="Contact an administrator to change the licence number" />
        )}

        <fieldset className="rounded-xl border border-slate-200 p-4 sm:col-span-2">
          <legend className="px-1 text-sm font-medium text-slate-700">Map location</legend>
          <p className="mb-3 text-xs text-slate-500">
            Enter the coordinates of the pharmacy entrance, or use your device location while you are at the pharmacy. Locations stay marked
            “unverified” until an administrator confirms them.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Latitude" inputMode="decimal" value={form.latitude} onChange={set('latitude')} error={errors.latitude} required />
            <TextField label="Longitude" inputMode="decimal" value={form.longitude} onChange={set('longitude')} error={errors.longitude} required />
            <div className="self-end pb-1">
              <button type="button" className="btn-secondary w-full" onClick={() => {
                  setLocateRequested(true);
                  geo.locate();
                }}
                disabled={geo.status === 'locating'}>
                <Crosshair className="h-4 w-4" aria-hidden /> {geo.status === 'locating' ? 'Locating…' : 'Use device location'}
              </button>
            </div>
          </div>
          {geo.error && <p className="mt-2 text-xs text-amber-700">{geo.error}</p>}
          {geo.location?.source === 'device' && geo.location.accuracyMeters && <p className="mt-2 text-xs text-slate-500">Device accuracy about ±{Math.round(geo.location.accuracyMeters)} m.</p>}
        </fieldset>

        <TextField label="Opening hours" value={form.openingHours} onChange={set('openingHours')} placeholder="e.g. 09:00 - 22:00" maxLength={120} disabled={form.is24x7} />
        <label className="flex items-center gap-2 self-end pb-3 text-sm text-slate-700">
          <input type="checkbox" checked={form.is24x7} onChange={(e) => setForm({ ...form, is24x7: e.target.checked })} />
          Open 24 hours
        </label>

        <div className="flex justify-end gap-2 sm:col-span-2">
          <Link to="/dashboard/pharmacy" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : isNew ? 'Submit for approval' : 'Save changes'}
          </button>
        </div>
      </form>
    </PageContainer>
  );
}
