'use client';
import { useEffect } from 'react';

/**
 * Shows a red asterisk next to every field the browser enforces as required, so the mark can never disagree with the
 * validation (the form cannot be submitted until these fields are filled). Fields with a visually hidden label get the
 * asterisk on their placeholder instead. Runs on every page, including ones added later.
 */
export function RequiredMarks() {
  useEffect(() => {
    const SKIP = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button'];
    const apply = () => {
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input[required],textarea[required],select[required]').forEach((el) => {
        if (el instanceof HTMLInputElement && SKIP.includes(el.type)) return;
        const label = (el.id ? document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(el.id)}"]`) : null) ?? el.closest('label');
        if (!label) return;
        if (label.classList.contains('sr-only')) {
          const ph = (el as HTMLInputElement).placeholder;
          if (ph && !ph.endsWith('*')) (el as HTMLInputElement).placeholder = `${ph} *`;
          return;
        }
        if (label.querySelector('[data-req]')) return;
        const mark = document.createElement('span');
        mark.dataset.req = '1'; mark.setAttribute('aria-hidden', 'true'); mark.className = 'ml-0.5 font-bold text-danger'; mark.textContent = '*';
        if (el.parentNode === label) label.insertBefore(mark, el); else label.appendChild(mark);
      });
    };
    apply();
    let raf = 0;
    const obs = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(apply); });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  return null;
}
