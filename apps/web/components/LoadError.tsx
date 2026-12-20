import Link from 'next/link';

/** Shown when a page's data cannot be loaded. A missing or malformed link gets a plain explanation and a way back, not raw API text. */
export function LoadError({ message, what, backHref, backLabel }: { message: string; what: string; backHref: string; backLabel: string }) {
  const missing = /not found|uuid|invalid|expected/i.test(message);
  return (
    <div role="alert" className="card mx-auto max-w-md p-6 text-center">
      <p className="font-semibold">{missing ? `We couldn't find this ${what}.` : message}</p>
      {missing && <p className="mt-1 text-sm text-muted">The link may be wrong or the {what} may have been removed.</p>}
      <Link href={backHref} className="btn-primary mt-4">{backLabel}</Link>
    </div>
  );
}
