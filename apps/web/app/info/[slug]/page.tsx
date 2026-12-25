import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ReactNode } from 'react';

// Slugs that used to be placeholders and now map to real features.
const REDIRECTS: Record<string, string> = { privacy: '/privacy-policy', terms: '/terms', 'prescription-upload': '/prescriptions/new', 'pharmacist-callback': '/callback', reorder: '/orders', 'pharmacy-partner': '/partner', 'delivery-partner': '/delivery' };

const DRAFT = 'Draft for legal review. This text describes how the service works today. It has not been reviewed by a lawyer and is not yet a binding policy. It must be reviewed and adopted by the operating company before launch.';
interface Page { title: string; draft?: boolean; body: ReactNode }
const L = ({ href, children }: { href: string; children: ReactNode }) => <Link className="font-semibold text-brand underline" href={href}>{children}</Link>;
const H = ({ children }: { children: ReactNode }) => <h2 className="mt-5 font-bold">{children}</h2>;

const pages: Record<string, Page> = {
  about: { title: 'About us', body: <><p>TryMed connects customers with licensed pharmacies in their own neighbourhood, so medicines reach you in minutes, not days. You choose a nearby pharmacy, the pharmacy fills the order, and a local delivery partner brings it to you.</p>
    <p className="mt-2">Prescription-only medicines are sold only against a valid prescription checked by a registered pharmacist at the pharmacy. TryMed does not give medical advice.</p></> },
  contact: { title: 'Contact us', body: <><p>The fastest way to reach us is a support request: <L href="/support">open Support</L>. Requests can be linked to an order, and our team replies in the same thread. You will also see a notification when we reply.</p>
    <p className="mt-2">For a medical emergency call <b>112</b>. Support cannot give medical advice.</p>
    <H>Contact details</H>
    <ul className="space-y-1"><li>Email: <a className="font-semibold text-brand underline" href="mailto:support@trymed.in">support@trymed.in</a></li><li>Phone: <a className="font-semibold text-brand underline" href="tel:+918851672351">+91 88516 72351</a></li><li>Address: D82, Shaheen Bagh, New Delhi, Delhi 110025</li></ul></> },
  'help-centre': { title: 'Help Centre', body: <ul className="list-disc space-y-2 pl-5"><li>Questions about ordering, delivery or payments: <L href="/info/faqs">read the FAQs</L>.</li><li>A problem with an order: open the order from <L href="/orders">My orders</L> and choose "Need help with this order?".</li><li>Anything else: <L href="/support">contact support</L>.</li><li>Want to talk to a pharmacist about a prescription: <L href="/callback">request a callback</L>.</li></ul> },
  faqs: { title: 'FAQs', body: <div className="space-y-3">{[
    ['How does ordering work?', 'Set your delivery location, pick medicines from a nearby pharmacy, check out, and track the order. The pharmacy confirms and packs it, then a delivery partner brings it to you.'],
    ['Can I order prescription medicines?', 'Yes, with a valid prescription. Upload it, choose one pharmacy, and a registered pharmacist reviews it and sends you a quotation to accept. Prescription medicines cannot be added to the normal cart.'],
    ['How much is delivery?', 'The delivery fee, the platform fee and any free-delivery threshold are shown in your order summary before you place the order. Prices include applicable taxes.'],
    ['How can I pay?', 'Cash on delivery is always available. Online payment (UPI or card) is offered at checkout when it is enabled. We never see or store your card or UPI details.'],
    ['What is the delivery code?', 'When a delivery partner is on the way you will see a 4-digit code on the order page. Tell it to the partner only when your medicines are in your hand. Never share it earlier or over a call.'],
    ['Can I cancel an order?', 'Yes, until a delivery partner picks it up. Open the order and choose Cancel. If you already paid online, you get a refund to your original payment method.'],
    ['When do I get a refund?', 'We start it as soon as an order is cancelled or rejected after online payment. How long your bank takes to show it is set by your bank.'],
    ['Is my health information private?', 'Prescriptions are shared with only the one pharmacy you choose, after you agree. Delivery partners see your first name and address, never what you ordered. Notifications use generic wording.'],
    ['Can I delete my account?', 'Yes, from your Account page.'],
  ].map(([q, a]) => <div key={q}><h2 className="font-bold">{q}</h2><p>{a}</p></div>)}</div> },
  grievance: { title: 'Grievance Support', body: <><p>You can raise any complaint through <L href="/support">Support</L>. We will respond in the request thread.</p><p className="mt-2 text-muted">Indian rules require a named grievance officer for an online platform. The officer's name, address and contact details will be published here before launch; none has been appointed for this demonstration build.</p></> },
  privacy: { title: 'Privacy Policy', draft: true, body: <>
    <p>This describes what TryMed does with your information in the current build.</p>
    <H>What we collect</H><ul className="list-disc space-y-1 pl-5"><li>Account details: name, email and/or mobile number, and a password stored only as a salted hash.</li><li>Delivery addresses and, when you allow it, your device location, used to find pharmacies that can deliver to you.</li><li>Orders, and payment status. Online payments are handled by the payment provider; we do not receive or store card or UPI details.</li><li>Prescriptions you upload, and the consent you give to share each one.</li><li>Support requests and notifications.</li></ul>
    <H>Who can see what</H><ul className="list-disc space-y-1 pl-5"><li>A prescription is visible only to you and to the single pharmacy you choose, and only to its registered pharmacists.</li><li>A pharmacy sees the items, address and name needed to fill an order.</li><li>A delivery partner sees your first name, delivery address and pick-up details, never your medicines or prescriptions.</li><li>Some pharmacies deliver their own orders instead of TryMed delivery partners; these show a “Delivery managed by store” badge. For an order from such a pharmacy, the pharmacy also sees your mobile number, from the time it accepts the order until the order is delivered, cancelled or fails, so that its staff can deliver to you and reach you. The pharmacy is responsible for using these details only to deliver that order, and for keeping them safe while it holds them.</li><li>TryMed staff see only what their role needs, and their actions on money and settings are logged.</li></ul>
    <H>Delivery by the pharmacy</H><p>When a pharmacy delivers an order itself, your name, delivery address and phone number are shared with that pharmacy for that order, and its staff or their delivery person handle your parcel. TryMed does not control how the pharmacy&rsquo;s own staff work. Please share your delivery code only when you have your medicines.</p>
    <H>How it is protected</H><p>Connections use HTTPS in production. Sensitive fields such as bank details are encrypted. Uploaded documents are stored privately and never served publicly. Sign-in sessions use secure, httpOnly cookies on the web.</p>
    <H>Cookies</H><p>Only the cookies needed to keep you signed in. No advertising or tracking cookies are used.</p>
    <H>Your choices</H><p>You can delete your account from the Account page.</p>
    <H>Not yet defined</H><p>Data retention periods, handling of data after account deletion, breach notification procedure and the data protection contact are not yet defined and need to be set by the operating company with legal advice.</p></> },
  terms: { title: 'Terms and Conditions', draft: true, body: <>
    <H>The service</H><p>TryMed is a marketplace. Medicines are sold and dispensed by independent licensed partner pharmacies, not by TryMed. Delivery is by independent delivery partners, or, where a pharmacy shows “Delivery managed by store”, by the pharmacy itself.</p>
    <H>Delivery managed by the pharmacy</H><p>When a pharmacy shows “Delivery managed by store”, the pharmacy, not TryMed, delivers the order using its own staff or people it appoints, and it keeps any delivery charge shown. The delivery service is then the pharmacy&rsquo;s responsibility. To the extent the law allows, TryMed is not responsible for loss, delay, damage, wrong delivery, or harm that happens during that delivery, including by the pharmacy&rsquo;s staff or delivery person. Questions and complaints about it go first to the pharmacy; you can also tell <L href="/support">Support</L>, and we will pass the matter on and help where we can. Nothing here limits any right you have under law that cannot be excluded, including consumer protection law.</p>
    <H>Prescriptions</H><p>Prescription-only medicines are supplied only against a valid prescription verified by a registered pharmacist. A pharmacist may decline an order or ask for clarification. See the <L href="/info/prescription-policy">Prescription Policy</L>.</p>
    <H>No medical advice</H><p>Nothing on TryMed is medical advice. Speak to a doctor or pharmacist about your health. In an emergency call 112.</p>
    <H>Orders and payment</H><p>Prices are set by each pharmacy and include applicable taxes. Cash on delivery and, when enabled, online payment are available. Delivery fees and platform fees are shown before you order.</p>
    <H>Cancellations and refunds</H><p>See the <L href="/info/refunds">Refund and Cancellation Policy</L>.</p>
    <H>Your account</H><p>Keep your password and delivery code private. Provide accurate information. You may delete your account at any time.</p>
    <H>To be completed by counsel</H><p>Limitation of liability, governing law and jurisdiction, dispute resolution, intellectual property, changes to terms, and platform-specific legal obligations are not drafted here and must be written and reviewed by a qualified lawyer.</p></> },
  refunds: { title: 'Refund and Cancellation Policy', draft: true, body: <>
    <H>Cancelling an order</H><p>You can cancel from the order page until a delivery partner picks it up, or, for a pharmacy that delivers itself, until the pharmacy sends the order out for delivery. Once it has been picked up the cancel option disappears; then contact <L href="/support">Support</L>.</p>
    <H>When we refund</H><ul className="list-disc space-y-1 pl-5"><li>You cancel an order you paid for online.</li><li>The pharmacy rejects or cannot fulfil an order you paid for online.</li><li>Your online payment arrives after the payment window closed and the order was already cancelled.</li></ul>
    <p className="mt-2">Refunds go to your original payment method. We start the refund straight away; how long your bank takes to show it is set by your bank. Orders paid by cash on delivery have nothing to refund before delivery.</p>
    <H>Failed deliveries</H><p>If a delivery cannot be completed, our team contacts you about the next step and any refund.</p>
    <H>Wrong or damaged items</H><p>Raise a <L href="/support">support request</L> linked to the order. How these cases are resolved, and any return rules for medicines, must be set with legal and pharmacy advice.</p></> },
  'shipping-delivery': { title: 'Shipping and Delivery Policy', draft: true, body: <>
    <H>How delivery works</H><p>TryMed connects you with licensed pharmacies near you. The pharmacy you order from packs your medicines, and a local delivery partner brings them to the address you chose. Some pharmacies deliver their own orders; they show a “Delivery managed by store” badge, and the section “Pharmacy-managed delivery” below applies. Orders are delivered only to addresses inside the area served by our partner pharmacies. We do not ship outside India or by post or courier.</p>
    <H>Delivery time</H><p>The estimated delivery time is shown for each pharmacy before you order, and it is based on road time from the pharmacy to your address. It is an estimate, not a guarantee. Traffic, weather, a busy pharmacy, or a prescription that needs the pharmacist's review can make an order take longer. You can follow the order and the delivery partner on the order page.</p>
    <H>Pharmacy-managed delivery</H><p>For a pharmacy marked “Delivery managed by store”, the pharmacy delivers the order itself, decides its own delivery arrangements, and keeps the delivery charge. There is no live map for these orders; you will see a 4-digit delivery code and the pharmacy&rsquo;s phone number on the order page. The pharmacy, not TryMed, is responsible for that delivery. To the extent the law allows, TryMed is not responsible for loss, delay, damage or any other problem that happens during it. Report any problem to the pharmacy and to <L href="/support">Support</L>.</p>
    <H>Delivery charges</H><p>The delivery fee, the platform fee and any free-delivery threshold are shown in your order summary before you place the order. The total you see is the total you pay.</p>
    <H>Receiving your order</H><ul className="list-disc space-y-1 pl-5"><li>You will see a 4-digit delivery code on the order page once a delivery partner is on the way. Give it to the delivery partner only when your medicines are in your hand.</li><li>Please be available at the delivery address and keep your phone on. The delivery partner may call you.</li><li>Check the items before you accept the order. If something is wrong, raise a <L href="/support">support request</L> linked to the order.</li></ul>
    <H>If a delivery cannot be completed</H><p>If we cannot reach you or the address cannot be found, the delivery partner will try to contact you. If the delivery still cannot be completed, our team contacts you about the next step and any refund under our <L href="/info/refunds">Refund and Cancellation Policy</L>.</p>
    <H>Medicines that need special handling</H><p>Medicines that need cold storage cannot be delivered yet. Prescription-only medicines are delivered only after a registered pharmacist verifies your prescription; see the <L href="/info/prescription-policy">Prescription Policy</L>.</p>
    <H>Questions</H><p>Open <L href="/support">Support</L> and link your request to the order so we can help quickly.</p></> },
  'prescription-policy': { title: 'Prescription Policy', draft: true, body: <>
    <ul className="list-disc space-y-2 pl-5"><li>Prescription-only medicines are supplied only against a valid prescription verified by a registered pharmacist of a verified pharmacy.</li><li>You upload the prescription and choose one pharmacy. You must agree to share it with that pharmacy.</li><li>The pharmacist may approve it, ask for clarification, or reject it. Reasons are shown to you.</li><li>Substitutes are offered only if the pharmacist flags them, and you must accept them explicitly.</li><li>Some medicines are restricted and are never sold through the cart or a quotation on this platform.</li><li>Medicines that need cold storage cannot be delivered yet.</li></ul>
    <p className="mt-3 text-muted">Which medicines need a prescription or are restricted is a legal classification that must be confirmed against the applicable Schedule by a qualified person before launch.</p></> },
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = pages[slug];
  return p ? { title: p.title, alternates: { canonical: `/info/${slug}` } } : {};
}

export default async function Info({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (REDIRECTS[slug]) redirect(REDIRECTS[slug]);
  const p = pages[slug]; if (!p) notFound();
  return (
    <div className="card mx-auto max-w-2xl p-6">
      <h1 className="text-xl font-bold">{p.title}</h1>
      {p.draft && <p role="note" className="mt-3 rounded border border-accent/40 bg-accent/5 p-2 text-xs text-charcoal">{DRAFT}</p>}
      <div className="mt-3 text-sm leading-relaxed">{p.body}</div>
      <Link href="/" className="btn-primary mt-5">Back to home</Link>
    </div>
  );
}
