import { useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { PageContainer, PageHeader } from '../components/ui/States';
import { TextField } from '../components/ui/FormField';
import { useToast } from '../components/ui/Toast';
import { toApiError } from '../lib/api';
import { roleLabels } from '../lib/roles';
import { formatDateTime } from '../lib/format';
import { hasErrors, validateName, validatePassword, validatePhone, type FieldErrors } from '../lib/validation';

function ProfileForm() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [errors, setErrors] = useState<FieldErrors<'name' | 'phone'>>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const next = { name: validateName(name), phone: validatePhone(phone) };
    setErrors(next);
    if (hasErrors(next)) return;
    setSaving(true);
    try {
      const updated = await authService.updateProfile({ name: name.trim(), phone: phone.trim() || null });
      setUser(updated);
      toast.success('Profile updated');
    } catch (error) {
      const apiError = toApiError(error);
      setErrors(apiError.fieldErrors);
      toast.error(apiError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card space-y-4 p-6" onSubmit={handleSubmit} noValidate>
      <h2 className="font-semibold text-navy-900">Profile</h2>
      <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="name" />
      <TextField label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} autoComplete="tel" />
      <button type="submit" className="btn-primary" disabled={saving}>
        {saving ? 'Saving…' : 'Save changes'}
      </button>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<FieldErrors<'currentPassword' | 'newPassword' | 'confirm'>>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const next = {
      currentPassword: form.currentPassword ? undefined : 'Current password is required',
      newPassword: validatePassword(form.newPassword),
      confirm: form.newPassword !== form.confirm ? 'Passwords do not match' : undefined,
    };
    setErrors(next);
    if (hasErrors(next)) return;
    setSaving(true);
    try {
      await authService.changePassword(form.currentPassword, form.newPassword);
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Password changed');
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === 'INVALID_CURRENT_PASSWORD') setErrors({ currentPassword: apiError.message });
      else setErrors(apiError.fieldErrors);
      toast.error(apiError.message);
    } finally {
      setSaving(false);
    }
  }

  const update = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));

  return (
    <form className="card space-y-4 p-6" onSubmit={handleSubmit} noValidate>
      <h2 className="font-semibold text-navy-900">Change password</h2>
      <TextField label="Current password" type="password" autoComplete="current-password" value={form.currentPassword} onChange={update('currentPassword')} error={errors.currentPassword} />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        value={form.newPassword}
        onChange={update('newPassword')}
        error={errors.newPassword}
        hint="At least 8 characters with an uppercase letter, a lowercase letter and a digit."
      />
      <TextField label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={update('confirm')} error={errors.confirm} />
      <button type="submit" className="btn-primary" disabled={saving}>
        {saving ? 'Updating…' : 'Update password'}
      </button>
    </form>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <PageContainer>
      <PageHeader title="Profile and settings" description="Manage your personal details and password." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <ProfileForm />
          <PasswordForm />
        </div>
        <aside className="card h-fit p-6 text-sm">
          <h2 className="font-semibold text-navy-900">Account</h2>
          <dl className="mt-3 space-y-2">
            <div>
              <dt className="text-xs text-slate-500">Email</dt>
              <dd className="font-medium text-slate-800">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Role</dt>
              <dd className="font-medium text-slate-800">{roleLabels[user.role]}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Member since</dt>
              <dd className="font-medium text-slate-800">{formatDateTime(user.createdAt)}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </PageContainer>
  );
}
