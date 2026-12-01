<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { useRoute } from '#app';
import AppButton from '~/components/Button/AppButton.vue';
import Icon from '~/components/Icon/icon.vue';
import { useABAMiniApp } from '~/composables/useNativeBridge';
import { useSaleOrderDetailQuery } from '~/composables/queries/useSaleOrder';
import { formatSeconds } from '~/utils/formatters';

// Shown after a session stops. Values come from the sale order once the server has settled it;
// until then the last meter values seen on the charging screen are shown as an estimate.
const { backToHomePage } = useABAMiniApp();
const route = useRoute();

const lastSession = (() => {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(sessionStorage.getItem('vet_ev_last_session') || 'null');
  } catch {
    return null;
  }
})();

const transactionId = computed(() => String(route.query.transactionId || lastSession?.transactionId || ''));
const { data: order, refetch } = useSaleOrderDetailQuery(transactionId);

// orderStatus 1 = still charging / not settled yet: re-check for up to 30 s
const isSettled = computed(() => order.value != null && order.value.orderStatus !== 1);
let polls = 0;
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timer = setInterval(() => {
    if (isSettled.value || ++polls > 10) {
      if (timer) clearInterval(timer);
      timer = null;
      return;
    }
    refetch();
  }, 3000);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});

const khr = (v: number | null | undefined) =>
  v == null || isNaN(Number(v)) ? '--' : `${Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })} KHR`;

const paidAmount = computed(() => order.value?.preAuthorisedAmount ?? order.value?.totalAmount ?? null);
const finalCost = computed(() =>
  isSettled.value ? order.value?.finalChargingCost ?? order.value?.chargeAmount ?? null : null
);
const unusedAmount = computed(() => (isSettled.value ? order.value?.totalReturnAmount ?? null : null));
const estimatedCost = computed(() => finalCost.value ?? lastSession?.cost ?? null);
const energyText = computed(() => {
  if (isSettled.value && order.value?.energy) return String(order.value.energy);
  const kwh = Number(lastSession?.kwh ?? 0);
  return `${kwh.toFixed(2)} kWh`;
});
const timeText = computed(() => {
  if (isSettled.value && order.value?.timeElapsed) return String(order.value.timeElapsed);
  return formatSeconds(lastSession?.duration ?? 0, '0 mins');
});

const handleBackToHome = () => {
  try {
    sessionStorage.removeItem('vet_ev_last_session');
  } catch {}
  backToHomePage();
};
</script>

<template>
    <ion-page>
        <ion-content>
            <div class="header-summary">
                <Icon name="info" size="64px" color="red" />
            </div>
            <h3 class="header-Title">{{ $t('sessionSummary.chargingStopped') }}</h3>

            <div class="list">
                <div>
                    <h4>{{ $t('sessionSummary.yourPayment') }}</h4>
                    <ion-item>
                        <ion-label color="medium">{{ $t('sessionSummary.transactionId') }}</ion-label>
                        <ion-note slot="end" color="dark">{{ transactionId || '--' }}</ion-note>
                    </ion-item>
                    <ion-item>
                        <ion-label color="medium">{{ $t('sessionSummary.energyCharged') }}</ion-label>
                        <ion-note slot="end" color="primary">{{ energyText }}</ion-note>
                    </ion-item>
                    <ion-item>
                        <ion-label color="medium">{{ $t('sessionSummary.timeCharged') }}</ion-label>
                        <ion-note slot="end" color="primary">{{ timeText }}</ion-note>
                    </ion-item>
                    <ion-item>
                        <ion-label color="medium">{{ $t('sessionSummary.preAuthorisedAmount') }}</ion-label>
                        <ion-note slot="end" color="primary">{{ khr(paidAmount) }}</ion-note>
                    </ion-item>
                    <ion-item>
                        <ion-label color="medium">{{ $t('sessionSummary.finalChargingCost') }}</ion-label>
                        <ion-note slot="end" color="primary">{{ khr(finalCost) }}</ion-note>
                    </ion-item>
                    <ion-item lines="none" class="lastRow">
                        <ion-label color="medium">{{ $t('sessionSummary.unusedAmount') }}</ion-label>
                        <ion-note slot="end" color="primary">{{ khr(unusedAmount) }}</ion-note>
                    </ion-item>
                </div>
            </div>
            <ion-item lines="none" class="lastRow">
                <ion-label color="medium">
                    {{ isSettled ? $t('sessionSummary.finalChargingCost') : $t('sessionSummary.estimatedFinalCost') }}
                </ion-label>
                <ion-note slot="end" color="dark" class="FinalCost">{{ khr(estimatedCost) }}</ion-note>
            </ion-item>
            <p v-if="!isSettled" class="settling">{{ $t('sessionSummary.settling') }}</p>
        </ion-content>
        <ion-footer class="footer-btn">
            <AppButton :label="$t('sessionSummary.backToHomescreen')" color="primary" fill="outline" class="custom-outline" expand="block" @click="handleBackToHome" />
        </ion-footer>
    </ion-page>
</template>

<style scoped>
ion-item{
    --padding-start: 0;
    --inner-padding-end: 0;
}
.header-summary {
    width: 100%;
    height: auto;
    display: flex;
    justify-content: center;
    align-items: center;
    margin-top: 20px;
}

.header-Title {
    width: 100%;
    height: auto;
    display: flex;
    justify-content: center;
    align-items: center;
    margin-bottom: 40px;
}

.list {
    border: 1px solid #e2e8f0;
    padding: var(--ion-padding);
    border-radius: var(--ion-padding);
}

.lastRow {
    --inner-border-width: 0;
    --border-width: 0;
}

ion-note {
    font-size: 14px;
}
ion-label {
    font-size: 14px;
}
.footer-btn {
    --background: transparent;
    padding: 16px;
    box-shadow: none;
}

.custom-outline::part(native) {
  color: var(--ion-color-primary);           /* your custom text color */
  border-radius: 10px;
  border: 1px solid #64748b;
}

.FinalCost {
    font-size: 20px;
}

.settling {
    margin: 0 16px;
    font-size: 13px;
    color: #8c99a8;
}
</style>