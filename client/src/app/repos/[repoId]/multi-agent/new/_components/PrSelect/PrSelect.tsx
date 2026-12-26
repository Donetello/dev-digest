/* PrSelect — a text field with a list of the repository's PRs, searched by number and title.
   The kit's SearchableSelect cannot be opened from the keyboard. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrMeta } from "@/lib/types";
import { matchingPulls, prLabel } from "./helpers";
import { s } from "./styles";

export function PrSelect({
  pulls,
  value,
  onChange,
  disabled,
}: {
  pulls: PrMeta[];
  value: PrMeta | null;
  onChange: (number: number) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("multiAgent");
  const uid = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);

  const label = value ? prLabel(value) : "";
  const options = matchingPulls(pulls, query);
  const activeIndex = Math.min(active, options.length - 1);
  const optionId = (n: number) => `${uid}-pr-${n}`;
  const activeOption = open ? options[activeIndex] : undefined;

  // A closed field holds the chosen PR selected, so typing starts a new search.
  React.useEffect(() => {
    if (!open && document.activeElement === inputRef.current) inputRef.current?.select();
  }, [open, label]);

  React.useEffect(() => {
    if (activeOption) document.getElementById(`${uid}-pr-${activeOption.number}`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeOption, uid]);

  const openList = () => {
    setQuery("");
    const chosen = matchingPulls(pulls, "").findIndex((p) => p.number === value?.number);
    setActive(Math.max(0, chosen));
    setOpen(true);
  };

  const choose = (pr: PrMeta) => {
    setOpen(false);
    onChange(pr.number);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return openList();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive(Math.max(0, Math.min(options.length - 1, activeIndex + step)));
    } else if (e.key === "Enter" && activeOption) {
      e.preventDefault();
      choose(activeOption);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div style={s.root}>
      <div style={s.field}>
        <Icon.GitPullRequest size={15} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={t("configure.prLabel")}
          aria-expanded={open}
          aria-controls={`${uid}-list`}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? optionId(activeOption.number) : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={t("configure.prPlaceholder")}
          value={open ? query : label}
          onClick={() => !open && openList()}
          onFocus={(e) => e.target.select()}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          style={s.input}
        />
        <Icon.ChevronDown size={14} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
      </div>
      {open && (
        <div style={s.panel}>
          <ul id={`${uid}-list`} role="listbox" aria-label={t("configure.prLabel")} style={s.list}>
            {options.map((pr, i) => (
              <li
                key={pr.number}
                id={optionId(pr.number)}
                role="option"
                aria-selected={pr.number === value?.number}
                // Keeps the focus in the field, so the press is not lost to its blur.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(pr)}
                onMouseEnter={() => setActive(i)}
                style={s.option(i === activeIndex)}
              >
                <span style={s.optionText}>{prLabel(pr)}</span>
                {pr.status === "merged" && <span style={s.state}>{t("configure.prMerged")}</span>}
                {pr.status === "closed" && <span style={s.state}>{t("configure.prClosed")}</span>}
              </li>
            ))}
          </ul>
          {options.length === 0 && (
            <div role="status" style={s.noMatch}>
              {t("configure.prNoMatch")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
