<script setup lang="ts">
  import { ref, computed, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import {
    IonModal,
    IonContent,
    IonHeader,
    IonFooter,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton
  } from '@ionic/vue'
  import SelectFloatControl from '~/components/Controls/FloatControl/SelectFloatControl.vue'
  import IconButton from '~/components/Button/IconButton.vue'
  import AppButton from '~/components/Button/AppButton.vue'

  export interface StationFilterState {
    chargerType: string
    availability: string
    distance: string
    province: string
  }

  const { t } = useI18n()

  const props = withDefaults(
    defineProps<{
      isOpen: boolean
      initialFilters?: Partial<StationFilterState>
    }>(),
    {
      isOpen: false,
      initialFilters: undefined
    }
  )

  const emit = defineEmits<{
    (e: 'close'): void
    (e: 'apply', filters: StationFilterState): void
  }>()

  const selectedChargerType = ref<any>(null)
  const selectedAvailability = ref<any>(null)
  const selectedDistance = ref<any>(null)
  const selectedProvince = ref<any>(null)

  const extractValue = (val: any): string => {
    if (val === null || val === undefined || Array.isArray(val)) return ''
    if (typeof val === 'object') return String(val.value ?? '')
    return String(val)
  }

  // Sync local selections when modal opens
  watch(
    () => props.isOpen,
    (open) => {
      if (open && props.initialFilters) {
        selectedChargerType.value = props.initialFilters.chargerType || null
        selectedAvailability.value = props.initialFilters.availability || null
        selectedDistance.value = props.initialFilters.distance || null
        selectedProvince.value = props.initialFilters.province || null
      }
    }
  )

  const resetFilters = () => {
    selectedChargerType.value = null
    selectedAvailability.value = null
    selectedDistance.value = null
    selectedProvince.value = null
    emit('apply', {
      chargerType: '',
      availability: '',
      distance: '',
      province: ''
    })
  }

  const applyFilters = () => {
    emit('apply', {
      chargerType: extractValue(selectedChargerType.value),
      availability: extractValue(selectedAvailability.value),
      distance: extractValue(selectedDistance.value),
      province: extractValue(selectedProvince.value)
    })
    emit('close')
  }

  const ChargerOptions = computed(() => [
    { label: t('evCharger.allType'), value: '0' },
    { label: 'CCS2 (DC)', value: '1' },
    { label: 'GB/T (AC)', value: '2' }
  ])

  const availabilityOptions = computed(() => [
    { label: t('evCharger.availableNow'), value: '0' },
    { label: t('evCharger.occupied'), value: '1' },
    { label: t('evCharger.outOfOrder'), value: '2' }
  ])

  const distanceOptions = computed(() => [
    { label: t('evCharger.within5km'), value: '5' },
    { label: t('evCharger.within10km'), value: '10' },
    { label: t('evCharger.within15km'), value: '15' },
    { label: t('evCharger.within20km'), value: '20' },
    { label: t('evCharger.within25km'), value: '25' },
    { label: t('evCharger.anyDistance'), value: 'any' }
  ])

  const provinceOptions = computed(() => [
    { label: t('evCharger.allProvinces'), value: 'All' },
    { label: 'Phnom Penh', value: 'Phnom Penh' },
    { label: 'Banteay Meanchey', value: 'Banteay Meanchey' },
    { label: 'Battambang', value: 'Battambang' },
    { label: 'Kampong Cham', value: 'Kampong Cham' },
    { label: 'Kampong Chhnang', value: 'Kampong Chhnang' },
    { label: 'Kampong Speu', value: 'Kampong Speu' },
    { label: 'Kampong Thom', value: 'Kampong Thom' },
    { label: 'Kampot', value: 'Kampot' },
    { label: 'Kandal', value: 'Kandal' },
    { label: 'Kep', value: 'Kep' },
    { label: 'Koh Kong', value: 'Koh Kong' },
    { label: 'Kratie', value: 'Kratie' },
    { label: 'Mondulkiri', value: 'Mondulkiri' },
    { label: 'Oddar Meanchey', value: 'Oddar Meanchey' },
    { label: 'Pailin', value: 'Pailin' },
    { label: 'Preah Sihanouk', value: 'Preah Sihanouk' },
    { label: 'Preah Vihear', value: 'Preah Vihear' },
    { label: 'Prey Veng', value: 'Prey Veng' },
    { label: 'Pursat', value: 'Pursat' },
    { label: 'Ratanakiri', value: 'Ratanakiri' },
    { label: 'Siem Reap', value: 'Siem Reap' },
    { label: 'Stung Treng', value: 'Stung Treng' },
    { label: 'Svay Rieng', value: 'Svay Rieng' },
    { label: 'Takeo', value: 'Takeo' },
    { label: 'Tboung Khmum', value: 'Tboung Khmum' }
  ])
</script>

<template>
  <ion-modal
    :is-open="isOpen"
    @didDismiss="emit('close')"
    mode="ios"
    :initial-breakpoint="0.7"
    :breakpoints="[0, 0.7, 1]"
  >
    <ion-header>
      <ion-toolbar class="header-filter">
        <ion-buttons slot="start">
          <ion-button class="but-reset" @click="resetFilters">{{ $t('label.reset') }}</ion-button>
        </ion-buttons>
        <ion-title>{{ $t('filter.title') }}</ion-title>
        <ion-buttons slot="end">
          <IconButton name="close" size="lg" @click="emit('close')" />
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <SelectFloatControl
        v-model="selectedChargerType"
        :label="$t('evCharger.chargerType')"
        :options="ChargerOptions"
      />

      <SelectFloatControl
        v-model="selectedAvailability"
        :label="$t('evCharger.availability')"
        :options="availabilityOptions"
      />

      <SelectFloatControl
        v-model="selectedDistance"
        :label="$t('evCharger.distance')"
        :options="distanceOptions"
      />

      <SelectFloatControl
        v-model="selectedProvince"
        :label="$t('evCharger.province')"
        :options="provinceOptions"
      />
      <AppButton expand="block" fill="solid" type="button" @click="applyFilters">
        {{ $t('common.apply') }}
      </AppButton>
    </ion-content>
    <!-- <ion-footer class="ion-no-border filter-footer">
      <div class="filter-footer-inner">
        <AppButton expand="block" fill="solid" type="button" @click="applyFilters">
          {{ $t('label.apply') }}
        </AppButton>
      </div>
    </ion-footer> -->
  </ion-modal>
</template>

<style scoped>
  .but-reset {
    --color: red;
    font-size: var(--app-font-size-title);
  }
  .header-filter {
    padding-top: var(--ion-padding);
  }
  .filter-footer {
    background: #ffffff;
  }
</style>
