import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { predictionService } from '../../services/predictionService';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { ModelCard, PredictionDetail, PredictionDisclaimer, RiskBadge, pct, riskLabel } from '../../components/predictions/PredictionParts';
import type { RiskLevel, ShortagePrediction } from '../../types/api';

const LEVELS: RiskLevel[] = ['HIGH', 'MEDIUM', 'LOW'];
const levelStyle: Record<RiskLevel, string> = { HIGH: 'bg-rose-50 text-rose-700', MEDIUM: 'bg-amber-50 text-amber-800', LOW: 'bg-emerald-50 text-emerald-700' };

export function AdminPredictionsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [detail, setDetail] = useState<ShortagePrediction | null>(null);
  const model = useQuery({ queryKey: ['prediction-model'], queryFn: predictionService.model, staleTime: 60_000 });
  const overview = useQuery({ queryKey: ['prediction-overview'], queryFn: predictionService.overview });
  const runAll = useMutation({
    mutationFn: predictionService.runAll,
    onSuccess: (r) => {
      toast.success(`Estimated ${r.created} medicine(s) across ${r.pharmacies} pharmacies: ${r.HIGH} high risk`);
      void queryClient.invalidateQueries({ queryKey: ['prediction-overview'] });
      void queryClient.invalidateQueries({ queryKey: ['predictions'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <PageContainer>
      <PageHeader
        title="Shortage prediction"
        description="Model status, evaluation against the baseline, and the latest risk estimates across all approved pharmacies."
        actions={
          <button type="button" className="btn-primary" onClick={() => runAll.mutate()} disabled={model.data?.available !== true || runAll.isPending}>
            <Play className="h-4 w-4" aria-hidden /> {runAll.isPending ? 'Estimating…' : 'Run for all pharmacies'}
          </button>
        }
      />
      <div className="space-y-6">
        {model.data && <PredictionDisclaimer text={model.data.disclaimer} />}
        {model.isLoading && <LoadingState />}
        {model.data && <ModelCard status={model.data} />}
        {overview.isLoading && <LoadingState />}
        {overview.isError && <ErrorState message={overview.error.message} onRetry={() => void overview.refetch()} />}
        {overview.data && (
          <>
            <dl className="grid gap-4 sm:grid-cols-3">
              {LEVELS.map((l) => (
                <div key={l} className={`rounded-2xl p-4 ${levelStyle[l]}`}>
                  <dt className="text-xs font-medium">{riskLabel[l]}</dt>
                  <dd className="text-3xl font-bold">{overview.data.counts[l]}</dd>
                </div>
              ))}
            </dl>
            <div className="grid gap-6 lg:grid-cols-3">
              <section className="card p-5 lg:col-span-2">
                <h2 className="mb-3 font-semibold text-navy-900">Highest-risk listings</h2>
                {overview.data.top.length === 0 ? (
                  <EmptyState title="No high-risk estimates" description="Run the model to refresh estimates." />
                ) : (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {overview.data.top.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>
                          <span className="font-medium text-navy-900">{p.medicine.name}</span>
                          <span className="block text-xs text-slate-500">{p.pharmacy?.name}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <RiskBadge level={p.riskLevel} />
                          <span className="font-semibold">{pct(p.probability)}</span>
                          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => setDetail(p)}>Details</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="card p-5">
                <h2 className="mb-3 font-semibold text-navy-900">Medicines at risk in most pharmacies</h2>
                {overview.data.medicinesAtRisk.length === 0 ? (
                  <p className="text-sm text-slate-500">None flagged.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {overview.data.medicinesAtRisk.map((m) => (
                      <li key={m.medicineId} className="flex justify-between gap-2">
                        <span>{m.name}</span>
                        <span className="font-semibold text-rose-700">{m.pharmacies}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </div>
      <Modal open={detail !== null} wide title={detail ? `${detail.medicine.name} — shortage estimate` : ''} onClose={() => setDetail(null)}>
        {detail && <PredictionDetail prediction={detail} />}
      </Modal>
    </PageContainer>
  );
}
