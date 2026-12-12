import type { Metadata } from 'next';
import Link from 'next/link';
import { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How TRYMED collects, uses, shares and protects your personal information, and the choices you have.',
  alternates: { canonical: '/privacy-policy' },
};

const UPDATED = '12 December 2026';
const L = ({ href, children }: { href: string; children: ReactNode }) => <Link className="font-semibold text-brand underline" href={href}>{children}</Link>;
const Ext = ({ href, children }: { href: string; children: ReactNode }) => <a className="font-semibold text-brand underline" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
const S = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="scroll-mt-24 border-t border-line pt-5"><h2 className="text-lg font-bold">{title}</h2><div className="mt-2 space-y-2 leading-relaxed">{children}</div></section>
);
const UL = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>;

const TOC: [string, string][] = [
  ['who', 'Who we are'], ['collect', 'Information we collect'], ['use', 'How we use it'], ['share', 'Who can see what'], ['location', 'Your location and maps'],
  ['providers', 'Service providers'], ['security', 'How we protect it'], ['keep', 'How long we keep it'], ['rights', 'Your rights and choices'], ['cookies', 'Cookies and device storage'],
  ['children', 'Children'], ['changes', 'Changes to this policy'], ['contact', 'Contact and complaints'],
];

export default function PrivacyPolicy() {
  return (
    <article className="mx-auto max-w-3xl space-y-5 text-sm">
      <header>
        <h1 className="text-2xl font-extrabold">Privacy Policy</h1>
        <p className="mt-1 text-muted">TRYMED · Last updated {UPDATED}</p>
        <p className="mt-3 leading-relaxed">TRYMED helps you order medicines and healthcare products from licensed pharmacies near you. Medicine and health information is sensitive, so this page explains in plain words what we collect, why, who can see it, and what you can do about it.</p>
        <p role="note" className="mt-3 rounded border border-accent/40 bg-accent/5 p-2 text-xs text-charcoal">This policy describes how the service works today. It has not yet been reviewed by a lawyer, and the details marked "to be confirmed" must be completed by the operating company before public launch.</p>
      </header>

      <nav aria-label="On this page" className="card p-4"><p className="font-bold">On this page</p>
        <ol className="mt-2 grid list-decimal gap-x-6 gap-y-1 pl-5 sm:grid-cols-2">{TOC.map(([id, t]) => <li key={id}><a className="text-brand hover:underline" href={`#${id}`}>{t}</a></li>)}</ol></nav>

      <S id="who" title="1. Who we are">
        <p>TRYMED is a marketplace. Medicines are sold and dispensed by independent licensed partner pharmacies, and delivered by independent delivery partners. TRYMED runs the website and app that connect you with them. For the personal information described here, TRYMED decides why and how it is used.</p>
        <p className="text-muted">Operating company name, registered address and registration details: to be confirmed and published here before launch.</p>
      </S>

      <S id="collect" title="2. Information we collect">
        <UL>
          <li><b>Account details:</b> your name, email address and/or mobile number. Your password is stored only as a salted hash, never in readable form.</li>
          <li><b>Delivery addresses:</b> the address you type, and the map point you pin for it.</li>
          <li><b>Location:</b> your device location, only when you tap a button such as "Use my current location" or "Locate me" and allow your browser or phone to share it. See section 5.</li>
          <li><b>Orders:</b> what you ordered, from which pharmacy, amounts, delivery and payment status, and the delivery code.</li>
          <li><b>Prescriptions:</b> images or files you upload, the pharmacist's review notes, and the consent you give to share each prescription with one pharmacy.</li>
          <li><b>Payments:</b> whether an order is paid and by which method. Online payments are processed by the payment provider; <b>we do not receive or store your card or UPI details</b>.</li>
          <li><b>Support and callbacks:</b> messages you send us, and the number you give for a pharmacist callback.</li>
          <li><b>Notifications:</b> the alerts we send you about your orders and requests.</li>
          <li><b>Technical data:</b> IP address, browser and device type, and security and error logs, used to keep the service safe and working.</li>
        </UL>
        <p><b>If you are a pharmacy partner or delivery partner</b> we also collect the details needed to verify and pay you: business or personal identity details, licence numbers, GSTIN, bank account details, vehicle details, and for delivery partners the live location shared while you are online and on a delivery. Bank details are encrypted when stored.</p>
      </S>

      <S id="use" title="3. How we use it">
        <UL>
          <li>To create and secure your account and sign you in.</li>
          <li>To show pharmacies that can deliver to your location, and to place, fulfil, deliver, track and settle your orders.</li>
          <li>To let a registered pharmacist review your prescription and send you a quotation.</li>
          <li>To take payments and make refunds.</li>
          <li>To send order updates and reply to your support requests.</li>
          <li>To verify partners, prevent fraud and misuse, and keep an audit record of sensitive actions by our staff.</li>
          <li>To meet legal obligations, and to find and fix problems.</li>
        </UL>
        <p>We use your information only for these purposes. We do <b>not</b> sell your personal information and do <b>not</b> use it for advertising.</p>
        <p className="text-muted">Legal basis: we rely on your consent (for example for location and for sharing a prescription), on what is needed to carry out your order, and on legal requirements, in line with the Digital Personal Data Protection Act, 2023 and other Indian law. To be confirmed by counsel.</p>
      </S>

      <S id="share" title="4. Who can see what">
        <UL>
          <li><b>Pharmacies:</b> the single pharmacy you order from sees the items, your name and delivery address needed to fill the order. A prescription is shared only with the one pharmacy you choose, after you agree, and only registered pharmacists there can open it.</li>
          <li><b>Delivery partners:</b> see your first name, delivery address and map point, the pick-up details, the delivery code check and, for cash orders, the amount to collect. They do <b>not</b> see what medicines you ordered or any prescription.</li>
          <li><b>You:</b> see your delivery partner's first name and live position on the map during a delivery.</li>
          <li><b>TRYMED staff:</b> see only what their role needs. Staff accounts must use two-step verification, and their actions on money, settings and verification are logged.</li>
          <li><b>Notifications:</b> wording is generic and does not reveal medicine names.</li>
          <li><b>Authorities:</b> we may disclose information when the law requires it, for example to a court or a regulator.</li>
        </UL>
      </S>

      <S id="location" title="5. Your location and maps">
        <p>We use location to find nearby pharmacies and to deliver to the right place. We never read your location in the background: it is used when you tap a location button, pick a point on the map, or (for delivery partners) while you are online.</p>
        <p>When you search an address or move the map pin, the text you type and the map position are sent to <b>Google Maps Platform</b>, which returns suggestions, the address under the pin and the map itself. Google handles that information under the <Ext href="https://policies.google.com/privacy">Google Privacy Policy</Ext>. You can always skip the map and use your PIN code instead.</p>
        <p>You can turn location off for this site or app in your browser or phone settings at any time.</p>
      </S>

      <S id="providers" title="6. Service providers">
        <p>We use trusted companies to run the service. They may handle your information only to provide their service to us:</p>
        <UL>
          <li>Website and server hosting, and the database. These are currently in <b>Singapore and the United States</b>, so your information may be processed outside India.</li>
          <li>Google Maps Platform, for maps and address search.</li>
          <li>The payment provider, for online payments and refunds.</li>
          <li>An SMS provider, for one-time passwords, once switched on.</li>
        </UL>
        <p className="text-muted">Provider names and server locations may change as we move from testing to launch. This list will be updated when they do.</p>
      </S>

      <S id="security" title="7. How we protect it">
        <UL>
          <li>Connections use HTTPS.</li>
          <li>Passwords are stored as salted hashes. Bank details are encrypted.</li>
          <li>Prescriptions and other uploads are kept privately and are never served from a public address.</li>
          <li>You stay signed in with secure, httpOnly cookies that scripts on the page cannot read.</li>
          <li>Staff access is limited by role, and sensitive staff actions are logged.</li>
        </UL>
        <p>No system is perfectly secure. If something goes wrong that affects your information, we will tell you and the authorities as the law requires.</p>
      </S>

      <S id="keep" title="8. How long we keep it">
        <p>We keep information only as long as needed for the purposes above and as the law requires, for example order and invoice records that must be kept for tax and accounting. When you delete your account we remove or anonymise your personal details, except records we are legally required to keep.</p>
        <p className="text-muted">Exact retention periods for orders, prescriptions, location history and logs: to be confirmed by the operating company with legal advice.</p>
      </S>

      <S id="rights" title="9. Your rights and choices">
        <p>You can:</p>
        <UL>
          <li>see and correct your details and addresses in your <L href="/account">Account</L>;</li>
          <li>delete your account from your <L href="/account">Account</L> page;</li>
          <li>withdraw your consent, for example turn off location in your device settings or stop sharing a prescription by not placing the order;</li>
          <li>ask us for a copy of your information, ask for corrections or erasure, and nominate another person to exercise your rights if you die or cannot act; send a <L href="/support">support request</L> and say what you need;</li>
          <li>complain to us, and if you are not satisfied, to the Data Protection Board of India once it is operating.</li>
        </UL>
        <p>We may need to confirm who you are before acting on a request.</p>
      </S>

      <S id="cookies" title="10. Cookies and device storage">
        <p>We use only the cookies needed to keep you signed in and secure. We use <b>no advertising or tracking cookies</b>.</p>
        <p>The website can be installed on your phone like an app. To work offline it stores the public pages and files of the site on your device. It never stores your orders, prescriptions or other private data there, and your delivery location and cart are kept in your browser only so the site remembers them.</p>
      </S>

      <S id="children" title="11. Children">
        <p>TRYMED is meant for people aged 18 and over. If you are younger, please use it only with a parent or guardian, who is responsible for the account. We do not knowingly collect information from children without a parent or guardian's consent.</p>
      </S>

      <S id="changes" title="12. Changes to this policy">
        <p>When we change this policy we will update the date at the top. If a change is important, such as using your information for a new purpose, we will also tell you in the app or by notification before it applies.</p>
      </S>

      <S id="contact" title="13. Contact and complaints">
        <p>The fastest way to reach us is a <L href="/support">support request</L>. You can link it to an order, and we reply in the same thread.</p>
        <p>You can also read our <L href="/info/terms">Terms and Conditions</L>, <L href="/info/refunds">Refund and Cancellation Policy</L> and <L href="/info/prescription-policy">Prescription Policy</L>.</p>
        <p className="text-muted">Name and contact details of the Data Protection / Grievance Officer, a public email address and a postal address: to be confirmed and published here before launch. See also <L href="/info/grievance">Grievance Support</L>.</p>
      </S>
    </article>
  );
}
