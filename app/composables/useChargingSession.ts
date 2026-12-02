import { ref, computed, unref, watch, onBeforeUnmount, type MaybeRef } from 'vue'
import { Client, type IMessage } from '@stomp/stompjs'

/**
 * Live charging session over the OCPI STOMP WebSocket — same protocol as the Flutter app
 * (ev_charging_websocket.dart + ev_detail_charging_controller.dart):
 *
 *   CONNECT
 *   SUBSCRIBE /topic/ocpi/metervalues/{chargerUsername}   live meter data
 *   SUBSCRIBE /topic/ocpi/commands/{chargerUsername}      command echoes / session events
 *   SEND      /topic/ocpi/commands/{chargerUsername}      {command_type: START_SESSION, transactionId}  (once, after paying)
 *   SEND      /topic/ocpi/commands/{chargerUsername}      {command_type: STOP_SESSION,  transactionId}  (Stop button)
 *
 * Reconnects every 5 s while the page is open. START_SESSION is sent once per transactionId,
 * even if the page reloads (sessionStorage flag), so a reload never starts a second session.
 */

export interface MeterValues {
  soc: number // battery %
  duration: number // seconds elapsed
  remaining: number // seconds left
  w: number // power in W
  kwh: number // energy delivered
  rate: number // KHR per kWh (0 when the charger does not send it)
  voltage: number | null
  connectorId: number | null
  transactionId?: string
  raw: Record<string, any>
}

export interface UseChargingSessionOptions {
  chargerUsername: MaybeRef<string>
  transactionId: MaybeRef<string>
  /** Gun / plug number. Meter values of another connector on the same charger are ignored. */
  gunId?: MaybeRef<number>
  /** Send START_SESSION once connected (only right after a successful order). */
  startSession?: MaybeRef<boolean>
  url?: string
}

const STOP_ACK_TIMEOUT_MS = 5000
const RECONNECT_DELAY_MS = 5000
const startedKey = (tx: string) => `vet_ev_start_sent_${tx}`

/** Broker URL directly from WEB_SOCKET_URL in .env, with ?username= appended. */
export function resolveBrokerUrl(rawUrl: string | undefined, username: string): string {
  const base = (rawUrl || '').trim()
  if (!base) return ''

  const user = (username || '').trim()
  try {
    const u = new URL(base)
    if (user) u.searchParams.set('username', user)
    const resolved = u.toString()
    return !user && resolved.endsWith('?') ? resolved.slice(0, -1) : resolved
  } catch {
    if (user) {
      const cleanBase = base.endsWith('?') ? base.slice(0, -1) : base
      return `${cleanBase}${cleanBase.includes('?') ? '&' : '?'}username=${encodeURIComponent(user)}`
    }
    return base.endsWith('?') ? base.slice(0, -1) : base
  }
}

/**
 * Message body -> plain object. Handles what the Flutter parser handles:
 * JSON, JSON encoded twice (a JSON string), and data nested in payload / data / body.
 */
export function parseOcpiMessage(body: unknown): Record<string, any> | null {
  let decoded: any = body
  try {
    if (typeof decoded === 'string') {
      const text = decoded.trim().replace(/\u0000$/, '')
      if (!text.startsWith('{') && !text.startsWith('[') && !text.startsWith('"')) return null
      decoded = JSON.parse(text)
    }
    if (typeof decoded === 'string') decoded = JSON.parse(decoded)
  } catch {
    return null
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) return null

  const top = decoded as Record<string, any>
  let effective: Record<string, any> = top
  let nested = top.payload ?? top.data ?? top.body
  if (typeof nested === 'string') {
    try {
      nested = JSON.parse(nested)
    } catch {}
  }
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    effective = { ...nested }
  }
  if (top.command_type != null && effective.command_type == null) {
    effective.command_type = top.command_type
  }
  return effective
}

export function looksLikeMeterValues(m: Record<string, any>): boolean {
  return (
    m.command_type === 'MeterValues' ||
    'soc' in m ||
    'w' in m ||
    'kwh' in m ||
    'duration' in m ||
    'remaining' in m ||
    'voltage' in m
  )
}

const num = (v: any, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

export function toMeterValues(m: Record<string, any>): MeterValues {
  const connector = m.connectorId ?? m.connector_id
  const kwh = m.kwh != null ? num(m.kwh) : m.wh != null ? num(m.wh) / 1000 : 0
  return {
    soc: Math.min(100, Math.max(0, Math.round(num(m.soc)))),
    duration: num(m.duration),
    remaining: num(m.remaining),
    w: num(m.w),
    kwh,
    rate: num(m.rate),
    voltage: m.voltage != null ? num(m.voltage) : null,
    connectorId: connector != null && connector !== '' ? num(connector) : null,
    transactionId: m.transactionId,
    raw: m
  }
}

export function useChargingSession(options: UseChargingSessionOptions) {
  const config = useRuntimeConfig()

  const status = ref<'idle' | 'connecting' | 'open' | 'closed'>('idle')
  const meter = ref<MeterValues | null>(null)
  const hasMeterData = ref(false)
  const lastCommand = ref<Record<string, any> | null>(null)
  /** Charger / server reported the session as stopped (STOP_SESSION on the commands topic). */
  const sessionEnded = ref(false)
  const isStopping = ref(false)

  const username = computed(() => {
    const u = String(unref(options.chargerUsername) || '').trim()
    return u && u !== 'undefined' && u !== 'null' ? u : ''
  })
  const transactionId = computed(() => String(unref(options.transactionId) || '').trim())
  const gunId = computed(() => num(unref(options.gunId), 0))
  const commandsTopic = computed(() => `/topic/ocpi/commands/${username.value}`)
  const meterTopic = computed(() => `/topic/ocpi/metervalues/${username.value}`)

  let client: Client | null = null
  let stopWaiter: ((ok: boolean) => void) | null = null

  const resolveStopWaiter = () => {
    if (stopWaiter) {
      const done = stopWaiter
      stopWaiter = null
      done(true)
    }
  }

  const clearMeter = () => {
    hasMeterData.value = false
    meter.value = null
  }

  const handleFrame = (frame: IMessage, source: 'meter' | 'commands') => {
    const msg = parseOcpiMessage(frame.body)
    if (!msg) return

    if (source === 'commands' || !looksLikeMeterValues(msg)) {
      lastCommand.value = msg
      const type = String(msg.command_type || '').toUpperCase()
      const sameTx = !msg.transactionId || !transactionId.value || String(msg.transactionId) === transactionId.value
      // Our own START/STOP echo also arrives here; only a STOP for this session ends it.
      if (type === 'STOP_SESSION' && sameTx) {
        sessionEnded.value = true
      }
    }

    if (looksLikeMeterValues(msg)) {
      const values = toMeterValues(msg)
      // Same rule as Flutter: data of another gun on this charger is not ours.
      if (gunId.value > 0 && values.connectorId !== null && values.connectorId !== gunId.value) {
        clearMeter()
      } else {
        meter.value = values
        hasMeterData.value = true
      }
    }

    // Flutter treats any message after STOP_SESSION as the charger's answer.
    resolveStopWaiter()
  }

  const publish = (body: Record<string, any>) => {
    if (!client?.connected || !username.value) return false
    client.publish({
      destination: commandsTopic.value,
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' }
    })
    console.log('[ChargingSession] sent', commandsTopic.value, body)
    return true
  }

  const sendStartIfNeeded = () => {
    const tx = transactionId.value
    if (!unref(options.startSession) || !tx) return
    try {
      if (sessionStorage.getItem(startedKey(tx))) return
    } catch {}
    // Same payload as the Flutter app (it also sends the misspelled key the server accepts).
    const sent = publish({ command_type: 'START_SESSION', command_tpye: 'START_SESSION', transactionId: tx })
    if (sent) {
      try {
        sessionStorage.setItem(startedKey(tx), '1')
      } catch {}
    }
  }

  const connect = () => {
    if (!username.value) return
    disconnect()
    const brokerURL = resolveBrokerUrl(options.url || ((config.public as any)?.webSocketUrl as string), username.value)
    if (!brokerURL) {
      console.error('[ChargingSession] WEB_SOCKET_URL is not configured in .env; skipping connection.')
      status.value = 'closed'
      return
    }
    status.value = 'connecting'
    console.log('[ChargingSession] connecting', brokerURL)

    client = new Client({
      brokerURL,
      reconnectDelay: RECONNECT_DELAY_MS,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      debug: () => {},
      onConnect: () => {
        status.value = 'open'
        client?.subscribe(meterTopic.value, (f) => handleFrame(f, 'meter'), { id: 'sub-0' })
        client?.subscribe(commandsTopic.value, (f) => handleFrame(f, 'commands'), { id: 'sub-1' })
        sendStartIfNeeded()
      },
      onWebSocketClose: () => {
        status.value = 'closed'
      },
      onStompError: (frame) => {
        console.error('[ChargingSession] STOMP error:', frame.headers['message'], frame.body)
      }
    })
    client.activate()
  }

  function disconnect() {
    if (client) {
      try {
        client.deactivate()
      } catch {}
      client = null
    }
    status.value = 'closed'
  }

  /**
   * Send STOP_SESSION. Resolves true on the next message from the charger,
   * or after 5 s anyway (same as Flutter's stopCharging()).
   */
  const stop = (): Promise<boolean> => {
    if (isStopping.value) return Promise.resolve(false)
    isStopping.value = true
    const sent = publish({ command_type: 'STOP_SESSION', transactionId: transactionId.value })
    if (!sent) {
      isStopping.value = false
      return Promise.resolve(false)
    }
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        stopWaiter = null
        resolve(true)
      }, STOP_ACK_TIMEOUT_MS)
      stopWaiter = (ok) => {
        clearTimeout(timer)
        resolve(ok)
      }
    }).finally(() => {
      isStopping.value = false
    })
  }

  // Reconnect when the charger becomes known (e.g. after /profile/charging-status answers).
  watch(
    username,
    (u, old) => {
      if (u && u !== old && import.meta.client) connect()
    },
    { immediate: true }
  )

  onBeforeUnmount(disconnect)

  return {
    status,
    meter,
    hasMeterData,
    lastCommand,
    sessionEnded,
    isStopping,
    connect,
    disconnect,
    stop
  }
}
