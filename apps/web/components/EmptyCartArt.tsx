export function EmptyCartArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 160" className={className} role="img" aria-label="An empty shopping bag" fill="none">
      <ellipse cx="100" cy="146" rx="62" ry="8" fill="currentColor" opacity=".08" />
      <path d="M62 58h76l8 80a6 6 0 0 1-6 6H60a6 6 0 0 1-6-6l8-80Z" fill="#EAF5EE" stroke="#146C43" strokeWidth="3" strokeLinejoin="round" />
      <path d="M80 58V46a20 20 0 0 1 40 0v12" stroke="#146C43" strokeWidth="3" strokeLinecap="round" />
      <path d="M100 82v34M83 99h34" stroke="#146C43" strokeWidth="9" strokeLinecap="round" />
      <g transform="rotate(-28 160 120)"><rect x="140" y="108" width="40" height="18" rx="9" fill="#fff" stroke="#E88B32" strokeWidth="3" /><path d="M160 108v18" stroke="#E88B32" strokeWidth="3" /><path d="M160 108h11a9 9 0 0 1 0 18h-11Z" fill="#E88B32" /></g>
    </svg>
  );
}
