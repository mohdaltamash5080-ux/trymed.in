import Link from 'next/link';

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="12" fill="#146C43" />
      <path d="M26 14h12v12h12v12H38v12H26V38H14V26h12z" fill="#fff" />
    </svg>
  );
}

export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <Link href="/" aria-label="trymed home" className="flex items-center gap-2">
      <LogoMark />
      <span className={`text-[22px] font-extrabold leading-none tracking-tight ${onDark ? 'text-white' : 'text-brand'}`}>trymed</span>
    </Link>
  );
}
