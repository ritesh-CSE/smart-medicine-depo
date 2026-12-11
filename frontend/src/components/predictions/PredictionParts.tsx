import { ArrowDownRight, ArrowUpRight, FlaskConical } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '../ui/Badge';
import { formatDateTime } from '../../lib/format';
import type { ModelStatus, RestockUrgency, RiskLevel, ShortagePrediction } from '../../types/api';

export const riskTone: Record<RiskLevel, 'green' | 'amber' | 'red'> = { LOW: 'green', MEDIUM: 'amber', HIGH: 'red' };
export const riskLabel: Record<RiskLevel, string> = { LOW: 'Low risk', MEDIUM: 'Medium risk', HIGH: 'High risk' };
export const urgencyLabel: Record<RestockUrgency, string> = { NONE: 'No action', ROUTINE: 'Routine reorder', SOON: 'Reorder soon', IMMEDIATE: 'Reorder now' };

export const RiskBadge = ({ level }: { level: RiskLevel }) => <Badge tone={riskTone[level]}>{riskLabel[level]}</Badge>;
export const pct = (p: number) => `${Math.round(p * 100)}%`;

export function PredictionDisclaimer({ text }: { text: string }) {
  return (
    <p role="note" className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** Model version and hold-out metrics next to the baseline, so the model's value is visible rather than asserted. */
export function ModelCard({ status }: { status: ModelStatus }) {
  if (!status.available) {
    return (
      <section className="card p-5">
        <h2 className="font-semibold text-navy-900">Prediction model</h2>
        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{status.message}</p>
      </section>
    );
  }
  const { info } = status;
  const rows: { label: string; key: 'rocAuc' | 'prAuc' | 'precision' | 'recall' | 'f1' }[] = [
    { label: 'ROC-AUC', key: 'rocAuc' },
    { label: 'PR-AUC', key: 'prAuc' },
    { label: 'Precision', key: 'precision' },
    { label: 'Recall', key: 'recall' },
    { label: 'F1', key: 'f1' },
  ];
  const importance = info.featureImportances.slice(0, 8).map((f) => ({ name: f.feature.replace(/_/g, ' '), value: Math.round(f.importance * 1000) / 10 }));
  return (
    <section className="card grid gap-6 p-5 lg:grid-cols-2">
      <div>
        <h2 className="font-semibold text-navy-900">Prediction model</h2>
        <p className="mt-1 text-xs text-slate-500">
          {info.modelName} {info.modelVersion} · trained {formatDateTime(info.trainedAt)} · {info.forecastWindowDays}-day window · {info.dataset.series} series, {info.dataset.rows.toLocaleString()} rows
          {info.dataset.syntheticShare > 0 && ` · ${Math.round(info.dataset.syntheticShare * 100)}% synthetic data`}
        </p>
        <table className="mt-3 w-full text-sm">
          <caption className="sr-only">Hold-out metrics</caption>
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th className="py-1 font-medium">Hold-out metric (from {info.dataset.testFrom})</th>
              <th className="py-1 text-right font-medium">Random Forest</th>
              <th className="py-1 text-right font-medium">Baseline</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="py-1.5">{r.label}</td>
                <td className={`py-1.5 text-right font-semibold ${info.randomForest[r.key] >= info.baseline[r.key] ? 'text-teal-700' : 'text-slate-700'}`}>{info.randomForest[r.key].toFixed(3)}</td>
                <td className="py-1.5 text-right text-slate-600">{info.baseline[r.key].toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">Baseline: {info.baseline.name}. Metrics at a 0.5 threshold; risk levels use {pct(info.riskThresholds.medium)} (medium) and {pct(info.riskThresholds.high)} (high).</p>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-navy-900">Most influential inputs</h3>
        <div className="mt-2 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={importance} layout="vertical" margin={{ left: 40, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
              <XAxis type="number" tick={{ fontSize: 11 }} unit="%" />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} />
              <Tooltip formatter={(v) => [`${v}%`, 'Importance']} />
              <Bar dataKey="value" fill="#139f98" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}

export function PredictionDetail({ prediction }: { prediction: ShortagePrediction }) {
  const { inputFeatures: extra } = prediction;
  const similar = extra.similar;
  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <RiskBadge level={prediction.riskLevel} />
        <span className="text-2xl font-bold text-navy-900">{pct(prediction.probability)}</span>
        <span className="text-slate-600">estimated chance of a stock-out within {prediction.forecastWindowDays} days</span>
      </div>
      <p className="text-slate-600">
        Suggested action: <span className="font-semibold text-navy-900">{urgencyLabel[prediction.restockUrgency]}</span>. Baseline rule ({extra.baseline.name}):{' '}
        {extra.baseline.predictsShortage ? 'also flags a shortage' : 'does not flag a shortage'}.
      </p>
      <section>
        <h3 className="font-semibold text-navy-900">Indicators behind this estimate</h3>
        {prediction.contributingFactors.length === 0 ? (
          <p className="mt-1 text-slate-500">No single indicator stands out; stock and demand look typical.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {prediction.contributingFactors.map((f) => (
              <li key={f.feature} className="flex items-start gap-2">
                {f.direction === 'increases' ? <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-label="raises risk" /> : <ArrowDownRight className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-label="lowers risk" />}
                <span>{f.description}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-slate-500">These describe the inputs the model weighs most. They are not a causal analysis.</p>
      </section>
      {similar && similar.neighbours.length > 0 && (
        <section>
          <h3 className="font-semibold text-navy-900">Similar past demand patterns</h3>
          <p className="text-xs text-slate-500">
            Nearest {similar.neighbours.length} {similar.lookbackDays}-day demand shapes from history (k-nearest neighbours).{' '}
            {similar.stockoutShare !== null && `${pct(similar.stockoutShare)} were followed by a stock-out within ${similar.windowDays} days.`}
          </p>
          <ul className="mt-2 divide-y divide-slate-100">
            {similar.neighbours.map((n, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span>
                  {n.medicineName ?? `Medicine #${n.medicineId}`} · {n.pharmacyName ?? 'Another pharmacy'} · to {n.windowEnd}
                </span>
                <span className={n.stockoutFollowed ? 'text-rose-600' : 'text-slate-500'}>{n.stockoutFollowed ? 'stock-out followed' : 'no stock-out'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-slate-500">
        {prediction.modelName} {prediction.modelVersion} · {formatDateTime(prediction.createdAt)}
      </p>
    </div>
  );
}
