import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let db: Database.Database
let body: unknown

vi.mock('../server/db/index', () => ({
  getDb: () => db,
  now: () => '2026-08-01T12:00:00.000Z',
  guestTokenExpiry: () => '2026-08-10T00:00:00.000Z',
}))
vi.mock('#imports', () => ({ useRuntimeConfig: () => ({ bentralUnitIdMaple: 'maple', bentralUnitIdPine: 'pine' }) }))
vi.mock('../server/utils/bentral', async importOriginal => ({ ...await importOriginal<typeof import('../server/utils/bentral')>(), patchBentralEntranceCode: vi.fn(), sendBentralGuestMessage: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../server/utils/staffNotifications', () => ({ queueReceptionChange: vi.fn() }))
vi.mock('../server/utils/notify', () => ({ notifyAdmins: vi.fn().mockResolvedValue(undefined), resolveNotification: vi.fn().mockResolvedValue(undefined) }))

vi.stubGlobal('getHeader', (event: { authorization?: string }, name: string) => name === 'authorization' ? event.authorization : undefined)
vi.stubGlobal('readBody', async () => body)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { baseUrl: 'https://portal.test' }, bentralApiKey: '' }))
vi.stubGlobal('requireUserSession', async () => ({ user: { id: 1, email: 'admin@test.si', role: 'admin' } }))
vi.stubGlobal('getRouterParam', (event: { id?: string }, name: string) => name === 'id' ? event.id : undefined)

const jobsHandler = (await import('../server/api/orchestrator/jobs.get')).default as (event: { authorization?: string }) => Promise<{ jobs: unknown[] }>
const resultsHandler = (await import('../server/api/orchestrator/results.post')).default as (event: { authorization?: string }) => Promise<{ success: boolean; processed: number; duplicates: number }>
const { queueExpiredManagedCodeCleanup, isManagedAccessReadyForCleanup } = await import('../server/utils/jobs')
const retryHandler = (await import('../server/api/admin/orchestrator/jobs/[id]/retry.post')).default as (event: { id: string }) => Promise<{ success: boolean }>
const { processIntegrationOutbox } = await import('../server/utils/integrationOutbox')
const { checkOrchestratorHealth } = await import('../server/utils/orchestratorHealth')
const retryOutboxHandler = (await import('../server/api/admin/orchestrator/outbox/[id]/retry.post')).default as (event: { id: string }) => Promise<{ success: boolean }>
const { processBentralWebhookReservation } = await import('../server/utils/sync')
const { sendBentralGuestMessage, patchBentralEntranceCode } = await import('../server/utils/bentral')
const sendPinHandler = (await import('../server/api/staff/guests/[id]/send-pin.post')).default as (event: { id: string }) => Promise<{ queued: boolean }>

function seedDb() {
  db = new Database(':memory:')
  db.exec(`
    CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE reservations (
      id INTEGER PRIMARY KEY, bentral_reservation_id TEXT, door TEXT, first_name TEXT, last_name TEXT,
      check_in TEXT, check_out TEXT, status TEXT, pin TEXT, access_valid_from TEXT, access_valid_until TEXT,
      guest_count INTEGER, guest_email TEXT, guest_phone TEXT, guest_lang TEXT, guest_lang_override TEXT,
      bentral_arrival TEXT, bentral_departure TEXT, bentral_status TEXT, bentral_unit_id TEXT, bentral_unit_name TEXT,
      bentral_updated_at TEXT, bentral_created_at TEXT, bentral_paired_reservation_id TEXT,
      bentral_paired_unit_id TEXT, bentral_paired_unit_name TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE jobs (
      id INTEGER PRIMARY KEY, reservation_id INTEGER, action TEXT, status TEXT, triggered_by TEXT, payload TEXT,
      result TEXT, reason TEXT, created_at TEXT, updated_at TEXT, attempt_count INTEGER DEFAULT 0, lease_expires_at TEXT
    );
    CREATE TABLE guest_tokens (id INTEGER PRIMARY KEY, reservation_id INTEGER, token TEXT, expires_at TEXT, created_at TEXT);
    CREATE TABLE audit_log (id INTEGER PRIMARY KEY, user_id INTEGER, user_email TEXT, action TEXT, detail TEXT, created_at TEXT);
    CREATE TABLE integration_outbox (
      id INTEGER PRIMARY KEY, unique_key TEXT UNIQUE, type TEXT, payload TEXT, status TEXT DEFAULT 'pending',
      attempt_count INTEGER DEFAULT 0, next_attempt_at TEXT, last_error TEXT, created_at TEXT, updated_at TEXT, completed_at TEXT
    );
    INSERT INTO app_settings VALUES ('orchestrator_api_key', 'secret', '2026-08-01T00:00:00.000Z');
    INSERT INTO app_settings VALUES ('bentral_api_key', 'test-bentral-key', '2026-08-01');
    INSERT INTO app_settings VALUES ('auto_publish_ekey', '1', '2026-08-01T00:00:00.000Z');
    INSERT INTO app_settings VALUES ('orchestrator_lease_minutes', '30', '2026-08-01T00:00:00.000Z');
    INSERT INTO app_settings VALUES ('orchestrator_max_attempts', '5', '2026-08-01T00:00:00.000Z');
    INSERT INTO reservations VALUES (
      1, 'R-1', 'Maple', 'Ana', 'Novak', '2026-08-02', '2026-08-05', 'active', NULL,
      '2026-08-02 13:00', '2026-08-05 11:30', NULL, NULL, NULL, NULL, NULL,
      NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-08-01', '2026-08-01'
    );
    INSERT INTO jobs VALUES (
      1, 1, 'insert', 'pending', 'test',
      '{"jobId":"R-1","action":"insert","door":"Maple","firstName":"Ana","lastName":"Novak","validFrom":"2026-08-02 13:00","validTo":"2026-08-05 11:30"}',
      NULL, NULL, '2026-08-01T10:00:00.000Z', NULL, 0, NULL
    );
  `)
}

describe('Orchestrator HTTP endpointa', () => {
  afterEach(() => vi.unstubAllEnvs())
  beforeEach(() => { vi.stubEnv('BENTRAL_GUEST_MESSAGES_ENABLED', 'true'); vi.stubEnv('PORTAL_WHATSAPP_ENABLED', 'true'); db?.close(); seedDb() })

  const auth = { authorization: 'Bearer secret' }
  const reservation = { id: 'R-new', arrival: '2026-08-02', departure: '2026-08-05', status: 'confirmed', updated: '2026-08-01 10:00:00', units: [{ id: 'maple', name: 'Maple' }], guest: { name: 'Test Guest', email: 'guest@example.test' } }

  it('queues and delivers only the portal link without publishing or repeating the PIN', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-08-01T12:00:00Z'))
    try {
      db.prepare("UPDATE reservations SET pin='9876' WHERE id=1").run()
      vi.mocked(sendBentralGuestMessage).mockClear()
      vi.mocked(patchBentralEntranceCode).mockClear()
      body = { portalOnly: true }
      expect(await sendPinHandler({ id: '1' })).toMatchObject({ queued: true })
      expect(db.prepare('SELECT type FROM integration_outbox').all()).toEqual([{ type: 'bentral_guest_message' }])
      expect(db.prepare('SELECT COUNT(*) count FROM jobs').get()).toEqual({ count: 1 })
      expect(await processIntegrationOutbox()).toMatchObject({ completed: 1, failed: 0 })
      expect(patchBentralEntranceCode).not.toHaveBeenCalled()
      expect(sendBentralGuestMessage).toHaveBeenCalledTimes(1)
      const message = vi.mocked(sendBentralGuestMessage).mock.calls[0]![2]
      expect(message).toContain('https://portal.test/guest/')
      expect(message).not.toContain('9876')
    } finally { clock.mockRestore() }
  })

  it('imports Pine reservations as Pine in storage and dispatched jobs', async () => {
    db.exec('DELETE FROM jobs; DELETE FROM reservations')
    expect(await processBentralWebhookReservation({ ...reservation, id: 'R-pine', units: [{ id: 'pine', name: '' }] })).toBe('insert')
    expect(db.prepare('SELECT door FROM reservations').get()).toEqual({ door: 'Pine' })
    const response = await jobsHandler(auth)
    expect(response.jobs).toHaveLength(1)
    expect(response.jobs[0]).toMatchObject({ action: 'insert', door: 'Pine' })
  })

  it.each(['deleted', 'canceled', 'cancelled'])('never creates access for a new %s reservation', async status => {
    db.exec('DELETE FROM jobs; DELETE FROM reservations')
    expect(await processBentralWebhookReservation({ ...reservation, status })).toBe('skip')
    expect(db.prepare('SELECT COUNT(*) n FROM reservations').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) n FROM jobs').get()).toEqual({ n: 0 })
  })

  it('repairs previously imported deleted records even when Bentral timestamp is unchanged', async () => {
    db.prepare("UPDATE reservations SET bentral_status='deleted', bentral_updated_at=? WHERE id=1").run(reservation.updated)
    expect(await processBentralWebhookReservation({ ...reservation, id: 'R-1', status: 'deleted' })).toBe('cancel')
    expect(db.prepare('SELECT status FROM reservations WHERE id=1').get()).toEqual({ status: 'cancelled' })
    expect(db.prepare('SELECT status FROM jobs WHERE id=1').get()).toEqual({ status: 'superseded' })
    expect((await jobsHandler(auth)).jobs).toEqual([])
    expect(await processBentralWebhookReservation({ ...reservation, id: 'R-1', status: 'deleted' })).toBe('skip')
    expect(db.prepare('SELECT COUNT(*) n FROM jobs').get()).toEqual({ n: 1 })
  })

  it('queues hardware removal for a deleted reservation whose insert was dispatched', async () => {
    db.prepare("UPDATE jobs SET status='in_progress' WHERE id=1").run()
    expect(await processBentralWebhookReservation({ ...reservation, id: 'R-1', status: 'deleted' })).toBe('cancel')
    expect(db.prepare("SELECT action,status FROM jobs WHERE action='cancel'").get()).toEqual({ action: 'cancel', status: 'pending' })
  })

  it('does not silently reassign existing access to another apartment', async () => {
    await expect(processBentralWebhookReservation({ ...reservation, id: 'R-1', units: [{ id: 'pine' }] })).rejects.toThrow(/Reconcile/)
    expect(db.prepare('SELECT door FROM reservations').get()).toEqual({ door: 'Maple' })
  })

  it('full reservation lifecycle: create, PIN and portal link via Bentral, duplicate, update and cancel', async () => {
    db.exec('DELETE FROM jobs; DELETE FROM reservations;')
    expect(await processBentralWebhookReservation(reservation)).toBe('insert')
    expect(await processBentralWebhookReservation(reservation)).toBe('skip')
    let response = await jobsHandler(auth)
    let job = response.jobs[0] as any
    body = { results: [{ ...job, status: 'success', pin: '1234' }] }
    await resultsHandler(auth)
    await resultsHandler(auth)
    await processIntegrationOutbox('2026-08-01T12:00:00.000Z')
    expect(sendBentralGuestMessage).toHaveBeenCalledTimes(1)
    expect(sendBentralGuestMessage).toHaveBeenCalledWith('test-bentral-key', 'R-new', expect.stringContaining('1234'))
    expect(sendBentralGuestMessage).toHaveBeenCalledWith('test-bentral-key', 'R-new', expect.stringContaining('https://portal.test/guest/'))
    expect(await processBentralWebhookReservation({ ...reservation, departure: '2026-08-06', updated: '2026-08-01 11:00:00' })).toBe('update')
    response = await jobsHandler(auth); job = response.jobs[0] as any
    expect(job.action).toBe('update')
    expect(job.validTo).toContain('2026-08-06')
    body = { results: [{ ...job, status: 'success' }] }; await resultsHandler(auth)
    expect(await processBentralWebhookReservation({ ...reservation, status: 'canceled', updated: '2026-08-01 12:00:00' })).toBe('cancel')
    response = await jobsHandler(auth); job = response.jobs[0] as any
    expect(job.action).toBe('cancel')
    body = { results: [{ ...job, status: 'success' }] }; await resultsHandler(auth)
    expect(db.prepare('SELECT status, pin FROM reservations').get()).toEqual({ status: 'cancelled', pin: null })
    expect(db.prepare('SELECT COUNT(*) n FROM guest_tokens').get()).toEqual({ n: 0 })
  })

  it('late insert after cancellation never publishes a PIN and schedules deletion', async () => {
    await jobsHandler(auth)
    db.exec("UPDATE reservations SET status = 'cancelled'")
    body = { results: [{ _internalJobId: 1, status: 'success', pin: '1234' }] }
    await resultsHandler(auth); await resultsHandler(auth)
    expect(db.prepare('SELECT pin FROM reservations').get()).toEqual({ pin: null })
    expect(db.prepare('SELECT COUNT(*) n FROM integration_outbox').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) n FROM guest_tokens').get()).toEqual({ n: 0 })
    expect(db.prepare("SELECT COUNT(*) n FROM jobs WHERE action = 'cancel' AND status = 'pending'").get()).toEqual({ n: 1 })
  })

  it('cancellation before pickup supersedes the insert without touching hardware', async () => {
    db.exec('DELETE FROM jobs; DELETE FROM reservations;')
    await processBentralWebhookReservation(reservation)
    await processBentralWebhookReservation({ ...reservation, status: 'canceled', updated: '2026-08-01 12:00:00' })
    const response = await jobsHandler(auth)
    expect(response.jobs).toEqual([])
    expect(db.prepare('SELECT status FROM jobs').get()).toEqual({ status: 'superseded' })
  })

  it('cancellation during insert and a duplicate late result preserve a single pending deletion', async () => {
    db.exec('DELETE FROM jobs; DELETE FROM reservations;')
    await processBentralWebhookReservation(reservation)
    const job = (await jobsHandler(auth)).jobs[0] as any
    await processBentralWebhookReservation({ ...reservation, status: 'canceled', updated: '2026-08-01 12:00:00' })
    body = { results: [{ ...job, status: 'success', pin: '1234' }] }
    await resultsHandler(auth); await resultsHandler(auth)
    expect(db.prepare('SELECT pin, status FROM reservations').get()).toEqual({ pin: null, status: 'cancelled' })
    expect(db.prepare('SELECT COUNT(*) n FROM integration_outbox').get()).toEqual({ n: 0 })
    const cleanup = (await jobsHandler(auth)).jobs
    expect(cleanup).toHaveLength(1)
    expect(cleanup[0]).toMatchObject({ action: 'cancel' })
  })

  it('merged insert and cancel is processed as cancel, without requiring a PIN', async () => {
    db.exec("INSERT INTO jobs (reservation_id, action, status, payload, created_at) VALUES (1, 'cancel', 'pending', '{}', '2026-08-01T11:00:00.000Z')")
    const response = await jobsHandler(auth)
    expect(response.jobs[0]).toMatchObject({ action: 'cancel', _internalJobId: 1 })
    body = { results: [{ _internalJobId: 1, status: 'success' }] }
    await expect(resultsHandler(auth)).resolves.toMatchObject({ processed: 1 })
    expect(db.prepare('SELECT COUNT(*) n FROM integration_outbox').get()).toEqual({ n: 0 })
  })

  it('queues validity updates only after hardware success, reuses the portal link and requires its own publication', async () => {
    db.exec("UPDATE reservations SET bentral_unit_id='maple', bentral_unit_name='Maple'")
    await jobsHandler(auth)
    body = { results: [{ _internalJobId: 1, status: 'success', pin: '1234' }] }; await resultsHandler(auth)
    db.exec(`INSERT INTO jobs(id,reservation_id,action,status,payload,created_at) VALUES(2,1,'update','in_progress','{}','2026-08-01T12:01:00Z')`)
    body = { results: [{ _internalJobId: 2, status: 'success' }] }; await resultsHandler(auth)
    expect(db.prepare('SELECT COUNT(*) n FROM guest_tokens').get()).toEqual({n:1})
    expect(db.prepare("SELECT status FROM integration_outbox WHERE unique_key='ekey-job:1:guest-pin'").get()).toEqual({status:'superseded'})
    const queued = db.prepare("SELECT payload FROM integration_outbox WHERE unique_key='ekey-job:2:guest-pin'").get() as {payload:string}
    expect(JSON.parse(queued.payload)).toMatchObject({messageKind:'updated',publicationKey:'ekey-job:2:bentral',pin:'1234'})
    await resultsHandler(auth)
    expect(db.prepare("SELECT COUNT(*) n FROM integration_outbox WHERE unique_key='ekey-job:2:guest-pin'").get()).toEqual({n:1})
    await processIntegrationOutbox('2026-08-01T12:00:00.000Z')
    expect(sendBentralGuestMessage).toHaveBeenCalledWith('test-bentral-key','R-1',expect.stringContaining('validity of your access code has been updated'))
  })

  it('queues replacement insertion only after confirmed cancellation for an active reservation', async () => {
    db.exec(`UPDATE reservations SET pin='1234'; UPDATE jobs SET action='cancel',status='in_progress',payload='{"action":"cancel","_replacePinAfterCancel":true}' WHERE id=1`)
    body = { results: [{_internalJobId:1,status:'success'}] }; await resultsHandler(auth)
    const replacement = db.prepare("SELECT action,status,payload FROM jobs WHERE id != 1").get() as any
    expect(replacement).toMatchObject({action:'insert',status:'pending'})
    expect(JSON.parse(replacement.payload)).toMatchObject({_pinReplaced:true})
    expect(db.prepare('SELECT COUNT(*) n FROM integration_outbox').get()).toEqual({n:0})
    await resultsHandler(auth)
    expect(db.prepare('SELECT COUNT(*) n FROM jobs').get()).toEqual({n:2})
  })

  it('preserves portal links and requester through confirmed replacement, with one completion notification',async()=>{
    db.exec(`UPDATE reservations SET pin='1234'; INSERT INTO guest_tokens VALUES(10,1,'existing-portal','2026-08-10','2026-08-01'); UPDATE jobs SET action='cancel',status='in_progress',payload='{"action":"cancel","_replacePinAfterCancel":true,"_requestedByUserId":2}' WHERE id=1`)
    body={results:[{_internalJobId:1,status:'success'}]};await resultsHandler(auth)
    expect(db.prepare('SELECT token FROM guest_tokens').get()).toEqual({token:'existing-portal'})
    const next=db.prepare('SELECT * FROM jobs WHERE id!=1').get() as any
    expect(JSON.parse(next.payload)).toMatchObject({_pinReplaced:true,_requestedByUserId:2})
    db.prepare("UPDATE jobs SET status='in_progress' WHERE id=?").run(next.id)
    body={results:[{_internalJobId:next.id,status:'success',pin:'5678'}]};await resultsHandler(auth);await resultsHandler(auth)
    expect(db.prepare('SELECT COUNT(*) n FROM guest_tokens').get()).toEqual({n:1})
    const requester=db.prepare("SELECT payload FROM integration_outbox WHERE type='pin_requester_whatsapp'").all() as any[]
    expect(requester).toHaveLength(1);expect(JSON.parse(requester[0].payload)).toEqual({jobId:next.id,reservationId:1,userId:2})
    const guest=db.prepare("SELECT payload FROM integration_outbox WHERE type='bentral_guest_message'").get() as any
    expect(JSON.parse(guest.payload)).toMatchObject({messageKind:'replaced',pin:'5678',portalLink:'https://portal.test/guest/existing-portal'})
  })

  it('labels replacement codes in the queued guest message', async () => {
    db.exec(`UPDATE jobs SET payload=json_set(payload,'$._pinReplaced',json('true')) WHERE id=1`)
    await jobsHandler(auth)
    body = { results: [{ _internalJobId: 1, status: 'success', pin: '5678' }] }; await resultsHandler(auth)
    const queued = db.prepare("SELECT payload FROM integration_outbox WHERE type='bentral_guest_message'").get() as {payload:string}
    expect(JSON.parse(queued.payload)).toMatchObject({messageKind:'replaced',pin:'5678'})
  })

  it('does not deliver queued PIN messages after cancellation', async () => {
    await jobsHandler(auth)
    body = { results: [{ _internalJobId: 1, status: 'success', pin: '1234' }] }; await resultsHandler(auth)
    db.exec("UPDATE reservations SET status = 'cancelled', guest_email = 'guest@example.test'")
    await processIntegrationOutbox('2026-08-01T12:00:00.000Z')
    expect(sendBentralGuestMessage).not.toHaveBeenCalled()
  })

  it('retains paused Bentral guest messages and still publishes PINs', async () => {
    vi.stubEnv('BENTRAL_GUEST_MESSAGES_ENABLED', 'false')
    db.exec('DELETE FROM jobs; DELETE FROM reservations;')
    await processBentralWebhookReservation(reservation)
    const job = (await jobsHandler(auth)).jobs[0] as any
    body = { results: [{ ...job, status: 'success', pin: '1234' }] }
    await resultsHandler(auth)
    await processIntegrationOutbox('2026-08-01T12:00:00.000Z')
    expect(db.prepare("SELECT status FROM integration_outbox WHERE type = 'bentral_ekey'").get()).toEqual({ status: 'completed' })
    expect(db.prepare("SELECT status, attempt_count FROM integration_outbox WHERE type = 'bentral_guest_message'").get()).toEqual({ status: 'pending', attempt_count: 0 })
    expect(sendBentralGuestMessage).not.toHaveBeenCalled()
  })

  it('does not automatically resend a guest message after an ambiguous outcome', async () => {
    db.exec('DELETE FROM jobs; DELETE FROM reservations;')
    await processBentralWebhookReservation(reservation)
    const job = (await jobsHandler(auth)).jobs[0] as any
    body = { results: [{ ...job, status: 'success', pin: '1234' }] }
    await resultsHandler(auth)
    const { BentralMessageDeliveryUnknown } = await import('../server/utils/bentral')
    vi.mocked(sendBentralGuestMessage).mockRejectedValueOnce(new BentralMessageDeliveryUnknown())
    await processIntegrationOutbox('2026-08-01T12:00:00.000Z')
    expect(db.prepare("SELECT status FROM integration_outbox WHERE type = 'bentral_guest_message'").get()).toEqual({ status: 'failed' })
    await processIntegrationOutbox('2026-08-02T12:00:00.000Z')
    expect(sendBentralGuestMessage).toHaveBeenCalledTimes(1)
  })

  it('does not resend a message abandoned during a process restart', async () => {
    db.exec("INSERT INTO integration_outbox (unique_key, type, payload, status, attempt_count, next_attempt_at, created_at, updated_at) VALUES ('unknown-message', 'bentral_guest_message', '{}', 'processing', 0, '2026-08-01', '2026-08-01', '2026-08-01T10:00:00.000Z')")
    await processIntegrationOutbox('2026-08-01T12:00:00.000Z')
    expect(db.prepare("SELECT status FROM integration_outbox WHERE unique_key = 'unknown-message'").get()).toEqual({ status: 'failed' })
    expect(sendBentralGuestMessage).not.toHaveBeenCalled()
  })

  it('vrne 401 brez pravilnega tokena', async () => {
    await expect(jobsHandler({ authorization: 'Bearer wrong' })).rejects.toMatchObject({ statusCode: 401 })
  })

  it('prevzame opravilo, doda interni ID in lease', async () => {
    const response = await jobsHandler({ authorization: 'Bearer secret' })
    expect(response.jobs).toEqual([expect.objectContaining({ jobId: 'R-1', _internalJobId: 1, action: 'insert' })])
    expect(db.prepare('SELECT status, attempt_count, lease_expires_at FROM jobs WHERE id = 1').get()).toMatchObject({
      status: 'in_progress', attempt_count: 1,
    })
  })

  it('po poteku lease-a ponovno ponudi obtičano opravilo', async () => {
    db.prepare("UPDATE jobs SET status = 'in_progress', lease_expires_at = '2026-08-01T11:59:00.000Z'").run()
    const response = await jobsHandler({ authorization: 'Bearer secret' })
    expect(response.jobs).toHaveLength(1)
    expect(db.prepare('SELECT status, attempt_count FROM jobs WHERE id = 1').get()).toEqual({ status: 'in_progress', attempt_count: 1 })
  })

  it('po največjem številu poskusov opravilo ustavi kot failed', async () => {
    db.prepare("UPDATE app_settings SET value = '1' WHERE key = 'orchestrator_max_attempts'").run()
    db.prepare("UPDATE jobs SET status = 'in_progress', attempt_count = 1, lease_expires_at = '2026-08-01T11:59:00.000Z'").run()
    const response = await jobsHandler({ authorization: 'Bearer secret' })
    expect(response.jobs).toHaveLength(0)
    expect(db.prepare('SELECT status FROM jobs WHERE id = 1').get()).toEqual({ status: 'failed' })
  })

  it('administrator lahko neuspešno opravilo ročno vrne v vrsto', async () => {
    db.prepare("UPDATE jobs SET status = 'failed', attempt_count = 5, result = '{}'").run()
    expect(await retryHandler({ id: '1' })).toEqual({ success: true })
    expect(db.prepare('SELECT status, attempt_count, result FROM jobs WHERE id = 1').get()).toEqual({ status: 'pending', attempt_count: 0, result: null })
  })

  it('sprejme rezultat samo enkrat in ponovitev obravnava kot duplicate', async () => {
    await jobsHandler({ authorization: 'Bearer secret' })
    body = { results: [{ _internalJobId: 1, jobId: 'R-1', status: 'success', pin: '1234' }] }
    expect(await resultsHandler({ authorization: 'Bearer secret' })).toMatchObject({ processed: 1, duplicates: 0 })
    expect(await resultsHandler({ authorization: 'Bearer secret' })).toMatchObject({ processed: 0, duplicates: 1 })
    expect(db.prepare('SELECT pin FROM reservations WHERE id = 1').get()).toEqual({ pin: '1234' })
    expect(db.prepare('SELECT COUNT(*) count FROM guest_tokens').get()).toEqual({ count: 1 })
    expect(db.prepare('SELECT COUNT(*) count FROM integration_outbox').get()).toEqual({ count: 2 })
  })

  it('zavrne uspešen insert brez veljavnega štirimestnega PIN-a', async () => {
    await jobsHandler({ authorization: 'Bearer secret' })
    body = { results: [{ _internalJobId: 1, status: 'success' }] }
    await expect(resultsHandler({ authorization: 'Bearer secret' })).rejects.toMatchObject({ statusCode: 400 })
    expect(db.prepare('SELECT status FROM jobs WHERE id = 1').get()).toEqual({ status: 'in_progress' })
  })

  it('ob napaki outbox zapisa atomsko povrne job, PIN in guest token', async () => {
    await jobsHandler({ authorization: 'Bearer secret' })
    db.exec("CREATE TRIGGER reject_outbox BEFORE INSERT ON integration_outbox BEGIN SELECT RAISE(ABORT, 'outbox unavailable'); END")
    body = { results: [{ _internalJobId: 1, status: 'success', pin: '1234' }] }
    await expect(resultsHandler({ authorization: 'Bearer secret' })).rejects.toThrow(/outbox unavailable/)
    expect(db.prepare('SELECT status FROM jobs WHERE id = 1').get()).toEqual({ status: 'in_progress' })
    expect(db.prepare('SELECT pin FROM reservations WHERE id = 1').get()).toEqual({ pin: null })
    expect(db.prepare('SELECT COUNT(*) count FROM guest_tokens').get()).toEqual({ count: 0 })
  })

  it('zabeleži neuspešen rezultat', async () => {
    await jobsHandler({ authorization: 'Bearer secret' })
    body = { results: [{ _internalJobId: 1, status: 'failed', reason: 'eKey unavailable' }] }
    expect(await resultsHandler({ authorization: 'Bearer secret' })).toMatchObject({ processed: 1 })
    expect(db.prepare('SELECT status, reason FROM jobs WHERE id = 1').get()).toEqual({ status: 'failed', reason: 'eKey unavailable' })
  })

  it('za dnevni izbris izbere samo dokazano upravljane MPAUTO kode', () => {
    db.prepare("UPDATE reservations SET pin = '1234', access_valid_until = '2026-07-31 11:00'").run()
    db.prepare("UPDATE jobs SET status = 'success'").run()
    db.prepare(`INSERT INTO reservations SELECT 2, 'R-2', door, 'Ročni', last_name, check_in, check_out, status, '9999', access_valid_from, '2026-07-31 11:00', guest_count, guest_email, guest_phone, guest_lang, guest_lang_override, bentral_arrival, bentral_departure, bentral_status, bentral_unit_id, bentral_unit_name, bentral_updated_at, bentral_created_at, bentral_paired_reservation_id, bentral_paired_unit_id, bentral_paired_unit_name, created_at, updated_at FROM reservations WHERE id = 1`).run()
    expect(queueExpiredManagedCodeCleanup('2026-08-01T12:00:00.000Z')).toBe(0)
    expect(queueExpiredManagedCodeCleanup('2026-08-07T08:59:59.999Z')).toBe(0)
    expect(queueExpiredManagedCodeCleanup('2026-08-07T09:00:00.000Z')).toBe(1)
    expect(queueExpiredManagedCodeCleanup('2026-08-08T12:00:00.000Z')).toBe(0)
    expect(db.prepare("SELECT reservation_id FROM jobs WHERE action = 'cancel'").all()).toEqual([{ reservation_id: 1 }])
  })

  it('čiščenje upošteva lokalni čas, 168 ur in zavrne neveljavne datume', () => {
    expect(isManagedAccessReadyForCleanup('2026-10-24 11:00', '2026-10-31T08:59:59Z')).toBe(false)
    expect(isManagedAccessReadyForCleanup('2026-10-24 11:00', '2026-10-31T09:00:00Z')).toBe(true)
    for (const date of ['', 'invalid', '2026-02-30 11:00', '2026-08-05 25:00']) {
      expect(isManagedAccessReadyForCleanup(date, '2026-12-01T00:00:00Z')).toBe(false)
    }
    expect(isManagedAccessReadyForCleanup('2026-08-05 11:00', 'invalid')).toBe(false)
  })

  it('podaljšanega dostopa ne počisti po starem datumu veljavnosti', () => {
    db.exec("UPDATE jobs SET status = 'success'; UPDATE reservations SET pin = '1234', access_valid_until = '2026-09-01 11:00'")
    expect(queueExpiredManagedCodeCleanup('2026-08-15T12:00:00Z')).toBe(0)
  })

  it('PIN publication accepts an unnamed Bentral unit with a valid ID', async () => {
    db.exec("UPDATE reservations SET bentral_unit_id = 'unit-id', bentral_unit_name = ''")
    await jobsHandler(auth)
    body = { results: [{ _internalJobId: 1, status: 'success', pin: '1234' }] }
    await resultsHandler(auth)
    const { patchBentralEntranceCode } = await import('../server/utils/bentral')
    await processIntegrationOutbox('2026-08-01T12:00:00.000Z')
    expect(patchBentralEntranceCode).toHaveBeenCalledWith(
      'test-bentral-key', 'R-1', [{ id: 'unit-id', name: '' }], '1234',
      expect.any(String), expect.any(String), expect.any(String), expect.any(String),
    )
    expect(sendBentralGuestMessage).toHaveBeenCalledTimes(1)
  })

  it('outbox retries PIN publication without units and never sends historical email jobs', async () => {
    db.prepare("UPDATE reservations SET guest_email = 'ana@example.com' WHERE id = 1").run()
    db.prepare(`INSERT INTO integration_outbox VALUES
      (1, 'email-1', 'guest_pin_email', '{"reservationId":1,"pin":"1234","portalLink":"https://portal.test/g"}', 'pending', 0, '2026-08-01T12:00:00.000Z', NULL, '2026-08-01', '2026-08-01', NULL),
      (2, 'bentral-1', 'bentral_ekey', '{"reservationId":1,"pin":"1234"}', 'pending', 0, '2026-08-01T12:00:00.000Z', NULL, '2026-08-01', '2026-08-01', NULL)
    `).run()
    expect(await processIntegrationOutbox('2026-08-01T12:00:00.000Z')).toEqual({ completed: 0, retried: 1, failed: 0 })
    expect(db.prepare("SELECT status, attempt_count FROM integration_outbox WHERE id = 1").get()).toEqual({ status: 'pending', attempt_count: 0 })
  })

  it('administrator lahko trajno neuspešno integracijo ponovno aktivira', async () => {
    db.prepare(`INSERT INTO integration_outbox VALUES (1, 'failed-1', 'bentral_ekey', '{}', 'failed', 12, '2026-08-01', 'error', '2026-08-01', '2026-08-01', NULL)`).run()
    expect(await retryOutboxHandler({ id: '1' })).toEqual({ success: true })
    expect(db.prepare('SELECT status, attempt_count, last_error FROM integration_outbox WHERE id = 1').get()).toEqual({ status: 'pending', attempt_count: 0, last_error: null })
  })

  it('watchdog opozori samo ob spremembi offline/online stanja', async () => {
    const future = new Date(Date.now() + 20 * 60_000)
    expect(await checkOrchestratorHealth(future)).toBe('offline')
    expect(db.prepare("SELECT value FROM app_settings WHERE key = 'orchestrator_health_state'").get()).toEqual({ value: 'offline' })
    expect(db.prepare("SELECT type FROM integration_outbox").all()).toEqual([{ type: 'admin_notification' }])
    db.prepare(`INSERT INTO app_settings VALUES ('orchestrator_last_seen', ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(future.toISOString(), future.toISOString())
    expect(await checkOrchestratorHealth(future)).toBe('online')
    expect(db.prepare("SELECT value FROM app_settings WHERE key = 'orchestrator_health_state'").get()).toEqual({ value: 'online' })
    expect(db.prepare("SELECT COUNT(*) count FROM integration_outbox").get()).toEqual({ count: 2 })
  })
})
