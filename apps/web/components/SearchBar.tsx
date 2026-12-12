'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { useLocation } from '@/lib/location';

const RECENT = 'trymed.recent';
const PLACEHOLDERS = ['Search medicines and healthcare products', 'Search by medicine name', 'Search your healthcare essentials'];

export function SearchBar({ initial = '' }: { initial?: string }) {
  const router = useRouter();
  const { loc } = useLocation();
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [ph, setPh] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT) || '[]')); } catch {} }, []);
  useEffect(() => { const t = setInterval(() => setPh((i) => (i + 1) % PLACEHOLDERS.length), 4000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc); return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setSuggestions([]); return; }
    const t = setTimeout(() => {
      const geo = loc ? `&lat=${loc.lat}&lng=${loc.lng}` : '';
      api<string[]>(`/medicines/suggest?q=${encodeURIComponent(q)}${geo}`).then(setSuggestions).catch(() => setSuggestions([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, loc]);

  const go = (term: string) => {
    const t = term.trim(); if (!t) return;
    const next = [t, ...recent.filter((r) => r !== t)].slice(0, 5);
    setRecent(next); try { localStorage.setItem(RECENT, JSON.stringify(next)); } catch {}
    setOpen(false); router.push(`/search?q=${encodeURIComponent(t)}`);
  };
  const list = q.trim().length >= 2 ? suggestions : recent;

  return (
    <div ref={box} className="relative w-full">
      <form role="search" onSubmit={(e) => { e.preventDefault(); go(q); }}>
        <label htmlFor="site-search" className="sr-only">Search medicines</label>
        <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input id="site-search" className="input h-11 pl-10" value={q} placeholder={PLACEHOLDERS[ph]} autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} />
      </form>
      {open && list.length > 0 && (
        <ul className="card absolute z-40 mt-1 w-full overflow-hidden py-1 shadow-sm">
          {q.trim().length < 2 && <li className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted">Recent searches</li>}
          {list.map((s) => (
            <li key={s}><button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-brand-mint" onClick={() => { setQ(s); go(s); }}>
              {q.trim().length < 2 ? <Clock size={14} className="text-muted" /> : <Search size={14} className="text-muted" />}{s}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
