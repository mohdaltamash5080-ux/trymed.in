'use client';
import { Check } from 'lucide-react';

/** An on/off switch: the knob slides, the track changes colour, a spinner shows while the change is being saved. */
export function Switch({ on, busy = false, onChange, label }: { on: boolean; busy?: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={() => onChange(!on)}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-80 ${on ? 'bg-brand' : 'bg-gray-300'}`}
    >
      <span className={`absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow transition-transform duration-300 ease-out ${on ? 'translate-x-6' : 'translate-x-0'}`}>
        {busy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden /> : on ? <Check size={14} className="text-brand" aria-hidden /> : null}
      </span>
    </button>
  );
}
