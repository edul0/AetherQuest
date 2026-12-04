import React from "react";

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
  helpText?: string;
};

export function Input({ label, error, icon, helpText, className = "", ...props }: InputProps) {
  return (
    <div className="w-full">
      {label ? <label className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-aq-text-muted">{label}</label> : null}
      <div className="relative">
        {icon ? <div className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-aq-text-muted">{icon}</div> : null}
        <input
          className={`aq-field w-full min-h-[3rem] rounded-aq border px-4 py-2.5 text-aq-title placeholder-aq-text-subtle focus:outline-none ${icon ? "pl-11" : ""} ${error ? "border-aq-danger focus:ring-[rgba(180,86,86,0.28)]" : ""} ${className}`}
          {...props}
        />
      </div>
      {error ? <p className="mt-1 text-sm text-aq-danger">{error}</p> : null}
      {helpText && !error ? <p className="mt-1 text-sm text-aq-text-subtle">{helpText}</p> : null}
    </div>
  );
}
