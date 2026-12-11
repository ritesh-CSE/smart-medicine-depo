import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { medicineService } from '../../services/medicineService';
import { Badge } from '../ui/Badge';
import type { MedicineSuggestion } from '../../types/api';

interface Props {
  initialValue?: string;
  rareOnly?: boolean;
  placeholder?: string;
  /** Free-text search submitted with Enter or the button. */
  onSearch: (query: string) => void;
  /** A specific medicine picked from the suggestion list. */
  onSelect: (medicine: MedicineSuggestion) => void;
}

function useDebounced<T>(value: T, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** Accessible combobox (WAI-ARIA 1.2 pattern) backed by /medicines/suggest. */
export function MedicineAutocomplete({ initialValue = '', rareOnly = false, placeholder = 'Search by medicine, brand or generic name', onSearch, onSelect }: Props) {
  const [value, setValue] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const wrapper = useRef<HTMLFormElement>(null);
  const term = useDebounced(value.trim());

  useEffect(() => setValue(initialValue), [initialValue]);

  const { data: suggestions = [], isFetching } = useQuery({
    queryKey: ['suggest', term, rareOnly],
    queryFn: () => medicineService.suggest(term, rareOnly),
    enabled: term.length >= 1,
    staleTime: 60_000,
  });

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (wrapper.current && !wrapper.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const showList = open && term.length >= 1 && suggestions.length > 0;

  const choose = (m: MedicineSuggestion) => {
    setValue(m.name);
    setOpen(false);
    setActive(-1);
    onSelect(m);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (showList && active >= 0) return choose(suggestions[active]);
    setOpen(false);
    onSearch(value.trim());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <form ref={wrapper} role="search" onSubmit={submit} className="relative">
      <label htmlFor={`${listId}-input`} className="sr-only">
        Medicine name
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id={`${listId}-input`}
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
            autoComplete="off"
            value={value}
            placeholder={placeholder}
            onChange={(e) => {
              setValue(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className="block w-full rounded-xl border border-slate-300 bg-white py-3 pl-9 pr-3 text-sm shadow-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
          />
        </div>
        <button type="submit" className="btn-primary px-5" disabled={value.trim().length < 2}>
          Search
        </button>
      </div>
      {showList && (
        <ul id={listId} role="listbox" aria-label="Suggestions" className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-card">
          {suggestions.map((m, i) => (
            <li
              key={m.id}
              id={`${listId}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(m)}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${i === active ? 'bg-teal-50' : ''}`}
            >
              <span>
                <span className="font-medium text-navy-900">{m.name}</span>
                <span className="block text-xs text-slate-500">
                  {m.genericName} · {m.strength}
                </span>
              </span>
              {m.isRare && <Badge tone="navy">Rare</Badge>}
            </li>
          ))}
        </ul>
      )}
      {open && isFetching && term.length >= 1 && suggestions.length === 0 && <p className="absolute mt-1 text-xs text-slate-500">Searching…</p>}
    </form>
  );
}
