import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import { adminOpsService } from '../../services/adminOpsService';
import { ApiError } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { TextField } from '../../components/ui/FormField';
import { PageContainer, PageHeader } from '../../components/ui/States';
import { roleLabels } from '../../lib/roles';
import type { Role } from '../../types/api';

const ROLES = Object.keys(roleLabels) as Role[];

export function validateBroadcast(title: string, message: string, link: string) {
  const errors: Record<string, string> = {};
  if (title.trim().length < 3) errors.title = 'At least 3 characters';
  if (message.trim().length < 5) errors.message = 'At least 5 characters';
  if (link.trim() && !/^\/[A-Za-z0-9/_?=&.-]*$/.test(link.trim())) errors.link = 'Use an in-app path such as /blood';
  return errors;
}

export function AdminBroadcastPage() {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [last, setLast] = useState<number | null>(null);

  const send = useMutation({
    mutationFn: () => adminOpsService.broadcast({ title: title.trim(), message: message.trim(), roles: roles.length ? roles : undefined, link: link.trim() || undefined }),
    onSuccess: (r) => {
      setLast(r.recipients);
      toast.success(`Notice delivered in-app to ${r.recipients} account(s)`);
      setTitle('');
      setMessage('');
      setLink('');
    },
    onError: (e: Error) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      toast.error(e.message);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = validateBroadcast(title, message, link);
    setErrors(errs);
    if (!Object.keys(errs).length) send.mutate();
  };

  return (
    <PageContainer>
      <PageHeader title="Broadcast notice" description="Send an in-app notification to every active account, or only to selected roles. No email or SMS provider is configured, so nothing leaves the platform." />
      <form onSubmit={submit} noValidate className="card max-w-2xl space-y-4 p-6">
        <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} maxLength={160} required />
        <label className="block text-sm font-medium text-slate-700">
          Message
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} rows={4} aria-invalid={Boolean(errors.message)} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          {errors.message && <span className="mt-1 block text-xs text-rose-600">{errors.message}</span>}
        </label>
        <TextField label="Link (optional)" value={link} onChange={(e) => setLink(e.target.value)} error={errors.link} placeholder="/blood" hint="An in-app path opened when the notice is clicked" />
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Recipients</legend>
          <p className="text-xs text-slate-500">Leave all unchecked to notify every active account.</p>
          <div className="mt-2 flex flex-wrap gap-4 text-sm">
            {ROLES.map((r) => (
              <label key={r} className="flex items-center gap-2">
                <input type="checkbox" checked={roles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r))} />
                {roleLabels[r]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex items-center justify-between gap-3">
          {last !== null ? <p className="text-xs text-slate-500">Last notice reached {last} account(s).</p> : <span />}
          <button type="submit" className="btn-primary" disabled={send.isPending}>
            <Megaphone className="h-4 w-4" aria-hidden /> {send.isPending ? 'Sending…' : 'Send notice'}
          </button>
        </div>
      </form>
    </PageContainer>
  );
}
