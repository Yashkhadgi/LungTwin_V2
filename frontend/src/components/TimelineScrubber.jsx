import { useEffect, useRef, useState } from 'react'

const BLOCK_COLORS = {
  radiation:     '#3B82F6',
  chemo:         '#F59E0B',
  immunotherapy: '#10B981',
  surgery:       '#8B5CF6',
}

const BLOCK_LABELS = {
  radiation:     'Radiation',
  chemo:         'Chemo',
  immunotherapy: 'Immuno',
  surgery:       'Surgery',
}

export default function TimelineScrubber({
  currentDay,
  maxDay = 90,
  onChange,
  playing,
  onPlayPause,
  treatmentEnd = 42,
  blocks = null,
  simulationData = null,
}) {
  const trackRef = useRef()
  const [dragging, setDragging] = useState(false)

  const pct = (currentDay / maxDay) * 100
  const treatmentPct = (treatmentEnd / maxDay) * 100

  const handleTrackClick = (e) => {
    if (!trackRef.current) return
    const rect = trackRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left
    const ratio = Math.max(0, Math.min(1, x / rect.width))
    onChange(Math.round(ratio * maxDay))
  }

  const milestones = [0, 15, 30, 45, 60, 75, 90].filter(d => d <= maxDay)

  // Determine which blocks are active at current day
  const activeBlocks = blocks
    ? blocks.filter(b => currentDay >= b.start_day && currentDay <= b.end_day)
    : []

  // Get tests due today from simulation data
  const testsDue = simulationData?.[currentDay]?.tests_due || []

  return (
    <div style={{ padding: '16px 0' }}>
      {/* Day counter */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            onClick={onPlayPause}
            style={{
              width: 36, height: 36,
              background: playing ? 'rgba(33,150,243,0.15)' : 'rgba(33,150,243,0.08)',
              border: '1px solid #2A3A4E',
              borderRadius: '50%', cursor: 'pointer',
              color: '#2196F3', fontSize: 14,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all 0.2s',
            }}
          >
            {playing ? '⏸' : '▶'}
          </button>
          <div style={{
            fontFamily: 'var(--font-heading)', fontSize: 26, fontWeight: 700,
            color: '#E8EDF2', letterSpacing: 1,
          }}>
            DAY {String(currentDay).padStart(3, '0')}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {activeBlocks.length > 0 ? (
            activeBlocks.map((b, i) => (
              <span key={i} style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '4px 10px', borderRadius: 20,
                background: `${BLOCK_COLORS[b.treatment_type]}20`,
                color: BLOCK_COLORS[b.treatment_type],
                fontFamily: 'var(--font-heading)', fontSize: 11,
                fontWeight: 700, letterSpacing: 0.3,
              }}>
                ⚡ {BLOCK_LABELS[b.treatment_type] || b.treatment_type}
              </span>
            ))
          ) : (
            currentDay <= treatmentEnd ? (
              <span className="badge badge-amber">⚡ IN TREATMENT</span>
            ) : (
              <span className="badge badge-blue">◎ POST-TREATMENT</span>
            )
          )}
          <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: '#64748B' }}>
            / {maxDay} days
          </span>
        </div>
      </div>

      {/* Track */}
      <div
        ref={trackRef}
        onClick={handleTrackClick}
        style={{
          position: 'relative', height: 8,
          background: '#233548', borderRadius: 4,
          cursor: 'pointer', userSelect: 'none',
        }}
      >
        {/* Treatment window highlight */}
        <div style={{
          position: 'absolute', left: 0, top: 0, height: '100%',
          width: `${treatmentPct}%`,
          background: 'rgba(245,158,11,0.15)',
          borderRadius: '4px 0 0 4px',
        }} />

        {/* Progress fill */}
        <div style={{
          position: 'absolute', left: 0, top: 0, height: '100%',
          width: `${pct}%`,
          background: '#2196F3',
          borderRadius: 4,
          transition: dragging ? 'none' : 'width 0.2s',
        }} />

        {/* Thumb */}
        <div style={{
          position: 'absolute', top: '50%',
          left: `${pct}%`, transform: 'translate(-50%, -50%)',
          width: 14, height: 14, borderRadius: '50%',
          background: '#2196F3',
          border: '2px solid #FFFFFF',
          transition: dragging ? 'none' : 'left 0.2s',
          cursor: 'grab',
          zIndex: 2,
        }} />
      </div>

      {/* Milestone labels */}
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        marginTop: 6, paddingTop: 4,
      }}>
        {milestones.map(d => (
          <button
            key={d}
            onClick={() => onChange(d)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontFamily: 'var(--font-data)', fontSize: 10,
              color: currentDay === d ? '#2196F3' : '#475569',
              padding: '2px 4px',
              transition: 'color 0.15s',
            }}
          >
            {d}
          </button>
        ))}
      </div>

      {/* ── Treatment Track (mini Gantt) ── */}
      {blocks && blocks.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{
            fontSize: 10, color: '#475569', fontWeight: 600,
            fontFamily: 'var(--font-data)', marginBottom: 6,
            textTransform: 'uppercase', letterSpacing: 0.5,
          }}>
            Active Treatments
          </div>
          <div style={{ position: 'relative', height: blocks.length * 18 + 4 }}>
            {blocks.map((block, idx) => {
              const leftPct = (block.start_day / maxDay) * 100
              const widthPct = Math.max(((block.end_day - block.start_day) / maxDay) * 100, 1)
              const color = BLOCK_COLORS[block.treatment_type] || '#888'
              const isActive = currentDay >= block.start_day && currentDay <= block.end_day

              return (
                <div key={block.id || idx} style={{
                  position: 'absolute',
                  top: idx * 18 + 2,
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  height: 14,
                  background: isActive ? color : `${color}60`,
                  borderRadius: 4,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background 0.3s',
                  border: isActive ? `1px solid ${color}` : '1px solid transparent',
                }}>
                  <span style={{
                    fontSize: 8, fontWeight: 700, color: 'white',
                    whiteSpace: 'nowrap', overflow: 'hidden',
                    textOverflow: 'ellipsis', padding: '0 4px',
                  }}>
                    {BLOCK_LABELS[block.treatment_type]}
                  </span>
                </div>
              )
            })}
            {/* Current day marker */}
            <div style={{
              position: 'absolute', top: 0, bottom: 0,
              left: `${pct}%`, width: 1,
              background: 'rgba(255,255,255,0.4)',
            }} />
          </div>
        </div>
      )}

      {/* ── Clinical Tests Due Today Badges ── */}
      {testsDue.length > 0 && (
        <div style={{
          marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap',
        }}>
          {testsDue.map((test, i) => (
            <span key={i} style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              padding: '4px 10px', borderRadius: 20,
              background: 'rgba(245,158,11,0.12)',
              color: '#F59E0B',
              fontFamily: 'var(--font-data)', fontSize: 10,
              fontWeight: 700,
            }}>
              📋 {test}
            </span>
          ))}
        </div>
      )}

      {/* Legend */}
      <div style={{ display: 'flex', gap: 16, marginTop: 10, flexWrap: 'wrap' }}>
        {blocks ? blocks.map(b => (
          <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 10, height: 6, background: BLOCK_COLORS[b.treatment_type], borderRadius: 2 }} />
            <span style={{ fontFamily: 'var(--font-data)', fontSize: 10, color: '#64748B' }}>
              {BLOCK_LABELS[b.treatment_type]} (D{b.start_day}-{b.end_day})
            </span>
          </div>
        )) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 20, height: 4, background: 'rgba(245,158,11,0.4)', borderRadius: 2 }} />
              <span style={{ fontFamily: 'var(--font-data)', fontSize: 10, color: '#64748B' }}>
                treatment window
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
