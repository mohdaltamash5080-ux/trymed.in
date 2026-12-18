'use client';
import { InputHTMLAttributes, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** A password box with an eye button to show what has been typed. The text is hidden again whenever the page is reloaded. */
export function PasswordInput({ className = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative mt-1">
      <input {...props} type={shown ? 'text' : 'password'} className={`input pr-11 ${className}`} />
      <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} title={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r text-muted hover:text-charcoal focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand dark:hover:text-white">
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
