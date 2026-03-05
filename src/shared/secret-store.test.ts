import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import node_fs from 'node:fs'
import node_os from 'node:os'
import node_path from 'node:path'
import {
  FileSecretStore,
  createSecretStore,
  storeApiKey,
  retrieveApiKey,
  deleteApiKey,
} from './secret-store.js'

describe('FileSecretStore', () => {
  let secretsPath: string
  let store: FileSecretStore

  beforeEach(() => {
    secretsPath = node_path.join(
      node_os.tmpdir(),
      `easyclaw-test-secrets-${Date.now()}-${Math.random().toString(36).slice(2)}.enc`,
    )
    store = new FileSecretStore(secretsPath)
  })

  afterEach(() => {
    if (node_fs.existsSync(secretsPath)) {
      node_fs.unlinkSync(secretsPath)
    }
  })

  it('stores and retrieves a secret', async () => {
    await store.setSecret('test-service', 'test-account', 'super-secret-value')
    const result = await store.getSecret('test-service', 'test-account')
    expect(result).toBe('super-secret-value')
  })

  it('returns null for non-existent secret', async () => {
    const result = await store.getSecret('no-service', 'no-account')
    expect(result).toBeNull()
  })

  it('deletes a secret', async () => {
    await store.setSecret('svc', 'acc', 'value')
    const deleted = await store.deleteSecret('svc', 'acc')
    expect(deleted).toBe(true)
    const result = await store.getSecret('svc', 'acc')
    expect(result).toBeNull()
  })

  it('returns false when deleting non-existent secret', async () => {
    const deleted = await store.deleteSecret('no-svc', 'no-acc')
    expect(deleted).toBe(false)
  })

  it('hasSecret returns true for existing', async () => {
    await store.setSecret('svc', 'acc', 'value')
    const exists = await store.hasSecret('svc', 'acc')
    expect(exists).toBe(true)
  })

  it('hasSecret returns false for missing', async () => {
    const exists = await store.hasSecret('no-svc', 'no-acc')
    expect(exists).toBe(false)
  })

  it('overwrites existing secret', async () => {
    await store.setSecret('svc', 'acc', 'old-value')
    await store.setSecret('svc', 'acc', 'new-value')
    const result = await store.getSecret('svc', 'acc')
    expect(result).toBe('new-value')
  })

  it('encrypts data at rest', async () => {
    await store.setSecret('my-test-service', 'my-test-account', 'my-secret-key-12345')
    const fileContent = node_fs.readFileSync(secretsPath, 'utf-8')
    // The plaintext secret, service, and account must not appear in the file
    expect(fileContent).not.toContain('my-secret-key-12345')
    expect(fileContent).not.toContain('my-test-service')
    expect(fileContent).not.toContain('my-test-account')
    // The file should be valid JSON with encrypted fields
    const parsed = JSON.parse(fileContent)
    expect(typeof parsed.data).toBe('string')
    expect(parsed.data).not.toContain('my-secret-key-12345')
  })

  it('handles empty string secret', async () => {
    await store.setSecret('svc', 'acc', '')
    const result = await store.getSecret('svc', 'acc')
    expect(result).toBe('')
  })

  it('persists across instances', async () => {
    await store.setSecret('svc', 'acc', 'persistent-value')
    const store2 = new FileSecretStore(secretsPath)
    const result = await store2.getSecret('svc', 'acc')
    expect(result).toBe('persistent-value')
  })

  it('handles multiple different services and accounts', async () => {
    await store.setSecret('svc-a', 'acc-1', 'value-a1')
    await store.setSecret('svc-a', 'acc-2', 'value-a2')
    await store.setSecret('svc-b', 'acc-1', 'value-b1')

    expect(await store.getSecret('svc-a', 'acc-1')).toBe('value-a1')
    expect(await store.getSecret('svc-a', 'acc-2')).toBe('value-a2')
    expect(await store.getSecret('svc-b', 'acc-1')).toBe('value-b1')
  })

  it('file contains salt, iv, tag, and data fields', async () => {
    await store.setSecret('svc', 'acc', 'value')
    const fileContent = node_fs.readFileSync(secretsPath, 'utf-8')
    const parsed = JSON.parse(fileContent)
    expect(parsed).toHaveProperty('salt')
    expect(parsed).toHaveProperty('iv')
    expect(parsed).toHaveProperty('tag')
    expect(parsed).toHaveProperty('data')
  })
})

describe('storeApiKey / retrieveApiKey / deleteApiKey', () => {
  let secretsPath: string
  let store: FileSecretStore

  beforeEach(() => {
    secretsPath = node_path.join(
      node_os.tmpdir(),
      `easyclaw-test-apikey-${Date.now()}-${Math.random().toString(36).slice(2)}.enc`,
    )
    store = new FileSecretStore(secretsPath)
  })

  afterEach(() => {
    if (node_fs.existsSync(secretsPath)) {
      node_fs.unlinkSync(secretsPath)
    }
  })

  it('stores key and returns reference string', async () => {
    const ref = await storeApiKey(store, 'anthropic', 'sk-ant-test-key')
    expect(ref).toBe('secret:easyclaw:provider-anthropic')
  })

  it('retrieves key by reference', async () => {
    const ref = await storeApiKey(store, 'openai', 'sk-openai-test')
    const key = await retrieveApiKey(store, ref)
    expect(key).toBe('sk-openai-test')
  })

  it('returns null for invalid reference', async () => {
    const key = await retrieveApiKey(store, 'invalid-ref')
    expect(key).toBeNull()
  })

  it('returns null for reference with wrong prefix', async () => {
    const key = await retrieveApiKey(store, 'other:easyclaw:provider-x')
    expect(key).toBeNull()
  })

  it('deletes key by reference', async () => {
    const ref = await storeApiKey(store, 'gemini', 'gem-key')
    const deleted = await deleteApiKey(store, ref)
    expect(deleted).toBe(true)
    const key = await retrieveApiKey(store, ref)
    expect(key).toBeNull()
  })

  it('returns false when deleting invalid reference', async () => {
    const deleted = await deleteApiKey(store, 'invalid-ref')
    expect(deleted).toBe(false)
  })
})

describe('createSecretStore', () => {
  let secretsPath: string

  beforeEach(() => {
    secretsPath = node_path.join(
      node_os.tmpdir(),
      `easyclaw-test-factory-${Date.now()}-${Math.random().toString(36).slice(2)}.enc`,
    )
  })

  afterEach(() => {
    if (node_fs.existsSync(secretsPath)) {
      node_fs.unlinkSync(secretsPath)
    }
  })

  it('returns a SecretStore instance', async () => {
    const store = await createSecretStore(secretsPath)
    expect(store).toBeDefined()
    expect(typeof store.setSecret).toBe('function')
    expect(typeof store.getSecret).toBe('function')
    expect(typeof store.deleteSecret).toBe('function')
    expect(typeof store.hasSecret).toBe('function')
  })

  it('returned store is functional', async () => {
    const store = await createSecretStore(secretsPath)
    await store.setSecret('svc', 'acc', 'test-value')
    const result = await store.getSecret('svc', 'acc')
    expect(result).toBe('test-value')
  })
})
