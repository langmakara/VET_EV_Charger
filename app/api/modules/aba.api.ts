import type { AxiosInstance } from 'axios'
import type {
  ApiResponseWrapper,
  AbaTopUpParams,
  AbaTopUpData,
  AbaTopUpStatusParams,
  AbaTopUpStatusData,
  AbaAuthTokenParams,
  AbaAuthTokenData
} from '../types'

export const abaApi = (http: AxiosInstance) => ({
  /**
   * Create a PENDING wallet top-up and get the signed doPayment payload.
   * The server decides account (= its transactionId), amount (2 decimals), currency
   * and vendorId, and signs the hash with the ABA secret key.
   * Pass `body.doPayment` AS-IS to callHandler('doPayment', ...).
   * POST /aba-mini-app/wallet/top-up
   */
  createTopUp: (params: AbaTopUpParams) =>
    http
      .post<ApiResponseWrapper<AbaTopUpData>>('/aba-mini-app/wallet/top-up', params)
      .then((r) => r.data),

  /**
   * Check a top-up. While PENDING the server calls ABA check-payment-status and
   * credits the wallet once when ABA confirms. Poll until `isFinal` is true.
   * The body (getStatus data) is stored for support only and never trusted.
   * POST /aba-mini-app/wallet/top-up/status/{transactionId}
   */
  getTopUpStatus: (transactionId: string, params: AbaTopUpStatusParams = {}) =>
    http
      .post<ApiResponseWrapper<AbaTopUpStatusData>>(
        `/aba-mini-app/wallet/top-up/status/${encodeURIComponent(transactionId)}`,
        params
      )
      .then((r) => r.data),

  /**
   * Get VET token from ABA getProfile data
   * Posts the object returned by the ABA bridge handler getProfile as-is (including secret_key).
   * Server verifies secret_key with SHA-256 and returns an OAuth2 token.
   * POST /aba-mini-app/auth/token
   */
  getAuthToken: (params: AbaAuthTokenParams) =>
    http
      .post<ApiResponseWrapper<AbaAuthTokenData>>('/aba-mini-app/auth/token', params)
      .then((r) => r.data)
})

export const AbaApi = abaApi
