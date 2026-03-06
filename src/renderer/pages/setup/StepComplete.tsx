import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

interface StepCompleteProps {
  completedSteps: boolean[]
}

const STEP_LABELS = [
  'Environment verified',
  'OpenClaw installed',
  'LLM provider configured',
  'Messaging channel connected',
]

export default function StepComplete({ completedSteps }: StepCompleteProps): React.ReactElement {
  const navigate = useNavigate()
  const [autostart, setAutostart] = useState(false)
  const [minimizeToTray, setMinimizeToTray] = useState(true)
  const [launching, setLaunching] = useState(false)

  const handleLaunch = useCallback(async () => {
    setLaunching(true)

    try {
      // Save preferences
      await window.easyclaw.config.set('settings.autostart', autostart, 0)
      await window.easyclaw.config.set('settings.tray.minimizeToTray', minimizeToTray, 0)

      // Start gateway
      await window.easyclaw.lifecycle.start()

      // Navigate to dashboard
      navigate('/')
    } catch {
      // Still navigate even if gateway start has issues - dashboard will show status
      navigate('/')
    }
  }, [autostart, minimizeToTray, navigate])

  return (
    <div style={{ textAlign: 'center' }}>
      <div
        style={{
          fontSize: '48px',
          marginBottom: '8px',
        }}
      >
        &#10003;
      </div>
      <h2
        style={{
          color: 'var(--color-success)',
          margin: '0 0 8px',
          fontSize: '24px',
        }}
      >
        Setup Complete!
      </h2>
      <p style={{ color: 'var(--color-text-secondary)', margin: '0 0 32px', fontSize: '14px' }}>
        EasyOpenClaw is ready to manage your OpenClaw instance
      </p>

      {/* Summary checklist */}
      <div
        style={{
          backgroundColor: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '8px',
          padding: '20px',
          marginBottom: '24px',
          textAlign: 'left',
          maxWidth: '420px',
          margin: '0 auto 24px',
        }}
      >
        <div
          style={{
            color: 'var(--color-text-primary)',
            fontSize: '13px',
            fontWeight: 600,
            marginBottom: '12px',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
          }}
        >
          Configuration Summary
        </div>
        {STEP_LABELS.map((label, i) => {
          const done = completedSteps[i] ?? false
          return (
            <div
              key={label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 0',
                borderBottom: i < STEP_LABELS.length - 1 ? '1px solid var(--color-border-subtle)' : 'none',
              }}
            >
              <span style={{ color: done ? 'var(--color-success)' : '#888', fontSize: '16px' }}>
                {done ? '\u2713' : '\u2014'}
              </span>
              <span style={{ color: done ? '#e0e0e0' : '#888', fontSize: '14px' }}>{label}</span>
            </div>
          )
        })}
      </div>

      {/* Preferences */}
      <div
        style={{
          backgroundColor: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '8px',
          padding: '20px',
          marginBottom: '32px',
          textAlign: 'left',
          maxWidth: '420px',
          margin: '0 auto 32px',
        }}
      >
        <div
          style={{
            color: 'var(--color-text-primary)',
            fontSize: '13px',
            fontWeight: 600,
            marginBottom: '12px',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
          }}
        >
          Preferences
        </div>

        {/* Autostart toggle */}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 0',
            borderBottom: '1px solid var(--color-border-subtle)',
            cursor: 'pointer',
          }}
        >
          <span style={{ color: 'var(--color-text-primary)', fontSize: '14px' }}>Start at login</span>
          <div
            onClick={() => setAutostart((v) => !v)}
            style={{
              width: '44px',
              height: '24px',
              backgroundColor: autostart ? 'var(--color-accent)' : 'var(--color-border-subtle)',
              borderRadius: '12px',
              position: 'relative',
              cursor: 'pointer',
              transition: 'background-color 0.2s',
            }}
          >
            <div
              style={{
                width: '20px',
                height: '20px',
                backgroundColor: '#fff',
                borderRadius: '50%',
                position: 'absolute',
                top: '2px',
                left: autostart ? '22px' : '2px',
                transition: 'left 0.2s',
              }}
            />
          </div>
        </label>

        {/* Minimize to tray toggle */}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 0',
            cursor: 'pointer',
          }}
        >
          <span style={{ color: 'var(--color-text-primary)', fontSize: '14px' }}>Minimize to tray on close</span>
          <div
            onClick={() => setMinimizeToTray((v) => !v)}
            style={{
              width: '44px',
              height: '24px',
              backgroundColor: minimizeToTray ? 'var(--color-accent)' : 'var(--color-border-subtle)',
              borderRadius: '12px',
              position: 'relative',
              cursor: 'pointer',
              transition: 'background-color 0.2s',
            }}
          >
            <div
              style={{
                width: '20px',
                height: '20px',
                backgroundColor: '#fff',
                borderRadius: '50%',
                position: 'absolute',
                top: '2px',
                left: minimizeToTray ? '22px' : '2px',
                transition: 'left 0.2s',
              }}
            />
          </div>
        </label>
      </div>

      {/* Launch button */}
      <button
        onClick={() => void handleLaunch()}
        disabled={launching}
        style={{
          padding: '14px 36px',
          backgroundColor: launching ? 'var(--color-border-subtle)' : 'var(--color-accent)',
          color: 'var(--color-text-primary)',
          border: 'none',
          borderRadius: '8px',
          cursor: launching ? 'not-allowed' : 'pointer',
          opacity: launching ? 0.5 : 1,
          fontSize: '16px',
          fontWeight: 600,
        }}
      >
        {launching ? 'Starting...' : 'Start Gateway & Go to Dashboard'}
      </button>
    </div>
  )
}
