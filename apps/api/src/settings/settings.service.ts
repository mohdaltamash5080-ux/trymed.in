import { BadRequestException, Global, Injectable, Module } from '@nestjs/common';
import { DbService } from '../db/db.service';

export interface Settings { deliveryFeePaise: number; freeDeliveryAbovePaise: number; platformFeePaise: number; partnerEarningPaise: number; commissionBps: number | null }
const LIMITS: Record<keyof Settings, [number, number]> = {
  deliveryFeePaise: [0, 50_000], freeDeliveryAbovePaise: [0, 1_000_000], platformFeePaise: [0, 20_000], partnerEarningPaise: [0, 50_000], commissionBps: [0, 5000],
};

/** Admin-editable platform settings. Environment variables are only the defaults until an admin saves a value. */
@Injectable()
export class SettingsService {
  private cache?: { at: number; v: Settings };
  constructor(private readonly db: DbService) {}

  private defaults(): Settings {
    const n = (v: string | undefined, d: number) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
    return { deliveryFeePaise: n(process.env.DELIVERY_FEE_PAISE, 2500), freeDeliveryAbovePaise: n(process.env.FREE_DELIVERY_ABOVE_PAISE, 29900), platformFeePaise: n(process.env.PLATFORM_FEE_PAISE, 200), partnerEarningPaise: n(process.env.PARTNER_EARNING_PAISE, 3000), commissionBps: null };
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

@Global()
@Module({ providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
