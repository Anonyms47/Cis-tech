"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId } from "react";

import { SORT_OPTIONS } from "@/features/catalog/types";

/** Tri : `<select>` natif (le plus efficace sur mobile), appliqué immédiatement via l'URL. */
export function SortSelect({ value, withRelevance }: { value: string; withRelevance: boolean }) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const options = SORT_OPTIONS.filter((o) =>
    withRelevance ? o.value !== "selection" : o.value !== "pertinence",
  );
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="text-sm text-fg-muted">
        Trier par
      </label>
      <span className="select-frame">
        <select
          id={id}
          value={value}
          onChange={(event) => {
            const next = new URLSearchParams(params.toString());
            next.set("tri", event.target.value);
            next.delete("page");
            router.push(`${pathname}?${next.toString()}`, { scroll: false });
          }}
          className="h-11 pl-3.5 text-[16px] font-medium sm:text-sm"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}
