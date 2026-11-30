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

// Reactive query parameters for POST /station/list (includes coordinates and distance when filtering)
const queryParams = computed<StationListParams>(() => {
  const params: StationListParams = {
    rowsPerPage: 100
  }
  const lat = Number(currentCoordinates.value?.latitude)
  const lng = Number(currentCoordinates.value?.longitude)
  if (!isNaN(lat) && !isNaN(lng) && !(lat === 0 && lng === 0)) {
    params.lats = lat
    params.longs = lng
  }

  const dist = activeFilters.value.distance
  if (dist && dist !== 'any') {
    const distNum = Number(dist)
    if (!isNaN(distNum)) {
      params.distance = distNum
    }
  }

  return params
})

// Call the infinite query composable to get all stations
const { data: stationPages, fetchNextPage, hasNextPage, isFetchingNextPage } =
  useStationInfinite(queryParams)

// Automatically fetch remaining pages so all stations across the region appear on map
watch(
  () => [hasNextPage?.value, isFetchingNextPage.value],
  ([hasMore, isFetching]) => {
    if (hasMore && !isFetching) {
      fetchNextPage()
    }
  }
)

// Flatten all pagination pages into a single station list
const rawStations = computed<StationData[]>(() =>
  stationPages.value?.pages.flatMap((page) => {
    const res = (page as any)?.data ?? page?.body?.data
    return Array.isArray(res) ? res : (res?.list ?? [])
  }) ?? []
)

// Haversine distance in km (fallback if backend `value` distance is absent)
const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// Apply ModalFilter criteria to the fetched /station/list data
const stations = computed<StationData[]>(() => {
  const { chargerType, availability, distance, province } = activeFilters.value

  const userLat = Number(currentCoordinates.value?.latitude) || 11.5564
  const userLng = Number(currentCoordinates.value?.longitude) || 104.9282

  return rawStations.value.filter((station) => {
    // 1. Charger Type: '0' = All, '1' = CCS2 (DC), '2' = GB/T (AC)
    if (chargerType && chargerType !== '0') {
      const guns = Array.isArray(station.gunInform) ? station.gunInform : []
      const hasMatchingGun = guns.some((gun) => {
        const name = String(gun.name || '').toLowerCase()
        if (chargerType === '1') return name.includes('ccs2') || name.includes('ccs')
        if (chargerType === '2') return name.includes('gb/t') || name.includes('gbt')
        return true
      })
      if (!hasMatchingGun) return false
    }

    // 2. Availability: '0' = Available now, '1' = Occupied, '2' = Out of order
    if (availability) {
      const availableCount = Number(station.totalChargerAvailable ?? 0)
      if (availability === '0' && !(station.isOpen === true && availableCount > 0)) {
        return false
      }
      if (availability === '1' && !(station.isOpen === true && availableCount === 0)) {
        return false
      }
      if (availability === '2' && station.isOpen !== false) {
        return false
      }
    }

    // 3. Distance (km): '5', '10', '15', '20', '25', or 'any'
    if (distance && distance !== 'any') {
      const maxKm = Number(distance)
      if (!isNaN(maxKm)) {
        const backendDist = station.value !== undefined ? Number(station.value) : NaN
        const distKm = !isNaN(backendDist)
          ? backendDist
          : haversineKm(
              userLat,
              userLng,
              Number(station.lats ?? station.lat),
              Number(station.longs ?? station.lng)
            )
        if (isNaN(distKm) || distKm > maxKm) return false
      }
    }

    // 4. Province: 'All' or specific province name
    if (province && province !== 'All') {
      const target = province.toLowerCase()
      const stationProvince = String(
        station.provinceName || station.provinceNameEn || ''
      ).toLowerCase()
      const stationAddress = String(station.address || '').toLowerCase()
      if (!stationProvince.includes(target) && !stationAddress.includes(target)) {
        return false
      }
    }

    return true
  })
})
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
