<template>
  <ion-app>
    <ion-router-outlet />
  </ion-app>
</template>

<script setup lang="ts">
  import { onMounted, watch } from 'vue'
  import { useRouter } from 'vue-router'
  import { useI18n } from 'vue-i18n'
  import { IonApp, IonRouterOutlet } from '@ionic/vue'
  import { callHandler } from 'web-bridge-gateway'
  import { useABAMiniApp } from '@/composables/useNativeBridge'

  const router = useRouter()
  const { setBarTitle, getProfile } = useABAMiniApp()
  const { t, locale } = useI18n()

  const ROUTE_TITLE_MAP: Record<string, string> = {
    '/': 'titles.vetEvCharger',
    '/ev_charger': 'titles.vetEvCharger',
    '/qr_scan': 'titles.qrScan',
    '/chargingInfor': 'titles.chargingInfor',
    '/charging': 'titles.charging',
    '/charging_history': 'titles.chargingHistory',
    '/membership': 'titles.membership',
    '/membership/membershipBenefit': 'titles.membershipBenefit',
    '/profile': 'titles.profile',
    '/profile/profileDetail': 'titles.profileDetail',
    '/ev_charger/mapStations': 'titles.mapStations',
    '/ev_charger/favorites': 'titles.favorites',
    '/ev_charger/voucher': 'titles.voucher',
    '/nearBy_Station': 'titles.nearByStation',
    '/newsFeed': 'titles.newsFeed',
    '/session_summary': 'titles.sessionSummary',
    '/faq': 'titles.faq',
    '/terms': 'titles.terms',
    '/transactionHistory': 'evCharger.purchaseHistory',
    '/unauthorized': 'titles.unauthorized'
  }

  let activeRoutePath = '/'

  const normalizePath = (rawPath: string) =>
    rawPath.replace(/^\/vet-ev-charger(?=\/|$)/, '') || '/'

  const updateDynamicTitle = (
    path?: string,
    query?: Record<string, any>
  ) => {
    const currentRoute = router.currentRoute.value
    const rawPath = path || currentRoute.path || '/'
    const activeQuery = query || currentRoute.query || {}
    const normalizedPath = normalizePath(rawPath)
    activeRoutePath = normalizedPath

    let titleKey =
      ROUTE_TITLE_MAP[rawPath] ||
      ROUTE_TITLE_MAP[normalizedPath] ||
      'titles.vetEvCharger'

    if (normalizedPath === '/terms' && activeQuery.type === 'privacy') {
      titleKey = 'profile.privacyPolicy'
    } else if (normalizedPath === '/membership' && activeQuery.tab === 'history') {
      titleKey = 'evCharger.pointHistory'
    }

    const translatedTitle = t(titleKey)

    setBarTitle({
      title: translatedTitle,
      bgColor: '#DE5D0A',
      color: '#ffffff'
    })
  }

  // 1. Update title whenever the route changes
  router.afterEach((to) => {
    updateDynamicTitle(to.path, to.query)
  })

  watch(
    () => router.currentRoute.value.fullPath,
    () => {
      updateDynamicTitle()
    }
  )

  // 2. Update title when language/locale switches
  watch(locale, () => {
    updateDynamicTitle()
  })

  onMounted(async () => {
    // 1. Fetch once at startup
    try {
      await getProfile()
    } catch (err) {
      console.error('Failed to get user profile', err)
    }

    router.isReady().then(() => {
      updateDynamicTitle()
    })

    window.onpopstate = () => {
      const currentNormalized = normalizePath(router.currentRoute.value.path || '/')
      if (
        window.history.state?.back === null ||
        currentNormalized === '/' ||
        activeRoutePath === '/charging'
      ) {
        callHandler('backToHomePage')
      }
    }
  })
</script>
