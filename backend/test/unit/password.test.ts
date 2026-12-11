import assert from 'node:assert/strict'
import { randomBytes, scryptSync } from 'node:crypto'
import test from 'node:test'
import { hashPassword } from '../../src/auth/password.ts'

test('scrypt genera una sal distinta por credencial y guarda los parámetros de derivación', async () => {
  const password = randomBytes(24).toString('base64url')
  const first = await hashPassword(password)
  const second = await hashPassword(password)
  const [algorithm, n, r, p, salt, digest] = first.split('$')

  assert.deepEqual([algorithm, n, r, p], ['scrypt', '32768', '8', '3'])
  assert.match(salt, /^[a-f0-9]{32}$/)
  assert.match(digest, /^[a-f0-9]{64}$/)
  assert.notEqual(second.split('$')[4], salt)
  assert.equal(scryptSync(password, Buffer.from(salt, 'hex'), 32, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024,
  }).toString('hex'), digest)
})
