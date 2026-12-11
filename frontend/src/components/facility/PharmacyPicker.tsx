import type { OwnedPharmacy } from '../../types/api';

export function PharmacyPicker({ pharmacies, selectedId, onSelect }: { pharmacies: OwnedPharmacy[]; selectedId: number | undefined; onSelect: (id: number) => void }) {
  if (pharmacies.length <= 1) return null;
  return (
    <label className="text-xs font-medium text-slate-600">
      Pharmacy
      <select value={selectedId} onChange={(e) => onSelect(Number(e.target.value))} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
        {pharmacies.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.status !== 'APPROVED' ? ` (${p.status.toLowerCase()})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
