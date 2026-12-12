import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

type Provider = 'fast2sms' | 'sms-gate' | null;

/**
 * Sends the login code as a text message. Two senders are supported, chosen by what is configured:
 *  - Fast2SMS (hosted API, DLT route): FAST2SMS_API_KEY + FAST2SMS_SENDER_ID + FAST2SMS_TEMPLATE_ID.
 *    The template is registered with and approved on the DLT portal and has ONE variable, which receives the code, for example:
 *    "{#var#} is your TRYMED login code. It is valid for 5 minutes. Do not share it with anyone."
 *  - android-sms-gateway (an Android phone with a SIM, cloud mode): SMS_GATEWAY_USER + SMS_GATEWAY_PASSWORD.
 * If both are configured, SMS_PROVIDER ('fast2sms' | 'sms-gate') picks one; the default is Fast2SMS.
 * The message and code are never logged.
 */
@Injectable()
export class SmsService {
  private readonly log = new Logger('Sms');

  /** Test mode: Fast2SMS "Quick SMS" (route q). Free text, no DLT template, sender shows as RANDOM, messages may be reviewed before delivery. Only when FAST2SMS_ROUTE=q is set on purpose. */
  quick(): boolean { return process.env.FAST2SMS_ROUTE === 'q'; }

  provider(): Provider {
    const e = process.env;
    const fast = !!(e.FAST2SMS_API_KEY && (this.quick() || (e.FAST2SMS_SENDER_ID && e.FAST2SMS_TEMPLATE_ID)));
    const gate = !!(e.SMS_GATEWAY_USER && e.SMS_GATEWAY_PASSWORD);
    if (e.SMS_PROVIDER === 'sms-gate') return gate ? 'sms-gate' : null;
    if (e.SMS_PROVIDER === 'fast2sms') return fast ? 'fast2sms' : null;
    return fast ? 'fast2sms' : gate ? 'sms-gate' : null;
  }

  configured(): boolean { return this.provider() !== null; }

  /** `mobile` is in international format (+919876543210). Throws a 503 the caller can show to the user. */
  async sendOtp(mobile: string, code: string): Promise<void> {
    const p = this.provider();
    if (!p) throw new ServiceUnavailableException('SMS sending is not set up');
    const fail = (why: string): never => { this.log.error(`SMS send failed (${p}): ${why}`); throw new ServiceUnavailableException('We could not send the code right now'); };
    try {
      if (p === 'fast2sms') {
        const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: { Authorization: process.env.FAST2SMS_API_KEY!, 'Content-Type': 'application/json' },
          body: JSON.stringify(this.quick()
            ? { route: 'q', message: `TRYMED: ${code} is your login code. It is valid for 5 minutes. Do not share it with anyone.`, language: 'english', flash: 0, numbers: mobile.replace(/^\+91/, '') }
            : { route: 'dlt', sender_id: process.env.FAST2SMS_SENDER_ID, message: process.env.FAST2SMS_TEMPLATE_ID, variables_values: code, numbers: mobile.replace(/^\+91/, '') }),
          signal: AbortSignal.timeout(10_000),
        });
        const j: any = await res.json().catch(() => ({}));
        if (!res.ok || j.return !== true) fail(`status ${res.status}${j?.message ? ', ' + JSON.stringify(j.message).slice(0, 120) : ''}`);
        return;
      }
      const base = (process.env.SMS_GATEWAY_URL || 'https://api.sms-gate.app/3rdparty/v1').replace(/\/+$/, '');
      const auth = Buffer.from(`${process.env.SMS_GATEWAY_USER}:${process.env.SMS_GATEWAY_PASSWORD}`).toString('base64');
      const res = await fetch(`${base}/message`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ textMessage: { text: `TRYMED: ${code} is your login code. It is valid for 5 minutes. Do not share it with anyone.` }, phoneNumbers: [mobile] }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) fail(`status ${res.status}`);
    } catch (e: any) {
      if (e instanceof ServiceUnavailableException) throw e;
      fail(e?.name ?? 'network error');
    }
  }
}
