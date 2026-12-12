'use client';
import { Monitor, Moon, Sun } from 'lucide-react';
import { ThemeMode } from '@/lib/theme';

const OPTIONS: { value: ThemeMode; label: string; hint: string; Icon: typeof Sun }[] = [
  { value: 'system', label: 'Default', hint: 'Matches your phone or computer', Icon: Monitor },
  { value: 'light', label: 'Light', hint: 'Always light', Icon: Sun },
  { value: 'dark', label: 'Dark', hint: 'Always dark', Icon: Moon },
];

/** Three-way choice: Default / Light / Dark. The new look is applied straight away so the person can see it. */
export function ThemeChoice({ value, onChange, name = 'theme' }: { value: ThemeMode; onChange: (m: ThemeMode) => void; name?: string }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">Appearance</legend>
      <div className="mt-1 grid grid-cols-3 gap-2">
        {OPTIONS.map(({ value: v, label, hint, Icon }) => (
          <label key={v} className={`flex cursor-pointer flex-col items-center gap-1 rounded border p-2 text-center text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${value === v ? 'border-brand bg-brand-mint font-semibold text-brand' : 'border-line'}`}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
            <Icon size={18} aria-hidden /><span>{label}</span><span className={`text-[11px] font-normal leading-tight ${value === v ? 'text-charcoal' : 'text-muted'}`}>{hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
