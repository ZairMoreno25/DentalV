import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const cost = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const algorithm = ['scrypt', cost.N, cost.r, cost.p].join('$')

function deriveKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, cost, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

export function isValidNewPassword(password: string) {
  return Array.from(password).length >= 16 && Buffer.byteLength(password) <= 1024
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const hash = await deriveKey(password, salt)
  return `${algorithm}$${salt.toString('hex')}$${hash.toString('hex')}`
}

export async function verifyPassword(password: string, storedHash: string | null | undefined) {
  const prefix = `${algorithm}$`
  const match = storedHash?.startsWith(prefix)
    ? /^([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(storedHash.slice(prefix.length))
    : null
  // Perform the same derivation when the account has no credential.
  const salt = match ? Buffer.from(match[1], 'hex') : Buffer.alloc(16)
  const expected = match ? Buffer.from(match[2], 'hex') : Buffer.alloc(32)
  const derived = await deriveKey(password, salt)
  return timingSafeEqual(derived, expected) && match !== null
}
