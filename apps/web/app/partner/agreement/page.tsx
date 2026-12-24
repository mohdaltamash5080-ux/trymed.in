'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { AgreementForm } from '@/components/AgreementForm';

export default function PartnerAgreement() {
  const router = useRouter(); const [owner, setOwner] = useState(false);
  useEffect(() => { api<any>('/partner/me').then((m) => setOwner(m.staffRole === 'owner')).catch(() => {}); }, []);
  return <AgreementForm kind="pharmacy" canSign={owner} onSigned={() => { router.push('/partner/dashboard'); router.refresh(); window.location.assign('/partner/dashboard'); }} />;
}
