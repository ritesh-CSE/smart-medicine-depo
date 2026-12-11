import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, RefreshCw } from 'lucide-react';
import { predictionService } from '../../services/predictionService';
import { useMyPharmacy } from '../../hooks/useMyPharmacy';
import { PharmacyPicker } from '../../components/facility/PharmacyPicker';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { ModelCard, PredictionDetail, PredictionDisclaimer, RiskBadge, pct, urgencyLabel } from '../../components/predictions/PredictionParts';
import { formatRelativeTime } from '../../lib/format';
import type { RiskLevel, ShortagePrediction } from '../../types/api';

const FILTERS: (RiskLevel | 'ALL')[] = ['ALL', 'HIGH', 'MEDIUM', 'LOW'];

export function OwnerPredictionsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { pharmacies, selected, select, isLoading: loadingPharmacies } = useMyPharmacy();
  const [risk, setRisk] = useState<RiskLevel | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<ShortagePrediction | null>(null);

  const model = useQuery({ queryKey: ['prediction-model'], queryFn: predictionService.model, staleTime: 60_000 });
  const list = useQuery({
    queryKey: ['predictions', selected?.id, risk, page],
    queryFn: () => predictionService.list({ pharmacyId: selected!.id, riskLevel: risk === 'ALL' ? undefined : risk, page, pageSize: 20 }),
    enabled: Boolean(selected),
    placeholderData: keepPreviousData,
  });

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['predictions'] });
  const runAll = useMutation({
    mutationFn: () => predictionService.runPharmacy(selected!.id),
    onSuccess: (r) => {
      toast.success(`Estimated ${r.created} medicine(s): ${r.counts.HIGH} high, ${r.counts.MEDIUM} medium, ${r.counts.LOW} low risk${r.skipped.length ? `; ${r.skipped.length} skipped for lack of history` : ''}`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const runOne = useMutation({
    mutationFn: (p: ShortagePrediction) => predictionService.runOne(selected!.id, p.medicine.id),
    onSuccess: (p) => {
      setDetail(p);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const modelReady = model.data?.available === true;

  return (
    <PageContainer>
      <PageHeader
        title="Shortage risk"
        description="Estimated chance that each medicine runs out within the forecast window, from recent demand, searches, restocks and your current stock."
        actions={
          selected && (
            <button type="button" className="btn-primary" onClick={() => runAll.mutate()} disabled={!modelReady || runAll.isPending}>
              <Play className="h-4 w-4" aria-hidden /> {runAll.isPending ? 'Estimating…' : 'Estimate all medicines'}
            </button>
          )
        }
      />
      <div className="space-y-6">
        {model.data && <PredictionDisclaimer text={model.data.disclaimer} />}
        {model.isLoading && <LoadingState label="Checking the prediction model…" />}
        {model.data && <ModelCard status={model.data} />}
        {loadingPharmacies && <LoadingState />}
        {!loadingPharmacies && pharmacies.length === 0 && <EmptyState title="No pharmacies registered" description="Register a pharmacy and list stock to get shortage estimates." />}
        {selected && (
          <section className="card p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <PharmacyPicker pharmacies={pharmacies} selectedId={selected.id} onSelect={(id) => { select(id); setPage(1); }} />
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by risk">
                {FILTERS.map((f) => (
                  <button key={f} type="button" aria-pressed={risk === f} onClick={() => { setRisk(f); setPage(1); }} className={`rounded-full border px-3 py-1 text-xs font-medium ${risk === f ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
                    {f === 'ALL' ? 'All' : `${f[0]}${f.slice(1).toLowerCase()}`}
                    {list.data && f !== 'ALL' && ` (${list.data.meta.counts[f]})`}
                  </button>
                ))}
              </div>
            </div>
            {list.data?.meta.lastRunAt && <p className="mt-2 text-xs text-slate-500">Last estimated {formatRelativeTime(list.data.meta.lastRunAt)}.</p>}
            {list.isLoading && <LoadingState />}
            {list.isError && <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />}
            {list.data && list.data.items.length === 0 && (
              <div className="mt-4">
                <EmptyState title={risk === 'ALL' ? 'No estimates yet' : 'No medicines at this risk level'} description={risk === 'ALL' ? 'Use “Estimate all medicines” to run the model for this pharmacy.' : undefined} />
              </div>
            )}
            {list.data && list.data.items.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Medicine</th>
                      <th className="py-2 pr-4">Risk</th>
                      <th className="py-2 pr-4 text-right">Chance</th>
                      <th className="py-2 pr-4">Action</th>
                      <th className="py-2 pr-4">Top indicator</th>
                      <th className="py-2 text-right" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {list.data.items.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-4">
                          <span className="font-medium text-navy-900">{p.medicine.name}</span>
                          <span className="block text-xs text-slate-500">{p.medicine.genericName} · {p.medicine.strength}</span>
                        </td>
                        <td className="py-2 pr-4"><RiskBadge level={p.riskLevel} /></td>
                        <td className="py-2 pr-4 text-right font-semibold">{pct(p.probability)}</td>
                        <td className="py-2 pr-4 text-xs">{urgencyLabel[p.restockUrgency]}</td>
                        <td className="max-w-xs py-2 pr-4 text-xs text-slate-600">{p.contributingFactors[0]?.description ?? '—'}</td>
                        <td className="py-2 text-right">
                          <div className="flex justify-end gap-1">
                            <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => setDetail(p)} aria-label={`Details for ${p.medicine.name}`}>Details</button>
                            <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => runOne.mutate(p)} disabled={!modelReady || runOne.isPending} aria-label={`Re-estimate ${p.medicine.name} with similar patterns`}>
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {list.data.meta.totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-center gap-3 text-xs">
                    <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                    <span>Page {page} of {list.data.meta.totalPages}</span>
                    <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page >= list.data.meta.totalPages} onClick={() => setPage(page + 1)}>Next</button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
      <Modal open={detail !== null} wide title={detail ? `${detail.medicine.name} — shortage estimate` : ''} onClose={() => setDetail(null)}>
        {detail && <PredictionDetail prediction={detail} />}
        {detail && !detail.inputFeatures.similar && (
          <button type="button" className="btn-secondary mt-4 text-xs" onClick={() => runOne.mutate(detail)} disabled={!modelReady || runOne.isPending}>
            {runOne.isPending ? 'Finding…' : 'Re-estimate and find similar demand patterns'}
          </button>
        )}
      </Modal>
    </PageContainer>
  );
}
