import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export function ForbiddenPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
      <ShieldAlert className="h-8 w-8 text-rose-500" aria-hidden />
      <h1 className="mt-3 text-2xl font-bold text-navy-900">Access denied</h1>
      <p className="mt-2 text-sm text-slate-600">Your account role does not have permission to view this page.</p>
      <Link to="/dashboard" className="btn-primary mt-6">
        Go to my dashboard
      </Link>
    </div>
  );
}
