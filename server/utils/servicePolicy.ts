import { sendingFlag } from './sendingSettings'
// The current portal offers external recommendations, not order fulfilment.
// WhatsApp is retained for staff/admins; guest delivery uses Bentral.
export function testIsolationEnabled(): boolean {
  return process.env.PORTAL_TEST_ISOLATION === 'true'
}

export function messagingEnabled(): boolean {
  if (testIsolationEnabled()) return false
  return sendingFlag('notify_whatsapp_enabled')
}

export function legacyServicePath(path: string, method: string): boolean {
  return /^\/api\/guest\/(breakfast|ebike)(\/|$)/.test(path)
    || (method !== 'GET' && /^\/api\/(partner\/(breakfast|ebike)|admin\/(breakfast|ebike))(\/|$)/.test(path))
}

// Bentral support supplied the message API contract by email (18 March 2026).
export function bentralGuestMessagesEnabled(): boolean {
  if (testIsolationEnabled()) return false
  return sendingFlag('notify_bentral_messages_enabled')
}

// Separate opt-in for infrastructure alerts; staff/guest sending stays unchanged.
export function workerAlertsEnabled(): boolean {
  if (testIsolationEnabled()) return false
  return sendingFlag('notify_worker_alerts_enabled')
}
export function isWorkerAlert(event: string): boolean {
  return ['orchestrator_offline','orchestrator_recovered','orchestrator_reboot','orchestrator_recovery_failed'].includes(event)
}
