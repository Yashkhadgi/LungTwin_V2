import { useState } from 'react'
import './index.css'
import UploadPage from './pages/UploadPage'
import VerificationPage from './pages/VerificationPage'
import TreatmentPage from './pages/TreatmentPage'
import SimulationPage from './pages/SimulationPage'

const STEPS = [
  { id: 0, label: 'Patient' },
  { id: 1, label: 'Verify' },
  { id: 2, label: 'Treatment' },
  { id: 3, label: 'Simulate' },
]

export default function App() {
  const [step, setStep]                 = useState(0)
  const [patient, setPatient]           = useState(null)
  const [treatmentType, setTreatmentType] = useState(null)
  const [treatmentParams, setTreatmentParams] = useState({})
  const [simulationData, setSimulationData]   = useState(null)
  const [treatmentBlocks, setTreatmentBlocks] = useState(null)

  const handlePatientSelect = (info) => {
    setPatient(info)
    setStep(1)
  }

  const handleVerified = () => {
    setStep(2)
  }

  const handleSimulate = (tt, params, data, blocks = null) => {
    setTreatmentType(tt)
    setTreatmentParams(params)
    setSimulationData(data)
    setTreatmentBlocks(blocks)
    setStep(3)
  }

  const goToStep = (s) => {
    if (s <= step) setStep(s)
  }

  return (
    <div className="app-shell">
      {/* Top nav */}
      <nav className="topnav">
        <div className="topnav-logo">
          LungTwin<span>v2</span>
        </div>
        <div style={{
          fontSize: 12, color: 'var(--text-muted)',
          fontFamily: 'var(--font-data)', letterSpacing: 0.3,
          display: 'flex', alignItems: 'center', gap: 8
        }}>
          Lung Digital Twin v2 — Treatment Simulator
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(37,99,235,0.1)', color: '#2563eb', padding: '2px 8px', borderRadius: 12, fontWeight: 700 }}>
            <span className="pulse-dot"></span> Active
          </span>
        </div>

        <div className="topnav-steps" style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px', background: 'rgba(255,255,255,0.4)', borderRadius: 9999, border: '1px solid rgba(255,255,255,0.6)' }}>
          {STEPS.map((s, i) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {i > 0 && <div style={{ width: 16, height: 1, background: '#e2e8f0' }} />}
              <div
                onClick={() => goToStep(s.id)}
                style={{
                  padding: '6px 16px', borderRadius: 9999,
                  background: step === s.id ? '#2563eb' : 'rgba(255,255,255,0.6)',
                  color: step === s.id ? '#fff' : '#94a3b8',
                  fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
                  cursor: step >= s.id ? 'pointer' : 'default',
                  transition: 'all 0.3s',
                  boxShadow: step === s.id ? '0 4px 12px rgba(37,99,235,0.3)' : 'none'
                }}
              >
                {s.label}
              </div>
            </div>
          ))}
        </div>

        {patient && (
          <div style={{
            marginLeft: 16,
            display: 'flex', alignItems: 'center', gap: 8,
            fontFamily: 'var(--font-data)', fontSize: 12,
            color: 'var(--text-secondary)',
            background: 'var(--bg-hover)',
            padding: '4px 12px',
            borderRadius: 'var(--radius-sm)',
          }}>
            {patient.patient_id}
          </div>
        )}
      </nav>

      {/* Page content */}
      <main className="page">
        {step === 0 && (
          <UploadPage onPatientSelect={handlePatientSelect} />
        )}
        {step === 1 && patient && (
          <VerificationPage patient={patient} onVerified={handleVerified} />
        )}
        {step === 2 && patient && (
          <TreatmentPage patient={patient} onSimulate={handleSimulate} />
        )}
        {step === 3 && patient && simulationData && (
          <SimulationPage
            patient={patient}
            treatmentType={treatmentType}
            treatmentParams={treatmentParams}
            simulationData={simulationData}
            treatmentBlocks={treatmentBlocks}
            onBack={() => setStep(2)}
          />
        )}
      </main>
    </div>
  )
}
