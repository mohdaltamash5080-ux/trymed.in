'use client';
import { AgreementForm } from '@/components/AgreementForm';

export default function DeliveryAgreement() {
  return <AgreementForm kind="delivery" onSigned={() => window.location.assign('/delivery')} />;
}
