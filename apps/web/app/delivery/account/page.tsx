'use client';
import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { PushToggle } from '@/components/PushToggle';

const VEHICLE: Record<string, string> = { bike: 'Motorbike', scooter: 'Scooter', bicycle: 'Bicycle' };
const DOC: Record<string, string> = { identity: 'Identity proof', driving_licence: 'Driving licence', vehicle_rc: 'Vehicle RC', profile_photo: 'Profile photo' };

export default function DeliveryAccount() {
  const { user } = useRequireAuth(); const { logout } = useAuth(); const [me, setMe] = useState<any>(null);
  useEffect(() => { if (user) api('/delivery/me').then(setMe).catch(() => setMe({ registered: false })); }, [user]);
  if (!user || !me) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="flex items-center gap-2 text-xl font-bold"><UserRound size={20} className="text-brand" /> My account</h1>
      {me.registered && <section className="card space-y-1 p-4 text-sm" aria-label="Profile">
        <p className="text-base font-semibold">{me.fullName}</p>
        <p className="text-muted">{VEHICLE[me.vehicleType] ?? me.vehicleType} · Area PIN {me.servicePincode}</p>
        <p>Status: <b className="capitalize">{String(me.status).replace(/_/g, ' ')}</b></p>
        {Array.isArray(me.documents) && me.documents.length > 0 && <p className="text-muted">Documents on file: {me.documents.map((d: string) => DOC[d] ?? d).join(', ')}</p>}
      </section>}
      <PushToggle />
      <button className="btn-outline w-full" onClick={() => logout()}>Log out</button>
    </div>
  );
}
