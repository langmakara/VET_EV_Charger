<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { QrcodeStream, setZXingModuleOverrides, type DetectedBarcode, type EmittedError } from 'vue-qrcode-reader'

// Load the decoder from public/, not from a CDN
const base = useRuntimeConfig().app.baseURL || '/'
const cleanBase = base.endsWith('/') ? base : `${base}/`
setZXingModuleOverrides({
  locateFile: (path: string, prefix: string) =>
    path.endsWith('.wasm') ? `${cleanBase}${path}` : prefix + path
})

const props = withDefaults(
  defineProps<{
    facingMode?: 'environment' | 'user'
    autoStart?: boolean
    showError?: boolean
    enableScan?: boolean
  }>(),
  {
    facingMode: 'environment',
    autoStart: true,
    showError: true,
    enableScan: true
  }
)

const emit = defineEmits<{
  (e: 'scan', code: string): void
  (e: 'error', error: unknown): void
  (e: 'stop'): void
  (
    e: 'ready',
    payload: { stream: MediaStream | null; capabilities: Partial<MediaTrackCapabilities> }
  ): void
}>()

const container = ref<HTMLDivElement | null>(null)
const active = ref(false)
const attempt = ref(0)
const isStreaming = ref(false)
const errorMsg = ref('')
const activeStream = ref<MediaStream | null>(null)
const freezeFrameUrl = ref<string | null>(null)
const constraints = computed<MediaTrackConstraints>(() => ({ facingMode: props.facingMode }))

const messages: Record<string, string> = {
  NotAllowedError: 'Camera permission is blocked. Allow it in settings.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another app is using the camera.',
  InsecureContextError: 'The camera only works over HTTPS.',
  StreamApiNotSupportedError: 'This app view does not support the camera.'
}

function startCamera() {
  errorMsg.value = ''
  attempt.value++
  active.value = true
  isStreaming.value = true
}

function stopCamera() {
  freezeFrameUrl.value = null
  if (activeStream.value) {
    const track = activeStream.value.getVideoTracks()[0]
    if (track) {
      try {
        void track.applyConstraints({ advanced: [{ torch: false } as any] })
      } catch {}
    }
    activeStream.value = null
  }
  active.value = false
  isStreaming.value = false
  emit('stop')
}

function restartStreamSeamless() {
  freezeFrameUrl.value = takePhoto('image/jpeg', 0.85)
  if (activeStream.value) {
    activeStream.value.getTracks().forEach((t) => {
      try {
        t.stop()
      } catch {}
    })
    activeStream.value = null
  }
  attempt.value++
}

function onCameraOn(capabilities: Partial<MediaTrackCapabilities>) {
  isStreaming.value = true
  freezeFrameUrl.value = null
  const video = container.value?.querySelector('video')
  const stream = (video?.srcObject as MediaStream | null) ?? null
  activeStream.value = stream
  emit('ready', { stream, capabilities })
}

function onCameraOff() {
  activeStream.value = null
}

function onError(err: EmittedError) {
  console.error('Camera access error:', err)
  freezeFrameUrl.value = null
  active.value = false
  isStreaming.value = false
  errorMsg.value = `${messages[err.name] ?? 'Cannot open the camera.'} (${err.name})`
  emit('error', err)
}

function onDetect(codes: DetectedBarcode[]) {
  const code = codes[0]?.rawValue
  if (code && props.enableScan) emit('scan', code)
}

function takePhoto(type = 'image/png', quality?: number): string | null {
  const video = container.value?.querySelector('video')
  if (!video?.videoWidth) return null
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d')?.drawImage(video, 0, 0)
  return canvas.toDataURL(type, quality)
}

onMounted(() => {
  if (props.autoStart) startCamera()
})

defineExpose({
  container,
  activeStream,
  isStreaming,
  errorMsg,
  startCamera,
  stopCamera,
  restartStreamSeamless,
  takePhoto
})
</script>

<template>
  <div ref="container" class="camera-component">
    <QrcodeStream
      v-if="active"
      :key="attempt"
      :constraints="constraints"
      :formats="['qr_code']"
      :paused="!enableScan"
      @camera-on="onCameraOn"
      @camera-off="onCameraOff"
      @detect="onDetect"
      @error="onError"
    />

    <!-- Seamless last-frame cover used only if a fallback stream restart is triggered -->
    <img
      v-if="freezeFrameUrl"
      :src="freezeFrameUrl"
      alt=""
      class="camera-freeze-frame"
    />

    <!-- Error Message -->
    <p v-if="errorMsg && showError" class="camera-error-msg">
      {{ errorMsg }}
      <button type="button" @click="startCamera">Try again</button>
    </p>

    <!-- Custom overlay slot (customized by each page) -->
    <div class="camera-overlay">
      <slot :is-streaming="isStreaming" :error-msg="errorMsg" />
    </div>
  </div>
</template>

<style scoped>
.camera-component {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: #000;
}

.camera-freeze-frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: 5;
  pointer-events: none;
}

.camera-error-msg {
  position: absolute;
  top: calc(1rem + env(safe-area-inset-top, 0px));
  left: 1rem;
  right: 1rem;
  padding: 0.75rem 1rem;
  border-radius: 0.75rem;
  background: rgba(220, 38, 38, 0.9);
  color: #fff;
  text-align: center;
  margin: 0;
  z-index: 20;
  pointer-events: auto;
}

.camera-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 10;
}

.camera-overlay > :deep(*) {
  pointer-events: auto;
}
</style>
