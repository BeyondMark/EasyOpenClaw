import { useState, useMemo } from 'react'
import { useConfig } from '../hooks/useConfig.js'

interface ValidationResult {
  valid: boolean
  error: string | null
}

function validateJson(text: string): ValidationResult {
  try {
    JSON.parse(text)
    return { valid: true, error: null }
  } catch (e) {
    const message = e instanceof SyntaxError ? e.message : String(e)
    return { valid: false, error: message }
  }
}

function countLines(text: string): number {
  if (text === '') return 1
  return text.split('\n').length
}

interface EditorProps {
  initialContent: string
  version: number
  onSaved: () => void
}

function ConfigEditor({ initialContent, version, onSaved }: EditorProps): React.ReactElement {
  const [content, setContent] = useState(initialContent)
  const [originalContent] = useState(initialContent)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const validation = useMemo(() => validateJson(content), [content])
  const lineCount = useMemo(() => countLines(content), [content])
  const hasChanges = content !== originalContent

  const handleFormat = () => {
    if (!validation.valid) return
    try {
      const parsed: unknown = JSON.parse(content)
      setContent(JSON.stringify(parsed, null, 2))
    } catch {
      // Should not happen since validation passed
    }
  }

  const handleReset = () => {
    setContent(originalContent)
    setSaveStatus('idle')
  }

  const handleSave = async () => {
    if (!validation.valid) return
    setSaveStatus('saving')
    try {
      const parsed: unknown = JSON.parse(content)
      const res = await window.easyclaw?.config.set('', parsed, version)
      if (res?.ok) {
        setSaveStatus('saved')
        onSaved()
        setTimeout(() => setSaveStatus('idle'), 2000)
      } else {
        setSaveStatus('error')
      }
    } catch {
      setSaveStatus('error')
    }
  }

  return (
    <>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '12px',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          style={{
            backgroundColor: validation.valid && hasChanges ? '#4A90D9' : '#2a2a4a',
            color: validation.valid && hasChanges ? '#fff' : '#666',
            border: 'none',
            padding: '6px 16px',
            borderRadius: '4px',
            fontSize: '13px',
            cursor: validation.valid && hasChanges ? 'pointer' : 'not-allowed',
          }}
          onClick={handleSave}
          disabled={!validation.valid || !hasChanges || saveStatus === 'saving'}
        >
          {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'saved' ? 'Saved' : 'Save'}
        </button>

        <button
          type="button"
          style={{
            backgroundColor: '#1a1a2e',
            color: validation.valid ? '#e0e0e0' : '#666',
            border: '1px solid #2a2a4a',
            padding: '6px 16px',
            borderRadius: '4px',
            fontSize: '13px',
            cursor: validation.valid ? 'pointer' : 'not-allowed',
          }}
          onClick={handleFormat}
          disabled={!validation.valid}
        >
          Format
        </button>

        <div style={{ position: 'relative', display: 'inline-block' }}>
          <button
            type="button"
            style={{
              backgroundColor: '#1a1a2e',
              color: '#666',
              border: '1px solid #2a2a4a',
              padding: '6px 16px',
              borderRadius: '4px',
              fontSize: '13px',
              cursor: 'not-allowed',
            }}
            disabled
          >
            Restore from Backup
          </button>
        </div>

        <button
          type="button"
          style={{
            backgroundColor: '#1a1a2e',
            color: hasChanges ? '#e0e0e0' : '#666',
            border: '1px solid #2a2a4a',
            padding: '6px 16px',
            borderRadius: '4px',
            fontSize: '13px',
            cursor: hasChanges ? 'pointer' : 'not-allowed',
          }}
          onClick={handleReset}
          disabled={!hasChanges}
        >
          Reset Changes
        </button>

        {/* Validation status */}
        <div style={{ marginLeft: 'auto' }}>
          {validation.valid ? (
            <span style={{ color: '#4CAF50', fontSize: '13px' }}>Valid JSON</span>
          ) : (
            <span style={{ color: '#F44336', fontSize: '13px' }}>{validation.error}</span>
          )}
        </div>
      </div>

      {/* Editor area with line numbers */}
      <div
        style={{
          display: 'flex',
          border: `2px solid ${validation.valid ? '#2a2a4a' : '#F44336'}`,
          borderRadius: '8px',
          overflow: 'hidden',
          transition: 'border-color 0.2s',
        }}
      >
        {/* Line numbers */}
        <div
          style={{
            backgroundColor: '#0a0a1a',
            padding: '12px 8px 12px 12px',
            textAlign: 'right',
            userSelect: 'none',
            fontFamily: 'Consolas, Monaco, monospace',
            fontSize: '13px',
            lineHeight: '1.5',
            color: '#555',
            borderRight: '1px solid #1a1a2e',
            minWidth: '40px',
            whiteSpace: 'pre',
          }}
          aria-hidden="true"
        >
          {Array.from({ length: lineCount }, (_, i) => String(i + 1)).join('\n')}
        </div>

        {/* Textarea */}
        <textarea
          style={{
            backgroundColor: '#0a0a1a',
            color: '#e0e0e0',
            fontFamily: 'Consolas, Monaco, monospace',
            fontSize: '13px',
            lineHeight: '1.5',
            border: 'none',
            padding: '12px',
            width: '100%',
            minHeight: 'calc(100vh - 300px)',
            resize: 'vertical',
            outline: 'none',
            whiteSpace: 'pre',
            overflowWrap: 'normal',
            overflowX: 'auto',
          }}
          value={content}
          onChange={(e) => {
            setContent(e.target.value)
            if (saveStatus === 'saved' || saveStatus === 'error') {
              setSaveStatus('idle')
            }
          }}
          spellCheck={false}
        />
      </div>

      {/* Save error */}
      {saveStatus === 'error' && (
        <div
          style={{
            color: '#F44336',
            fontSize: '13px',
            marginTop: '8px',
            padding: '8px',
            backgroundColor: 'rgba(244,67,54,0.1)',
            borderRadius: '4px',
          }}
        >
          Failed to save configuration. Please try again.
        </div>
      )}
    </>
  )
}

export default function ConfigAdvanced(): React.ReactElement {
  const { data, version, loading, refetch } = useConfig()

  if (loading) {
    return (
      <div style={{ padding: '32px', color: '#aaa' }}>
        <p>Loading configuration...</p>
      </div>
    )
  }

  const formatted = data != null ? JSON.stringify(data, null, 2) : ''

  return (
    <div style={{ padding: '32px', maxWidth: '1100px' }}>
      {/* Page header */}
      <h1 style={{ color: '#fff', fontSize: '24px', margin: '0 0 4px' }}>
        Advanced Configuration
      </h1>
      <p style={{ color: '#aaa', fontSize: '14px', margin: '0 0 24px' }}>
        Edit the full configuration file directly.
      </p>

      {/* Warning banner */}
      <div
        style={{
          backgroundColor: 'rgba(255,193,7,0.1)',
          border: '1px solid #FFC107',
          borderRadius: '8px',
          padding: '12px',
          color: '#FFC107',
          fontSize: '13px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <span style={{ fontSize: '16px' }}>{'\u26A0\uFE0F'}</span>
        <span>
          Direct edits may cause issues. Use the form-based pages for common settings.
        </span>
      </div>

      <ConfigEditor
        key={version}
        initialContent={formatted}
        version={version}
        onSaved={refetch}
      />
    </div>
  )
}
