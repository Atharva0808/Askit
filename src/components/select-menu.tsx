"use client";

import { useEffect, useId, useRef, useState } from "react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  meta?: string;
  dotColor?: "accent" | "ok" | "warn" | "muted";
}

interface SelectMenuProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  ariaLabel?: string;
  id?: string;
  /** Visual variant: 'field' matches full-width .field-input, 'pill' is a compact composer/table trigger */
  variant?: "field" | "pill" | "ghost";
  /** Which direction the menu opens */
  placement?: "bottom-start" | "bottom-end" | "top-start" | "top-end";
  disabled?: boolean;
  className?: string;
  menuWidth?: number;
}

function dotClass(color?: SelectOption["dotColor"]) {
  if (color === "accent") return "bg-accent";
  if (color === "ok") return "bg-status-ok";
  if (color === "warn") return "bg-status-warn";
  if (color === "muted") return "bg-ink-muted";
  return "";
}

export function SelectMenu<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  id,
  variant = "field",
  placement = "bottom-start",
  disabled = false,
  className = "",
  menuWidth,
}: SelectMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value),
    ),
  );
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    const idx = options.findIndex((o) => o.value === value);
    if (idx >= 0) setActiveIndex(idx);
  }, [value, options]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function onEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((prev) => {
        const delta = e.key === "ArrowDown" ? 1 : -1;
        return (prev + delta + options.length) % options.length;
      });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (open && options[activeIndex]) {
        onChange(options[activeIndex].value);
        setOpen(false);
      } else {
        setOpen(true);
      }
    }
  }

  function selectAt(idx: number) {
    const opt = options[idx];
    if (!opt) return;
    onChange(opt.value);
    setOpen(false);
    buttonRef.current?.focus();
  }

  const triggerStyles =
    variant === "field"
      ? "w-full h-[38px] px-3 rounded-[9px] bg-sidebar border border-subtle hover:border-strong text-[13px] text-ink justify-between"
      : variant === "pill"
        ? "h-7 px-2.5 rounded-[7px] bg-raised/75 hover:bg-raised border border-subtle hover:border-strong text-[12px] text-ink-secondary hover:text-ink gap-1.5"
        : "h-7 px-2.5 rounded-[7px] bg-transparent hover:bg-raised border border-transparent hover:border-subtle text-[12px] text-ink-secondary hover:text-ink gap-1.5";

  const posStyles =
    placement === "top-start"
      ? "bottom-[calc(100%+6px)] left-0"
      : placement === "top-end"
        ? "bottom-[calc(100%+6px)] right-0"
        : placement === "bottom-end"
          ? "top-[calc(100%+6px)] right-0"
          : "top-[calc(100%+6px)] left-0";

  return (
    <div ref={wrapRef} className={`relative inline-block ${variant === "field" ? "w-full" : ""} ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex items-center transition-colors focus-visible:outline-none focus-visible:border-strong focus-visible:ring-1 focus-visible:ring-white/20 disabled:opacity-45 disabled:cursor-not-allowed ${triggerStyles} ${
          open ? "border-strong text-ink bg-raised" : ""
        }`}
      >
        <span className="inline-flex items-center gap-2 truncate">
          {selected?.dotColor && (
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass(selected.dotColor)}`} aria-hidden="true" />
          )}
          <span className="truncate">{selected?.label}</span>
          {selected?.meta && (
            <span className="tabular text-[11px] text-ink-muted shrink-0">{selected.meta}</span>
          )}
        </span>
        <svg
          className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${open ? "rotate-180 text-ink" : ""}`}
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.25 6.25 8 10l3.75-3.75" />
        </svg>
      </button>

      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          style={menuWidth ? { width: `${menuWidth}px` } : undefined}
          className={`absolute z-50 ${posStyles} ${
            menuWidth ? "" : variant === "field" ? "w-full min-w-[210px]" : "min-w-[216px]"
          } p-1 rounded-[11px] bg-[#161618] border border-strong shadow-[0_18px_44px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] enter-rise`}
        >
          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectAt(idx)}
                  className={`w-full text-left px-2.5 py-2 rounded-[8px] flex items-start justify-between gap-3 transition-colors ${
                    isSelected
                      ? "surface-active text-ink"
                      : isHighlighted
                        ? "bg-raised/80 text-ink"
                        : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[12.5px] leading-tight">
                      {opt.dotColor && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass(opt.dotColor)}`}
                          aria-hidden="true"
                        />
                      )}
                      <span className={isSelected ? "font-medium text-ink" : ""}>{opt.label}</span>
                    </span>
                    {opt.description && (
                      <span className="block text-[11.5px] text-ink-muted leading-snug mt-0.5">
                        {opt.description}
                      </span>
                    )}
                  </span>

                  <span className="inline-flex items-center gap-1.5 shrink-0 pt-0.5">
                    {opt.meta && (
                      <span className="tabular text-[11px] text-ink-muted">{opt.meta}</span>
                    )}
                    {isSelected && (
                      <svg
                        className="w-3.5 h-3.5 text-accent shrink-0"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 8.5 6.5 11.5 12.5 4.75" />
                      </svg>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  ariaLabel?: string;
  size?: "sm" | "md";
  className?: string;
}

export function SegmentedControl<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = "sm",
  className = "",
}: SegmentedControlProps<T>) {
  const height = size === "sm" ? "h-7 p-0.5 rounded-[8px]" : "h-9 p-1 rounded-[9px]";
  const itemClass =
    size === "sm"
      ? "h-6 px-2.5 rounded-[6px] text-[11.5px]"
      : "h-7 px-3 rounded-[7px] text-[12.5px]";

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex items-center bg-sidebar border border-subtle ${height} ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`${itemClass} inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/25 ${
              active
                ? "surface-active text-ink font-medium"
                : "text-ink-muted hover:text-ink border border-transparent"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
