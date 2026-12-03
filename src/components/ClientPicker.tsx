import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCurrency } from '../lib/format';

export interface ClientOption {
  id: number;
  company: string;
  name: string;
  pending_dues?: number;
}

interface ClientPickerProps {
  clients: ClientOption[];
  value: string;
  onChange: (clientId: string) => void;
  required?: boolean;
  placeholder?: string;
  emptyLabel?: string;
  showDues?: boolean;
  id?: string;
}

export function ClientPicker({
  clients,
  value,
  onChange,
  required = false,
  placeholder = 'Type to search or pick a client...',
  emptyLabel,
  showDues = false,
  id = 'cp-input',
}: ClientPickerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => clients.find((c) => String(c.id) === String(value)),
    [clients, value]
  );

  useEffect(() => {
    if (selected) {
      setQuery(`${selected.company} (${selected.name})`);
    } else if (!value) {
      setQuery('');
    }
  }, [selected, value]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && query === `${selected.company} (${selected.name})`)) {
      return clients;
    }
    return clients.filter(
      (c) => c.company.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  }, [clients, query, selected]);

  return (
    <div ref={wrapRef} className="relative flex-1">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          value={query}
          required={required}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            onChange('');
            setOpen(true);
          }}
          onInvalid={() => {
            if (required && !value) {
              inputRef.current?.setCustomValidity('Please select a client from the list');
            }
          }}
          className="win-input w-full pr-10"
        />
        {(query || value) && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setQuery('');
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="absolute right-[20px] top-[2px] h-[20px] w-[16px] bg-[#D4D0C8] text-black text-[10px] font-bold leading-none cursor-pointer"
            title="Clear"
            aria-label="Clear selection"
          >
            x
          </button>
        )}
        <span className="pointer-events-none absolute right-[2px] top-[2px] h-[20px] w-[16px] win-raised flex items-center justify-center text-[9px]">
          v
        </span>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-[1px] max-h-48 overflow-y-auto win-sunken p-[2px] z-50">
          {emptyLabel && !query && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setQuery('');
                setOpen(false);
              }}
              className="w-full text-left px-[4px] py-[2px] hover:bg-[#0A246A] hover:text-white cursor-pointer block"
            >
              {emptyLabel}
            </button>
          )}
          {filtered.length === 0 ? (
            <div className="px-[4px] py-[3px] text-center">No matching client found</div>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onChange(String(c.id));
                  setQuery(`${c.company} (${c.name})`);
                  inputRef.current?.setCustomValidity('');
                  setOpen(false);
                }}
                className="w-full text-left px-[4px] py-[2px] hover:bg-[#0A246A] hover:text-white flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="truncate">
                  {c.company} ({c.name})
                </span>
                {showDues && (
                  <span className="shrink-0 tabular-nums">
                    {(c.pending_dues ?? 0) > 0 ? `Due ${formatCurrency(c.pending_dues)}` : 'Settled'}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

