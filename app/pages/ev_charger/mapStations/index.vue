<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { IonPage } from '@ionic/vue'
import ModalMap from '~/components/Map/ModalMap.vue'
import ModalFilter, { type StationFilterState } from './modalFilter.vue'
import { useStationInfinite } from '~/composables/queries'
import { useDeviceLocation } from '~/composables/useNativeBridge'
import type { StationData, StationListParams } from '~/api/types'

const isFilterOpen = ref(false)
const { currentCoordinates, triggerHardwareSync } = useDeviceLocation()

const activeFilters = ref<StationFilterState>({
  chargerType: '',
  availability: '',
  distance: '',
  province: ''
})

function handleFilterClick() {
  isFilterOpen.value = true
}

async function handleApplyFilter(filters: StationFilterState) {
  activeFilters.value = { ...filters }

  // When filtering by distance, ensure current location (lat, lng) is fetched if not yet available
  if (filters.distance && filters.distance !== 'any') {
    const lat = Number(currentCoordinates.value?.latitude)
    const lng = Number(currentCoordinates.value?.longitude)
    if (isNaN(lat) || isNaN(lng) || (lat === 0 && lng === 0)) {
      await triggerHardwareSync()
    }
  }
}

// Reactive query parameters for POST /station/list (all filters sent in API payload)
const queryParams = computed<StationListParams>(() => {
  const params: StationListParams = {
    rowsPerPage: 100
  }

  const { chargerType, availability, distance, province } = activeFilters.value

  // 1. Charger Type: '0' = All, '1' = CCS2 (DC), '2' = GB/T (AC)
  if (chargerType && chargerType !== '0') {
    const num = Number(chargerType)
    if (!isNaN(num)) params.chargerType = num
  }

  // 2. Availability: '0' = Available now, '1' = Occupied, '2' = Out of order
  if (availability !== '' && availability != null) {
    const num = Number(availability)
    if (!isNaN(num)) params.availability = num
  }

  // 3. Distance (km) + current location coordinates
  const lat = Number(currentCoordinates.value?.latitude)
  const lng = Number(currentCoordinates.value?.longitude)
  if (!isNaN(lat) && !isNaN(lng) && !(lat === 0 && lng === 0)) {
    params.lats = lat
    params.longs = lng
  }

  if (distance && distance !== 'any') {
    const distNum = Number(distance)
    if (!isNaN(distNum)) {
      params.distance = distNum
    }
  }

  // 4. Province ID
  if (province && province !== 'All') {
    const provId = Number(province)
    if (!isNaN(provId) && provId > 0) {
      params.provinceId = provId
    }
  }

  return params
})

// Call the infinite query composable to get all stations (filtered by backend API)
const { data: stationPages, fetchNextPage, hasNextPage, isFetchingNextPage } =
  useStationInfinite(queryParams)

// Automatically fetch remaining pages so all matching stations appear on map
watch(
  () => [hasNextPage?.value, isFetchingNextPage.value],
  ([hasMore, isFetching]) => {
    if (hasMore && !isFetching) {
      fetchNextPage()
    }
  }
)

// Flatten all pagination pages into a single station list (no client-side static filtering)
const stations = computed<StationData[]>(() =>
  stationPages.value?.pages.flatMap((page) => {
    const res = (page as any)?.data ?? page?.body?.data
    return Array.isArray(res) ? res : (res?.list ?? [])
  }) ?? []
)
</script>

<template>
  <ion-page>
    <ModalMap
      class="map-page"
      :stations="stations"
      @filter-click="handleFilterClick"
    />
    <ModalFilter
      :is-open="isFilterOpen"
      :initial-filters="activeFilters"
      @apply="handleApplyFilter"
      @close="isFilterOpen = false"
    />
  </ion-page>
</template>

<style scoped>
.map-page {
  background-color: white;
}
</style>
