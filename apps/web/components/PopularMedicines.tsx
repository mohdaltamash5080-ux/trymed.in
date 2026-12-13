'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface Row { id: string; name: string; strength?: string; packSize?: string; requiresPrescription: boolean; referencePricePaise: number; category: string | null; alreadyListed: boolean }

/**
 * A starting list of everyday medicines. The shop types how many it really has; the price starts at the catalogue's
 * reference MRP and can be changed. Only rows with a quantity are added, so nothing is listed that the shop does not hold.
 */
export function PopularMedicines({ onDone }: { onDone: (text: string, ok: boolean) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null); const [qty, setQty] = useState<Record<string, string>>({}); const [mrp, setMrp] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  useEffect(() => { api<Row[]>('/partner/popular-medicines').then((r) => { setRows(r); setMrp(Object.fromEntries(r.map((x) => [x.id, (x.referencePricePaise / 100).toFixed(2)]))); }).catch(() => setRows([])); }, []);
  if (rows === null) return <div className="skeleton h-32" />;
  const chosen = rows.filter((r) => !r.alreadyListed && Number(qty[r.id]) > 0);
  const add = async () => {
    setBusy(true); let ok = 0; const failed: string[] = [];
    for (const r of chosen) {
      const m = Number(mrp[r.id]);
      try { await api('/partner/inventory', { method: 'POST', body: JSON.stringify({ medicineId: r.id, mrp: m, price: m, quantity: Number(qty[r.id]) }) }); ok++; }
      catch (e: any) { failed.push(`${r.name}: ${e.message}`); }
    }
    setBusy(false); onDone(`${ok} medicine${ok === 1 ? '' : 's'} added to your products.${failed.length ? ` Not added: ${failed.join('; ')}` : ''}`, failed.length === 0);
  };
  const groups = rows.reduce<Record<string, Row[]>>((g, r) => ((g[r.category ?? 'Other'] ||= []).push(r), g), {});
  return (
    <div className="card space-y-3 p-4" data-testid="popular-medicines">
      <div><h2 className="font-bold">Popular medicines</h2>
        <p className="text-xs text-muted">Type how many you really have in the shop for each medicine you stock, and leave the rest empty. The MRP shown is a reference from the catalogue: check it against your pack and correct it if it differs. Your selling price starts equal to the MRP; change it later from the list. Medicines marked Rx need a prescription from the customer.</p></div>
      {rows.length === 0 && <p className="text-sm text-muted">No popular medicines were found in the catalogue.</p>}
      {Object.entries(groups).map(([cat, list]) => (
        <section key={cat}><h3 className="mb-1 text-sm font-bold text-brand-dark">{cat}</h3>
          <ul className="divide-y divide-line rounded border border-line">{list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><b>{r.name}</b>{r.requiresPrescription && <span className="ml-1.5 rounded bg-danger/10 px-1 text-[10px] font-bold text-danger">Rx</span>}<span className="block truncate text-xs text-muted">{[r.strength && r.strength !== '-' ? r.strength : null, r.packSize].filter(Boolean).join(' · ')}</span></span>
              {r.alreadyListed ? <span className="text-xs text-muted">In your list</span> : (
                <span className="flex items-center gap-2">
                  <label className="text-xs text-muted">MRP ₹<input className="input ml-1 !h-9 !w-20" inputMode="decimal" value={mrp[r.id] ?? ''} onChange={(e) => setMrp({ ...mrp, [r.id]: e.target.value })} aria-label={`MRP in rupees for ${r.name}`} /></label>
                  <label className="text-xs text-muted">In stock<input className="input ml-1 !h-9 !w-16" inputMode="numeric" placeholder="0" value={qty[r.id] ?? ''} onChange={(e) => setQty({ ...qty, [r.id]: e.target.value.replace(/\D/g, '').slice(0, 5) })} aria-label={`Units in stock for ${r.name}`} /></label>
                </span>)}
            </li>))}</ul></section>))}
      <button className="btn-primary" disabled={busy || chosen.length === 0} onClick={add}>{busy ? 'Adding…' : chosen.length ? `Add ${chosen.length} medicine${chosen.length === 1 ? '' : 's'} to my shop` : 'Enter a quantity to add'}</button>
    </div>
  );
}
