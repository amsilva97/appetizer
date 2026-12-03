"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { buildSearchUrl, isTypingTarget, rankApps, type SearchApp, type WebSearch } from "@/lib/search";
import { openAppUrl } from "@/lib/mobile";

interface SearchData {
  apps: SearchApp[];
  webSearch: WebSearch | null;
}

/** Opens the search bar on "/" (when not typing somewhere) or Ctrl/Cmd+K. */
export function useSearchHotkey(onOpen: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    function onKey(e: globalThis.KeyboardEvent) {
      const isCmdK = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k";
      const isSlash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target);
      if (!isCmdK && !isSlash) return;
      e.preventDefault();
      onOpen();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpen, enabled]);
}

export function SearchIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function ResultIcon({ app }: { app: SearchApp }) {
  const [failed, setFailed] = useState(false);
  if (app.logoUrl && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={app.logoUrl} alt="" className="w-7 h-7 rounded-md object-contain shrink-0" onError={() => setFailed(true)} />;
  }
  return (
    <span className="w-7 h-7 rounded-md shrink-0 bg-white/[0.08] flex items-center justify-center text-[10px] font-bold text-zinc-300">
      {app.title.slice(0, 2).toUpperCase()}
    </span>
  );
}

type Row = { kind: "app"; app: SearchApp } | { kind: "web"; query: string };

interface Props {
  open: boolean;
  onClose: () => void;
}

/** The search window: type to find an app on any page you can see, or search the web. */
export default function SearchPalette({ open, onClose }: Props) {
  if (!open) return null;
  return createPortal(<SearchPanel onClose={onClose} />, document.body);
}

function SearchPanel({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [data, setData] = useState<SearchData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const ctrl = new AbortController();
    fetch("/api/search", { signal: ctrl.signal, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<SearchData>) : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((json) => setData({ apps: Array.isArray(json.apps) ? json.apps : [], webSearch: json.webSearch ?? null }))
      .catch((err: Error) => { if (err.name !== "AbortError") setLoadError(true); });
    return () => ctrl.abort();
  }, []);

  const trimmed = query.trim();
  const rows = useMemo<Row[]>(() => {
    const apps = data ? (trimmed ? rankApps(data.apps, trimmed) : data.apps.slice(0, 8)) : [];
    const result: Row[] = apps.map((app) => ({ kind: "app", app }));
    if (trimmed && data?.webSearch) result.push({ kind: "web", query: trimmed });
    return result;
  }, [data, trimmed]);

  const active = Math.min(selected, Math.max(rows.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(row: Row | undefined) {
    if (!row) return;
    if (row.kind === "app") openAppUrl(row.app.url);
    else if (data?.webSearch) openAppUrl(buildSearchUrl(data.webSearch.template, row.query));
    onClose();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setSelected((active + 1) % Math.max(rows.length, 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSelected((active - 1 + rows.length) % Math.max(rows.length, 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(rows[active]); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  }

  const emptyText = loadError
    ? "Couldn't load your apps"
    : !data
      ? "Loading…"
      : trimmed
        ? "No apps match"
        : "No apps with a link yet";

  return (
    <div
      className="fixed inset-0 z-[10000] flex justify-center items-start pt-[12vh] px-4 bg-black/50 backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="w-full max-w-xl bg-zinc-900/95 border border-zinc-800 rounded-2xl shadow-2xl shadow-black/60 overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 border-b border-zinc-800">
          <span className="text-zinc-500"><SearchIcon size={16} /></span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
            onKeyDown={onKeyDown}
            placeholder={data?.webSearch ? `Search apps or ${data.webSearch.label}` : "Search apps"}
            aria-label="Search"
            aria-controls="search-results"
            aria-activedescendant={rows.length ? `search-row-${active}` : undefined}
            role="combobox"
            aria-expanded="true"
            autoComplete="off"
            spellCheck={false}
            className="flex-1 h-14 bg-transparent text-[15px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline text-[10px] text-zinc-500 border border-zinc-700 rounded px-1.5 py-0.5">Esc</kbd>
        </div>

        <ul ref={listRef} id="search-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
          {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-zinc-500">{emptyText}</li>}
          {rows.map((row, i) => (
            <li
              key={row.kind === "app" ? `${row.app.page}:${row.app.title}:${row.app.url}` : "web"}
              id={`search-row-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setSelected(i)}
              onClick={() => choose(row)}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer ${i === active ? "bg-white/[0.08]" : ""}`}
            >
              {row.kind === "app" ? (
                <>
                  <ResultIcon app={row.app} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-zinc-100 truncate">{row.app.title}</span>
                    {row.app.subtitle && <span className="block text-xs text-zinc-500 truncate">{row.app.subtitle}</span>}
                  </span>
                  <span className="text-[11px] text-zinc-500 shrink-0">{row.app.pageLabel}</span>
                </>
              ) : (
                <>
                  <span className="w-7 h-7 rounded-md shrink-0 bg-white/[0.08] flex items-center justify-center text-zinc-300"><SearchIcon size={14} /></span>
                  <span className="flex-1 min-w-0 text-sm text-zinc-300 truncate">
                    Search {data?.webSearch?.label} for <span className="text-zinc-100">“{row.query}”</span>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>

        <div className="hidden sm:flex items-center gap-4 px-4 py-2 border-t border-zinc-800 text-[11px] text-zinc-500">
          <span><kbd className="font-sans">↑↓</kbd> move</span>
          <span><kbd className="font-sans">Enter</kbd> open</span>
          <span className="ml-auto">Press <kbd className="font-sans">/</kbd> or <kbd className="font-sans">Ctrl K</kbd> anywhere</span>
        </div>
      </div>
    </div>
  );
}
