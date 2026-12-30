import { ref } from 'vue'

export interface MapFocusStationTarget {
  id?: number | string
  name?: string
  lat: number
  lng: number
  isOpen?: boolean
  status?: string
  station?: Record<string, any>
  timestamp: number
}

const focusTarget = ref<MapFocusStationTarget | null>(null)
const isFocusingMap = ref<boolean>(false)

export function useMapFocusStation() {
  const setMapFocusTarget = (
    station: Record<string, any> | null | undefined,
    coords?: { lat: number; lng: number } | null
  ) => {
    isFocusingMap.value = true
    if (
      coords &&
      !isNaN(coords.lat) &&
      !isNaN(coords.lng) &&
      !(coords.lat === 0 && coords.lng === 0)
    ) {
      focusTarget.value = {
        id: station?.id,
        name: station?.name || '',
        lat: coords.lat,
        lng: coords.lng,
        isOpen: station?.isOpen !== undefined ? Boolean(station.isOpen) : true,
        status: station?.status || (station?.isOpen === false ? 'Closed' : 'Open'),
        station: station ? { ...station } : undefined,
        timestamp: Date.now()
      }
    }
  }

  const startMapFocusLoading = () => {
    isFocusingMap.value = true
  }

  const clearMapFocusLoading = () => {
    isFocusingMap.value = false
  }

  const clearMapFocusTarget = () => {
    focusTarget.value = null
    isFocusingMap.value = false
  }

  return {
    focusTarget,
    isFocusingMap,
    setMapFocusTarget,
    startMapFocusLoading,
    clearMapFocusLoading,
    clearMapFocusTarget
  }
}
