import crypto from 'node:crypto'

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'OBA-LIVE-TOOL-ENCRYPTION-KEY-32BYTES'

function getEncryptionKey(): Buffer {
  let key = Buffer.from(ENCRYPTION_KEY, 'utf8')
  if (key.length !== 32) {
    const hash = crypto.createHash('sha256')
    hash.update(ENCRYPTION_KEY)
    key = hash.digest()
  }
  return key
}

const ALGORITHM = 'aes-256-gcm'

export function encrypt(text: string): string {
  if (!text) return ''
  const iv = crypto.randomBytes(12)
  const key = getEncryptionKey()
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString('base64')
}

export function decrypt(encryptedText: string): string {
  if (!encryptedText) return ''
  const buffer = Buffer.from(encryptedText, 'base64')
  const iv = buffer.subarray(0, 12)
  const tag = buffer.subarray(12, 28)
  const encrypted = buffer.subarray(28)
  const key = getEncryptionKey()
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(tag)
  let decrypted = decipher.update(encrypted) + decipher.final('utf8')
  return decrypted
}
