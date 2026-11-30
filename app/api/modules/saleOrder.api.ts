import type { AxiosInstance } from 'axios'
import type {
  ApiResponseWrapper,
  ChargeHistoryParams,
  CreateSaleOrderAppTmpParams,
  SaleOrderAppTmpData,
  SaleOrderDetailData,
  WalletTransactionData,
  VerifyPaymentParams,
  VerifyPaymentData
} from '../types'

export const SaleOrderApi = (http: AxiosInstance) => ({
  // get transactions history
  getTransactionsHistory: (params?: ChargeHistoryParams) =>
    http
      .post<ApiResponseWrapper<WalletTransactionData>>('/sale-order/wallet/list', params)
      .then((r) => r.data),

  // find sale order by transactionId
  findSaleOrderByTransactionId: (transactionId: string) =>
    http
      .post<ApiResponseWrapper<SaleOrderDetailData[]>>(`/sale-order/find/${transactionId}`, {})
      .then((r) => r.data),

  // Create temporary app sales order and return verification info
  createSaleOrderAppTmp: (params: CreateSaleOrderAppTmpParams) =>
    http
      .post<ApiResponseWrapper<SaleOrderAppTmpData>>('/sale-order/app-tmp', params)
      .then((r) => r.data),

  createSaleOrder: (params: CreateSaleOrderAppTmpParams) =>
    http
      .post<ApiResponseWrapper<SaleOrderAppTmpData>>('/sale-order', params)
      .then((r) => r.data),

  /**
   * Verify ABA payment result via backend.
   * Triggered by both getStatus (frontend listener) and Pushback (backend webhook).
   * Backend must call ABA Transaction Status API before marking order complete.
   */
  verifyPayment: (params: VerifyPaymentParams) =>
    http
      .post<ApiResponseWrapper<VerifyPaymentData>>('/sale-order/verify', params)
      .then((r) => r.data)
})
