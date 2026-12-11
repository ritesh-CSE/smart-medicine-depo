import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Picks the facility named by ?{param}= from the caller's own list (defaults to the first) and keeps the URL in step.
 * While the list is refetching (e.g. right after registering a new facility) a requested id that is not in the
 * cached list is waited for instead of being replaced by the first facility.
 */
export function useSelectedFacility<T extends { id: number }>(items: T[] | undefined, param: string, refreshing = false) {
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get(param));
  const list = items ?? [];
  const match = list.find((f) => f.id === requested);
  const waiting = refreshing && requested > 0 && !match;
  const selected = waiting ? null : (match ?? list[0] ?? null);

  useEffect(() => {
    if (selected && requested !== selected.id) {
      const next = new URLSearchParams(params);
      next.set(param, String(selected.id));
      setParams(next, { replace: true });
    }
  }, [selected, requested, params, setParams, param]);

  const select = (id: number) => {
    const next = new URLSearchParams(params);
    next.set(param, String(id));
    setParams(next);
  };
  return { selected, select, waiting };
}
