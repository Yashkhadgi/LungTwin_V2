import { useState, useEffect } from 'react'
import axios from 'axios'

const API = 'http://localhost:8001'

// ── Helpers ───────────────────────────────────────────────────────────────────

function stageBadge(stage) {
  const s = String(stage).toUpperCase()
  if (s.includes('IV') || s === '4')
    return { color: '#EF4444', bg: 'rgba(239,68,68,0.1)', label: `Stage ${stage}` }
  if (s.includes('III') || s === '3')
    return { color: '#F59E0B', bg: 'rgba(245,158,11,0.1)', label: `Stage ${stage}` }
  if (s.includes('II') || s === '2')
    return { color: '#EAB308', bg: 'rgba(234,179,8,0.1)', label: `Stage ${stage}` }
  return { color: '#22C55E', bg: 'rgba(34,197,94,0.1)', label: `Stage ${stage}` }
}

function survivalCard(pct) {
  if (pct >= 60) return { color: '#22C55E', bg: 'rgba(34,197,94,0.08)' }
  if (pct >= 40) return { color: '#F59E0B', bg: 'rgba(245,158,11,0.08)' }
  return { color: '#EF4444', bg: 'rgba(239,68,68,0.08)' }
}

function riskColor(level) {
  if (level === 'Low')  return 'badge-green'
  if (level === 'High') return 'badge-red'
  return 'badge-amber'
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function UploadPage({ onPatientSelect }) {
  const [patients,      setPatients]      = useState([])
  const [loading,       setLoading]       = useState(true)
  const [error,         setError]         = useState(null)
  const [selected,      setSelected]      = useState(null)
  const [patientInfo,   setPatientInfo]   = useState(null)
  const [loadingInfo,   setLoadingInfo]   = useState(false)
  const [prognosisData, setPrognosisData] = useState(null)
  const [loadingProg,   setLoadingProg]   = useState(false)
  const [prognosisErr,  setPrognosisErr]  = useState(null)
  const [filter,        setFilter]        = useState('')

  useEffect(() => {
    axios.get(`${API}/patients`)
      .then(r => { setPatients(r.data.patients); setLoading(false) })
      .catch(() => {
        setError('Cannot connect to backend. Is it running on port 8000?')
        setLoading(false)
      })
  }, [])

  const selectPatient = async (pid) => {
    setSelected(pid)
    setPatientInfo(null)
    setPrognosisData(null)
    setPrognosisErr(null)
    setLoadingInfo(true)
    setLoadingProg(true)

    // Fetch patient info + prognosis in parallel
    const [infoRes, progRes] = await Promise.allSettled([
      axios.get(`${API}/patients/${pid}/info`),
      axios.get(`${API}/patients/${pid}/prognosis`),
    ])

    console.log('prognosis result:', progRes.status, progRes.value?.data ?? progRes.reason)

    setLoadingInfo(false)
    setLoadingProg(false)

    if (infoRes.status === 'fulfilled') {
      setPatientInfo(infoRes.value.data)
    }

    if (progRes.status === 'fulfilled') {
      setPrognosisData(progRes.value.data)
    } else {
      setPrognosisErr(progRes.reason?.message || 'Prognosis unavailable')
    }
  }

  const filtered = patients.filter(p =>
    p.toLowerCase().includes(filter.toLowerCase())
  )

  return (
    <div className="page-content page-enter">
      <div className="section-heading">Patient Selection</div>
      <div className="section-sub">
        Choose a patient CT scan to generate their personalized digital twin
      </div>

      {error && (
        <div style={{
          background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
          borderRadius: 8, padding: '14px 18px', marginBottom: 24, color: 'var(--red)',
          fontFamily: 'var(--font-data)', fontSize: 13,
        }}>
          ⚠ {error}
        </div>
      )}

      <div className="grid-2 gap-24" style={{ alignItems: 'start' }}>

        {/* ── Patient list ── */}
        <div className="panel">
          <div className="panel-title">NSCLC-Radiomics Cohort</div>

          <input
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Search patients…"
            style={{
              width: '100%', background: 'var(--bg-input)', border: '1px solid var(--border)',
              borderRadius: 6, padding: '10px 14px', color: 'var(--text-primary)',
              fontFamily: 'var(--font-data)', fontSize: 13, outline: 'none',
              marginBottom: 14,
            }}
          />

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
              <div className="spinner" />
            </div>
          ) : (
            <div style={{ maxHeight: 480, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filtered.map(pid => (
                <div
                  key={pid}
                  onClick={() => selectPatient(pid)}
                  style={{
                    padding: '10px 14px',
                    background: selected === pid ? 'rgba(255,255,255,0.8)' : 'var(--bg-card)',
                    border: `1px solid ${selected === pid ? 'transparent' : 'var(--border)'}`,
                    borderLeft: selected === pid ? '3px solid #2563eb' : '1px solid var(--border)',
                    borderRadius: 6, cursor: 'pointer',
                    fontFamily: 'var(--font-data)', fontSize: 13,
                    color: selected === pid ? '#2563eb' : 'var(--text-secondary)',
                    display: 'flex', alignItems: 'center', gap: 8,
                    transition: 'all 0.15s',
                  }}
                  onMouseEnter={(e) => { if (selected !== pid) e.currentTarget.style.background = '#eff6ff' }}
                  onMouseLeave={(e) => { if (selected !== pid) e.currentTarget.style.background = 'var(--bg-card)' }}
                >
                  <span style={{ opacity: 0.4, width: 20 }}>▶</span>
                  {pid}
                </div>
              ))}
            </div>
          )}

          <div style={{
            marginTop: 12, padding: '8px 14px', background: 'var(--bg-hover)',
            borderRadius: 6, fontFamily: 'var(--font-data)', fontSize: 12,
            color: 'var(--text-muted)',
          }}>
            {filtered.length} / {patients.length} patients
          </div>
        </div>

        {/* ── Right column ── */}
        <div style={{ maxHeight: 'calc(100vh - 120px)', overflowY: 'auto', 
            paddingRight: 8, display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Empty state */}
          {!selected && (
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              justifyContent: 'center', height: 300,
              color: 'var(--text-dim)', fontFamily: 'var(--font-heading)',
              fontSize: 14, letterSpacing: 0.5,
              border: '2px dashed var(--border)', borderRadius: 8,
            }}>
              <span className="lung-icon animate-float">🫁</span>
              Select a patient to preview
            </div>
          )}

          {/* Loading spinner */}
          {selected && loadingInfo && (
            <div className="panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 200 }}>
              <div style={{ textAlign: 'center' }}>
                <div className="spinner" style={{ margin: '0 auto 16px' }} />
                <div style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)' }}>
                  Loading patient profile…
                </div>
              </div>
            </div>
          )}

          {/* ── Patient profile card ── */}
          {patientInfo && !loadingInfo && (
            <div className="panel">
              <div className="panel-title">Patient Profile</div>

              <div style={{ marginBottom: 20 }}>
                <div style={{
                  fontFamily: 'var(--font-heading)', fontSize: 20, fontWeight: 700,
                  color: 'var(--accent)', marginBottom: 4,
                }}>
                  {patientInfo.patient_id}
                </div>
                {patientInfo.metadata?.study_date && (
                  <div style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)' }}>
                    Study: {patientInfo.metadata.study_date}
                  </div>
                )}
              </div>

              <div className="grid-3" style={{ marginBottom: 16 }}>
                <div className="stat-tile">
                  <div className="val">{patientInfo.volume_cm3}</div>
                  <div className="label">cm³ GTV</div>
                </div>
                <div className="stat-tile">
                  <div className="val">{patientInfo.stage}</div>
                  <div className="label">T-Stage</div>
                </div>
                <div className="stat-tile">
                  <div className="val" style={{ fontSize: 16 }}>
                    <span className={`badge ${riskColor(patientInfo.risk?.risk_level)}`}>
                      {patientInfo.risk?.risk_level || '—'}
                    </span>
                  </div>
                  <div className="label">Risk Level</div>
                </div>
              </div>

              {patientInfo.risk?.factors && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.5, marginBottom: 8, textTransform: 'uppercase' }}>
                    Risk Factors
                  </div>
                  {patientInfo.risk.factors.map((f, i) => (
                    <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ color: 'var(--amber)', fontSize: 10 }}>◆</span>
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-secondary)' }}>{f}</span>
                    </div>
                  ))}
                </div>
              )}

              {patientInfo.recommendation && (
                <div style={{
                  background: 'var(--accent-light)', border: '1px solid var(--border)',
                  borderRadius: 8, padding: '14px 16px', marginBottom: 20,
                }}>
                  <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    AI Recommendation
                  </div>
                  <div style={{ fontFamily: 'var(--font-heading)', fontSize: 15, color: 'var(--accent)', fontWeight: 600 }}>
                    {patientInfo.recommendation.recommended}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {patientInfo.recommendation.reasoning}
                  </div>
                </div>
              )}

              <button
                className="btn btn-primary btn-lg"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => onPatientSelect(patientInfo)}
              >
                Load Digital Twin →
              </button>
              <div 
                onClick={() => document.getElementById('prognosis-section')?.scrollIntoView({ behavior: 'smooth' })}
                style={{ textAlign: 'center', marginTop: 8, fontSize: 12, 
                         color: 'var(--accent)', cursor: 'pointer' }}
              >
                ↓ View Prognosis
              </div>
            </div>
          )}

          {/* ── Prognosis loading ── */}
          {selected && loadingProg && (
            <div className="panel" style={{ padding: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                <span style={{ fontFamily: 'var(--font-data)', fontSize: 13, color: 'var(--text-muted)' }}>
                  Loading prognosis data…
                </span>
              </div>
            </div>
          )}

          {/* ── Prognosis error ── */}
          {prognosisErr && !loadingProg && (
            <div style={{
              padding: '12px 16px', background: 'rgba(239,68,68,0.05)',
              border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8,
              fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)',
            }}>
              Prognosis data unavailable: {prognosisErr}
            </div>
          )}

          {/* ── Prognosis panel ── */}
          {prognosisData && !loadingProg && (() => {
            console.log('rendering prognosis panel', prognosisData)
            if (!prognosisData) return null
            const c   = prognosisData.clinical || {}
            const ps  = prognosisData.predicted_survival || {}
            const sp  = prognosisData.survival_probabilities || {}
            const hr  = prognosisData.histology_risk || {}

            const stageStyle = stageBadge(c.overall_stage || '?')
            const ourTStage  = patientInfo?.stage || '?'
            const csvTStage  = c.t_stage ? `T${c.t_stage}` : '?'
            const stagesMatch = String(ourTStage).replace('T','') === String(c.t_stage || '')

            const survDays  = c.survival_time || 0
            const survYears = (survDays / 365.25).toFixed(1)

            const oneYrPct = Math.round((sp?.one_year || 0) * 100)
            const twoYrPct = Math.round((sp?.two_year || 0) * 100)  
            const fiveYrPct = Math.round((sp?.five_year || 0) * 100)

            return (
              <>
                {/* ── Clinical Data ── */}
                <div className="panel" id="prognosis-section">
                  <div className="panel-title">Clinical Record (CSV)</div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                    {[
                      ['Age',         c.age ? `${Number(c.age).toFixed(1)} yrs` : '—'],
                      ['Gender',      c.gender || '—'],
                      ['Histology',   c.histology || '—'],
                      ['TNM Stage',   `T${c.t_stage || '?'} N${c.n_stage || '?'} M${c.m_stage || '?'}`],
                      ['Actual OS',   survDays ? `${survDays} days (${survYears} yrs)` : '—'],
                    ].map(([label, val]) => (
                      <div key={label} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '9px 0', borderBottom: '1px solid var(--border)',
                      }}>
                        <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', letterSpacing: 0.3 }}>
                          {label}
                        </span>
                        <span style={{ fontFamily: 'var(--font-data)', fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>
                          {val}
                        </span>
                      </div>
                    ))}

                    {/* Overall stage badge */}
                    <div style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '9px 0', borderBottom: '1px solid var(--border)',
                    }}>
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', letterSpacing: 0.3 }}>
                        Overall Stage
                      </span>
                      <span style={{
                        fontFamily: 'var(--font-data)', fontSize: 12, fontWeight: 700,
                        color: stageStyle.color,
                        background: stageStyle.bg,
                        padding: '2px 10px', borderRadius: 4,
                      }}>
                        {c.overall_stage || '—'}
                      </span>
                    </div>

                    {/* T-stage comparison */}
                    <div style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '9px 0',
                    }}>
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', letterSpacing: 0.3 }}>
                        T-Stage Match
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-secondary)' }}>
                          Predicted: {ourTStage} / Clinical: {csvTStage}
                        </span>
                        <span style={{ fontSize: 14 }}>
                          {stagesMatch ? '✅' : '⚠️'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ── Prognosis Section ── */}
                <div className="panel">
                  <div className="panel-title">Prognosis Estimate</div>

                  {/* Predicted survival */}
                  <div style={{
                    textAlign: 'center', padding: '16px 0 20px',
                    borderBottom: '1px solid var(--border)', marginBottom: 16,
                  }}>
                    <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 4 }}>
                      Predicted Survival
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-heading)', fontSize: 32, fontWeight: 700,
                      color: 'var(--accent)',
                    }}>
                      {(ps.range_low_months && ps.range_high_months) ? <>~{ps.range_low_months}–{ps.range_high_months} <span style={{ fontSize: 16, fontWeight: 400, color: 'var(--text-muted)' }}>months</span></> : <span style={{ fontSize: 20, color: 'var(--text-muted)' }}>N/A</span>}
                    </div>
                    <div style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      Point estimate: {ps.months} months ({ps.years} years)
                    </div>
                  </div>

                  {/* KM survival probability cards */}
                  <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 10 }}>
                    Kaplan-Meier Survival Probabilities
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                    {[
                      { label: '1-Year', pct: oneYrPct },
                      { label: '2-Year', pct: twoYrPct },
                      { label: '5-Year', pct: fiveYrPct },
                    ].map(({ label, pct }) => {
                      const s = survivalCard(pct)
                      return (
                        <div key={label} style={{
                          background: s.bg,
                          border: `1px solid ${s.color}33`,
                          borderRadius: 8, padding: '12px 10px',
                          textAlign: 'center',
                        }}>
                          <div style={{
                            fontFamily: 'var(--font-heading)', fontSize: 26, fontWeight: 700,
                            color: s.color,
                          }}>
                            {pct}%
                          </div>
                          <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {label}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* ── Histology Risk ── */}
                <div className="panel" style={{ borderLeft: '3px solid var(--amber)' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
                    <span style={{ fontSize: 18 }}>📊</span>
                    <div>
                      <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 4 }}>
                        Statistical association based on histology type
                      </div>
                      <div style={{ fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {hr.histology}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontFamily: 'var(--font-data)', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>
                    {hr.etiology}
                  </div>
                  {hr.note && (
                    <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      * {hr.note}
                    </div>
                  )}
                </div>
              </>
            )
          })()}
        </div>
      </div>
    </div>
  )
}
