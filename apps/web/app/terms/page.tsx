import type { Metadata } from 'next';
import Link from 'next/link';
import { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Terms and Conditions',
  description: 'The terms for using TRYMED: how ordering, prescriptions, delivery, payments and refunds work, and what each party is responsible for.',
  alternates: { canonical: '/terms' },
};

const UPDATED = '12 December 2026';
const L = ({ href, children }: { href: string; children: ReactNode }) => <Link className="font-semibold text-brand underline" href={href}>{children}</Link>;
const S = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="scroll-mt-24 border-t border-line pt-5"><h2 className="text-lg font-bold">{title}</h2><div className="mt-2 space-y-2 leading-relaxed">{children}</div></section>
);
const UL = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>;

const TOC: [string, string][] = [
  ['about', 'About TRYMED'], ['account', 'Your account'], ['order', 'Ordering'], ['rx', 'Prescriptions'], ['fees', 'Prices and fees'], ['pay', 'Payment'],
  ['delivery', 'Delivery'], ['cancel', 'Cancellations and refunds'], ['medical', 'No medical advice'], ['rules', 'Using TRYMED properly'], ['partners', 'Pharmacy and delivery partners'],
  ['liability', 'Responsibility and liability'], ['ending', 'Suspending or closing accounts'], ['law', 'Governing law'], ['changes', 'Changes'], ['contact', 'Contact and complaints'],
];

export default function Terms() {
  return (
    <article className="mx-auto max-w-3xl space-y-5 text-sm">
      <header>
        <h1 className="text-2xl font-extrabold">Terms and Conditions</h1>
        <p className="mt-1 text-muted">TRYMED · Last updated {UPDATED}</p>
        <p className="mt-3 leading-relaxed">These terms are the agreement between you and TRYMED for using our website and app. Please read them before you order. By creating an account or placing an order you accept them.</p>
        <p role="note" className="mt-3 rounded border border-accent/40 bg-accent/5 p-2 text-xs text-charcoal">These terms describe how the service works today. They have not yet been reviewed by a lawyer, and the parts marked "to be confirmed" must be completed by the operating company before public launch.</p>
      </header>

      <nav aria-label="On this page" className="card p-4"><p className="font-bold">On this page</p>
        <ol className="mt-2 grid list-decimal gap-x-6 gap-y-1 pl-5 sm:grid-cols-2">{TOC.map(([id, t]) => <li key={id}><a className="text-brand hover:underline" href={`#${id}`}>{t}</a></li>)}</ol></nav>

      <S id="about" title="1. About TRYMED">
        <p>TRYMED is an online marketplace. It connects you with <b>independent, licensed pharmacies</b> near you and with <b>independent delivery partners</b>.</p>
        <UL>
          <li><b>Medicines are sold and dispensed by the pharmacy you choose</b>, not by TRYMED. The pharmacy is the seller of your order and is responsible for the medicines, their quality, expiry and correct dispensing.</li>
          <li>TRYMED provides the platform: search, ordering, payment handling, delivery coordination, support and records.</li>
          <li>Delivery partners are independent and are not employees of TRYMED or of the pharmacy.</li>
        </UL>
        <p className="text-muted">Operating company name, registered address and registration details: to be confirmed and published here before launch.</p>
      </S>

      <S id="account" title="2. Your account">
        <UL>
          <li>You must be 18 or older to hold an account. If you are younger, a parent or guardian must set up and be responsible for it.</li>
          <li>Give accurate details and keep them up to date, especially your delivery address and phone number.</li>
          <li>Keep your password, your sign-in codes and your <b>delivery code</b> private. Share the delivery code only when your medicines are in your hand. We will never ask for it over a call or message.</li>
          <li>You are responsible for what happens under your account. Tell us at once if you think someone else is using it.</li>
          <li>You can delete your account at any time from your <L href="/account">Account</L> page.</li>
        </UL>
      </S>

      <S id="order" title="3. Ordering">
        <UL>
          <li>Choose your delivery location, pick a nearby pharmacy and its products, and check out. The order is placed when you confirm it and, for online payment, when the payment succeeds.</li>
          <li>A pharmacy confirms an order before packing it. It may decline an order, for example if an item is out of stock or the order cannot be delivered safely. If that happens you are not charged, or you are refunded if you already paid.</li>
          <li>Available items, prices and delivery times are shown by each pharmacy and may change. Delivery times are estimates, not promises.</li>
          <li>A pharmacy can sell only to addresses inside its own delivery area.</li>
        </UL>
      </S>

      <S id="rx" title="4. Prescriptions">
        <UL>
          <li>Prescription-only medicines are supplied only against a <b>valid prescription</b> checked by a registered pharmacist at the pharmacy. They cannot be added to the normal cart.</li>
          <li>You upload your prescription and choose <b>one pharmacy</b>. By choosing it you agree to share the prescription with that pharmacy only.</li>
          <li>The pharmacist may approve the order, ask you a question, offer a substitute that you must accept, or decline it. The reason is shown to you.</li>
          <li>Some medicines are restricted and are not sold through TRYMED. Medicines that need cold storage cannot be delivered yet.</li>
          <li>You must upload only your own prescription, or one for a person who has asked you to order for them. Do not alter or reuse a prescription.</li>
        </UL>
        <p>Read the full <L href="/info/prescription-policy">Prescription Policy</L>.</p>
      </S>

      <S id="fees" title="5. Prices and fees">
        <UL>
          <li><b>Medicine prices</b> are set by each pharmacy and include applicable taxes. They do not change because of demand.</li>
          <li><b>Delivery fee and platform fee</b> are shown in your order summary before you place the order. Orders above the free-delivery amount shown at checkout have no delivery fee.</li>
          <li><b>Busy-time delivery.</b> When many orders are waiting for few delivery partners, the delivery fee and the estimated delivery time may be higher for a while. The checkout page tells you when this applies and shows the exact fee and total <b>before</b> you confirm. If the fee changes while you are checking out, we ask you to review the new total and place the order again; you are never charged a different delivery fee from the one you confirmed. Medicine prices stay the same.</li>
          <li>Your invoice shows prices as billed by the pharmacy. The pharmacy's own tax invoice is the legal tax document.</li>
        </UL>
      </S>

      <S id="pay" title="6. Payment">
        <UL>
          <li><b>Cash on delivery</b> is available. You pay the delivery partner the exact total shown on your order when the medicines are handed over.</li>
          <li><b>Online payment</b> (UPI or card) is offered at checkout when it is switched on. It is processed by a payment provider. We never see or store your card or UPI details.</li>
          <li>If an online payment is taken but the order cannot proceed, it is refunded as described in section 8.</li>
        </UL>
      </S>

      <S id="delivery" title="7. Delivery">
        <UL>
          <li>You can follow your order and your delivery partner on the order page.</li>
          <li>Be reachable and available at the address you gave. The delivery partner may ask you for your delivery code at the door.</li>
          <li>If delivery cannot be completed (for example nobody is available or the address cannot be found), the order may be marked as failed and our team will contact you about the next step. Medicines already dispensed may not be restockable.</li>
          <li>Delivery partners see your first name and delivery address, never what you ordered.</li>
        </UL>
      </S>

      <S id="cancel" title="8. Cancellations and refunds">
        <p>You can cancel from the order page until a delivery partner picks up your order. Once it has been picked up, the cancel option disappears and you should contact <L href="/support">Support</L>. If you paid online and the order is cancelled or rejected, the refund goes to your original payment method; how long your bank takes to show it is set by your bank.</p>
        <p>Read the full <L href="/info/refunds">Refund and Cancellation Policy</L>. For a wrong or damaged item, raise a <L href="/support">support request</L> linked to the order.</p>
      </S>

      <S id="medical" title="9. No medical advice">
        <p>Nothing on TRYMED is medical advice, a diagnosis or a treatment recommendation. Product information is provided by the pharmacy and the maker. Always read the label and talk to a doctor or pharmacist about your health, doses and side effects. <b>In a medical emergency call 112.</b></p>
      </S>

      <S id="rules" title="10. Using TRYMED properly">
        <p>You agree not to:</p>
        <UL>
          <li>use a false identity, a forged or altered prescription, or another person's account;</li>
          <li>order medicines for resale, or in quantities that suggest misuse;</li>
          <li>abuse, threaten or harass pharmacy staff, delivery partners or our team;</li>
          <li>try to break, overload or bypass the security of the service, or collect other people's data from it;</li>
          <li>use the service for anything unlawful.</li>
        </UL>
        <p>The TRYMED name, logo and the content of the service belong to TRYMED or its licensors. You may use them only to use the service.</p>
        <p>Our handling of your personal information is described in the <L href="/privacy-policy">Privacy Policy</L>.</p>
      </S>

      <S id="partners" title="11. Pharmacy and delivery partners">
        <p>Pharmacies and delivery partners who join TRYMED agree to separate partner terms covering verification, licences, conduct, payouts and fees. Those terms are between TRYMED and the partner and do not change your rights here. A pharmacy's payout, any commission and a delivery partner's earnings are not charged to you except as the delivery and platform fees shown at checkout.</p>
        <p className="text-muted">Partner agreements: to be drafted and published by the operating company with legal advice.</p>
      </S>

      <S id="liability" title="12. Responsibility and liability">
        <UL>
          <li>The pharmacy is responsible for the medicines it sells and dispenses. TRYMED is responsible for running the platform with reasonable care.</li>
          <li>We try to keep the service available and accurate, but we cannot promise it will always be uninterrupted or error-free, or that every delivery will arrive within the estimated time.</li>
          <li>Nothing in these terms limits any right you have under Indian consumer law that cannot be limited.</li>
        </UL>
        <p className="text-muted">The extent to which TRYMED limits its liability, and any indemnity: to be drafted by a qualified lawyer. Not included here on purpose.</p>
      </S>

      <S id="ending" title="13. Suspending or closing accounts">
        <p>You can stop using TRYMED and delete your account at any time. We may suspend or close an account, or decline an order, if these terms are broken, if we suspect fraud or a forged prescription, or if the law requires it. We will tell you why unless the law stops us.</p>
      </S>

      <S id="law" title="14. Governing law and disputes">
        <p>These terms are governed by the laws of India. Please contact us first so we can try to fix a problem quickly.</p>
        <p className="text-muted">Which courts or dispute-resolution process apply (city and forum): to be confirmed by the operating company with legal advice.</p>
      </S>

      <S id="changes" title="15. Changes to these terms">
        <p>We may update these terms. We will change the date at the top, and for important changes we will tell you in the app or by notification. Using TRYMED after a change means you accept the updated terms. Orders already placed are not affected.</p>
      </S>

      <S id="contact" title="16. Contact and complaints">
        <p>The fastest way to reach us is a <L href="/support">support request</L>; you can link it to an order. You can read our <L href="/privacy-policy">Privacy Policy</L>, <L href="/info/refunds">Refund and Cancellation Policy</L> and <L href="/info/prescription-policy">Prescription Policy</L>.</p>
        <p className="text-muted">Name and contact details of the Grievance Officer, a public email address and a postal address: to be confirmed and published here before launch. See also <L href="/info/grievance">Grievance Support</L>.</p>
      </S>
    </article>
  );
}
