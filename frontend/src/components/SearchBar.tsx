"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

type Hit = {
  id: string;
  name?: string;
  category?: string;
};

function useDebouncedValue<T>(value: T, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

export function SearchBar({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, 300);
  const [results, setResults] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const trimmed = useMemo(() => debounced.trim(), [debounced]);

  useEffect(() => {
    if (!trimmed) {
      setResults([]);
      setOpen(false);
      return;
    }

    setLoading(true);
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    fetch(`/api/search?q=${encodeURIComponent(trimmed)}&page=1&sort=relevance`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("search failed"))))
      .then((data) => {
        const hits = Array.isArray(data?.hits) ? data.hits.slice(0, 5) : [];
        setResults(
          hits.map((h: any) => ({
            id: String(h.id ?? h._id ?? ""),
            name: h.name,
            category: h.category,
          }))
        );
        setOpen(true);
      })
      .catch(() => {
        // ignore noise; UI will just show nothing
        setResults([]);
        setOpen(false);
      })
      .finally(() => setLoading(false));
  }, [trimmed]);

  function goToSearch(term: string) {
    const t = term.trim();
    if (!t) return;
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(t)}`);
  }

  return (
    <div className={`relative ${className}`}>
      <div className="flex items-center gap-2 rounded-2xl border border-orange-200 bg-white px-3 py-2 shadow-sm focus-within:ring-2 focus-within:ring-orange-300">
        <Search className="h-4 w-4 text-orange-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") goToSearch(query);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Search snacks, spices, atta..."
          className="w-full bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
        />
        {loading ? <span className="text-xs text-zinc-400">…</span> : null}
      </div>

      {open && results.length ? (
        <div className="absolute z-50 mt-2 w-full overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-lg">
          <ul className="max-h-80 overflow-auto">
            {results.map((r) => (
              <li key={r.id}>
                <button
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-orange-50"
                  onClick={() => goToSearch(r.name || query)}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-zinc-900">{r.name || "Product"}</div>
                    <div className="truncate text-xs text-zinc-500">{r.category || "Grocery"}</div>
                  </div>
                  <span className="text-xs font-medium text-orange-600">View</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

