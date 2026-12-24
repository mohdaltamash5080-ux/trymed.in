/**
 * The partner agreements. The text and its version live together: change the text, change the version, and every partner
 * is asked to accept again. DRAFT: to be reviewed by TRYMED's legal advisers, and updated with the operating company's
 * registered name once TRYMED is registered.
 */
export const AGREEMENT_VERSION = '2026-12-25';

export type AgreementKind = 'pharmacy' | 'delivery';
export interface AgreementSection { heading: string; points: string[] }
export interface Agreement { kind: AgreementKind; version: string; title: string; intro: string; sections: AgreementSection[]; policies: { label: string; href: string }[] }

const POLICIES = [
  { label: 'Terms and Conditions', href: '/terms' },
  { label: 'Privacy Policy', href: '/privacy-policy' },
  { label: 'Shipping and Delivery Policy', href: '/info/shipping-delivery' },
  { label: 'Refund and Cancellation Policy', href: '/info/refunds' },
  { label: 'Prescription Policy', href: '/info/prescription-policy' },
];

const PHARMACY: AgreementSection[] = [
  { heading: 'What TRYMED is', points: ['TRYMED is a technology platform that connects customers with licensed pharmacies. The pharmacy, not TRYMED, sells and dispenses the medicines.', 'TRYMED does not give medical advice and does not decide what a pharmacy dispenses.'] },
  { heading: 'Your licences and pharmacist', points: ['You hold a valid drug licence and have a registered pharmacist supervising dispensing at all times. You will tell TRYMED at once if either changes or lapses.', 'You will sell prescription medicines only against a valid prescription, and follow all rules on scheduled medicines. TRYMED may pause or suspend your store if a licence or pharmacist is missing.'] },
  { heading: 'Stock, prices and quality', points: ['You will keep stock and prices accurate, never charge above the maximum retail price, and never supply expired, damaged or unsealed medicines.', 'You will not swap a medicine for another one without the customer’s clear agreement and, where needed, the prescriber’s.'] },
  { heading: 'Prescriptions and customer data', points: ['You will use a customer’s prescription, name, address and phone number only to fulfil that order, keep them safe, and not copy, sell or share them.', 'You will follow TRYMED’s Privacy Policy.'] },
  { heading: 'Delivery', points: ['You chose who delivers your orders when you registered, and you can change it in your store settings for new orders.', 'If TRYMED delivery partners deliver, TRYMED manages that delivery and keeps the delivery fee.', 'If your store delivers, you are responsible for that delivery, you keep the delivery charge shown to the customer, you collect any cash on delivery yourself, and you must check the customer’s delivery code before handing over an order. To the extent the law allows, TRYMED is not responsible for loss, delay, damage or harm during a delivery your store manages.'] },
  { heading: 'Fees and settlements', points: ['TRYMED charges a commission on the value of medicines you sell through the platform. Your rate and each settlement statement are shown in your partner dashboard.', 'Settlements are worked out for delivered orders. For store-delivered orders, the delivery charge you keep is added and cash you already collected on cash-on-delivery orders is taken off. If the result is negative, you owe the amount to TRYMED.', 'TRYMED will give you notice before changing the commission rate.'] },
  { heading: 'Refunds and problems', points: ['If an order is wrong, short, expired or damaged because of the pharmacy, you will correct it, and TRYMED may refund the customer and deduct the amount from your settlement.', 'You will respond promptly to customers and to TRYMED support.'] },
  { heading: 'Pausing, suspension and ending', points: ['You can pause orders at any time. Either side can end this agreement by giving the other 30 days’ notice in writing.', 'TRYMED may suspend your store straight away for a safety, licence, legal or serious complaint reason, or for breaking this agreement.'] },
  { heading: 'Liability and law', points: ['TRYMED is not responsible for the quality of medicines you supply or for your dispensing decisions. To the extent the law allows, TRYMED’s responsibility to you is limited to the fees it owes you.', 'Nothing here limits a right that the law does not allow to be limited. This agreement is governed by the laws of India.'] },
];

const DELIVERY: AgreementSection[] = [
  { heading: 'Who you are to TRYMED', points: ['You are an independent delivery partner, not an employee of TRYMED. You choose when to go online, and you use your own vehicle and phone.', 'You are responsible for your own taxes, fuel, vehicle upkeep and any permits you need.'] },
  { heading: 'Your documents and vehicle', points: ['The identity, driving licence and vehicle details you gave are true and current. You will ride safely, follow traffic laws, and tell TRYMED if any document lapses.'] },
  { heading: 'Medicines and customer privacy', points: ['You will carry orders sealed and untouched, keep them dry and safe, and never open them.', 'You will use a customer’s name, address and phone number only to complete that delivery and never keep, copy or share them. You will follow TRYMED’s Privacy Policy.'] },
  { heading: 'Handing over an order', points: ['You will hand an order only to the customer, and only after they give you their delivery code. You will not ask for the code before you are with the customer.', 'If the customer cannot be reached, report it in the app. Do not leave the order with anyone else.'] },
  { heading: 'Cash on delivery', points: ['You will collect the exact amount shown for cash-on-delivery orders and deposit it with TRYMED as the app shows. Cash you collect belongs to TRYMED and the pharmacy, not to you.'] },
  { heading: 'Earnings', points: ['Your earnings per delivery are shown in the app before you accept a job. TRYMED pays them on the schedule shown in your Earnings page.'] },
  { heading: 'Conduct', points: ['You will be polite to customers and pharmacy staff, will not work under the influence of alcohol or drugs, and will not take a job you cannot complete safely.', 'TRYMED may suspend you straight away for a safety, honesty or legal reason, or for breaking this agreement.'] },
  { heading: 'Ending and liability', points: ['Either side can end this agreement by giving the other 7 days’ notice, or straight away if there is a safety or legal reason.', 'To the extent the law allows, TRYMED is not responsible for loss or damage caused by your own conduct while delivering. Nothing here limits a right the law does not allow to be limited. This agreement is governed by the laws of India.'] },
];

export function getAgreement(kind: AgreementKind): Agreement {
  return kind === 'pharmacy'
    ? { kind, version: AGREEMENT_VERSION, title: 'TRYMED Pharmacy Partner Agreement', intro: 'Please read this agreement and our policies. When you accept, your pharmacy goes live and can start taking orders.', sections: PHARMACY, policies: POLICIES }
    : { kind, version: AGREEMENT_VERSION, title: 'TRYMED Delivery Partner Agreement', intro: 'Please read this agreement and our policies. When you accept, you can go online and start taking deliveries.', sections: DELIVERY, policies: POLICIES };
}

/** SQL for "this partner may work": a demonstration account, a partner who was already approved when agreements began, or one who accepted the current version. */
export const agreementOkSql = (alias: string) => `COALESCE(${alias}.is_demo OR ${alias}.agreement_grandfathered OR ${alias}.agreement_version = '${AGREEMENT_VERSION}', false)`;
