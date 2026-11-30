// utils/crypto.ts

/**
 * Pure-JS SHA-256 fallback for non-secure HTTP contexts (e.g. LAN mobile testing)
 * where window.crypto.subtle is unavailable.
 */
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount))

  const mathPow = Math.pow
  const maxWord = mathPow(2, 32)
  let result = ''

  const words: number[] = []
  const asciiBitLength = ascii.length * 8

  let hash = (sha256Fallback as any).h || []
  const k = (sha256Fallback as any).k || []
  let primeCounter = k.length

  const isComposite: Record<number, number> = {}
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0
    }
  }
  ;(sha256Fallback as any).h = hash
  ;(sha256Fallback as any).k = k
  hash = hash.slice(0, 8)

  const msg = ascii + '\x80'
  const padded = msg + '\x00'.repeat((56 - (msg.length % 64) + 64) % 64)

  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i)
    words[i >> 2] = (words[i >> 2] || 0) | (j << (((3 - i) % 4) * 8))
  }
  words[words.length] = (asciiBitLength / maxWord) | 0
  words[words.length] = asciiBitLength | 0

  for (let j = 0; j < words.length; j += 16) {
    const w = words.slice(j, j + 16)
    const oldHash = hash.slice(0)

    for (let i = 0; i < 64; i++) {
      if (i >= 16) {
        const w15 = w[i - 15] || 0
        const w2 = w[i - 2] || 0
        const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)
        const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10)
        w[i] = ((w[i - 16] || 0) + s0 + (w[i - 7] || 0) + s1) | 0
      }

      const a = hash[0]
      const e = hash[4]
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        w[i]
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]))

      hash = [(temp1 + temp2) | 0].concat(hash)
      hash[4] = (hash[4] + temp1) | 0
      hash.pop()
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255
      result += (b < 16 ? '0' : '') + b.toString(16)
    }
  }
  return result.toUpperCase()
}

/**
 * Computes a SHA-256 hash from a string using the native Web Crypto API
 * (with pure-JS fallback for non-HTTPS local testing).
 * Returns an uppercase hexadecimal string matching the ABA specification blueprint.
 */
export async function generateSha256(plainText: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoder = new TextEncoder()
    const data = encoder.encode(plainText)
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data)

    // Convert buffer array to a hex string representation
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')

    return hashHex.toUpperCase()
  }

  const utf8 = unescape(encodeURIComponent(plainText))
  return sha256Fallback(utf8)
}

/**
 * TEMPORARY: Client-side hash generator for ABA `doPayment`.
 * Uses the PAYMENT secret key (separate from the profile secret key).
 * Delete this function once the backend API provides the doPayment hash endpoint.
 *
 * Formula: upperCase(sha256(upperCase(account + amount + currency + paymentSecretKey)))
 */
export async function createTemporaryDoPaymentHash(params: {
  account: string
  amount: string | number
  currency: string
  secretKey: string
}): Promise<string> {
  const formattedAmount =
    typeof params.amount === 'number' ? params.amount.toFixed(2) : params.amount
  const raw =
    `${params.account}${formattedAmount}${params.currency}${params.secretKey}`.toUpperCase()
  const hash = await generateSha256(raw)
  return hash
}

/**
 * Computes and optionally verifies the ABA `getProfile` checksum hash
 * using the PROFILE secret key (`ABA@V3.012O22`).
 *
 * Formula: upperCase(sha256(upperCase(appId + firstName + lastName + fullName + sex + dobShort + nationality + profileSecretKey)))
 * On Simulator, `profile.secret_key` may be absent, so comparison is skipped.
 */
export async function createProfileHash(
  profile: {
    appId?: string
    firstName?: string
    lastName?: string
    fullName?: string
    sex?: string
    dobShort?: string
    nationality?: string
    secret_key?: string
  },
  profileSecretKey = 'ABA@V3.012O22'
): Promise<{ plaintext: string; hash: string; isValid: boolean | null }> {
  const appId = profile.appId ?? ''
  const firstName = profile.firstName ?? ''
  const lastName = profile.lastName ?? ''
  const fullName = profile.fullName ?? ''
  const sex = profile.sex ?? ''
  const dobShort = profile.dobShort ?? ''
  const nationality = profile.nationality || 'KHM'

  const plaintext =
    `${appId}${firstName}${lastName}${fullName}${sex}${dobShort}${nationality}${profileSecretKey}`.toUpperCase()
  const hash = await generateSha256(plaintext)
  const isValid = profile.secret_key
    ? hash === String(profile.secret_key).toUpperCase()
    : null

  return { plaintext, hash, isValid }
}
