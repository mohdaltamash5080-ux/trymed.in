import { BadRequestException, Controller, Get, Global, Injectable, Module } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { demandFor, Demand } from '../common/demand';

export interface Settings { deliveryFeePaise: number; freeDeliveryAbovePaise: number; platformFeePaise: number; partnerEarningPaise: number; earnLowUpToPaise: number; earnMidUpToPaise: number; earnMidPaise: number; earnHighPaise: number; freeEarnLowPaise: number; freeEarnUpToPaise: number; freeEarnHighPaise: number; surgeEnabled: number; busyAtRatio10: number; veryBusyAtRatio10: number; busyMinWaiting: number; busyFeePaise: number; veryBusyFeePaise: number; busyExtraMinutes: number; veryBusyExtraMinutes: number; commissionBps: number | null }

/** What a delivery partner earns for an order, by the value of the medicines (not fees): below the first limit = the base amount, below the second limit = the middle amount, otherwise the top amount. */
export function earningFor(s: Pick<Settings, 'freeDeliveryAbovePaise' | 'freeEarnLowPaise' | 'freeEarnUpToPaise' | 'freeEarnHighPaise' | 'partnerEarningPaise' | 'earnLowUpToPaise' | 'earnMidUpToPaise' | 'earnMidPaise' | 'earnHighPaise'>, itemsPaise: number): number {
  // Free-delivery orders: the customer pays no delivery fee, so these have their own two amounts.
  if (itemsPaise >= s.freeDeliveryAbovePaise) return itemsPaise < s.freeEarnUpToPaise ? s.freeEarnLowPaise : s.freeEarnHighPaise;
  if (itemsPaise < s.earnLowUpToPaise) return s.partnerEarningPaise;
  if (itemsPaise < s.earnMidUpToPaise) return s.earnMidPaise;
  return s.earnHighPaise;
}
const LIMITS: Record<keyof Settings, [number, number]> = {
  deliveryFeePaise: [0, 50_000], freeDeliveryAbovePaise: [0, 1_000_000], platformFeePaise: [0, 20_000], partnerEarningPaise: [0, 50_000], earnLowUpToPaise: [1, 1_000_000], earnMidUpToPaise: [1, 1_000_000], earnMidPaise: [0, 50_000], earnHighPaise: [0, 50_000], freeEarnLowPaise: [0, 50_000], freeEarnUpToPaise: [1, 1_000_000], freeEarnHighPaise: [0, 50_000], surgeEnabled: [0, 1], busyAtRatio10: [1, 1000], veryBusyAtRatio10: [1, 1000], busyMinWaiting: [1, 1000], busyFeePaise: [0, 50_000], veryBusyFeePaise: [0, 50_000], busyExtraMinutes: [0, 120], veryBusyExtraMinutes: [0, 120], commissionBps: [0, 5000],
};

/** Admin-editable platform settings. Environment variables are only the defaults until an admin saves a value. */
@Injectable()
export class SettingsService {
  private cache?: { at: number; v: Settings };
  constructor(private readonly db: DbService) {}

  private defaults(): Settings {
    const n = (v: string | undefined, d: number) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
    return { deliveryFeePaise: n(process.env.DELIVERY_FEE_PAISE, 2500), freeDeliveryAbovePaise: n(process.env.FREE_DELIVERY_ABOVE_PAISE, 29900), platformFeePaise: n(process.env.PLATFORM_FEE_PAISE, 200), partnerEarningPaise: n(process.env.PARTNER_EARNING_PAISE, 3000), earnLowUpToPaise: 20_000, earnMidUpToPaise: 50_000, earnMidPaise: 4000, earnHighPaise: 5000, freeEarnLowPaise: 3000, freeEarnUpToPaise: 50000, freeEarnHighPaise: 4000, surgeEnabled: 1, busyAtRatio10: 20, veryBusyAtRatio10: 40, busyMinWaiting: 3, busyFeePaise: 3500, veryBusyFeePaise: 5000, busyExtraMinutes: 10, veryBusyExtraMinutes: 20, commissionBps: null };
  }

  async get(): Promise<Settings> {
    if (this.cache && Date.now() - this.cache.at < 3000) return this.cache.v;
    const rows = await this.db.query(`SELECT key, value FROM platform_settings`);
    const v: any = this.defaults();
    for (const r of rows) if (r.key in LIMITS) v[r.key] = r.value;
    this.cache = { at: Date.now(), v };
    return v;
  }

  async update(adminId: string, patch: Partial<Record<keyof Settings, number | null>>) {
    const merged = { ...(await this.get()), ...Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined && x !== null)) } as Settings;
    if (merged.earnLowUpToPaise >= merged.earnMidUpToPaise) throw new BadRequestException('The first earning limit must be lower than the second limit');
    if (merged.freeEarnUpToPaise <= merged.freeDeliveryAbovePaise) throw new BadRequestException('The free-delivery earning limit must be higher than the free-delivery amount');
    if (merged.freeEarnLowPaise > merged.freeEarnHighPaise) throw new BadRequestException('Free-delivery earnings must not go down as the order value goes up');
    if (merged.partnerEarningPaise > merged.earnMidPaise || merged.earnMidPaise > merged.earnHighPaise) throw new BadRequestException('Earnings must not go down as the order value goes up (base \u2264 middle \u2264 top)');
    if (merged.busyAtRatio10 >= merged.veryBusyAtRatio10) throw new BadRequestException('The "busy" level must start at a lower demand than "very busy"');
    if (merged.busyFeePaise < merged.deliveryFeePaise || merged.veryBusyFeePaise < merged.busyFeePaise) throw new BadRequestException('Delivery fees must not go down as demand goes up (normal \u2264 busy \u2264 very busy)');
    if (merged.veryBusyExtraMinutes < merged.busyExtraMinutes) throw new BadRequestException('Extra delivery time must not go down as demand goes up');
    for (const [k, val] of Object.entries(patch)) {
      if (!(k in LIMITS)) throw new BadRequestException(`Unknown setting ${k}`);
      if (val === null && k === 'commissionBps') { await this.db.query(`DELETE FROM platform_settings WHERE key=$1`, [k]); continue; }
      const [lo, hi] = LIMITS[k as keyof Settings];
      if (!Number.isInteger(val) || (val as number) < lo || (val as number) > hi) throw new BadRequestException(`${k} must be a whole number between ${lo} and ${hi}`);
      await this.db.query(`INSERT INTO platform_settings (key, value, updated_by) VALUES ($1,$2::jsonb,$3) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`, [k, JSON.stringify(val), adminId]);
    }
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'settings.update','settings',$2)`, [adminId, Object.keys(patch).join(',')]);
    this.cache = undefined;
    return this.get();
  }
}

/** How busy the platform is right now: orders waiting for a rider compared with riders online. Cached for 15 seconds. */
@Injectable()
export class DemandService {
  private cache?: { at: number; v: Demand };
  constructor(private readonly db: DbService, private readonly settings: SettingsService) {}
  async current(): Promise<Demand> {
    if (this.cache && Date.now() - this.cache.at < 15_000) return this.cache.v;
    const s = await this.settings.get();
    const r = await this.db.one<any>(`SELECT (SELECT count(*)::int FROM orders WHERE status IN ('placed','prescription_review','pharmacy_confirmed','packing','ready_for_pickup') AND created_at > now() - interval '3 hours' AND (scheduled_for IS NULL OR scheduled_for <= now() + interval '45 minutes')) AS waiting,
                                             (SELECT count(*)::int FROM delivery_partners WHERE is_online AND status='approved') AS online`);
    const v = demandFor(s, r.waiting, r.online);
    this.cache = { at: Date.now(), v };
    return v;
  }
}

/** What a customer needs to know before checkout: the same fee rules the order is priced with. Public and read-only. */
@Controller('settings')
export class PublicSettingsController {
  constructor(private readonly s: SettingsService) {}
  @Get('delivery') async delivery() { const v = await this.s.get(); return { deliveryFeePaise: v.deliveryFeePaise, freeDeliveryAbovePaise: v.freeDeliveryAbovePaise, platformFeePaise: v.platformFeePaise }; }
}

@Global()
@Module({ controllers: [PublicSettingsController], providers: [SettingsService, DemandService], exports: [SettingsService, DemandService] })
export class SettingsModule {}
