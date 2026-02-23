'use client';

import { useState, ReactNode } from 'react';

interface HowItWorksProps {
  title: string;
  children: ReactNode;
}

export function HowItWorksButton({ title, children }: HowItWorksProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent/10 text-accent-light text-xs font-semibold border border-accent/20 hover:bg-accent/20 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
        </svg>
        How it Works
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-8" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-3xl mx-4 rounded-2xl border border-border bg-surface-raised shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between p-5 border-b border-border bg-surface-raised rounded-t-2xl">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-8 h-8 rounded-full bg-accent/15 text-accent-light text-lg">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                </span>
                <h2 className="text-lg font-semibold text-slate-100">{title}</h2>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-surface-hover text-muted hover:text-slate-100 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-5 text-sm text-slate-300 leading-relaxed how-it-works-content">
              {children}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ─── Reusable content building blocks ────────────────────────────────────── */

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-base font-semibold text-slate-100 mb-2 flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-accent" />
        {title}
      </h3>
      <div className="pl-3.5 space-y-2">{children}</div>
    </div>
  );
}

export function Diagram({ children }: { children: string }) {
  return (
    <pre className="bg-surface-hover/70 border border-border rounded-xl p-4 text-xs font-mono text-cyan-300 overflow-x-auto whitespace-pre leading-relaxed">
      {children}
    </pre>
  );
}

export function Concept({ label, description }: { label: string; description: string }) {
  return (
    <div className="flex gap-2">
      <span className="text-accent font-semibold shrink-0">{label}:</span>
      <span>{description}</span>
    </div>
  );
}

export function IntegrationNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-amber-200">
      <div className="flex items-start gap-2">
        <span className="text-amber-400 text-base shrink-0">EOIW</span>
        <div>{children}</div>
      </div>
    </div>
  );
}
