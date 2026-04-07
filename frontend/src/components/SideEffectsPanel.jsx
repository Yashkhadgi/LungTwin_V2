import { useState } from 'react'

const EFFECT_META = {
  fatigue:              { label: 'Fatigue',              icon: '😴', color: '#F59E0B' },
  nausea:               { label: 'Nausea',               icon: '🤢', color: '#FF6B35' },
  hair_loss:            { label: 'Hair Loss (Alopecia)', icon: '💆', color: '#A78BFA' },
  immune_drop:          { label: 'Immune Drop',          icon: '🛡️', color: '#EF4444' },
  weight_loss:          { label: 'Weight Loss',          icon: '⚖️', color: '#FB923C' },
  skin_burns:           { label: 'Skin Burns (Dermatitis)', icon: '🔴', color: '#FB923C' },
  skin_damage:          { label: 'Skin Damage',          icon: '🔴', color: '#FB923C' },
  lung_inflammation:    { label: 'Lung Inflammation',    icon: '🫁', color: '#EF4444' },
  lung_fibrosis:        { label: 'Lung Fibrosis',        icon: '🫁', color: '#EF4444' },
  esophagitis:          { label: 'Esophagitis',          icon: '🔥', color: '#F97316' },
  dry_cough:            { label: 'Dry Cough',            icon: '😷', color: '#F97316' },
  auto_immune_reaction: { label: 'Auto-Immune Reaction', icon: '⚡', color: '#A78BFA' },
  immune_reaction:      { label: 'Immune Reaction',      icon: '⚡', color: '#A78BFA' },
  skin_rash:            { label: 'Skin Rash',            icon: '🔴', color: '#FB923C' },
  flu_symptoms:         { label: 'Flu Symptoms',         icon: '🤒', color: '#3B82F6' },
  joint_pain:           { label: 'Joint Pain',           icon: '🦴', color: '#94A3B8' },
  lung_capacity_drop:   { label: 'Lung Capacity Drop',   icon: '🫁', color: '#EF4444' },
  post_op_pain:         { label: 'Post-Op Pain',         icon: '💊', color: '#EF4444' },
  stamina_loss:         { label: 'Stamina Loss',         icon: '🏃', color: '#F59E0B' },
}

const TREATMENT_LABELS = {
  radiation:     'Radiation',
  chemo:         'Chemotherapy',
  immunotherapy: 'Immunotherapy',
  surgery:       'Surgery',
}

const TREATMENT_COLORS = {
  radiation:     '#3B82F6',
  chemo:         '#F59E0B',
  immunotherapy: '#10B981',
  surgery:       '#8B5CF6',
}

function severityLabel(score) {
  if (score < 2)  return { text: 'Minimal',  color: '#22C55E' }
  if (score < 4)  return { text: 'Mild',     color: '#4ADE80' }
  if (score < 6)  return { text: 'Moderate', color: '#F59E0B' }
  if (score < 8)  return { text: 'Severe',   color: '#FF6B35' }
  return               { text: 'Critical',  color: '#EF4444' }
}

function EffectBar({ effectKey, value }) {
  const meta = EFFECT_META[effectKey] || { label: effectKey, icon: '•', color: '#94A3B8' }
  const { text: sev, color: sevColor } = severityLabel(value)
  const barWidth = `${(value / 10) * 100}%`

  return (
    <div style={{
      background: '#1B2A3B',
      border: '1px solid #2A3A4E',
      borderRadius: 8, padding: '10px 12px',
    }}>
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: 6,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 14 }}>{meta.icon}</span>
          <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: '#94A3B8' }}>
            {meta.label}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontFamily: 'var(--font-data)', fontSize: 10,
            color: sevColor, letterSpacing: 0.3,
          }}>{sev}</span>
          <span style={{
            fontFamily: 'var(--font-heading)', fontSize: 16, fontWeight: 700,
            color: meta.color,
          }}>{value.toFixed(1)}</span>
        </div>
      </div>
      <div style={{
        height: 5, background: '#233548',
        borderRadius: 3, overflow: 'hidden',
      }}>
        <div style={{
          height: '100%', width: barWidth,
          background: meta.color,
          borderRadius: 3,
          transition: 'width 0.5s ease',
        }} />
      </div>
    </div>
  )
}


export default function SideEffectsPanel({
  effects = {},
  day = 0,
  perTreatmentEffects = null,
  activeBlocks = null,
  toxicityWarning = false,
  testsDue = [],
}) {
  const [expandedTreatment, setExpandedTreatment] = useState(null)

  const entries = Object.entries(effects).filter(([, v]) => v > 0)
  if (entries.length === 0) {
    return (
      <div style={{
        textAlign: 'center', padding: '32px 16px',
        fontFamily: 'var(--font-data)', fontSize: 12,
        color: '#64748B',
      }}>
        No side effects at Day {day}
      </div>
    )
  }

  const overall = Math.max(...entries.map(([, v]) => v))
  const { text: overallText, color: overallColor } = severityLabel(overall)

  return (
    <div>
      {/* Toxicity warning banner */}
      {(toxicityWarning || overall >= 7) && (
        <div style={{
          padding: '12px 14px', marginBottom: 12,
          background: 'rgba(239,68,68,0.12)',
          border: '1px solid rgba(239,68,68,0.3)',
          borderRadius: 8,
          fontFamily: 'var(--font-data)', fontSize: 12,
          color: '#EF4444', fontWeight: 700,
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          🚨 High toxicity detected — consider reducing dose or pausing treatment
        </div>
      )}

      {/* Overall severity */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: 16, padding: '12px 14px',
        background: '#1B2A3B', borderRadius: 8,
        border: `1px solid ${overallColor}33`,
      }}>
        <div>
          <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B', letterSpacing: 0.3, textTransform: 'uppercase' }}>
            Overall Severity
          </div>
          <div style={{ fontFamily: 'var(--font-heading)', fontSize: 18, fontWeight: 700, color: overallColor, marginTop: 2 }}>
            {overallText}
          </div>
        </div>
        <div style={{
          fontFamily: 'var(--font-heading)', fontSize: 36, fontWeight: 700,
          color: overallColor,
        }}>
          {overall.toFixed(1)}
          <span style={{ fontSize: 14, color: '#64748B', fontWeight: 300 }}>/10</span>
        </div>
      </div>

      {/* Tests due today */}
      {testsDue && testsDue.length > 0 && (
        <div style={{
          marginBottom: 12, padding: '10px 14px',
          background: 'rgba(245,158,11,0.08)',
          border: '1px solid rgba(245,158,11,0.2)',
          borderRadius: 8,
        }}>
          <div style={{
            fontFamily: 'var(--font-data)', fontSize: 10,
            color: '#F59E0B', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: 0.5, marginBottom: 6,
          }}>
            📋 Tests Due Today
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {testsDue.map((test, i) => (
              <span key={i} style={{
                padding: '3px 8px', borderRadius: 6,
                background: 'rgba(245,158,11,0.15)',
                color: '#F59E0B',
                fontFamily: 'var(--font-data)', fontSize: 10,
                fontWeight: 600,
              }}>
                {test}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Combined effects */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {entries
          .sort(([, a], [, b]) => b - a)
          .map(([key, value]) => (
            <EffectBar key={key} effectKey={key} value={value} />
          ))}
      </div>

      {/* Per-treatment breakdown (collapsible) */}
      {perTreatmentEffects && Object.keys(perTreatmentEffects).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{
            fontFamily: 'var(--font-data)', fontSize: 10,
            color: '#64748B', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: 0.5, marginBottom: 8,
          }}>
            Per-Treatment Breakdown
          </div>
          {Object.entries(perTreatmentEffects).map(([tt, fx]) => {
            const isExpanded = expandedTreatment === tt
            const fxEntries = Object.entries(fx || {}).filter(([, v]) => v > 0)
            if (fxEntries.length === 0) return null

            return (
              <div key={tt} style={{ marginBottom: 6 }}>
                <button
                  onClick={() => setExpandedTreatment(isExpanded ? null : tt)}
                  style={{
                    width: '100%', padding: '8px 12px',
                    background: '#1B2A3B', border: '1px solid #2A3A4E',
                    borderRadius: 8, cursor: 'pointer',
                    display: 'flex', justifyContent: 'space-between',
                    alignItems: 'center', transition: 'all 0.2s',
                  }}
                >
                  <span style={{
                    fontFamily: 'var(--font-data)', fontSize: 12,
                    color: TREATMENT_COLORS[tt] || '#94A3B8',
                    fontWeight: 700,
                  }}>
                    {TREATMENT_LABELS[tt] || tt}
                  </span>
                  <span style={{
                    fontFamily: 'var(--font-data)', fontSize: 11,
                    color: '#64748B',
                    transform: isExpanded ? 'rotate(180deg)' : 'rotate(0)',
                    transition: 'transform 0.2s',
                  }}>
                    ▾
                  </span>
                </button>
                {isExpanded && (
                  <div style={{
                    padding: '8px 12px',
                    borderLeft: `3px solid ${TREATMENT_COLORS[tt] || '#94A3B8'}`,
                    marginLeft: 8, marginTop: 4,
                  }}>
                    {fxEntries.sort(([, a], [, b]) => b - a).map(([key, value]) => {
                      const meta = EFFECT_META[key] || { label: key, icon: '•', color: '#94A3B8' }
                      return (
                        <div key={key} style={{
                          display: 'flex', justifyContent: 'space-between',
                          alignItems: 'center', padding: '4px 0',
                          borderBottom: '1px solid #2A3A4E',
                        }}>
                          <span style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#94A3B8' }}>
                            {meta.icon} {meta.label}
                          </span>
                          <span style={{
                            fontFamily: 'var(--font-data)', fontSize: 12,
                            fontWeight: 700, color: meta.color,
                          }}>
                            {value.toFixed(1)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
