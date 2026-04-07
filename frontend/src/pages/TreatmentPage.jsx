import { useState, useEffect } from 'react'
import axios from 'axios'
import DoseConfigurator from '../components/DoseConfigurator'

const API = 'http://localhost:8001'

// ── Treatment types for single mode (keep combined for backward compat) ──
const TREATMENTS = [
  {
    id: 'radiation',
    name: 'Radiation Therapy',
    icon: '☢️',
    desc: 'SBRT / IMRT targeting tumor. Curative intent for early-stage NSCLC.',
    color: '#3B82F6',
    defaultParams: { dose_gy: 60, fractions: 30, duration_weeks: 6 },
  },
  {
    id: 'chemo',
    name: 'Chemotherapy',
    icon: '💊',
    desc: 'Systemic cytotoxic agents. Platinum-based doublet for NSCLC.',
    color: '#F59E0B',
    defaultParams: { drug: 'carboplatin', dose_mgm2: 75, cycles: 4 },
  },
  {
    id: 'immunotherapy',
    name: 'Immunotherapy',
    icon: '🧬',
    desc: 'PD-1/PD-L1 checkpoint inhibitor. Generally well-tolerated.',
    color: '#10B981',
    defaultParams: { agent: 'pembrolizumab', frequency: 'every_3_weeks' },
  },
  {
    id: 'surgery',
    name: 'Surgical Intervention',
    icon: '🔪',
    desc: 'Physical removal of tumor. Lobectomy or Pneumonectomy for localized cancer.',
    color: '#8B5CF6',
    defaultParams: { procedure: 'lobectomy' },
  },
]

// ── Colors for multi-schedule blocks ──
const BLOCK_COLORS = {
  radiation:     '#3B82F6',
  chemo:         '#F59E0B',
  immunotherapy: '#10B981',
  surgery:       '#8B5CF6',
}

// ── Frequency options per treatment type ──
const FREQUENCY_OPTIONS = {
  radiation:     [{ value: '5_days_week', label: 'Daily (5 days/week)' }],
  chemo:         [{ value: 'every_21_days', label: 'Every 21 days (1 cycle)' }],
  immunotherapy: [
    { value: 'every_3_weeks', label: 'Every 3 weeks' },
    { value: 'every_6_weeks', label: 'Every 6 weeks' },
  ],
  surgery:       [{ value: 'one_time', label: 'One-time event' }],
}

// ── Clinical testing notes (from medical context) ──
const CLINICAL_NOTES = {
  radiation: {
    icon: '📋',
    title: 'Clinical Testing Required',
    tests: [
      'Weekly CT scan — verify tumor position for beam targeting',
      'Skin assessment — monitor for radiation dermatitis',
      'Respiratory rate monitoring — watch for pneumonitis',
    ],
    sideEffects: 'Skin burns, dry cough, lung inflammation, esophagitis, fatigue',
  },
  chemo: {
    icon: '🩸',
    title: 'Clinical Testing Required',
    tests: [
      'CBC (Complete Blood Count) before each cycle',
      'KFT/LFT — kidney and liver function tests',
      'Weight measurement — monitor for weight loss',
    ],
    sideEffects: 'Hair loss, immune crash, severe nausea, weight loss, extreme fatigue',
  },
  immunotherapy: {
    icon: '🧪',
    title: 'Clinical Testing Required',
    tests: [
      'NGS / Genetic testing — baseline mutation profiling',
      'PD-L1 protein level assessment',
      'Regular thyroid and organ inflammation panels',
    ],
    sideEffects: 'Auto-immune reactions, severe skin rash, flu-like symptoms, fatigue',
  },
  surgery: {
    icon: '🏥',
    title: 'Pre-Operative Testing Required',
    tests: [
      'PFTs (Pulmonary Function Tests) — lung capacity',
      'Cardiac clearance — ECG / Echocardiogram',
      'Post-op vitals monitoring (14+ days)',
    ],
    sideEffects: 'Permanent lung capacity drop, post-op pain, reduced stamina',
  },
}

const RESPONSE_BARS = [
  { key: 'major_response',   label: 'Major Response',   color: '#22C55E' },
  { key: 'partial_response', label: 'Partial Response',  color: '#3B82F6' },
  { key: 'stable',           label: 'Stable Disease',    color: '#F59E0B' },
  { key: 'progression',      label: 'Progression',       color: '#EF4444' },
]


export default function TreatmentPage({ patient, onSimulate }) {
  // ── Single-mode state ──
  const [selected, setSelected]       = useState(null)
  const [params, setParams]           = useState({})
  const [running, setRunning]         = useState(false)
  const [error, setError]             = useState(null)
  const [responseProbs, setResponseProbs] = useState(null)
  const [loadingResponse, setLoadingResponse] = useState(false)

  // ── Mode toggle ──
  const [mode, setMode] = useState('single')

  // ── Multi-mode state ──
  const [blocks, setBlocks] = useState([
    { id: 1, treatment_type: 'radiation', start_day: 0, end_day: 42,
      frequency: '5_days_week', params: { dose_gy: 60, fractions: 30, duration_weeks: 6 } }
  ])
  const [hoveredBlock, setHoveredBlock] = useState(null)

  // Fetch treatment response probabilities (single mode)
  useEffect(() => {
    if (!selected) return
    setResponseProbs(null)
    setLoadingResponse(true)
    axios.post(`${API}/treatment-response`, {
      patient_id:     patient.patient_id,
      treatment_type: selected,
      volume_cm3:     patient.volume_cm3,
      stage:          patient.stage,
    })
      .then(r => setResponseProbs(r.data.probabilities))
      .catch(() => setResponseProbs(null))
      .finally(() => setLoadingResponse(false))
  }, [selected])

  const handleSelect = (t) => {
    setSelected(t.id)
    setParams(t.defaultParams)
    setError(null)
  }

  // ── Single-mode simulate ──
  const handleRun = async () => {
    if (!selected) return
    setRunning(true)
    setError(null)
    try {
      const res = await axios.post(`${API}/simulate`, {
        patient_id:     patient.patient_id,
        treatment_type: selected,
        params,
        days:           90,
      })
      onSimulate(selected, params, res.data.timeline, null)
    } catch (e) {
      setError(e.response?.data?.detail || e.message)
    } finally {
      setRunning(false)
    }
  }

  // ── Multi-mode helpers ──
  const addBlock = () => {
    if (blocks.length >= 4) return
    const nextType = ['chemo', 'immunotherapy', 'surgery', 'radiation'][blocks.length % 4]
    const lastEnd = blocks[blocks.length - 1]?.end_day || 0
    const freq = FREQUENCY_OPTIONS[nextType]?.[0]?.value || 'daily'
    const defaultP = TREATMENTS.find(t => t.id === nextType)?.defaultParams || {}
    setBlocks(prev => [...prev, {
      id: Date.now(),
      treatment_type: nextType,
      start_day: lastEnd + 1,
      end_day: Math.min(lastEnd + 28, 90),
      frequency: freq,
      params: { ...defaultP },
    }])
  }

  const removeBlock = (id) => setBlocks(prev => prev.filter(b => b.id !== id))

  const updateBlock = (id, field, value) => {
    setBlocks(prev => prev.map(b => {
      if (b.id !== id) return b
      const updated = { ...b, [field]: value }
      // Auto-set frequency when treatment type changes
      if (field === 'treatment_type') {
        updated.frequency = FREQUENCY_OPTIONS[value]?.[0]?.value || 'daily'
        updated.params = TREATMENTS.find(t => t.id === value)?.defaultParams || {}
        // Surgery defaults to one-time
        if (value === 'surgery') {
          updated.end_day = updated.start_day
        }
      }
      return updated
    }))
  }

  // Check if surgery overlaps with other blocks
  const hasSurgeryOverlap = () => {
    const surgeryBlocks = blocks.filter(b => b.treatment_type === 'surgery')
    const otherBlocks = blocks.filter(b => b.treatment_type !== 'surgery')
    for (const sb of surgeryBlocks) {
      for (const ob of otherBlocks) {
        if (sb.start_day >= ob.start_day && sb.start_day <= ob.end_day) return true
        if (sb.end_day >= ob.start_day && sb.end_day <= ob.end_day) return true
      }
    }
    return false
  }

  // ── Multi-mode simulate ──
  const handleRunMulti = async () => {
    setRunning(true)
    setError(null)
    try {
      const res = await axios.post(`${API}/simulate-multi`, {
        patient_id: patient.patient_id,
        blocks: blocks.map(b => ({
          treatment_type: b.treatment_type,
          start_day: b.start_day,
          end_day: b.end_day,
          frequency: b.frequency,
          params: b.params,
        })),
        total_days: 90,
      })
      onSimulate('multi-schedule', {}, res.data.timeline, blocks)
    } catch (e) {
      setError(e.response?.data?.detail || e.message)
    } finally {
      setRunning(false)
    }
  }

  const selectedMeta = TREATMENTS.find(t => t.id === selected)
  const surgeryWarning = hasSurgeryOverlap()

  return (
    <div className="page-content page-enter">
      <div className="section-heading">Treatment Configuration</div>
      <div className="section-sub">
        Select treatment modality and configure parameters for <strong style={{ color: 'var(--accent)' }}>{patient.patient_id}</strong>
        &nbsp;·&nbsp;GTV {patient.volume_cm3} cm³ &nbsp;·&nbsp; {patient.stage} stage
      </div>

      {/* ── Mode toggle ── */}
      <div style={{
        display: 'flex', gap: 0, marginBottom: 24,
        background: 'rgba(0,0,0,0.04)',
        borderRadius: 12, padding: 4, width: 'fit-content'
      }}>
        {['single', 'multi'].map(m => (
          <button key={m} onClick={() => setMode(m)} style={{
            padding: '8px 20px', borderRadius: 9,
            border: 'none', cursor: 'pointer',
            fontFamily: 'Plus Jakarta Sans, sans-serif',
            fontWeight: 600, fontSize: 13,
            background: mode === m ? '#2563eb' : 'transparent',
            color: mode === m ? 'white' : '#94a3b8',
            transition: 'all 0.2s'
          }}>
            {m === 'single' ? '⚡ Single Treatment' : '📅 Multi-Schedule'}
          </button>
        ))}
      </div>

      {/* ════════════════════════════════════════════════════════════════════════
           SINGLE MODE — existing UI
         ════════════════════════════════════════════════════════════════════════ */}
      {mode === 'single' && (
        <>
          {/* Treatment selection cards */}
          <div className="treatment-grid" style={{ marginBottom: 28 }}>
            {TREATMENTS.map(t => (
              <div
                key={t.id}
                className={`treatment-card ${selected === t.id ? 'selected' : ''}`}
                onClick={() => handleSelect(t)}
                style={{
                  borderColor: selected === t.id ? t.color : undefined,
                }}
              >
                <div className="treatment-card-icon">{t.icon}</div>
                <div className="treatment-card-name" style={{ color: selected === t.id ? t.color : undefined }}>
                  {t.name}
                </div>
                <div className="treatment-card-desc">{t.desc}</div>
                {selected === t.id && (
                  <div style={{
                    position: 'absolute', top: 10, right: 10,
                    width: 20, height: 20, borderRadius: '50%',
                    background: t.color, display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: 11, color: '#FFF',
                  }}>✓</div>
                )}
              </div>
            ))}
          </div>

          {/* Dose configurator */}
          {selected && (
            <div className="grid-2 gap-24" style={{ alignItems: 'start', marginBottom: 24 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div className="panel">
                  <div className="panel-title" style={{ color: selectedMeta?.color }}>
                    Configure Parameters
                  </div>
                  <DoseConfigurator
                    treatment={selected}
                    params={params}
                    onChange={setParams}
                  />
                </div>

                {/* Response Probability Panel */}
                <div className="panel">
                  <div className="panel-title">Response Probability</div>
                  {loadingResponse ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0' }}>
                      <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)' }}>
                        Calculating probabilities…
                      </span>
                    </div>
                  ) : responseProbs ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {RESPONSE_BARS.map(({ key, label, color }) => {
                        const pct = Math.round((responseProbs[key] || 0) * 100)
                        return (
                          <div key={key}>
                            <div style={{
                              display: 'flex', justifyContent: 'space-between',
                              marginBottom: 5,
                            }}>
                              <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', letterSpacing: 0.3 }}>
                                {label}
                              </span>
                              <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, fontWeight: 700, color }}>
                                {pct}%
                              </span>
                            </div>
                            <div style={{
                              height: 8, background: 'var(--bg-hover)',
                              borderRadius: 4, overflow: 'hidden',
                            }}>
                              <div style={{
                                height: '100%', width: `${pct}%`,
                                background: color, borderRadius: 4,
                                transition: 'width 0.8s cubic-bezier(0.4,0,0.2,1)',
                              }} />
                            </div>
                          </div>
                        )
                      })}
                      <div style={{
                        fontFamily: 'var(--font-data)', fontSize: 10,
                        color: 'var(--text-dim)', marginTop: 4, fontStyle: 'italic',
                      }}>
                        Based on clinical stage and tumor volume — statistical model
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>
                      Response data unavailable
                    </div>
                  )}
                </div>
              </div>

              <div className="panel">
                <div className="panel-title">Parameter Summary</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                  {Object.entries(params).map(([k, v]) => (
                    <div key={k} style={{
                      display: 'flex', justifyContent: 'space-between',
                      padding: '10px 12px', background: 'var(--bg-hover)',
                      borderRadius: 6, border: '1px solid var(--border)',
                    }}>
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', letterSpacing: 0.3 }}>
                        {k.replace(/_/g, ' ')}
                      </span>
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {typeof v === 'number' ? v.toFixed(1) : v}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Clinical note */}
                {selected && CLINICAL_NOTES[selected] && (
                  <div style={{
                    padding: '14px 16px', background: 'var(--accent-light)',
                    border: '1px solid var(--border)', borderRadius: 8,
                    marginBottom: 16, fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6,
                  }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                      {CLINICAL_NOTES[selected].icon} {CLINICAL_NOTES[selected].title}
                    </div>
                    {CLINICAL_NOTES[selected].tests.map((t, i) => (
                      <div key={i} style={{ paddingLeft: 8 }}>• {t}</div>
                    ))}
                    <div style={{ marginTop: 8, color: '#ef4444', fontWeight: 600 }}>
                      ⚠ Expected side effects: {CLINICAL_NOTES[selected].sideEffects}
                    </div>
                  </div>
                )}

                {error && (
                  <div style={{
                    padding: '12px 14px', background: 'rgba(239,68,68,0.08)',
                    border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8,
                    marginBottom: 12, fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--red)',
                  }}>
                    ⚠ {error}
                  </div>
                )}

                <button
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={handleRun}
                  disabled={running}
                >
                  {running ? (
                    <><span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> Running Simulation…</>
                  ) : (
                    '▶ Run Simulation'
                  )}
                </button>
              </div>
            </div>
          )}

          {!selected && (
            <div style={{
              textAlign: 'center', padding: '40px',
              color: 'var(--text-muted)', fontFamily: 'var(--font-data)',
              fontSize: 13,
            }}>
              ↑ Select a treatment to configure parameters
            </div>
          )}
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
           MULTI-SCHEDULE MODE
         ════════════════════════════════════════════════════════════════════════ */}
      {mode === 'multi' && (
        <div>
          {/* Surgery overlap warning */}
          {surgeryWarning && (
            <div style={{
              padding: '14px 18px', marginBottom: 20,
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.3)',
              borderRadius: 12,
              fontFamily: 'var(--font-data)', fontSize: 13,
              color: '#ef4444', fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 10,
            }}>
              ⚠️ Surgery cannot run concurrently with other treatments. Please adjust the schedule to avoid overlap.
            </div>
          )}

          {/* Treatment block cards */}
          {blocks.map((block, idx) => {
            const color = BLOCK_COLORS[block.treatment_type] || '#888'
            const note = CLINICAL_NOTES[block.treatment_type]
            const freqOpts = FREQUENCY_OPTIONS[block.treatment_type] || []

            return (
              <div key={block.id} style={{
                background: 'rgba(255,255,255,0.7)',
                backdropFilter: 'blur(14px)',
                border: `1px solid ${color}30`,
                borderLeft: `5px solid ${color}`,
                borderRadius: 16, padding: 24, marginBottom: 16,
                transition: 'all 0.3s',
                boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
              }}>
                {/* Block header */}
                <div style={{
                  display: 'flex', justifyContent: 'space-between',
                  alignItems: 'center', marginBottom: 18
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: 10,
                      background: `${color}15`, display: 'flex',
                      alignItems: 'center', justifyContent: 'center',
                      fontSize: 16,
                    }}>
                      {TREATMENTS.find(t => t.id === block.treatment_type)?.icon || '💉'}
                    </div>
                    <div>
                      <div style={{
                        fontWeight: 800, fontSize: 15,
                        fontFamily: 'Plus Jakarta Sans, sans-serif',
                        color: color,
                      }}>
                        Block {idx + 1}
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 500 }}>
                        Day {block.start_day} → Day {block.end_day}
                        {block.treatment_type !== 'surgery' && ` · ${block.end_day - block.start_day} days`}
                      </div>
                    </div>
                  </div>
                  <button onClick={() => removeBlock(block.id)}
                    style={{
                      background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                      borderRadius: 8, width: 32, height: 32,
                      color: '#ef4444', cursor: 'pointer',
                      fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center',
                      transition: 'all 0.2s',
                    }}>×</button>
                </div>

                {/* Block controls grid */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: block.treatment_type === 'surgery' ? '1fr 1fr 1fr' : '1fr 1fr 1fr 1fr',
                  gap: 14
                }}>
                  {/* Treatment type */}
                  <div>
                    <label style={labelStyle}>Treatment Type</label>
                    <select
                      value={block.treatment_type}
                      onChange={e => updateBlock(block.id, 'treatment_type', e.target.value)}
                      style={inputStyle}
                    >
                      <option value="radiation">☢️ Radiation</option>
                      <option value="chemo">💊 Chemotherapy</option>
                      <option value="immunotherapy">🧬 Immunotherapy</option>
                      <option value="surgery">🔪 Surgery</option>
                    </select>
                  </div>

                  {/* Start day */}
                  <div>
                    <label style={labelStyle}>Start Day</label>
                    <input type="number" min={0} max={89}
                      value={block.start_day}
                      onChange={e => updateBlock(block.id, 'start_day', Number(e.target.value))}
                      style={inputStyle}
                    />
                  </div>

                  {/* End day (hidden for surgery, auto-set to start_day) */}
                  {block.treatment_type !== 'surgery' && (
                    <div>
                      <label style={labelStyle}>End Day</label>
                      <input type="number" min={block.start_day + 1} max={90}
                        value={block.end_day}
                        onChange={e => updateBlock(block.id, 'end_day', Number(e.target.value))}
                        style={inputStyle}
                      />
                    </div>
                  )}

                  {/* Frequency */}
                  <div>
                    <label style={labelStyle}>Session Frequency</label>
                    <select
                      value={block.frequency}
                      onChange={e => updateBlock(block.id, 'frequency', e.target.value)}
                      style={inputStyle}
                      disabled={freqOpts.length <= 1}
                    >
                      {freqOpts.map(f => (
                        <option key={f.value} value={f.value}>{f.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Clinical testing note */}
                {note && (
                  <div style={{
                    marginTop: 14, padding: '12px 16px',
                    background: `${color}08`,
                    border: `1px solid ${color}18`,
                    borderRadius: 10, fontSize: 12,
                    color: '#64748b', lineHeight: 1.7,
                  }}>
                    <div style={{ fontWeight: 700, color: color, marginBottom: 4, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      {note.icon} {note.title}
                    </div>
                    {note.tests.map((t, i) => (
                      <div key={i} style={{ paddingLeft: 4 }}>• {t}</div>
                    ))}
                    <div style={{ marginTop: 6, color: '#ef4444', fontWeight: 600, fontSize: 11 }}>
                      ⚠ {note.sideEffects}
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {/* Add block button */}
          <button
            onClick={addBlock}
            disabled={blocks.length >= 4}
            style={{
              width: '100%', padding: '14px',
              background: blocks.length >= 4 ? '#f1f5f9' : 'rgba(37,99,235,0.06)',
              border: `2px dashed ${blocks.length >= 4 ? '#e2e8f0' : 'rgba(37,99,235,0.2)'}`,
              borderRadius: 14,
              color: blocks.length >= 4 ? '#94a3b8' : '#2563eb',
              fontWeight: 700, fontSize: 13, cursor: blocks.length >= 4 ? 'not-allowed' : 'pointer',
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              marginBottom: 24, transition: 'all 0.2s',
            }}
          >
            {blocks.length >= 4 ? '✓ Maximum 4 treatment blocks reached' : '+ Add Treatment Block'}
          </button>

          {/* ── GANTT TIMELINE ── */}
          <div style={{
            background: 'rgba(255,255,255,0.7)',
            backdropFilter: 'blur(14px)',
            border: '1px solid rgba(255,255,255,0.4)',
            borderRadius: 20, padding: 24, marginBottom: 24,
            boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
          }}>
            <div style={{
              fontSize: 11, color: '#94a3b8', fontWeight: 700,
              textTransform: 'uppercase', letterSpacing: 0.8,
              marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <div style={{ width: 4, height: 16, background: '#2563eb', borderRadius: 4 }} />
              Treatment Timeline (90 days)
            </div>

            {/* Day markers */}
            <div style={{ position: 'relative', marginBottom: 8 }}>
              <div style={{
                display: 'flex', justifyContent: 'space-between',
                fontSize: 9, color: '#94a3b8', fontWeight: 600,
                fontFamily: 'var(--font-data)',
                paddingLeft: 100, paddingRight: 4,
              }}>
                {[0, 15, 30, 45, 60, 75, 90].map(d => (
                  <span key={d}>D{d}</span>
                ))}
              </div>
            </div>

            {/* Gantt rows — one per block */}
            {blocks.map((block, idx) => {
              const color = BLOCK_COLORS[block.treatment_type] || '#888'
              const leftPct = (block.start_day / 90) * 100
              const widthPct = Math.max(((block.end_day - block.start_day) / 90) * 100, 1.1)
              const treatmentName = TREATMENTS.find(t => t.id === block.treatment_type)?.name || block.treatment_type
              const isHovered = hoveredBlock === block.id

              return (
                <div key={block.id} style={{
                  display: 'flex', alignItems: 'center', gap: 0,
                  marginBottom: 6, height: 36,
                }}>
                  {/* Row label */}
                  <div style={{
                    width: 100, flexShrink: 0,
                    fontSize: 11, fontWeight: 600, color: color,
                    fontFamily: 'var(--font-data)',
                    overflow: 'hidden', textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}>
                    {TREATMENTS.find(t => t.id === block.treatment_type)?.icon}{' '}
                    {block.treatment_type === 'surgery' ? 'Surgery' :
                     block.treatment_type === 'chemo' ? 'Chemo' :
                     block.treatment_type === 'radiation' ? 'Radiation' :
                     'Immuno'}
                  </div>

                  {/* Track */}
                  <div style={{
                    flex: 1, position: 'relative', height: '100%',
                    background: '#f1f5f9', borderRadius: 6,
                    overflow: 'hidden',
                  }}>
                    {/* Block bar */}
                    <div
                      onMouseEnter={() => setHoveredBlock(block.id)}
                      onMouseLeave={() => setHoveredBlock(null)}
                      style={{
                        position: 'absolute',
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        top: 4, bottom: 4,
                        background: `linear-gradient(135deg, ${color}, ${color}cc)`,
                        borderRadius: 5,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        transform: isHovered ? 'scaleY(1.15)' : 'scaleY(1)',
                        boxShadow: isHovered ? `0 4px 12px ${color}40` : 'none',
                      }}
                    >
                      <span style={{
                        fontSize: 10, fontWeight: 700, color: 'white',
                        whiteSpace: 'nowrap', overflow: 'hidden',
                        textOverflow: 'ellipsis', padding: '0 6px',
                        textShadow: '0 1px 2px rgba(0,0,0,0.3)',
                      }}>
                        {block.treatment_type === 'surgery' ? 'Surgery' :
                         `D${block.start_day}-${block.end_day}`}
                      </span>
                    </div>

                    {/* Hover tooltip */}
                    {isHovered && (
                      <div style={{
                        position: 'absolute',
                        left: `${leftPct + widthPct / 2}%`,
                        bottom: '100%',
                        transform: 'translateX(-50%)',
                        marginBottom: 6,
                        background: '#1e293b',
                        color: 'white',
                        padding: '8px 12px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontFamily: 'var(--font-data)',
                        whiteSpace: 'nowrap',
                        zIndex: 100,
                        boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
                        pointerEvents: 'none',
                      }}>
                        <div style={{ fontWeight: 700, marginBottom: 2 }}>{treatmentName}</div>
                        <div>Day {block.start_day} → Day {block.end_day}</div>
                        <div style={{ color: '#94a3b8' }}>
                          {FREQUENCY_OPTIONS[block.treatment_type]?.find(f => f.value === block.frequency)?.label || block.frequency}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}

            {/* Today marker legend */}
            <div style={{
              display: 'flex', gap: 16, marginTop: 12,
              paddingLeft: 100,
            }}>
              {blocks.map(b => (
                <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{
                    width: 10, height: 10, borderRadius: 3,
                    background: BLOCK_COLORS[b.treatment_type] || '#888',
                  }} />
                  <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600, fontFamily: 'var(--font-data)' }}>
                    {TREATMENTS.find(t => t.id === b.treatment_type)?.name}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Error display */}
          {error && (
            <div style={{
              padding: '12px 14px', background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8,
              marginBottom: 12, fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--red)',
            }}>
              ⚠ {error}
            </div>
          )}

          {/* Run multi simulation */}
          <button
            className="btn btn-primary btn-lg"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={handleRunMulti}
            disabled={running || blocks.length === 0 || surgeryWarning}
          >
            {running ? (
              <><span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> Running Multi-Schedule…</>
            ) : (
              `▶ Run Multi-Treatment Simulation (${blocks.length} block${blocks.length > 1 ? 's' : ''})`
            )}
          </button>
        </div>
      )}
    </div>
  )
}

// ── Shared styles ──
const labelStyle = {
  fontSize: 11, color: '#94a3b8',
  fontWeight: 700, display: 'block',
  marginBottom: 5, textTransform: 'uppercase',
  letterSpacing: 0.5,
  fontFamily: 'Plus Jakarta Sans, sans-serif',
}

const inputStyle = {
  width: '100%', padding: '9px 12px',
  borderRadius: 10, border: '1px solid #e2e8f0',
  fontFamily: 'Plus Jakarta Sans, sans-serif',
  fontSize: 13, boxSizing: 'border-box',
  background: 'white',
  transition: 'border-color 0.2s',
}
