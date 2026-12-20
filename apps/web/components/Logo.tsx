import Link from 'next/link';

// The "t" mark: a medical cross that grows into the letter t, with a leaf. Drawn in a 600 x 744 box.
const UPPER = 'M213 63H353V215C353 300 300 345 225 362H65V228H213Z';
const STEM = 'M353 292C330 335 275 364 213 376V600C213 660 250 697 310 697H490V583H415C375 583 353 555 353 510Z';
const LEAF = 'M360 295C362 262 395 235 440 232L525 228C528 262 515 300 490 330C462 358 420 368 362 368Z';
const VEIN = 'M388 340Q425 298 470 277';

export function LogoMark({ size = 32, onDark = false }: { size?: number; onDark?: boolean }) {
  const id = onDark ? 'lm-vein-d' : 'lm-vein';
  return (
    <svg width={(size * 470) / 645} height={size} viewBox="60 58 470 645" aria-hidden="true" className={onDark ? 'text-white' : 'text-brand'}>
      <defs><mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="744"><rect width="600" height="744" fill="#fff" /><path d={VEIN} fill="none" stroke="#000" strokeWidth="11" strokeLinecap="round" /></mask></defs>
      <path d={UPPER} fill="currentColor" /><path d={STEM} fill="currentColor" />
      <path d={LEAF} fill={onDark ? '#9BE0CC' : '#5CBFA5'} mask={`url(#${id})`} />
    </svg>
  );
}

export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <Link href="/" aria-label="TryMed home" className="flex items-center gap-2">
      <LogoMark size={32} onDark={onDark} />
      <span className={`text-[24px] font-extrabold leading-none tracking-tight ${onDark ? 'text-white' : 'text-brand'}`}>trymed</span>
    </Link>
  );
}
