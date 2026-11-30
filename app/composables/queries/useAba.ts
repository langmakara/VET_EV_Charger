import { useMutation } from '@tanstack/vue-query'
import { abaApi } from '~/api/modules/aba.api'
import { useApi } from '~/composables/useApi'
import type { AbaTopUpParams, AbaTopUpStatusParams, AbaAuthTokenParams } from '~/api/types'

/** POST /aba-mini-app/wallet/top-up : pending top-up + signed doPayment payload */
export const useCreateTopUpMutation = (options?: Record<string, any>) => {
  const http = useApi()
  const api = abaApi(http)

  return useMutation({
    mutationFn: (params: AbaTopUpParams) => api.createTopUp(params),
    ...options
  })
}

/** POST /aba-mini-app/wallet/top-up/status/{transactionId} : verified with ABA by the server */
export const useTopUpStatusMutation = (options?: Record<string, any>) => {
  const http = useApi()
  const api = abaApi(http)

  return useMutation({
    mutationFn: ({ transactionId, params }: { transactionId: string; params?: AbaTopUpStatusParams }) =>
      api.getTopUpStatus(transactionId, params),
    ...options
  })
}

export const useAbaAuthTokenMutation = (options?: Record<string, any>) => {
  const http = useApi()
  const api = abaApi(http)

  return useMutation({
    mutationFn: (params: AbaAuthTokenParams) => api.getAuthToken(params),
    ...options
  })
}
