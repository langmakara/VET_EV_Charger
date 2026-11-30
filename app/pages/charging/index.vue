<script setup lang="ts">
  import { ref, computed, watch } from 'vue'
  import {
    IonPage,
    IonContent,
    IonGrid,
    IonRow,
    IonCol,
    IonText,
    IonCard,
    IonCardContent,
    IonButton,
    IonSpinner
  } from '@ionic/vue'
  import { useQueryClient } from '@tanstack/vue-query'
  import Icon from '~/components/Icon/icon.vue'
  import AlertComponent from '~/components/Modal/AlertComponent.vue'
  import { useChargingSession } from '~/composables/useChargingSession'
  import { useRoute, navigateTo } from '#app'
  import { formatSeconds } from '~/utils/formatters'
  import { useStationPricePerKwhQuery } from '~/composables/queries'
  import { useChargingStatusQuery } from '~/composables/queries/useProfile'
  import { queryKeys } from '~/composables/queries/keys'

  // Live charging screen. Same flow as the Flutter app (EvDetailChargingController):
  //  - opened right after paying with ?start=1 -> sends START_SESSION once
  //  - opened from the home card (no query)    -> resumes the active session from /profile/charging-status
  //  - shows meter values for this gun only, Stop sends STOP_SESSION and waits up to 5 s
  const route = useRoute()
  const queryClient = useQueryClient()

  const readSession = (key: string) => {
    if (typeof window === 'undefined') return ''
    try {
      return sessionStorage.getItem(key) || ''
    } catch {
      return ''
    }
  }
  const writeSession = (key: string, value: string) => {
    if (typeof window === 'undefined' || !value) return
    try {
      sessionStorage.setItem(key, value)
    } catch {}
  }
  const clean = (v: unknown) => {
    const str = String(v ?? '').trim()
    return str && str !== 'undefined' && str !== 'null' ? str : ''
  }

  // 1. Active session from the server (resume after reload / from the home card)
  const fromQuery = {
    transactionId: clean(route.query.transactionId),
    chargerCode: clean(route.query.chargerCode || route.query.chargerUsername),
    gunId: clean(route.query.gunId || route.query.plugId)
  }
  const needsActiveSession = !fromQuery.transactionId || !fromQuery.chargerCode
  const { data: chargingStatusRes } = useChargingStatusQuery({ enabled: needsActiveSession })
  const activeSession = computed<any>(() => {
    const res: any = chargingStatusRes.value
    const d = res?.body?.data ?? res?.data
    return d?.isCharging === 1 ? d : null
  })

  const chargerCode = computed(
    () => fromQuery.chargerCode || clean(activeSession.value?.chargerUsername) || clean(readSession('vet_ev_charger_username'))
  )
  const transactionId = computed(
    () => fromQuery.transactionId || clean(activeSession.value?.transactionId) || clean(readSession('vet_ev_transaction_id'))
  )
  const gunId = computed(() =>
    Number(fromQuery.gunId || activeSession.value?.gunId || readSession('vet_ev_plug_id') || 0)
  )
  // START_SESSION only when this page was opened right after a successful order
  const startSession = computed(() => route.query.start === '1' && Boolean(fromQuery.transactionId))

  watch(
    [transactionId, chargerCode, gunId],
    ([tx, code, gun]) => {
      writeSession('vet_ev_transaction_id', tx)
      writeSession('vet_ev_charger_username', code)
      if (gun) writeSession('vet_ev_plug_id', String(gun))
    },
    { immediate: true }
  )

  // Station price per kWh (used when the charger does not send `rate`)
  const priceParams = computed(() => ({ chargerUserName: chargerCode.value, plugId: gunId.value }))
  const { data: pricePerKwhData } = useStationPricePerKwhQuery(priceParams)
  const stationPricePerKwh = computed(() => {
    const res: any = pricePerKwhData.value?.data ?? (pricePerKwhData.value as any)?.body?.data
    const rate = Number(res?.pricePerKwh ?? res?.price_per_kwh)
    if (rate > 0) return rate
    const fromRoute = Number(route.query.pricePerKwh)
    if (fromRoute > 0) return fromRoute
    const stored = Number(readSession('vet_ev_price_per_kwh'))
    return stored > 0 ? stored : 0
  })

  const targetKwh = computed(() => {
    const fromRoute = Number(route.query.totalKwh)
    if (fromRoute > 0) return fromRoute
    const stored = Number(readSession('vet_ev_total_kwh'))
    return stored > 0 ? stored : 0
  })

  // 2. STOMP session: metervalues + commands topics
  const { meter, hasMeterData, sessionEnded, isStopping, status: socketStatus, stop } = useChargingSession({
    chargerUsername: chargerCode,
    transactionId,
    gunId,
    startSession
  })

  // 3. Display values (same formatting as the Flutter EvChargingData)
  const batteryProgress = computed(() => (hasMeterData.value ? meter.value?.soc ?? 0 : 0))
  const estimatedTimeText = computed(() =>
    hasMeterData.value ? formatSeconds(meter.value?.remaining ?? 0, '0 mins') : '--'
  )
  const timeElapsedText = computed(() =>
    hasMeterData.value ? formatSeconds(meter.value?.duration ?? 0, '0 mins') : '--'
  )
  const currentText = computed(() => {
    if (!hasMeterData.value) return '--'
    const w = meter.value?.w ?? 0
    return w >= 1000 ? `${(w / 1000).toFixed(2)} kW` : `${Math.round(w)} W`
  })
  const voltageText = computed(() =>
    hasMeterData.value && meter.value?.voltage != null ? `${meter.value.voltage} V` : '--'
  )
  const chargedKwh = computed(() => (hasMeterData.value ? meter.value?.kwh ?? 0 : 0))
  const energyText = computed(() => {
    const charged = chargedKwh.value.toFixed(2)
    return targetKwh.value > 0 ? `${charged} / ${targetKwh.value} kWh` : `${charged} kWh`
  })
  const ratePerKwh = computed(() => (meter.value?.rate && meter.value.rate > 0 ? meter.value.rate : stationPricePerKwh.value))
  const estimatedCost = computed(() => chargedKwh.value * ratePerKwh.value)
  const estimatedCostText = computed(
    () => `៛${estimatedCost.value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  )
  const waitingText = computed(() => {
    if (!chargerCode.value || !transactionId.value) return 'charging.noActiveSession'
    if (socketStatus.value !== 'open') return 'charging.connecting'
    return 'charging.waitingForCharger'
  })

  // 4. Stop flow
  const isStopAlertOpen = ref(false)
  const isFullyChargedAlertOpen = ref(false)
  let leaving = false

  const goToSummary = () => {
    if (leaving) return
    leaving = true
    // Snapshot for the summary page (last meter values seen on this screen)
    writeSession(
      'vet_ev_last_session',
      JSON.stringify({
        transactionId: transactionId.value,
        chargerCode: chargerCode.value,
        kwh: chargedKwh.value,
        duration: meter.value?.duration ?? 0,
        soc: batteryProgress.value,
        cost: estimatedCost.value,
        rate: ratePerKwh.value
      })
    )
    // Home card reads /profile/charging-status: refresh it (Flutter does the same on close)
    queryClient.invalidateQueries({ queryKey: queryKeys.profile.chargingStatus() })
    navigateTo({ path: '/session_summary', query: { transactionId: transactionId.value } })
  }

  const handleStopConfirm = async () => {
    isStopAlertOpen.value = false
    await stop()
    goToSummary()
  }

  // Charger or server ended the session (unplugged, target reached, stopped elsewhere)
  watch(sessionEnded, (ended) => {
    if (ended && !isStopping.value) goToSummary()
  })

  watch(batteryProgress, (val) => {
    if (val >= 100) isFullyChargedAlertOpen.value = true
  })

  const handleFullyChargedConfirm = () => {
    isFullyChargedAlertOpen.value = false
    goToSummary()
  }

  const circumference = 251.3
  const progressOffset = computed(() => circumference - (circumference * batteryProgress.value) / 100)

  const progressColor = computed(() => {
    if (batteryProgress.value <= 20) {
      return '#C00000' // Red for low battery
    } else if (batteryProgress.value >= 80) {
      return '#00A651' // Solid green for full
    }
    return '#A4C214' // Lime green for normal charging
  })
</script>

<template>
  <ion-page>
    <ion-content class="ion-padding" :fullscreen="true">
      <ion-grid class="main-grid">
        <ion-row class="ion-margin-top">
          <ion-col size="12" class="ion-text-center">
            <ion-text class="battery-label">
              <p>{{ $t('charging.battery') }}</p>
            </ion-text>
          </ion-col>
        </ion-row>

        <ion-row style="justify-content: center">
          <ion-col size="auto" class="progress-container">
            <svg viewBox="0 0 100 100" class="circular-progress">
              <circle cx="50" cy="50" r="40" class="bg-circle" />
              <circle
                cx="50"
                cy="50"
                r="40"
                class="progress-circle"
                :stroke-dasharray="circumference"
                :stroke-dashoffset="progressOffset"
                :style="{ stroke: progressColor }"
              />
            </svg>
            <span class="progress-inner">
              <span class="center-flash-icon">
                <Icon name="flash" size="20px" color="#A4C214" />
              </span>
              <ion-text class="progress-text">
                <span class="value">{{ batteryProgress }}</span>
                <span class="symbol">%</span>
              </ion-text>
            </span>
          </ion-col>
        </ion-row>

        <ion-row v-if="!hasMeterData">
          <ion-col size="12" class="ion-text-center">
            <ion-text class="waiting-text">
              <ion-spinner v-if="waitingText !== 'charging.noActiveSession'" name="dots" class="waiting-spinner" />
              {{ $t(waitingText) }}
            </ion-text>
          </ion-col>
        </ion-row>

        <ion-row class="ion-margin-bottom">
          <ion-col size="12" class="ion-text-center">
            <ion-text class="estimated-time">
              <span>{{ $t('charging.estimatedTime') }}</span> <span class="time-value">{{ estimatedTimeText }}</span>
            </ion-text>
          </ion-col>
        </ion-row>

        <ion-row class="stats-row">
          <!-- Time Elapsed -->
          <ion-col size="6">
            <ion-card class="stat-card">
              <ion-card-content class="card-content">
                <ion-text class="stat-label"><p>{{ $t('charging.timeElapsed') }}</p></ion-text>
                <ion-row class="ion-align-items-center ion-nowrap stat-row-inner">
                  <span class="stat-icon icon-orange">
                    <Icon name="time-elapsed" size="22px" color="white" />
                  </span>
                  <ion-text class="stat-value"
                    ><span>{{ timeElapsedText }}</span></ion-text
                  >
                </ion-row>
              </ion-card-content>
            </ion-card>
          </ion-col>

          <!-- Current -->
          <ion-col size="6">
            <ion-card class="stat-card">
              <ion-card-content class="card-content">
                <ion-text class="stat-label"><p>{{ $t('charging.current') }}</p></ion-text>
                <ion-row class="ion-align-items-center ion-nowrap stat-row-inner">
                  <span class="stat-icon icon-green">
                    <Icon name="current" size="22px" />
                  </span>
                  <ion-text class="stat-value"
                    ><span>{{ currentText }}</span></ion-text
                  >
                </ion-row>
              </ion-card-content>
            </ion-card>
          </ion-col>

          <!-- Voltage -->
          <ion-col size="6">
            <ion-card class="stat-card">
              <ion-card-content class="card-content">
                <ion-text class="stat-label"><p>{{ $t('charging.voltage') }}</p></ion-text>
                <ion-row class="ion-align-items-center ion-nowrap stat-row-inner">
                  <span class="stat-icon icon-blue">
                    <Icon name="voltage" size="22px" color="white" />
                  </span>
                  <ion-text class="stat-value"
                    ><span>{{ voltageText }}</span></ion-text
                  >
                </ion-row>
              </ion-card-content>
            </ion-card>
          </ion-col>

          <!-- Energy -->
          <ion-col size="6">
            <ion-card class="stat-card">
              <ion-card-content class="card-content">
                <ion-text class="stat-label"><p>{{ $t('charging.energy') }}</p></ion-text>
                <ion-row class="ion-align-items-center ion-nowrap stat-row-inner">
                  <span class="stat-icon icon-red">
                    <Icon name="energy" size="22px" color="white" />
                  </span>
                  <ion-text class="stat-value"
                    ><span>{{ energyText }}</span></ion-text
                  >
                </ion-row>
              </ion-card-content>
            </ion-card>
          </ion-col>
        </ion-row>

        <!-- Estimated Cost -->
        <ion-row>
          <ion-col size="12">
            <ion-card class="stat-card">
              <ion-card-content class="card-content">
                <ion-text class="stat-label"><p>{{ $t('charging.estimatedCost') }}</p></ion-text>
                <ion-row class="ion-align-items-center ion-nowrap stat-row-inner">
                  <span class="stat-icon icon-yellow">
                    <Icon name="cost" size="22px" />
                  </span>
                  <ion-text class="stat-value"
                    ><span>{{ estimatedCostText }}</span></ion-text
                  >
                </ion-row>
              </ion-card-content>
            </ion-card>
          </ion-col>
        </ion-row>

        <ion-row class="footer-row ion-align-items-stretch ion-margin-top">
          <ion-col size="9" class="warning-col">
            <ion-card class="warning-card">
              <ion-card-content class="warning-content">
                <ion-row class="ion-align-items-center ion-nowrap">
                  <ion-col size="auto" class="warning-icon-col">
                    <img src="/images/don.svg" alt="Do not unplug" class="custom-warning-icon" />
                  </ion-col>
                  <ion-col>
                    <ion-text class="warning-text">
                      <span class="warning-note">{{ $t('charging.note') }}</span> {{ $t('charging.unplugWarning') }}
                    </ion-text>
                  </ion-col>
                </ion-row>
              </ion-card-content>
            </ion-card>
          </ion-col>
          <ion-col size="3" class="stop-col ion-text-right">
            <ion-button
              class="stop-button"
              expand="block"
              :disabled="isStopping || !transactionId"
              @click="isStopAlertOpen = true"
            >
              <span class="stop-button-content">
                <ion-spinner v-if="isStopping" name="crescent" color="danger" />
                <Icon v-else name="power" size="24px" color="#E53935" class="stop-icon" />
                <ion-text class="stop-text">{{ isStopping ? $t('charging.stopping') : $t('charging.stop') }}</ion-text>
              </span>
            </ion-button>
          </ion-col>
        </ion-row>
      </ion-grid>

      <AlertComponent
        :is-open="isStopAlertOpen"
        type="stop"
        :title="$t('charging.stopConfirmTitle')"
        :message="$t('charging.stopConfirmMessage')"
        @cancel="isStopAlertOpen = false"
        @confirm="handleStopConfirm"
        @didDismiss="isStopAlertOpen = false"
      />

      <AlertComponent
        :is-open="isFullyChargedAlertOpen"
        type="custom"
        :title="$t('charging.fullyChargedTitle')"
        :message="$t('charging.fullyChargedMessage')"
        :label-confirm="$t('qrScan.continue')"
        hide-cancel
        outline-confirm
        @confirm="handleFullyChargedConfirm"
        @didDismiss="isFullyChargedAlertOpen = false"
      >
        <template #icon>
          <Icon name="battery-full" size="64px" color="#000000" />
        </template>
      </AlertComponent>
    </ion-content>
  </ion-page>
</template>

<style scoped>
  .main-grid {
    padding: 0;
  }

  .battery-label p {
    color: #8c99a8;
    font-size: 16px;
    font-weight: 500;
    margin: 0;
  }

  .progress-container {
    position: relative;
    width: 220px;
    height: 220px;
    margin: 10px 0;
  }

  .circular-progress {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }

  .bg-circle {
    fill: none;
    stroke: #e2e8f0;
    stroke-width: 12;
  }

  .progress-circle {
    fill: none;
    stroke-width: 12;
    stroke-linecap: butt;
    transition:
      stroke-dashoffset 0.5s ease-in-out,
      stroke 0.5s ease-in-out;
  }

  .progress-inner {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
  }

  .center-flash-icon {
    background-color: #558b2f;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 5px;
  }

  .progress-text {
    color: #1e293b;
    display: flex;
    align-items: baseline;
  }

  .progress-text .value {
    font-size: 48px;
    font-weight: 800;
    letter-spacing: -1px;
  }

  .progress-text .symbol {
    font-size: 20px;
    font-weight: 600;
    margin-left: 4px;
  }

  .waiting-text {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    color: #8c99a8;
  }

  .waiting-spinner {
    width: 20px;
    height: 20px;
  }

  .estimated-time {
    font-size: var(--app-font-size-normal);
    font-weight: 600;
    color: #1e293b;
  }

  .estimated-time .time-value {
    color: #009b4d;
  }

  .stats-row {
    margin-top: 10px;
  }

  .stat-card {
    margin: 0 0 12px 0;
    background: #f8fafc;
    box-shadow: none;
    border-radius: 12px;
    padding: 0;
  }
  .card-content {
    padding: 10px;
  }
  ion-card-content {
    padding: 16px;
  }

  .stat-label p {
    margin: 0;
    color: #8c99a8;
    font-size: 14px;
  }

  .stat-row-inner {
    margin-top: 10px;
    flex-wrap: nowrap;
    gap: 12px;
  }

  .stat-icon {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .icon-orange {
    background-color: #e65100;
  }

  .icon-green {
    background-color: #009b4d;
  }

  .icon-blue {
    background-color: #2962ff;
  }

  .icon-red {
    background-color: #ff3d00;
  }

  .icon-yellow {
    background-color: #ffb300;
  }

  .stat-value {
    display: flex;
    align-items: center;
    white-space: nowrap;
  }

  .stat-value span {
    font-size: var(--app-font-size-normal);
    font-weight: 700;
    color: #1e293b;
  }

  .bg-white {
    background-color: #ffffff;
  }

  .footer-row {
    flex-wrap: nowrap;
    gap: 12px;
  }

  .warning-col {
    padding: 0;
    display: flex;
  }

  .warning-card {
    margin: 0;
    box-shadow: none;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    background: white;
    width: 100%;
    padding: 10px;
  }

  .warning-content {
    padding: 0;
    display: flex;
    align-items: center;
    height: 100%;
  }

  .warning-icon-col {
    padding: 0 12px 0 0;
    display: flex;
    align-items: center;
  }

  .custom-warning-icon {
    width: 44px;
    height: 44px;
    object-fit: contain;
  }

  .warning-text {
    font-size: 14px;
    line-height: 1.4;
    color: #1e293b;
    font-weight: 500;
    margin: 0;
  }

  .warning-note {
    color: #e53935;
    font-weight: 700;
  }

  .stop-col {
    padding: 0;
  }

  .stop-button {
    --background: #ffeaea;
    --background-hover: #ffd6d6;
    --background-activated: #ffc2c2;
    --color: #e53935;
    --box-shadow: none;
    --border-radius: 15px;
    margin: 0;
    height: 100%;
    width: 90%;
  }

  .stop-button-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }

  .stop-icon {
    font-size: 24px;
  }

  .stop-text {
    font-size: 14px;
    font-weight: 600;
    text-transform: none;
  }
</style>
