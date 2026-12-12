'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, History, Plus, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

interface Item { id: string; name: string; strength?: string; packSize?: string; requiresPrescription: boolean; mrpPaise: number; sellingPricePaise: number; quantity: number; reserved: number; isAvailable: boolean; nearestExpiry: string | null }

export default function Inventory() {
  const { user } = useRequireAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [q, setQ] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false); const [cat, setCat] = useState<any[]>([]); const [cq, setCq] = useState('');
  const [form, setForm] = useState({ medicineId: '', mrp: '', sellingPrice: '', quantity: '', batchNumber: '', expiryDate: '' });
  const [hist, setHist] = useState<{ id: string; rows: any[] } | null>(null);
  const [importErrors, setImportErrors] = useState<{ row: number; message: string }[]>([]);

  const load = useCallback(() => api<Item[]>(`/partner/inventory?q=${encodeURIComponent(q)}`).then(setItems).catch((e) => { setItems([]); setMsg({ ok: false, text: e.message }); }), [q]);
  useEffect(() => { if (user) { const t = setTimeout(load, 200); return () => clearTimeout(t); } }, [user, load]);
  useEffect(() => { if (adding) api<any[]>(`/partner/catalogue?q=${encodeURIComponent(cq)}`).then(setCat).catch(() => {}); }, [adding, cq]);

  const act = async (fn: () => Promise<any>, ok: string) => { setMsg(null); try { await fn(); setMsg({ ok: true, text: ok }); await load(); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };
  const adjust = (i: Item) => {
    const d = prompt(`Adjust stock for ${i.name} (current ${i.quantity}). Enter a change like +10 or -2:`); if (!d) return;
    const delta = parseInt(d, 10); if (!Number.isInteger(delta) || delta === 0) return setMsg({ ok: false, text: 'Enter a non-zero whole number' });
    const reason = prompt('Reason for this adjustment (required):'); if (!reason) return;
    act(() => api(`/partner/inventory/${i.id}/adjust`, { method: 'POST', body: JSON.stringify({ delta, reason }) }), 'Stock updated');
  };
  const price = (i: Item) => {
    const p = prompt(`New selling price in ₹ for ${i.name} (MRP ${rupees(i.mrpPaise)}):`, String(i.sellingPricePaise / 100)); if (!p) return;
    act(() => api(`/partner/inventory/${i.id}`, { method: 'PATCH', body: JSON.stringify({ sellingPrice: Number(p) }) }), 'Price updated');
  };
  const submitAdd = (e: React.FormEvent) => { e.preventDefault(); act(async () => {
    await api('/partner/inventory', { method: 'POST', body: JSON.stringify({ medicineId: form.medicineId, mrp: Number(form.mrp), sellingPrice: Number(form.sellingPrice), quantity: Number(form.quantity), batchNumber: form.batchNumber || undefined, expiryDate: form.expiryDate || undefined }) });
    setAdding(false); setForm({ medicineId: '', mrp: '', sellingPrice: '', quantity: '', batchNumber: '', expiryDate: '' });
  }, 'Product saved'); };
  const importFile = async (f?: File) => { if (!f) return; const csv = await f.text();
    setImportErrors([]); try { const r = await api('/partner/inventory-import', { method: 'POST', body: JSON.stringify({ csv }) }); setImportErrors(r.errors); setMsg({ ok: r.errors.length === 0, text: `Imported ${r.imported} row(s)${r.errors.length ? `, ${r.errors.length} skipped` : ''}` }); load(); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };
  const showHist = async (i: Item) => setHist({ id: i.id, rows: await api(`/partner/inventory/${i.id}/history`) });

  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-bold">Inventory</h1><Link href="/partner/dashboard" className="text-sm text-brand hover:underline">← Dashboard</Link></div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => setAdding(!adding)}><Plus size={16} /> Add product</button>
          <label className="btn-outline cursor-pointer"><Upload size={16} /> Import CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <a className="btn-outline" href="/api/partner/inventory-export.csv"><Download size={16} /> Export CSV</a>
        </div>
      </div>
      {msg && <p role="status" className={`rounded border p-2 text-sm ${msg.ok ? 'border-brand/30 bg-brand-mint text-brand' : 'border-danger/30 bg-danger/5 text-danger'}`}>{msg.text}</p>}
      {importErrors.length > 0 && <ul className="card max-h-40 overflow-auto p-3 text-xs text-danger">{importErrors.map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>}

      {adding && (
        <form onSubmit={submitAdd} className="card grid gap-3 p-4 sm:grid-cols-3">
          <div className="sm:col-span-3"><label htmlFor="cq" className="text-sm font-medium">Find medicine in catalogue</label>
            <input id="cq" className="input mt-1" value={cq} onChange={(e) => setCq(e.target.value)} placeholder="Search catalogue" />
            <select aria-label="Catalogue medicine" className="input mt-2" size={4} value={form.medicineId} onChange={(e) => setForm({ ...form, medicineId: e.target.value })} required>
              {cat.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength && m.strength !== '-' ? `· ${m.strength}` : ''} {m.packSize ? `· ${m.packSize}` : ''}{m.requiresPrescription ? ' (Rx)' : ''}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted">Products missing from the catalogue are added by trymed admins.</p></div>
          {([['mrp', 'MRP (₹)'], ['sellingPrice', 'Selling price (₹)'], ['quantity', 'Quantity'], ['batchNumber', 'Batch number'], ['expiryDate', 'Expiry date']] as const).map(([k, l]) => (
            <div key={k}><label htmlFor={`f-${k}`} className="text-sm font-medium">{l}</label><input id={`f-${k}`} className="input mt-1" type={k === 'expiryDate' ? 'date' : 'text'} inputMode={k === 'batchNumber' || k === 'expiryDate' ? undefined : 'decimal'} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} required={['mrp', 'sellingPrice', 'quantity'].includes(k)} /></div>
          ))}
          <div className="flex items-end"><button className="btn-primary w-full">Save product</button></div>
        </form>
      )}

      <div><label htmlFor="iq" className="sr-only">Search inventory</label><input id="iq" className="input max-w-sm" placeholder="Search your inventory" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Product</th><th>MRP</th><th>Price</th><th>Stock</th><th>Nearest expiry</th><th>Status</th><th className="pr-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-line">
            {items === null ? <tr><td colSpan={7} className="p-4"><div className="skeleton h-6" /></td></tr>
              : items.length === 0 ? <tr><td colSpan={7} className="p-8 text-center text-muted">No products yet. Add a product or import a CSV.</td></tr>
              : items.map((i) => (
                <tr key={i.id}>
                  <td className="p-3"><div className="font-semibold">{i.name}{i.requiresPrescription && <span className="ml-1.5 rounded bg-danger/10 px-1 text-[10px] font-bold text-danger">Rx</span>}</div><div className="text-xs text-muted">{[i.strength !== '-' ? i.strength : null, i.packSize].filter(Boolean).join(' · ')}</div></td>
                  <td>{rupees(i.mrpPaise)}</td><td className="font-bold">{rupees(i.sellingPricePaise)}</td>
                  <td><span className={i.quantity === 0 ? 'font-bold text-danger' : i.quantity <= 10 ? 'font-bold text-accent-text' : ''}>{i.quantity}</span>{i.reserved > 0 && <span className="text-xs text-muted"> ({i.reserved} reserved)</span>}</td>
                  <td className={i.nearestExpiry && i.nearestExpiry < new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10) ? 'text-accent-text' : ''}>{i.nearestExpiry ?? '—'}</td>
                  <td>{i.isAvailable ? 'Listed' : 'Hidden'}</td>
                  <td className="space-x-2 whitespace-nowrap pr-3 text-right">
                    <button className="font-semibold text-brand hover:underline" onClick={() => adjust(i)}>Stock</button>
                    <button className="font-semibold text-brand hover:underline" onClick={() => price(i)}>Price</button>
                    <button className="font-semibold text-brand hover:underline" onClick={() => act(() => api(`/partner/inventory/${i.id}`, { method: 'PATCH', body: JSON.stringify({ isAvailable: !i.isAvailable }) }), i.isAvailable ? 'Product hidden' : 'Product listed')}>{i.isAvailable ? 'Hide' : 'List'}</button>
                    <button aria-label={`Stock history for ${i.name}`} className="align-middle text-muted hover:text-charcoal" onClick={() => showHist(i)}><History size={14} /></button>
                  </td>
                </tr>))}
          </tbody>
        </table>
      </div>
      {hist && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24" role="dialog" aria-modal="true" aria-label="Stock history">
          <div className="card w-full max-w-md p-4"><div className="flex justify-between"><h2 className="font-bold">Stock history</h2><button className="text-sm text-brand" onClick={() => setHist(null)}>Close</button></div>
            {hist.rows.length === 0 ? <p className="mt-2 text-sm text-muted">No adjustments yet.</p> : <ul className="mt-2 divide-y divide-line text-sm">{hist.rows.map((r, n) => <li key={n} className="py-1.5"><b className={r.delta > 0 ? 'text-brand' : 'text-danger'}>{r.delta > 0 ? '+' : ''}{r.delta}</b> → {r.quantityAfter} · {r.reason}<div className="text-xs text-muted">{new Date(r.createdAt).toLocaleString('en-IN')}</div></li>)}</ul>}</div>
        </div>
      )}
    </div>
  );
}
