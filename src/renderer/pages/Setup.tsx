import { useState, useEffect, useCallback } from 'react'
import type { EnvironmentCheck } from '../../shared/types.js'
import StepEnvCheck from './setup/StepEnvCheck.js'
import StepInstall from './setup/StepInstall.js'
import StepLlm from './setup/StepLlm.js'
import StepChannel from './setup/StepChannel.js'
import StepComplete from './setup/StepComplete.js'

const STEPS = [
  { label: 'Environment' },
  { label: 'Install' },
  { label: 'LLM' },
  { label: 'Channel' },
  { label: 'Complete' },
]

export default function Setup(): React.ReactElement {
  const [currentStep, setCurrentStep] = useState(0)
  const [stepReady, setStepReady] = useState<boolean[]>([false, false, false, false, true])
  const [envData, setEnvData] = useState<EnvironmentCheck | null>(null)

  // Resume from last completed step on mount
  useEffect(() => {
    window.easyclaw?.lifecycle
      .status()
      .then((res: { ok: boolean; data?: unknown }) => {
        if (res.ok) {
          const data = res.data as { progress?: { completedSteps?: number[] } }
          const completed = data.progress?.completedSteps
          if (completed && completed.length > 0) {
            const maxCompleted = Math.max(...completed)
            // Resume to the step after the last completed one
            const resumeStep = Math.min(maxCompleted + 1, STEPS.length - 1)
            setCurrentStep(resumeStep)
          }
        }
      })
      .catch(() => {})
  }, [])

  const updateStepReady = useCallback((step: number, ready: boolean) => {
    setStepReady((prev) => {
      const next = [...prev]
      next[step] = ready
      return next
    })
  }, [])

  const handleEnvReady = useCallback(
    (ready: boolean) => updateStepReady(0, ready),
    [updateStepReady],
  )

  const handleInstallReady = useCallback(
    (ready: boolean) => updateStepReady(1, ready),
    [updateStepReady],
  )

  const handleLlmReady = useCallback(
    (ready: boolean) => updateStepReady(2, ready),
    [updateStepReady],
  )

  const handleChannelReady = useCallback(
    (ready: boolean) => updateStepReady(3, ready),
    [updateStepReady],
  )

  const handleEnvData = useCallback((data: EnvironmentCheck) => {
    setEnvData(data)
  }, [])

  const canNext = stepReady[currentStep] ?? false
  const isLastStep = currentStep === STEPS.length - 1
  const isFirstStep = currentStep === 0

  const goNext = useCallback(() => {
    if (canNext && !isLastStep) {
      setCurrentStep((s) => s + 1)
    }
  }, [canNext, isLastStep])

  const goPrev = useCallback(() => {
    if (!isFirstStep) {
      setCurrentStep((s) => s - 1)
    }
  }, [isFirstStep])

  const renderStep = (): React.ReactElement => {
    switch (currentStep) {
      case 0:
        return <StepEnvCheck onReady={handleEnvReady} onEnvData={handleEnvData} />
      case 1:
        return (
          <StepInstall
            openclawDetected={envData?.openclaw.exists ?? false}
            onReady={handleInstallReady}
          />
        )
      case 2:
        return <StepLlm onReady={handleLlmReady} />
      case 3:
        return <StepChannel onReady={handleChannelReady} />
      case 4:
        return <StepComplete completedSteps={stepReady.slice(0, 4)} />
      default:
        return <div />
    }
  }

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: 'var(--color-bg-canvas)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Step progress indicator */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '32px 24px 24px',
          gap: '0',
        }}
      >
        {STEPS.map((step, i) => {
          const isActive = i === currentStep
          const isCompleted = i < currentStep
          const circleColor = isActive
            ? 'var(--color-accent)'
            : isCompleted
              ? 'var(--color-success)'
              : 'var(--color-border-subtle)'
          const textColor = isActive ? '#fff' : isCompleted ? 'var(--color-success)' : '#888'

          return (
            <div key={step.label} style={{ display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  minWidth: '80px',
                }}
              >
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    backgroundColor: circleColor,
                    color: isActive || isCompleted ? '#fff' : '#888',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '14px',
                    fontWeight: 600,
                    border: isActive ? '2px solid var(--color-accent)' : '2px solid transparent',
                  }}
                >
                  {isCompleted ? '\u2713' : i + 1}
                </div>
                <span
                  style={{
                    color: textColor,
                    fontSize: '12px',
                    fontWeight: isActive ? 600 : 400,
                  }}
                >
                  {step.label}
                </span>
              </div>

              {/* Connector line between steps */}
              {i < STEPS.length - 1 && (
                <div
                  style={{
                    width: '48px',
                    height: '2px',
                    backgroundColor: i < currentStep ? 'var(--color-success)' : 'var(--color-border-subtle)',
                    marginBottom: '22px',
                  }}
                />
              )}
            </div>
          )
        })}
      </div>

      {/* Step content */}
      <div
        style={{
          flex: 1,
          padding: '0 32px 24px',
          maxWidth: '720px',
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {renderStep()}
      </div>

      {/* Navigation buttons */}
      {!isLastStep && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '16px 32px 32px',
            maxWidth: '720px',
            width: '100%',
            margin: '0 auto',
            boxSizing: 'border-box',
          }}
        >
          <button
            onClick={goPrev}
            disabled={isFirstStep}
            style={{
              padding: '10px 20px',
              backgroundColor: isFirstStep ? 'var(--color-bg-elevated)' : 'var(--color-border-subtle)',
              color: isFirstStep ? '#888' : '#e0e0e0',
              border: 'none',
              borderRadius: '6px',
              cursor: isFirstStep ? 'not-allowed' : 'pointer',
              opacity: isFirstStep ? 0.5 : 1,
              fontSize: '14px',
            }}
          >
            Previous
          </button>

          <button
            onClick={goNext}
            disabled={!canNext}
            style={{
              padding: '10px 20px',
              backgroundColor: canNext ? 'var(--color-accent)' : 'var(--color-border-subtle)',
              color: 'var(--color-text-primary)',
              border: 'none',
              borderRadius: '6px',
              cursor: canNext ? 'pointer' : 'not-allowed',
              opacity: canNext ? 1 : 0.5,
              fontSize: '14px',
            }}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}
