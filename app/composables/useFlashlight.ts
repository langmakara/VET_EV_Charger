import { Capacitor } from '@capacitor/core'
import { Torch } from '@capawesome/capacitor-torch'
import { ref, type Ref } from 'vue'

export interface UseFlashlightOptions {
  onFallbackRestart?: () => void
}

export const useFlashlight = (
  streamRef?: Ref<MediaStream | null>,
  options?: UseFlashlightOptions
) => {
  const isOn = ref(false)
  const isBusy = ref(false)

  const resolveVideoTrack = (): MediaStreamTrack | null => {
    const refTrack = streamRef?.value?.getVideoTracks?.()?.[0]
    if (refTrack && refTrack.readyState === 'live') {
      return refTrack
    }
    if (typeof document !== 'undefined') {
      const video = document.querySelector('.camera-component video') as HTMLVideoElement | null
      const domStream = video?.srcObject as MediaStream | null
      const domTrack = domStream?.getVideoTracks?.()?.[0]
      if (domTrack && domTrack.readyState === 'live') {
        return domTrack
      }
    }
    return refTrack ?? null
  }

  const applyTrackTorch = async (track: MediaStreamTrack, enabled: boolean): Promise<boolean> => {
    try {
      await track.applyConstraints({ advanced: [{ torch: enabled } as any] })
      return true
    } catch {
      try {
        await track.applyConstraints({ torch: enabled } as any)
        return true
      } catch (err) {
        console.warn(`Direct track torch=${enabled} constraint failed:`, err)
        return false
      }
    }
  }

  const toggle = async () => {
    if (isBusy.value) return
    isBusy.value = true
    const nextState = !isOn.value

    try {
      // 1. Native Capacitor shell (iOS / Android native app)
      if (Capacitor.isNativePlatform()) {
        try {
          const { available } = await Torch.isAvailable()
          if (available) {
            const stream = streamRef?.value || undefined
            if (nextState) {
              await Torch.enable({ stream })
            } else {
              await Torch.disable({ stream })
            }
            isOn.value = nextState
            return
          }
        } catch (err) {
          console.warn('Native Capacitor Torch failed, falling back to stream track:', err)
        }
      }

      // 2. Live MediaStreamTrack in Web / Mini App WebView (0ms, no stream restart or black flash)
      const track = resolveVideoTrack()
      if (track) {
        const applied = await applyTrackTorch(track, nextState)

        if (!nextState) {
          // Verify torch isn't stuck on (only trigger seamless freeze-frame restart if constraint failed or stayed latched)
          const stillOn = Boolean((track.getSettings?.() as any)?.torch === true)
          if (!applied || stillOn) {
            options?.onFallbackRestart?.()
          }
          isOn.value = false
          return
        }

        if (applied) {
          isOn.value = true
          return
        }
      }

      // 3. Fallback UI toggle in desktop dev environments without torch hardware
      isOn.value = nextState
    } finally {
      isBusy.value = false
    }
  }

  const turnOff = async () => {
    const wasOn = isOn.value
    isOn.value = false

    if (!wasOn && !streamRef?.value) return

    const track = resolveVideoTrack()
    if (track) {
      await applyTrackTorch(track, false)
    }

    if (Capacitor.isNativePlatform()) {
      try {
        const { available } = await Torch.isAvailable()
        if (available) {
          const stream = streamRef?.value || undefined
          await Torch.disable({ stream })
        }
      } catch {
        // ignore
      }
    }
  }

  return { isOn, isBusy, toggle, turnOff }
}
