import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, ShieldCheck } from 'lucide-react';
import { facilityService } from '../../services/accountService';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { BloodBankCard } from '../../components/facility/BloodBankCard';

export function BloodBankOperatorDashboard() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-blood-banks'],
    queryFn: facilityService.myBloodBanks,
    refetchInterval: 60_000,
  });

  return (
    <PageContainer>
      <PageHeader
        title="Blood bank dashboard"
        description="Units per blood group as last reported by your blood banks."
        actions={
          <Link to="/operator/blood-banks/new" className="btn-primary">
            <Plus className="h-4 w-4" aria-hidden /> Register blood bank
          </Link>
        }
      />
      <p className="mb-6 flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
        Only aggregate unit counts are stored. No donor personal information is collected or shown.
      </p>
      {isLoading && <LoadingState label="Loading your blood banks…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && data.length === 0 && (
        <EmptyState title="No blood banks registered" description="Blood banks you register need administrator approval." />
      )}
      {data && data.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.map((bank) => (
            <BloodBankCard key={bank.id} bank={bank} />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
