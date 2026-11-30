import VConsole from 'vconsole'

export default defineNuxtPlugin(() => {
  if (typeof window === 'undefined') return

  const config = useRuntimeConfig()
  const nodeEnv = (config.public.nodeEnv || '').toLowerCase().trim()
  const isProd = nodeEnv === 'pro' || nodeEnv === 'prod' || nodeEnv === 'production'

  // Completely hide / disable vConsole in production
  if (isProd) {
    return
  }

  // Active in non-production environments (QA, Dev, Local)
  const vConsole = new VConsole({
    theme: 'dark'
  })

  return {
    provide: {
      vConsole
    }
  }
})
