import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

/**
 * Sends text messages through an Android phone running android-sms-gateway (https://github.com/capcom6/android-sms-gateway).
 * Cloud mode by default (https://api.sms-gate.app/3rdparty/v1); set SMS_GATEWAY_URL for a self-hosted private server.
 * The phone with the SIM does the actual sending, so it has to stay on, charged and online.
 * Message text is never logged: it contains the one-time code.
 */
@Injectable()
export class SmsService {
  private readonly log = new Logger('Sms');

  configured(): boolean {
    return !!(process.env.SMS_GATEWAY_USER && process.env.SMS_GATEWAY_PASSWORD);
  }

  private get base() {
    return (process.env.SMS_GATEWAY_URL || 'https://api.sms-gate.app/3rdparty/v1').replace(/\/+$/, '');
  }

  /** `to` is in international format, e.g. +919876543210. Throws a 503 the caller can show to the user. */
  async send(to: string, text: string): Promise<void> {
    if (!this.configured()) throw new ServiceUnavailableException('SMS sending is not set up');
    const auth = Buffer.from(`${process.env.SMS_GATEWAY_USER}:${process.env.SMS_GATEWAY_PASSWORD}`).toString('base64');
    let res: Response;
    try {
      res = await fetch(`${this.base}/message`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ textMessage: { text }, phoneNumbers: [to] }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e: any) {
      this.log.error(`SMS gateway unreachable: ${e?.name ?? 'error'}`);
      throw new ServiceUnavailableException('We could not send the code right now');
    }
    if (!res.ok) {
      this.log.error(`SMS gateway answered ${res.status}`);
      throw new ServiceUnavailableException('We could not send the code right now');
    }
  }
}
