import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { facilityService } from '../services/accountService';

/** The owner's pharmacies plus the one selected via ?pharmacy= (defaults to the first). */
export function useMyPharmacy() {
  const [params, setParams] = useSearchParams();
  const query = useQuery({ queryKey: ['my-pharmacies'], queryFn: facilityService.myPharmacies });
  const requested = Number(params.get('pharmacy'));
  const pharmacies = query.data ?? [];
  const selected = pharmacies.find((p) => p.id === requested) ?? pharmacies[0] ?? null;

  useEffect(() => {
    if (selected && requested !== selected.id) {
      const next = new URLSearchParams(params);
      next.set('pharmacy', String(selected.id));
      setParams(next, { replace: true });
    }
  }, [selected, requested, params, setParams]);

  const select = (id: number) => {
    const next = new URLSearchParams(params);
    next.set('pharmacy', String(id));
    setParams(next);
  };

  return { ...query, pharmacies, selected, select };
}
