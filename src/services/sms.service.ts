import twilio from 'twilio';
import { config } from '../config/env';

const client = twilio(config.twilioAccountSid, config.twilioAuthToken);

export const smsService = {
  async send(to: string, message: string): Promise<void> {
    try {
      await client.messages.create({
        body: message,
        from: config.twilioPhoneNumber,
        to,
      });
    } catch (err) {
      console.error('SMS send failed:', err);
      throw new Error('SMS_SEND_FAILED');
    }
  },
};
