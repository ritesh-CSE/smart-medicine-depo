import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SelectField, TextField } from '../../components/ui/FormField';
import { toApiError } from '../../lib/api';
import { dashboardPath, roleLabels } from '../../lib/roles';
import { hasErrors, validateEmail, validateName, validatePassword, validatePhone, type FieldErrors } from '../../lib/validation';
import type { SelfRegistrationRole } from '../../types/api';

type Field = 'name' | 'email' | 'password' | 'confirmPassword' | 'phone' | 'role';

export const registrationRoles: SelfRegistrationRole[] = ['USER', 'PHARMACY_OWNER', 'HOSPITAL_OPERATOR', 'BLOOD_BANK_OPERATOR'];

const roleHints: Record<SelfRegistrationRole, string> = {
  USER: 'Search medicines, blood and beds, and save pharmacies.',
  PHARMACY_OWNER: 'Register pharmacies and manage their stock. Each pharmacy needs admin approval before it appears in search.',
  HOSPITAL_OPERATOR: 'Register hospitals and update bed availability. Facilities need admin approval.',
  BLOOD_BANK_OPERATOR: 'Register blood banks and update units per blood group. Facilities need admin approval.',
};

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirmPassword: '', role: 'USER' as SelfRegistrationRole });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: FieldErrors<Field> = {
      name: validateName(form.name),
      email: validateEmail(form.email),
      phone: validatePhone(form.phone),
      password: validatePassword(form.password),
      confirmPassword: form.password !== form.confirmPassword ? 'Passwords do not match' : undefined,
    };
    setErrors(nextErrors);
    setFormError(null);
    if (hasErrors(nextErrors)) return;

    setSubmitting(true);
    try {
      const user = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      });
      navigate(dashboardPath[user.role], { replace: true });
    } catch (error) {
      const apiError = toApiError(error);
      setFormError(apiError.message);
      setErrors(apiError.fieldErrors as FieldErrors<Field>);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col px-4 py-12">
      <div className="card p-8">
        <h1 className="text-2xl font-bold text-navy-900">Create an account</h1>
        <p className="mt-1 text-sm text-slate-600">Choose the account type that matches how you will use the platform.</p>

        {formError && (
          <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {formError}
          </div>
        )}

        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          <SelectField
            label="Account type"
            value={form.role}
            onChange={update('role')}
            options={registrationRoles.map((role) => ({ value: role, label: roleLabels[role] }))}
            hint={roleHints[form.role]}
            error={errors.role}
          />
          <TextField label="Full name" autoComplete="name" value={form.name} onChange={update('name')} error={errors.name} />
          <TextField label="Email" type="email" autoComplete="email" value={form.email} onChange={update('email')} error={errors.email} />
          <TextField
            label="Phone (optional)"
            type="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={update('phone')}
            error={errors.phone}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={update('password')}
            error={errors.password}
            hint="At least 8 characters with an uppercase letter, a lowercase letter and a digit."
          />
          <TextField
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={update('confirmPassword')}
            error={errors.confirmPassword}
          />
          <button type="submit" className="btn-primary w-full" disabled={submitting}>
            <UserPlus className="h-4 w-4" aria-hidden />
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-teal-700 hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
