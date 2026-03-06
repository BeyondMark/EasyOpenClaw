import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import type { IpcEvent } from '../../shared/ipc-protocol.js'
import { useUiPreferences } from '../ui/preferences.js'

type LogSource = 'gateway' | 'daemon' | 'repair'

const SOURCES: LogSource[] = ['gateway', 'daemon', 'repair']

const LINE_COUNTS = [100, 500, 1000, 5000] as const

function getLineColor(line: string): string {
  if (line.includes('ERROR')) return 'var(--color-danger)'
  if (line.includes('WARN')) return 'var(--color-warning)'
  if (line.includes('DEBUG')) return 'var(--color-text-muted)'
  return 'var(--color-text-primary)'
}

export default function Logs(): React.ReactElement {
  const { t } = useUiPreferences()

  const [source, setSource] = useState<LogSource>('gateway')
  const [lines, setLines] = useState<string[]>([])
  const [lineCount, setLineCount] = useState<number>(100)
  const [search, setSearch] = useState('')
  const [live, setLive] = useState(false)
  const [showScrollButton, setShowScrollButton] = useState(false)
  const [pulseOn, setPulseOn] = useState(true)

  const logContainerRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const userScrolledUp = useRef(false)

  // Pulse animation for live dot
  useEffect(() => {
    if (!live) return
    const interval = setInterval(() => {
      setPulseOn((prev) => !prev)
    }, 800)
    return () => clearInterval(interval)
  }, [live])

  // Fetch logs (for manual refresh button)
  const fetchLogs = useCallback(async () => {
    try {
      const res = await window.easyclaw?.logs.recent(source, lineCount)
      if (res?.ok) {
        const data = res.data
        if (Array.isArray(data)) {
          setLines(data.map(String))
        } else if (typeof data === 'string') {
          setLines(data.split('\n'))
        } else {
          setLines([])
        }
      }
    } catch {
      // Silently handle fetch errors
    }
  }, [source, lineCount])

  // Load logs on mount and when source/lineCount changes
  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await window.easyclaw?.logs.recent(source, lineCount)
        if (cancelled) return
        if (res?.ok) {
          const data = res.data
          if (Array.isArray(data)) {
            setLines(data.map(String))
          } else if (typeof data === 'string') {
            setLines(data.split('\n'))
          } else {
            setLines([])
          }
        }
      } catch {
        // Silently handle fetch errors
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [source, lineCount])

  // Live mode: subscribe to gateway:log events
  useEffect(() => {
    if (!live) return

    const handler = (event: IpcEvent) => {
      if (event.event === 'gateway:log') {
        setLines((prev) => [...prev, event.line])
      }
    }

    window.easyclaw?.onEvent(handler)
    return () => {
      window.easyclaw?.offEvent(handler)
    }
  }, [live])

  // Auto-scroll to bottom when new lines arrive
  useEffect(() => {
    if (!userScrolledUp.current && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [lines])

  // Detect user scroll position
  const handleScroll = useCallback(() => {
    const container = logContainerRef.current
    if (!container) return
    const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 40
    userScrolledUp.current = !isNearBottom
    setShowScrollButton(!isNearBottom)
  }, [])

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    userScrolledUp.current = false
    setShowScrollButton(false)
  }, [])

  // Filter lines by search
  const filteredLines = useMemo(() => {
    if (!search.trim()) return lines
    const term = search.toLowerCase()
    return lines.filter((line) => line.toLowerCase().includes(term))
  }, [lines, search])

  const clearDisplay = useCallback(() => {
    setLines([])
  }, [])

  return (
    <div style={{ color: 'var(--color-text-primary)' }}>
      <h1 style={{ margin: '0 0 16px', fontSize: '24px', fontWeight: 'bold' }}>
        {t('page.logs.title')}
      </h1>

      {/* Source tabs */}
      <div style={{ display: 'flex', gap: '0', marginBottom: '12px' }}>
        {SOURCES.map((sourceKey) => (
          <button
            key={sourceKey}
            onClick={() => setSource(sourceKey)}
            style={{
              padding: '8px 16px',
              background: 'transparent',
              border: 'none',
              borderBottom: source === sourceKey ? '2px solid var(--color-accent)' : '2px solid transparent',
              color:
                source === sourceKey
                  ? 'var(--color-text-primary)'
                  : 'var(--color-text-secondary)',
              cursor: 'pointer',
              fontSize: '14px',
              fontWeight: source === sourceKey ? 600 : 400,
            }}
          >
            {t(`logs.source.${sourceKey}` as const)}
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          alignItems: 'center',
          marginBottom: '12px',
          flexWrap: 'wrap',
        }}
      >
        <input
          type="text"
          placeholder={t('logs.filter.placeholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            background: 'var(--color-bg-canvas)',
            border: '1px solid var(--color-border-subtle)',
            color: 'var(--color-text-primary)',
            padding: '8px 12px',
            borderRadius: '4px',
            fontSize: '13px',
            flex: '1 1 200px',
            minWidth: '150px',
            outline: 'none',
          }}
        />
        <select
          value={lineCount}
          onChange={(e) => setLineCount(Number(e.target.value))}
          style={{
            background: 'var(--color-bg-canvas)',
            border: '1px solid var(--color-border-subtle)',
            color: 'var(--color-text-primary)',
            padding: '8px 12px',
            borderRadius: '4px',
            fontSize: '13px',
            cursor: 'pointer',
            outline: 'none',
          }}
        >
          {LINE_COUNTS.map((count) => (
            <option key={count} value={count}>
              {count} {t('logs.lineSuffix')}
            </option>
          ))}
        </select>
        <button
          onClick={fetchLogs}
          style={{
            background: 'var(--color-border-subtle)',
            border: '1px solid var(--color-border-strong)',
            color: 'var(--color-text-primary)',
            padding: '8px 14px',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '13px',
          }}
        >
          {t('logs.refresh')}
        </button>
        <button
          onClick={clearDisplay}
          style={{
            background: 'var(--color-border-subtle)',
            border: '1px solid var(--color-border-strong)',
            color: 'var(--color-text-primary)',
            padding: '8px 14px',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '13px',
          }}
        >
          {t('logs.clear')}
        </button>
        <button
          onClick={() => setLive((prev) => !prev)}
          style={{
            background: live ? '#1a3a1a' : 'var(--color-border-subtle)',
            border: live ? '1px solid var(--color-success)' : '1px solid var(--color-border-strong)',
            color: live ? 'var(--color-success)' : 'var(--color-text-primary)',
            padding: '8px 14px',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: live ? 'var(--color-success)' : 'var(--color-text-muted)',
              display: 'inline-block',
              opacity: live ? (pulseOn ? 1 : 0.3) : 1,
              transition: 'opacity 0.4s ease',
            }}
          />
          {t('logs.live.on')}
        </button>
      </div>

      {/* Log display */}
      <div style={{ position: 'relative' }}>
        <div
          ref={logContainerRef}
          onScroll={handleScroll}
          style={{
            background: 'var(--color-bg-muted)',
            fontFamily: 'Consolas, Monaco, monospace',
            fontSize: '12px',
            lineHeight: '1.5',
            overflowY: 'auto',
            padding: '12px',
            maxHeight: 'calc(100vh - 260px)',
            borderRadius: '4px',
            border: '1px solid var(--color-border-subtle)',
          }}
        >
          {filteredLines.length === 0 ? (
            <div style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
              {t('logs.empty')}
            </div>
          ) : (
            filteredLines.map((line, index) => (
              <div key={index} style={{ color: getLineColor(line), whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {line}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Scroll to bottom button */}
        {showScrollButton && (
          <button
            onClick={scrollToBottom}
            style={{
              position: 'absolute',
              bottom: '16px',
              right: '16px',
              background: 'var(--color-accent)',
              color: 'var(--color-text-primary)',
              border: 'none',
              borderRadius: '20px',
              padding: '6px 14px',
              cursor: 'pointer',
              fontSize: '12px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
            }}
          >
            {t('logs.scrollBottom')}
          </button>
        )}
      </div>
    </div>
  )
}
