import node_crypto from 'node:crypto'
import node_fs from 'node:fs'
import node_os from 'node:os'
import node_path from 'node:path'

// Service name constant
const SERVICE_NAME = 'easyclaw'

// Reference prefix for API key references
const REF_PREFIX = `secret:${SERVICE_NAME}:`

/** Interface for secret storage backends */
export interface SecretStore {
  setSecret(service: string, account: string, secret: string): Promise<void>
  getSecret(service: string, account: string): Promise<string | null>
  deleteSecret(service: string, account: string): Promise<boolean>
  hasSecret(service: string, account: string): Promise<boolean>
}

/** Encrypted file format stored on disk */
interface EncryptedFile {
  salt: string
  iv: string
  tag: string
  data: string
}

/** Secret map: "service:account" -> secret value */
type SecretMap = Record<string, string>

/**
 * Derives a machine-bound encryption key using scrypt.
 * The key is derived from hostname + username, making the encrypted file
 * only decryptable on the same machine by the same user.
 */
function deriveKey(salt: Buffer): Buffer {
  const machineId = node_os.hostname() + node_os.userInfo().username
  return node_crypto.scryptSync(machineId, salt, 32)
}

/** Builds the internal map key from service and account */
function mapKey(service: string, account: string): string {
  return `${service}:${account}`
}

/**
 * File-based secret store using AES-256-GCM encryption.
 *
 * Stores an encrypted JSON map at the given file path.
 * Key derivation uses scrypt with a machine-bound identifier.
 */
export class FileSecretStore implements SecretStore {
  private readonly secretsPath: string

  constructor(secretsPath?: string) {
    this.secretsPath = secretsPath ?? node_path.join(node_os.homedir(), '.easyclaw', 'secrets.enc')
  }

  async setSecret(service: string, account: string, secret: string): Promise<void> {
    const secrets = await this.readSecrets()
    secrets[mapKey(service, account)] = secret
    await this.writeSecrets(secrets)
  }

  async getSecret(service: string, account: string): Promise<string | null> {
    const secrets = await this.readSecrets()
    const value = secrets[mapKey(service, account)]
    return value !== undefined ? value : null
  }

  async deleteSecret(service: string, account: string): Promise<boolean> {
    const secrets = await this.readSecrets()
    const key = mapKey(service, account)
    if (!(key in secrets)) {
      return false
    }
    delete secrets[key]
    await this.writeSecrets(secrets)
    return true
  }

  async hasSecret(service: string, account: string): Promise<boolean> {
    const secrets = await this.readSecrets()
    return mapKey(service, account) in secrets
  }

  /** Reads and decrypts the secret map from disk. Returns empty map if file does not exist. */
  private async readSecrets(): Promise<SecretMap> {
    if (!node_fs.existsSync(this.secretsPath)) {
      return {}
    }

    const raw = node_fs.readFileSync(this.secretsPath, 'utf-8')
    const file: EncryptedFile = JSON.parse(raw)

    const salt = Buffer.from(file.salt, 'hex')
    const iv = Buffer.from(file.iv, 'hex')
    const tag = Buffer.from(file.tag, 'hex')
    const encrypted = Buffer.from(file.data, 'hex')

    const key = deriveKey(salt)
    const decipher = node_crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)

    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])

    return JSON.parse(decrypted.toString('utf-8')) as SecretMap
  }

  /** Encrypts and writes the secret map to disk. */
  private async writeSecrets(secrets: SecretMap): Promise<void> {
    // Ensure the parent directory exists
    const dir = node_path.dirname(this.secretsPath)
    if (!node_fs.existsSync(dir)) {
      node_fs.mkdirSync(dir, { recursive: true })
    }

    // Read existing salt if file exists, otherwise generate new one
    let salt: Buffer
    if (node_fs.existsSync(this.secretsPath)) {
      const raw = node_fs.readFileSync(this.secretsPath, 'utf-8')
      const existing: EncryptedFile = JSON.parse(raw)
      salt = Buffer.from(existing.salt, 'hex')
    } else {
      salt = node_crypto.randomBytes(16)
    }

    const iv = node_crypto.randomBytes(12)
    const key = deriveKey(salt)
    const cipher = node_crypto.createCipheriv('aes-256-gcm', key, iv)

    const plaintext = JSON.stringify(secrets)
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()])
    const tag = cipher.getAuthTag()

    const file: EncryptedFile = {
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: encrypted.toString('hex'),
    }

    node_fs.writeFileSync(this.secretsPath, JSON.stringify(file), 'utf-8')
  }
}

/**
 * Wraps the OS keychain for secret storage (macOS Keychain, Windows Credential Manager, Linux libsecret).
 * Requires the `keytar` package to be installed.
 */
export class KeytarSecretStore implements SecretStore {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private keytar: any

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(keytar: any) {
    this.keytar = keytar
  }

  async setSecret(service: string, account: string, secret: string): Promise<void> {
    await this.keytar.setPassword(service, account, secret)
  }

  async getSecret(service: string, account: string): Promise<string | null> {
    const result = await this.keytar.getPassword(service, account)
    return result ?? null
  }

  async deleteSecret(service: string, account: string): Promise<boolean> {
    return await this.keytar.deletePassword(service, account)
  }

  async hasSecret(service: string, account: string): Promise<boolean> {
    const result = await this.keytar.getPassword(service, account)
    return result != null
  }
}

/**
 * Factory function to create a SecretStore.
 * Tries keytar (OS keychain) first, falls back to file-based encryption.
 */
export async function createSecretStore(secretsPath?: string): Promise<SecretStore> {
  try {
    // Dynamic import -- keytar is optional; suppress TS module resolution
    const keytar = await (Function('return import("keytar")')() as Promise<unknown>)
    return new KeytarSecretStore(keytar)
  } catch {
    return new FileSecretStore(secretsPath)
  }
}

// --- API Key helper functions ---

/**
 * Stores an API key and returns a reference string.
 * The reference can be stored in config files instead of the raw key.
 */
export async function storeApiKey(
  store: SecretStore,
  providerId: string,
  apiKey: string,
): Promise<string> {
  const account = `provider-${providerId}`
  await store.setSecret(SERVICE_NAME, account, apiKey)
  return `${REF_PREFIX}${account}`
}

/**
 * Retrieves an API key by its reference string.
 * Returns null if the reference is invalid or the key is not found.
 */
export async function retrieveApiKey(
  store: SecretStore,
  ref: string,
): Promise<string | null> {
  if (!ref.startsWith(REF_PREFIX)) {
    return null
  }
  const account = ref.slice(REF_PREFIX.length)
  return store.getSecret(SERVICE_NAME, account)
}

/**
 * Deletes an API key by its reference string.
 * Returns false if the reference is invalid or the key was not found.
 */
export async function deleteApiKey(
  store: SecretStore,
  ref: string,
): Promise<boolean> {
  if (!ref.startsWith(REF_PREFIX)) {
    return false
  }
  const account = ref.slice(REF_PREFIX.length)
  return store.deleteSecret(SERVICE_NAME, account)
}
