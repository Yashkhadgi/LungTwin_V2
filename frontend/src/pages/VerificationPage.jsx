import { useState } from 'react'
import LungViewer3D from '../components/LungViewer3D'
import CTScanViewer from '../components/CTScanViewer'

export default function VerificationPage({ patient, onVerified }) {
  const [verified,   setVerified]   = useState(false)
  const [showTumor,  setShowTumor]  = useState(true)
  const [wireframe,  setWireframe]  = useState(false)
  const [activeView, setActiveView] = useState('twin') // 'twin' | 'ct'

  const riskColor = (l) =>
    l === 'Low' ? '#22C55E' : l === 'High' ? '#EF4444' : '#F59E0B'

  const tabBtn = (id, label, icon) => (
    <button
      onClick={() => setActiveView(id)}
      style={{
        flex: 1, padding: '10px 0',
        background: activeView === id ? 'rgba(37,99,235,0.15)' : 'transparent',
        border: 'none',
        borderBottom: `2px solid ${activeView === id ? '#2563eb' : 'transparent'}`,
        color: activeView === id ? '#93c5fd' : 'var(--text-muted)',
        fontFamily: 'var(--font-data)', fontSize: 12, fontWeight: 600,
        letterSpacing: 0.4, cursor: 'pointer', transition: 'all 0.2s',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      }}
    >
      {icon} {label}
    </button>
  )

  return (
    <div className="page-content page-enter">
      <div className="section-heading">Digital Twin Verification</div>
      <div className="section-sub">
        Review CT scans and the generated 3D model before proceeding to treatment simulation
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 28, alignItems: 'start' }}>

        {/* ── Left: view switcher + viewer ── */}
        <div>
          {/* Tab switcher */}
          <div style={{
            display: 'flex',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: '10px 10px 0 0',
            marginBottom: 0,
          }}>
            {tabBtn('twin', '3D Digital Twin', '🫁')}
            {tabBtn('ct',   'CT Axial Scans',  '🔬')}
          </div>

          {/* 3D Twin view */}
          {activeView === 'twin' && (
            <div style={{ border: '1px solid var(--border)', borderTop: 'none', borderRadius: '0 0 10px 10px', overflow: 'hidden' }}>
              <LungViewer3D
                patientId={patient.patient_id}
                tumorVolume={patient.volume_cm3}
                showTumor={showTumor}
                wireframe={wireframe}
                height={500}
              />
              {/* Viewer controls */}
              <div style={{
                display: 'flex', gap: 10, padding: 12,
                background: 'var(--bg-card)',
                borderTop: '1px solid var(--border)',
              }}>
                <button
                  className={`btn ${showTumor ? 'btn-primary' : ''}`}
                  style={{ flex: 1, justifyContent: 'center', fontSize: 12, padding: '8px 12px' }}
                  onClick={() => setShowTumor(!showTumor)}
                >
                  {showTumor ? '● Tumor On' : '○ Tumor Off'}
                </button>
                <button
                  className={`btn ${wireframe ? 'btn-primary' : ''}`}
                  style={{ flex: 1, justifyContent: 'center', fontSize: 12, padding: '8px 12px' }}
                  onClick={() => setWireframe(!wireframe)}
                >
                  Wireframe
                </button>
              </div>
            </div>
          )}

          {/* CT Scan view */}
          {activeView === 'ct' && (
            <div style={{ border: '1px solid var(--border)', borderTop: 'none', borderRadius: '0 0 10px 10px', overflow: 'hidden' }}>
              <div style={{ padding: 16, background: '#060d16' }}>
                <CTScanViewer
                  patientId={patient.patient_id}
                  tumorVolume={patient.volume_cm3}
                />
                <div style={{
                  marginTop: 12, padding: '10px 14px',
                  background: 'rgba(37,99,235,0.07)',
                  border: '1px solid rgba(37,99,235,0.2)',
                  borderRadius: 8,
                  fontFamily: 'monospace', fontSize: 11,
                  color: 'rgba(147,197,253,0.8)', lineHeight: 1.6,
                }}>
                  ℹ️ CT slices shown in lung window (W:1500 / L:‑600).
                  Red overlay = GTV-1 tumor segmentation mask.
                  GRID view: 9 evenly-spaced axial slices.
                  DETAIL view: interactive slice scrubber.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Right info panel ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          <div className="panel">
            <div className="panel-title">Tumor Metrics</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                ['Patient ID',  patient.patient_id],
                ['GTV Volume',  `${patient.volume_cm3} cm³`],
                ['T-Stage',     patient.stage],
                ['Risk Level',  patient.risk?.risk_level || '—'],
                ['Risk Score',  `${((patient.risk?.risk_score || 0) * 100).toFixed(0)}%`],
              ].map(([label, val]) => (
                <div key={label} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '8px 0', borderBottom: '1px solid var(--border)',
                }}>
                  <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-muted)', letterSpacing: 0.3 }}>{label}</span>
                  <span style={{
                    fontFamily: 'var(--font-data)', fontSize: 13, fontWeight: 500,
                    color: label === 'Risk Level' ? riskColor(patient.risk?.risk_level) : 'var(--text-primary)',
                  }}>{val}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="panel-title">Risk Factors</div>
            {(patient.risk?.factors || []).map((f, i) => (
              <div key={i} style={{
                display: 'flex', gap: 8, alignItems: 'flex-start',
                marginBottom: 8, padding: '8px 12px',
                background: 'var(--bg-hover)', borderRadius: 6,
              }}>
                <span style={{ color: 'var(--amber)', marginTop: 1 }}>◆</span>
                <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{f}</span>
              </div>
            ))}
          </div>

          <div className="panel" style={{ background: 'var(--accent-light)' }}>
            <div className="panel-title">AI Recommendation</div>
            <div style={{
              fontFamily: 'var(--font-heading)', fontSize: 16, fontWeight: 600,
              color: 'var(--accent)', marginBottom: 6,
            }}>
              {patient.recommendation?.recommended}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 12 }}>
              {patient.recommendation?.reasoning}
            </div>
            <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase' }}>
              Alternatives
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(patient.recommendation?.alternatives || []).map(a => (
                <span key={a} className="badge badge-blue">{a}</span>
              ))}
            </div>
          </div>

          {/* Verification toggle */}
          <div
            onClick={() => setVerified(!verified)}
            style={{
              padding: '14px 18px',
              background: verified ? 'rgba(34,197,94,0.08)' : 'var(--bg-card)',
              border: `1px solid ${verified ? 'var(--green)' : 'var(--border)'}`,
              borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12,
              transition: 'all 0.2s', boxShadow: 'var(--shadow-card)',
            }}
          >
            <div style={{
              width: 22, height: 22, border: `2px solid ${verified ? 'var(--green)' : 'var(--border)'}`,
              borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--green)', fontSize: 13, flexShrink: 0,
              background: verified ? 'var(--green)' : 'transparent',
            }}>
              {verified ? <span style={{ color: '#FFF' }}>✓</span> : ''}
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600, color: verified ? 'var(--green)' : 'var(--text-secondary)' }}>
                {verified ? 'Model Verified' : 'Click to verify model'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Confirm the CT scan and 3D model accurately represent the patient
              </div>
            </div>
          </div>

          <button
            className="btn btn-success btn-lg"
            style={{ width: '100%', justifyContent: 'center' }}
            disabled={!verified}
            onClick={onVerified}
          >
            Proceed to Treatment →
          </button>
        </div>
      </div>
    </div>
  )
}
