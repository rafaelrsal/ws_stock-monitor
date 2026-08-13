import { NotificationChannel, PrismaClient, Prisma } from '@prisma/client';
import webpush from 'web-push';
import { env } from '../config/env';

const prisma = new PrismaClient();

if (env.vapid.publicKey && env.vapid.privateKey) {
  webpush.setVapidDetails(env.vapid.subject, env.vapid.publicKey, env.vapid.privateKey);
}

export interface NotificationResult {
  success: boolean;
  error?: string;
}

/** Strategy interface: one implementation per notification channel type. */
interface NotificationStrategy {
  send(config: Record<string, unknown>, message: string): Promise<NotificationResult>;
}

class BrowserPushStrategy implements NotificationStrategy {
  async send(config: Record<string, unknown>, message: string): Promise<NotificationResult> {
    try {
      const subscription = config.pushSubscription as webpush.PushSubscription | undefined;
      if (!subscription) {
        return { success: false, error: 'No push subscription registered for this user' };
      }
      if (!env.vapid.publicKey || !env.vapid.privateKey) {
        return { success: false, error: 'VAPID keys not configured on server' };
      }
      await webpush.sendNotification(
        subscription,
        JSON.stringify({ title: 'Stock Alert', body: message })
      );
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Unknown push error' };
    }
  }
}

class EmailStrategy implements NotificationStrategy {
  async send(config: Record<string, unknown>, message: string): Promise<NotificationResult> {
    // TODO: Integrate with Azure Communication Services Email or SendGrid.
    // Example (SendGrid): await sgMail.send({ to: config.email, from: env.email.from, subject: 'Stock Alert', text: message });
    const email = config.email as string | undefined;
    if (!email) {
      return { success: false, error: 'No email address registered for this user' };
    }
    console.log(`[EmailStrategy - placeholder] Would send email to ${email}: ${message}`);
    return { success: true };
  }
}

class SmsStrategy implements NotificationStrategy {
  async send(config: Record<string, unknown>, message: string): Promise<NotificationResult> {
    // TODO: Integrate with Azure Communication Services SMS or Twilio.
    // Example (Twilio): await twilioClient.messages.create({ to: config.phone, from: env.sms.fromNumber, body: message });
    const phone = config.phone as string | undefined;
    if (!phone) {
      return { success: false, error: 'No phone number registered for this user' };
    }
    console.log(`[SmsStrategy - placeholder] Would send SMS to ${phone}: ${message}`);
    return { success: true };
  }
}

const strategies: Record<NotificationChannel, NotificationStrategy> = {
  [NotificationChannel.BROWSER_PUSH]: new BrowserPushStrategy(),
  [NotificationChannel.EMAIL]: new EmailStrategy(),
  [NotificationChannel.SMS]: new SmsStrategy(),
};

export async function listChannelsForUser(userId: string) {
  return prisma.userNotificationChannel.findMany({ where: { userId } });
}

export async function upsertChannel(
  userId: string,
  channel: NotificationChannel,
  config: Record<string, unknown>,
  isActive = true
) {
  return prisma.userNotificationChannel.upsert({
    where: { userId_channel: { userId, channel } },
    update: { config: config as Prisma.InputJsonValue, isActive },
    create: { userId, channel, config: config as Prisma.InputJsonValue, isActive },
  });
}

export async function deleteChannel(userId: string, channel: NotificationChannel) {
  await prisma.userNotificationChannel.deleteMany({ where: { userId, channel } });
}

export async function listNotificationHistory(userId: string) {
  return prisma.notificationLog.findMany({
    where: { userId },
    orderBy: { sentAt: 'desc' },
    take: 100,
  });
}

/** Returns the most recent notification log entries for a user (default last 10). */
export async function listRecentNotificationLog(userId: string, limit = 10) {
  return prisma.notificationLog.findMany({
    where: { userId },
    orderBy: { sentAt: 'desc' },
    take: limit,
  });
}

/**
 * Dispatches a notification to every active channel configured for the user,
 * using the strategy pattern to route to the correct delivery mechanism.
 * Logs the outcome of each attempt to NotificationLog.
 */
export async function sendAlertNotification(userId: string, alertId: string, message: string): Promise<void> {
  const channels = await prisma.userNotificationChannel.findMany({
    where: { userId, isActive: true },
  });

  for (const userChannel of channels) {
    const strategy = strategies[userChannel.channel];
    const config = (userChannel.config as Record<string, unknown>) ?? {};
    const result = await strategy.send(config, message);

    await prisma.notificationLog.create({
      data: {
        userId,
        alertId,
        channel: userChannel.channel,
        message,
        success: result.success,
        error: result.error,
      },
    });
  }
}
