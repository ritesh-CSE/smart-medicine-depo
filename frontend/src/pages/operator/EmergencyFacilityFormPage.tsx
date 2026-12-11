import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crosshair } from 'lucide-react';
import { facilityService } from '../../services/accountService';
import { bedService, bloodService } from '../../services/emergencyService';
import { ApiError } from '../../lib/api';
import { parseCoordinate, useGeolocation } from '../../hooks/useGeolocation';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { SelectField, TextField } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import type { FacilityPayload, OwnedBloodBank, OwnedHospital } from '../../types/api';

type Kind = 'hospital' | 'blood_bank';

type Form = Record<'name' | 'address' | 'city' | 'state' | 'pincode' | 'latitude' | 'longitude' | 'phone' | 'email' | 'identifier' | 'emergencyPhone' | 'hospitalId', string> & {
  flag: boolean; // hasEmergencyDept for hospitals, is24x7 for blood banks
};

const blank = (kind: Kind): Form => ({ name: '', address: '', city: '', state: '', pincode: '', latitude: '', longitude: '', phone: '', email: '', identifier: '', emergencyPhone: '', hospitalId: '', flag: kind === 'hospital' });

const PHONE = /^\+?[0-9][0-9\s-]{6,18}$/;

export function validateFacilityForm(form: Form, kind: Kind, isNew: boolean) {
  const errors: Record<string, string> = {};
  if (form.name.trim().length < 3) errors.name = 'At least 3 characters';
  if (form.address.trim().length < 5) errors.address = 'Enter the full street address';
  if (form.city.trim().length < 2) errors.city = 'Required';
  if (form.state.trim().length < 2) errors.state = 'Required';
  if (!/^[A-Za-z0-9 -]{4,12}$/.test(form.pincode.trim())) errors.pincode = 'Enter a valid postal code';
  if (parseCoordinate(form.latitude, 'lat') === null) errors.latitude = 'Between -90 and 90';
  if (parseCoordinate(form.longitude, 'lng') === null) errors.longitude = 'Between -180 and 180';
  if (!PHONE.test(form.phone.trim())) errors.phone = 'Digits, spaces, dashes and a leading +';
  if (form.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) errors.email = 'Enter a valid email';
  if (kind === 'hospital' && form.emergencyPhone.trim() && !PHONE.test(form.emergencyPhone.trim())) errors.emergencyPhone = 'Digits, spaces, dashes and a leading +';
  if (isNew && !/^[A-Za-z0-9/-]{4,64}$/.test(form.identifier.trim())) errors.identifier = 'Letters, digits, / and -';
  return errors;
}

const fromExisting = (kind: Kind, f: OwnedHospital | OwnedBloodBank): Form => ({
  ...blank(kind),
  name: f.name,
  address: f.address,
  city: f.city,
  state: f.state ?? '',
  pincode: f.pincode ?? '',
  latitude: String(f.latitude),
  longitude: String(f.longitude),
  phone: f.phone,
  email: f.email ?? '',
  identifier: 'registrationNumber' in f ? f.registrationNumber : f.licenseNumber,
  emergencyPhone: 'emergencyPhone' in f ? (f.emergencyPhone ?? '') : '',
  flag: 'hasEmergencyDept' in f ? f.hasEmergencyDept : f.is24x7,
});

export function EmergencyFacilityFormPage({ kind }: { kind: Kind }) {
  const params = useParams();
  const editId = params.id ? Number(params.id) : null;
  const isNew = editId === null;
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const geo = useGeolocation();
  const { user } = useAuth();
  const isHospital = kind === 'hospital';
  const noun = isHospital ? 'hospital' : 'blood bank';
  const backTo = isHospital ? '/operator/beds' : '/operator/blood';
  const [form, setForm] = useState<Form>(() => blank(kind));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const hospitals = useQuery({ queryKey: ['my-hospitals'], queryFn: facilityService.myHospitals, enabled: user?.role === 'HOSPITAL_OPERATOR' });
  const banks = useQuery({ queryKey: ['my-blood-banks'], queryFn: facilityService.myBloodBanks, enabled: !isHospital && !isNew });
  const source = isHospital ? hospitals : banks;
  const existing: OwnedHospital | OwnedBloodBank | undefined = isNew
    ? undefined
    : isHospital
      ? hospitals.data?.hospitals.find((h) => h.id === editId)
      : banks.data?.find((b) => b.id === editId);

  useEffect(() => {
    if (existing) setForm(fromExisting(kind, existing));
  }, [existing, kind]);

  const [locateRequested, setLocateRequested] = useState(false);
  useEffect(() => {
    if (locateRequested && geo.status === 'ready' && geo.location?.source === 'device') {
      setForm((f) => ({ ...f, latitude: geo.location!.latitude.toFixed(6), longitude: geo.location!.longitude.toFixed(6) }));
      setLocateRequested(false);
    }
  }, [locateRequested, geo.status, geo.location]);

  const save = useMutation({
    mutationFn: async (base: FacilityPayload) => {
      if (isHospital) {
        const extra = { emergencyPhone: form.emergencyPhone.trim() || null, hasEmergencyDept: form.flag };
        return isNew ? bedService.register({ ...base, ...extra, registrationNumber: form.identifier.trim() }) : bedService.update(editId!, { ...base, ...extra });
      }
      return isNew
        ? bloodService.register({ ...base, is24x7: form.flag, licenseNumber: form.identifier.trim(), hospitalId: form.hospitalId ? Number(form.hospitalId) : null })
        : bloodService.update(editId!, { ...base, is24x7: form.flag });
    },
    onSuccess: (f) => {
      toast.success(isNew ? `${f.name} submitted for administrator approval` : f.status === 'PENDING' && existing?.status === 'REJECTED' ? 'Changes saved and resubmitted for approval' : 'Details saved');
      void queryClient.invalidateQueries({ queryKey: ['my-hospitals'] });
      void queryClient.invalidateQueries({ queryKey: ['my-blood-banks'] });
      navigate(`${backTo}?${isHospital ? 'hospital' : 'bank'}=${f.id}`);
    },
    onError: (e: Error) => {
      if (e instanceof ApiError) {
        const fe = { ...e.fieldErrors };
        if (fe.registrationNumber) fe.identifier = fe.registrationNumber;
        if (fe.licenseNumber) fe.identifier = fe.licenseNumber;
        setErrors(fe);
      }
      toast.error(e instanceof ApiError && e.code === 'CONFLICT' ? `That ${isHospital ? 'registration' : 'licence'} number is already registered.` : e.message);
    },
  });

  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = validateFacilityForm(form, kind, isNew);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    save.mutate({
      name: form.name.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      pincode: form.pincode.trim(),
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
    });
  };

  if (!isNew && source.isLoading) return <PageContainer><LoadingState /></PageContainer>;
  if (!isNew && (source.isError || !existing)) return <PageContainer><ErrorState message={`That ${noun} is not among your registrations.`} /></PageContainer>;

  return (
    <PageContainer>
      <PageHeader
        title={isNew ? `Register a ${noun}` : `Edit ${existing?.name}`}
        description={isNew ? `New ${noun}s are reviewed by an administrator before they appear in public search.` : 'Changing the map coordinates marks the location as unverified until an administrator checks it again.'}
      />
      {existing?.status === 'REJECTED' && (
        <p className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Rejected{existing.rejectionReason ? `: ${existing.rejectionReason}` : ''}. Saving your corrections resubmits it for approval.
        </p>
      )}
      <form onSubmit={submit} noValidate className="card grid gap-4 p-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField label={isHospital ? 'Hospital name' : 'Blood bank name'} value={form.name} onChange={set('name')} error={errors.name} required maxLength={160} />
        </div>
        <div className="sm:col-span-2">
          <TextField label="Street address" value={form.address} onChange={set('address')} error={errors.address} required maxLength={255} />
        </div>
        <TextField label="City" value={form.city} onChange={set('city')} error={errors.city} required />
        <TextField label="State" value={form.state} onChange={set('state')} error={errors.state} required />
        <TextField label="Postal code" value={form.pincode} onChange={set('pincode')} error={errors.pincode} required />
        <TextField label="Phone" type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} required />
        <TextField label="Email (optional)" type="email" value={form.email} onChange={set('email')} error={errors.email} />
        <TextField
          label={isHospital ? 'Hospital registration number' : 'Blood bank licence number'}
          value={form.identifier}
          onChange={set('identifier')}
          error={errors.identifier}
          required={isNew}
          disabled={!isNew}
          hint={isNew ? 'Checked by the administrator during approval' : 'Contact an administrator to change this number'}
        />
        {isHospital && <TextField label="Emergency phone (optional)" type="tel" value={form.emergencyPhone} onChange={set('emergencyPhone')} error={errors.emergencyPhone} />}
        {!isHospital && isNew && user?.role === 'HOSPITAL_OPERATOR' && (
          <SelectField
            label="Part of hospital (optional)"
            value={form.hospitalId}
            onChange={set('hospitalId')}
            error={errors.hospitalId}
            options={[{ value: '', label: 'Independent blood bank' }, ...(hospitals.data?.hospitals ?? []).map((h) => ({ value: String(h.id), label: h.name }))]}
          />
        )}

        <fieldset className="rounded-xl border border-slate-200 p-4 sm:col-span-2">
          <legend className="px-1 text-sm font-medium text-slate-700">Map location</legend>
          <p className="mb-3 text-xs text-slate-500">
            Enter the coordinates of the entrance, or use your device location while you are on site. Locations stay marked “unverified” until an administrator confirms them.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Latitude" inputMode="decimal" value={form.latitude} onChange={set('latitude')} error={errors.latitude} required />
            <TextField label="Longitude" inputMode="decimal" value={form.longitude} onChange={set('longitude')} error={errors.longitude} required />
            <div className="self-end pb-1">
              <button
                type="button"
                className="btn-secondary w-full"
                onClick={() => {
                  setLocateRequested(true);
                  geo.locate();
                }}
                disabled={geo.status === 'locating'}
              >
                <Crosshair className="h-4 w-4" aria-hidden /> {geo.status === 'locating' ? 'Locating…' : 'Use device location'}
              </button>
            </div>
          </div>
          {geo.error && <p className="mt-2 text-xs text-amber-700">{geo.error}</p>}
        </fieldset>

        <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
          <input type="checkbox" checked={form.flag} onChange={(e) => setForm({ ...form, flag: e.target.checked })} />
          {isHospital ? 'Has an emergency department' : 'Open 24 hours'}
        </label>

        <div className="flex justify-end gap-2 sm:col-span-2">
          <Link to={backTo} className="btn-secondary">Cancel</Link>
          <button type="submit" className="btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : isNew ? 'Submit for approval' : 'Save changes'}
          </button>
        </div>
      </form>
    </PageContainer>
  );
}
