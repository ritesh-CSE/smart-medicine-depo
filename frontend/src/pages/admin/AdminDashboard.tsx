import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Building2, ClipboardCheck, Pill, Users } from 'lucide-react';
import { adminService } from '../../services/accountService';
import { ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { StatCard } from '../../components/ui/StatCard';
import { roleLabels } from '../../lib/roles';
import { formatRelativeTime } from '../../lib/format';
import type { ApprovalStatus, Role, StatusCounts } from '../../types/api';

const statuses: ApprovalStatus[] = ['APPROVED', 'PENDING', 'REJECTED', 'SUSPENDED'];

function FacilityTable({ rows }: { rows: { label: string; counts: StatusCounts }[] }) {
  return (
    <div className="card overflow-x-auto p-5">
      <h2 className="font-semibold text-navy-900">Facilities by approval status</h2>
      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 font-medium">Type</th>
            {statuses.map((s) => (
              <th key={s} className="py-1 text-right font-medium capitalize">
                {s.toLowerCase()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map(({ label, counts }) => (
            <tr key={label}>
              <td className="py-2 font-medium text-slate-700">{label}</td>
              {statuses.map((s) => (
                <td key={s} className={`py-2 text-right ${s === 'PENDING' && counts[s] > 0 ? 'font-bold text-amber-700' : ''}`}>
                  {counts[s]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminDashboard() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: adminService.dashboard,
    refetchInterval: 60_000,
  });

  return (
    <PageContainer>
      <PageHeader
        title="Admin dashboard"
        description="Platform-wide accounts, facilities and recent activity."
        actions={
          <Link to="/admin/users" className="btn-primary">
            <Users className="h-4 w-4" aria-hidden /> Manage users
          </Link>
        }
      />
      {isLoading && <LoadingState label="Loading platform statistics…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={Users} label="Accounts" value={data.users.total} hint={`${data.users.inactive} disabled`} />
            <Link to="/admin/approvals" className="block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">
              <StatCard icon={ClipboardCheck} label="Pending approvals" value={data.pendingApprovals} hint="Open the approval queue" />
            </Link>
            <StatCard
              icon={Building2}
              label="Approved facilities"
              value={data.facilities.pharmacies.APPROVED + data.facilities.hospitals.APPROVED + data.facilities.bloodBanks.APPROVED}
            />
            <StatCard icon={Pill} label="Medicines in catalogue" value={data.catalogue.medicines} hint={`${data.catalogue.inventoryRows} stock rows`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="font-semibold text-navy-900">Accounts by role</h2>
              <div className="mt-4 h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(Object.keys(data.users.byRole) as Role[]).map((role) => ({ role: roleLabels[role], count: data.users.byRole[role] }))}
                    margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="role" tick={{ fontSize: 11 }} interval={0} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Accounts" fill="#273b6b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <FacilityTable
              rows={[
                { label: 'Pharmacies', counts: data.facilities.pharmacies },
                { label: 'Hospitals', counts: data.facilities.hospitals },
                { label: 'Blood banks', counts: data.facilities.bloodBanks },
              ]}
            />
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-navy-900">Recent activity</h2>
              <Link to="/admin/audit" className="text-sm font-medium text-teal-700 hover:underline">
                Full audit log
              </Link>
            </div>
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {data.recentAudit.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-mono text-xs font-semibold text-navy-700">{entry.action}</span>{' '}
                    <span className="text-slate-600">
                      {entry.entityType}
                      {entry.entityId ? ` #${entry.entityId}` : ''}
                    </span>
                  </span>
                  <span className="text-xs text-slate-500">
                    {entry.actor ? `${entry.actor.name} · ` : 'system · '}
                    {formatRelativeTime(entry.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
