"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ICON_LIBRARY_URL,
  iconQueryFromTitle,
  loadIconIndex,
  searchIcons,
  type IconEntry,
} from "@/lib/icons";

const INPUT_CLS =
  "w-full h-9 px-3 text-sm text-fg bg-surface-2 border border-line rounded-lg " +
  "placeholder:text-fg-subtle focus:outline-none focus:ring-2 focus:ring-brand/20 " +
  "focus:border-brand/60 transition-colors";

interface Props {
  /** The app's title, used as the first search. */
  title: string;
  /** Currently chosen logo URL, highlighted in the grid. */
  current?: string;
  onPick: (url: string) => void;
}

type Load = { state: "loading" } | { state: "ready"; icons: IconEntry[] } | { state: "error" };

/** Browse the dashboard-icons set by name and pick one as the app's logo. */
export default function IconPicker({ title, current, onPick }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="self-start text-xs font-medium text-brand hover:underline"
      >
        {open ? "Hide icon library" : "Find an icon by name"}
      </button>
      {open && <IconBrowser title={title} current={current} onPick={onPick} />}
    </div>
  );
}

function IconBrowser({ title, current, onPick }: Props) {
  const [query, setQuery] = useState(() => iconQueryFromTitle(title));
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    loadIconIndex()
      .then((icons) => { if (alive) setLoad({ state: "ready", icons }); })
      .catch(() => { if (alive) setLoad({ state: "error" }); });
    return () => { alive = false; };
  }, [attempt]);

  const matches = useMemo(
    () => (load.state === "ready" ? searchIcons(load.icons, query) : []),
    [load, query]
  );

  return (
    <div className="flex flex-col gap-2 p-3 rounded-lg border border-line bg-surface">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="sonarr, jellyfin, proxmox…"
        aria-label="Search icons"
        autoFocus
        className={INPUT_CLS}
      />

      {load.state === "loading" && <p className="text-xs text-fg-subtle py-2">Loading icon list…</p>}
      {load.state === "error" && (
        <p className="text-xs text-danger py-2">
          Couldn&apos;t load the icon list.{" "}
          <button type="button" className="underline" onClick={() => { setLoad({ state: "loading" }); setAttempt((n) => n + 1); }}>
            Try again
          </button>
        </p>
      )}
      {load.state === "ready" && query.trim() && matches.length === 0 && (
        <p className="text-xs text-fg-subtle py-2">No icons match “{query}”.</p>
      )}

      {matches.length > 0 && (
        <ul className="grid grid-cols-4 gap-1.5 max-h-64 overflow-y-auto" aria-label="Icons">
          {matches.map((icon) => (
            <li key={icon.name}>
              <button
                type="button"
                onClick={() => onPick(icon.url)}
                title={icon.name}
                aria-label={`Use the ${icon.name} icon`}
                aria-pressed={icon.url === current}
                className={`w-full flex flex-col items-center gap-1 p-2 rounded-md border transition-colors ${
                  icon.url === current ? "border-brand bg-brand/10" : "border-transparent hover:bg-white/[0.06]"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={icon.url} alt="" loading="lazy" className="w-8 h-8 object-contain" />
                <span className="w-full text-[10px] text-fg-muted truncate text-center">{icon.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[10px] text-fg-subtle">
        Icons from{" "}
        <a href={ICON_LIBRARY_URL} target="_blank" rel="noopener noreferrer" className="underline">dashboard-icons</a>
        , loaded from the jsDelivr CDN.
      </p>
    </div>
  );
}
