import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Clock, Heart, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { notificationService, userService } from '../../services/accountService';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { FacilityInfo } from '../../components/facility/FacilityInfo';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { formatRelativeTime } from '../../lib/format';
import { toApiError } from '../../lib/api';

function Favorites() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['favorites'], queryFn: userService.favorites });
  const remove = useMutation({
    mutationFn: (pharmacyId: number) => userService.removeFavorite(pharmacyId),
    onSuccess: () => {
      toast.success('Removed from saved pharmacies');
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (err) => toast.error(toApiError(err).message),
  });

  if (isLoading) return <LoadingState label="Loading saved pharmacies…" />;
  if (isError) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data?.length) {
    return <EmptyState title="No saved pharmacies yet" description="Pharmacies you save from search results will appear here." />;
  }
  return (
    <ul className="space-y-3">
      {data.map(({ id, pharmacy }) => (
        <li key={id} className="card flex items-start justify-between gap-4 p-4">
          <FacilityInfo
            {...pharmacy}
            status={pharmacy.status === 'APPROVED' ? undefined : pharmacy.status}
            extra={pharmacy.is24x7 ? <Badge tone="teal">Open 24 hours</Badge> : undefined}
          />
          <button
            type="button"
            className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            aria-label={`Remove ${pharmacy.name} from saved pharmacies`}
            disabled={remove.isPending}
            onClick={() => remove.mutate(pharmacy.id)}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function RecentSearches() {
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['recent-searches'], queryFn: () => userService.recentSearches(8) });
  if (isLoading) return <LoadingState label="Loading recent searches…" />;
  if (isError) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data?.length) return <EmptyState title="No searches yet" description="Your medicine searches will be listed here." />;
  return (
    <ul className="card divide-y divide-slate-100">
      {data.map((search) => (
        <li key={search.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
          <div>
            <p className="font-medium text-slate-800">{search.query}</p>
            {search.medicine && <p className="text-xs text-slate-500">{search.medicine.genericName}</p>}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {search.searchType === 'RARE' && <Badge tone="navy">Rare</Badge>}
            <span>{search.resultsCount} results</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden />
              {formatRelativeTime(search.createdAt)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function LatestNotifications() {
  const { data, isLoading } = useQuery({ queryKey: ['notifications', 'latest'], queryFn: () => notificationService.list({ pageSize: 3 }) });
  if (isLoading) return <LoadingState />;
  if (!data?.items.length) return <EmptyState title="No notifications" />;
  return (
    <ul className="card divide-y divide-slate-100">
      {data.items.map((n) => (
        <li key={n.id} className="px-4 py-3 text-sm">
          <p className={`font-medium ${n.isRead ? 'text-slate-600' : 'text-navy-900'}`}>{n.title}</p>
          <p className="text-xs text-slate-500">{formatRelativeTime(n.createdAt)}</p>
        </li>
      ))}
      <li className="px-4 py-2 text-right">
        <Link to="/notifications" className="text-xs font-semibold text-teal-700 hover:underline">
          View all
        </Link>
      </li>
    </ul>
  );
}

export function UserDashboard() {
  const { user } = useAuth();
  return (
    <PageContainer>
      <PageHeader title={`Welcome, ${user?.name.split(' ')[0] ?? ''}`} description="Your saved pharmacies, recent searches and alerts." />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2" aria-labelledby="fav-heading">
          <h2 id="fav-heading" className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
            <Heart className="h-4 w-4 text-rose-500" aria-hidden /> Saved pharmacies
          </h2>
          <Favorites />
        </section>
        <div className="space-y-6">
          <section aria-labelledby="search-heading">
            <h2 id="search-heading" className="mb-3 font-semibold text-navy-900">
              Recent searches
            </h2>
            <RecentSearches />
          </section>
          <section aria-labelledby="notif-heading">
            <h2 id="notif-heading" className="mb-3 font-semibold text-navy-900">
              Latest notifications
            </h2>
            <LatestNotifications />
          </section>
        </div>
      </div>
    </PageContainer>
  );
}
