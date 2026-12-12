// Opening animation, shown once each time the app is opened (see the script in layout.tsx and the .splash rules in globals.css).
// It is pure CSS, so it needs no JavaScript, never blocks taps, and removes itself after about 1.9 seconds.
const UPPER = 'M213 63H353V215C353 300 300 345 225 362H65V228H213Z';
const STEM = 'M353 292C330 335 275 364 213 376V600C213 660 250 697 310 697H490V583H415C375 583 353 555 353 510Z';
const LEAF = 'M360 295C362 262 395 235 440 232L525 228C528 262 515 300 490 330C462 358 420 368 362 368Z';
const VEIN = 'M388 340Q425 298 470 277';

export function Splash() {
  return (
    <div className="splash" aria-hidden="true">
      <svg width="94" height="128" viewBox="60 58 470 645">
        <defs><mask id="sp-vein" maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="744"><rect width="600" height="744" fill="#fff" /><path d={VEIN} fill="none" stroke="#000" strokeWidth="11" strokeLinecap="round" /></mask></defs>
        <path className="s-up" d={UPPER} fill="#fff" />
        <path className="s-stem" d={STEM} fill="#fff" />
        <path className="s-leaf" d={LEAF} fill="#9BE0CC" mask="url(#sp-vein)" />
      </svg>
      <span className="s-word">trymed</span>
    </div>
  );
}
