import { useState, useEffect, useRef, useMemo } from 'react'
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, ComposedChart,
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, Legend,
} from 'recharts'
import SimulationScene from '../components/SimulationScene'
import TimelineScrubber from '../components/TimelineScrubber'
import SideEffectsPanel from '../components/SideEffectsPanel'
import ComparisonView from '../components/ComparisonView'

const TREATMENT_LABELS = {
  radiation:     'Radiation Therapy',
  chemo:         'Chemotherapy',
  immunotherapy: 'Immunotherapy',
  surgery:       'Surgical Intervention',
  combined:      'Combined Chemo-RT',
  'multi-schedule': 'Multi-Treatment Schedule',
}
const TREATMENT_COLORS = {
  radiation:     '#3B82F6',
  chemo:         '#F59E0B',
  immunotherapy: '#10B981',
  surgery:       '#8B5CF6',
  combined:      '#F59E0B',
  'multi-schedule': '#2563eb',
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: '#1B2A3B', border: '1px solid #2A3A4E',
      borderRadius: 8, padding: '10px 14px',
    }}>
      <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B', marginBottom: 6 }}>Day {label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: p.color, marginBottom: 2 }}>
          {p.name}: {typeof p.value === 'number' ? p.value.toFixed(3) : p.value}
        </div>
      ))}
    </div>
  )
}

// ── Derive blood profile from side effects ──
function computeBloodProfile(effects, day) {
  const immuneDrop = effects?.immune_drop || 0
  const fatigue = effects?.fatigue || 0

  // WBC: normal 4000-11000, drops with chemo
  const wbc = Math.max(1000, 7500 - immuneDrop * 650)
  // RBC: normal 4.5-5.5 M/μL, drops with fatigue
  const rbc = Math.max(2.5, 4.8 - fatigue * 0.2)
  // Platelets: normal 150k-400k, drops with immune_drop
  const platelets = Math.max(40, 250 - immuneDrop * 21)

  return { wbc, rbc, platelets }
}

// ── Derive QoL from side effects ──
function computeQoL(effects, treatmentType) {
  const e = effects || {}
  return {
    Pain: Math.min(10, (e.post_op_pain || 0) + (e.esophagitis || 0) * 0.5 + (e.skin_burns || 0) * 0.3),
    Fatigue: Math.min(10, (e.fatigue || 0)),
    Breathing: Math.min(10, (e.lung_inflammation || 0) + (e.lung_capacity_drop || 0) + (e.dry_cough || 0) * 0.5),
    Appetite: Math.min(10, (e.nausea || 0) * 0.8 + (e.weight_loss || 0)),
    Mobility: Math.min(10, (e.stamina_loss || 0) + (e.fatigue || 0) * 0.4),
  }
}

// ── Derive vital signs ──
function computeVitals(effects, day, baseWeight = 70) {
  const e = effects || {}
  const toxicity = Math.max(...Object.values(e).filter(v => typeof v === 'number'), 0)

  const spo2 = Math.max(88, 98 - toxicity * 0.8 - (e.lung_inflammation || 0) * 0.5 - (e.lung_capacity_drop || 0) * 0.6)
  const hr = Math.min(120, 72 + (e.fatigue || 0) * 3 + toxicity * 1.5)
  const weightLoss = (e.weight_loss || 0) * 0.15 * (day / 90)
  const weight = Math.max(45, baseWeight - weightLoss * baseWeight / 10)

  return {
    spo2: Math.round(spo2 * 10) / 10,
    hr: Math.round(hr),
    weight: Math.round(weight * 10) / 10,
  }
}

function VitalCard({ label, value, unit, icon, normal, critical, color }) {
  const isCritical = critical ? critical(value) : false
  const displayColor = isCritical ? '#EF4444' : (color || '#22C55E')

  return (
    <div style={{
      background: '#1B2A3B', border: `1px solid ${isCritical ? 'rgba(239,68,68,0.3)' : '#2A3A4E'}`,
      borderRadius: 12, padding: '16px 20px', textAlign: 'center', flex: 1,
      transition: 'all 0.3s',
    }}>
      <div style={{ fontSize: 20, marginBottom: 6 }}>{icon}</div>
      <div style={{
        fontFamily: 'var(--font-heading)', fontSize: 28, fontWeight: 800,
        color: displayColor, letterSpacing: -1,
        transition: 'color 0.3s',
      }}>
        {value}
        <span style={{ fontSize: 12, fontWeight: 500, color: '#64748B', marginLeft: 4 }}>{unit}</span>
      </div>
      <div style={{
        fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B',
        textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4,
      }}>
        {label}
      </div>
      <div style={{
        fontFamily: 'var(--font-data)', fontSize: 9, color: '#475569', marginTop: 4,
      }}>
        Normal: {normal}
      </div>
    </div>
  )
}


export default function SimulationPage({
  patient, treatmentType, treatmentParams, simulationData, treatmentBlocks, onBack,
}) {
  const [currentDay, setCurrentDay]   = useState(0)
  const [playing, setPlaying]         = useState(false)
  const [activeTab, setActiveTab]     = useState('simulation')
  const intervalRef                   = useRef(null)

  const isMulti = treatmentType === 'multi-schedule'
  const totalDays   = simulationData.length - 1
  const currentData = simulationData[currentDay] || simulationData[0]
  const initialVolume = simulationData[0]?.volume || patient.volume_cm3

  const tumorScale = Math.max(0.1, Math.min(
    (currentData.volume / initialVolume) * 1.0, 2.0
  ))

  // Determine active treatment type for scene
  const activeSceneTreatment = isMulti
    ? (currentData.active_treatments?.[0] || 'radiation')
    : treatmentType

  useEffect(() => {
    if (playing) {
      intervalRef.current = setInterval(() => {
        setCurrentDay(d => {
          if (d >= totalDays) { setPlaying(false); return d }
          return d + 1
        })
      }, 80)
    } else {
      clearInterval(intervalRef.current)
    }
    return () => clearInterval(intervalRef.current)
  }, [playing, totalDays])

  const treatmentColor = TREATMENT_COLORS[treatmentType] || '#2563eb'

  // ── Compute derived data for charts ──
  const blood = useMemo(() => computeBloodProfile(currentData.side_effects, currentDay), [currentData, currentDay])
  const qol = useMemo(() => computeQoL(currentData.side_effects, treatmentType), [currentData, treatmentType])
  const vitals = useMemo(() => computeVitals(currentData.side_effects, currentDay, patient.weight || 70), [currentData, currentDay, patient])

  // ── Find nadir (minimum volume) ──
  const nadir = useMemo(() => {
    let minVol = Infinity, minDay = 0
    simulationData.forEach(d => {
      if (d.volume < minVol) { minVol = d.volume; minDay = d.day }
    })
    return { day: minDay, volume: minVol }
  }, [simulationData])

  // ── Check toxicity danger ──
  const toxicityDangerDay = useMemo(() => {
    for (const d of simulationData) {
      if ((d.side_effect_level || 0) > 7) return d.day
    }
    return null
  }, [simulationData])

  // ── Radar chart data ──
  const radarData = useMemo(() => {
    return Object.entries(qol).map(([key, value]) => ({
      axis: key,
      value: Math.round(value * 10) / 10,
    }))
  }, [qol])

  // ── Blood bar colors ──
  const bloodBarColor = (type, value) => {
    if (type === 'wbc') return value < 3000 ? '#EF4444' : value < 4000 ? '#F59E0B' : '#22C55E'
    if (type === 'rbc') return value < 3.5 ? '#EF4444' : value < 4.0 ? '#F59E0B' : '#22C55E'
    if (type === 'platelets') return value < 100 ? '#EF4444' : value < 150 ? '#F59E0B' : '#22C55E'
    return '#22C55E'
  }

  // ── QoL radar fill color based on average ──
  const qolAvg = Object.values(qol).reduce((a, b) => a + b, 0) / 5
  const radarFill = qolAvg < 3 ? '#22C55E' : qolAvg < 6 ? '#F59E0B' : '#EF4444'

  return (
    <div className="sim-dark page-content" style={{ paddingBottom: 40, background: '#0D1B2A', minHeight: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <div className="section-heading" style={{ color: treatmentColor }}>
            {TREATMENT_LABELS[treatmentType] || treatmentType} Simulation
          </div>
          <div className="section-sub" style={{ marginBottom: 0 }}>
            {patient.patient_id} · {patient.volume_cm3} cm³ baseline · 90-day simulation
            {isMulti && treatmentBlocks && ` · ${treatmentBlocks.length} treatment blocks`}
          </div>
        </div>
        <button
          className="btn"
          style={{ background: '#1B2A3B', border: '1px solid #2A3A4E', color: '#94A3B8', fontSize: 12 }}
          onClick={onBack}
        >
          ← New Treatment
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 20, borderBottom: '1px solid #2A3A4E' }}>
        {[
          { id: 'simulation', label: 'Live Simulation' },
          { id: 'comparison', label: 'Compare All Treatments' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '10px 20px',
              background: 'none', border: 'none',
              borderBottom: `2px solid ${activeTab === tab.id ? treatmentColor : 'transparent'}`,
              color: activeTab === tab.id ? treatmentColor : '#64748B',
              fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
              letterSpacing: 0.5,
              cursor: 'pointer', transition: 'all 0.2s',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'comparison' ? (
        <ComparisonView patientId={patient.patient_id} initialVolume={initialVolume} />
      ) : (
        <>
          {/* Main grid: 3D + side panel */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 20, marginBottom: 20 }}>

            {/* 3D Scene */}
            <div>
              <SimulationScene
                tumorScale={tumorScale}
                inTreatment={currentData.in_treatment}
                treatmentType={activeSceneTreatment}
                responseCategory={currentData.response_category}
                sideEffectLevel={currentData.side_effect_level}
                height={400}
                tumorSide={patient.tumor_side || 'right'}
              />

              {/* Timeline scrubber */}
              <div className="panel" style={{ marginTop: 12 }}>
                <TimelineScrubber
                  currentDay={currentDay}
                  maxDay={totalDays}
                  onChange={setCurrentDay}
                  playing={playing}
                  onPlayPause={() => {
                    if (currentDay >= totalDays) setCurrentDay(0)
                    setPlaying(p => !p)
                  }}
                  treatmentEnd={isMulti ? Math.max(...(treatmentBlocks || []).map(b => b.end_day), 42) : 42}
                  blocks={treatmentBlocks}
                  simulationData={simulationData}
                />
              </div>
            </div>

            {/* Right panel */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Key metrics */}
              <div className="panel">
                <div className="panel-title">Day {currentDay} Metrics</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[
                    ['Volume',   `${currentData.volume?.toFixed(2)} cm³`],
                    ['Change',   `${currentData.percent_change >= 0 ? '+' : ''}${currentData.percent_change?.toFixed(1)}%`,
                                  currentData.percent_change < 0 ? '#22C55E' : '#EF4444'],
                    ['Response', (currentData.response_category || '').replace(/_/g, ' ')],
                    ['Toxicity', `${(currentData.side_effect_level || 0).toFixed(1)} / 10`,
                                 currentData.side_effect_level > 7 ? '#EF4444' : undefined],
                    ['Status',   currentData.in_treatment ? 'In Treatment' : 'Post-Treatment'],
                    ...(isMulti && currentData.active_treatments ? [
                      ['Active Tx', currentData.active_treatments.join(', ') || 'None']
                    ] : []),
                  ].map(([label, val, color]) => (
                    <div key={label} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '8px 0', borderBottom: '1px solid #2A3A4E',
                    }}>
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B', letterSpacing: 0.3, textTransform: 'uppercase' }}>{label}</span>
                      <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, fontWeight: 600, color: color || '#E8EDF2' }}>{val}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Side effects */}
              <div className="panel" style={{ flex: 1, overflow: 'auto' }}>
                <div className="panel-title">Side Effects</div>
                <SideEffectsPanel
                  effects={currentData.side_effects || {}}
                  day={currentDay}
                  perTreatmentEffects={currentData.per_treatment_effects}
                  activeBlocks={isMulti ? treatmentBlocks : null}
                  toxicityWarning={currentData.toxicity_warning}
                  testsDue={currentData.tests_due}
                />
              </div>
            </div>
          </div>

          {/* ════════════════════════════════════════════════════════════════
               CHART 1 — Tumor Volume vs Time
             ════════════════════════════════════════════════════════════════ */}
          <div className="chart-wrap" style={{ marginBottom: 16 }}>
            <div style={{
              fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
              letterSpacing: 0.5, color: '#94A3B8', marginBottom: 16,
            }}>
              📈 Tumor Volume Trajectory
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={simulationData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <defs>
                  <linearGradient id="colorVolume" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={treatmentColor} stopOpacity={0.3}/>
                    <stop offset="95%" stopColor={treatmentColor} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="transparent" />
                <XAxis dataKey="day"
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'var(--font-data)' }}
                  tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'var(--font-data)' }}
                  tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                />
                <Tooltip content={<CustomTooltip />} />
                <ReferenceLine x={currentDay} stroke="rgba(255,255,255,0.2)" strokeDasharray="4 4" />
                <ReferenceLine y={initialVolume} stroke="rgba(255,255,255,0.15)" strokeDasharray="4 4" />
                {/* Nadir marker */}
                <ReferenceLine x={nadir.day} stroke="rgba(34,197,94,0.5)" strokeDasharray="4 2"
                  label={{ value: `Nadir: ${nadir.volume.toFixed(1)}cm³`, position: 'top', fill: '#22C55E', fontSize: 9 }}
                />
                <Area
                  type="monotone" dataKey="volume" name="Volume (cm³)"
                  stroke={treatmentColor} strokeWidth={3} fillOpacity={1} fill="url(#colorVolume)"
                  activeDot={{ r: 5, fill: treatmentColor }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* ════════════════════════════════════════════════════════════════
               CHART 2 — Toxicity vs Efficacy (Dual Axis)
             ════════════════════════════════════════════════════════════════ */}
          <div className="chart-wrap" style={{ marginBottom: 16 }}>
            <div style={{
              fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
              letterSpacing: 0.5, color: '#94A3B8', marginBottom: 8,
            }}>
              ⚖️ Toxicity vs Efficacy
            </div>
            {toxicityDangerDay !== null && (
              <div style={{
                padding: '10px 14px', marginBottom: 12,
                background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)',
                borderRadius: 8, fontFamily: 'var(--font-data)', fontSize: 12, color: '#EF4444',
              }}>
                ⚠ Toxicity danger zone — treatment pause recommended on Day {toxicityDangerDay}
              </div>
            )}
            <ResponsiveContainer width="100%" height={200}>
              <ComposedChart data={simulationData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="transparent" />
                <XAxis dataKey="day"
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'var(--font-data)' }}
                  tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                />
                <YAxis yAxisId="left" domain={[0, 0.05]}
                  tick={{ fill: '#22C55E', fontSize: 10, fontFamily: 'var(--font-data)' }}
                  tickLine={false} axisLine={{ stroke: 'rgba(34,197,94,0.3)' }}
                  label={{ value: 'Kill Rate', angle: -90, position: 'insideLeft', fill: '#22C55E', fontSize: 9 }}
                />
                <YAxis yAxisId="right" orientation="right" domain={[0, 10]}
                  tick={{ fill: '#EF4444', fontSize: 10, fontFamily: 'var(--font-data)' }}
                  tickLine={false} axisLine={{ stroke: 'rgba(239,68,68,0.3)' }}
                  label={{ value: 'Toxicity', angle: 90, position: 'insideRight', fill: '#EF4444', fontSize: 9 }}
                />
                <Tooltip content={<CustomTooltip />} />
                <ReferenceLine yAxisId="right" y={7} stroke="rgba(239,68,68,0.5)" strokeDasharray="6 3"
                  label={{ value: 'Danger Threshold', position: 'right', fill: 'rgba(239,68,68,0.6)', fontSize: 9 }}
                />
                <ReferenceLine x={currentDay} stroke="rgba(255,255,255,0.2)" strokeDasharray="4 4" />
                <Line yAxisId="left" type="monotone" dataKey="kill_rate" name="Kill Rate"
                  stroke="#22C55E" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="side_effect_level" name="Toxicity"
                  stroke="#EF4444" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* ════════════════════════════════════════════════════════════════
               CHART 3 — Blood Profile (CBC) + CHART 4 — QoL Radar
             ════════════════════════════════════════════════════════════════ */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            {/* CBC Blood Profile */}
            <div className="chart-wrap">
              <div style={{
                fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
                letterSpacing: 0.5, color: '#94A3B8', marginBottom: 16,
              }}>
                🩸 Blood Profile (CBC) — Day {currentDay}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  { label: 'WBC', value: blood.wbc, max: 11000, unit: '/μL', normalRange: '4,000 - 11,000', key: 'wbc' },
                  { label: 'RBC', value: blood.rbc, max: 6, unit: 'M/μL', normalRange: '4.5 - 5.5', key: 'rbc' },
                  { label: 'Platelets', value: blood.platelets, max: 400, unit: 'K/μL', normalRange: '150 - 400', key: 'platelets' },
                ].map(item => {
                  const barColor = bloodBarColor(item.key, item.value)
                  const pct = Math.min((item.value / item.max) * 100, 100)
                  return (
                    <div key={item.key}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                        <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: '#94A3B8' }}>{item.label}</span>
                        <span style={{ fontFamily: 'var(--font-data)', fontSize: 12, fontWeight: 700, color: barColor }}>
                          {item.key === 'rbc' ? item.value.toFixed(1) : Math.round(item.value)} {item.unit}
                        </span>
                      </div>
                      <div style={{ position: 'relative', height: 10, background: '#233548', borderRadius: 5 }}>
                        <div style={{
                          height: '100%', width: `${pct}%`,
                          background: barColor, borderRadius: 5,
                          transition: 'width 0.5s ease, background 0.3s',
                        }} />
                      </div>
                      <div style={{ fontSize: 9, color: '#475569', marginTop: 3, fontFamily: 'var(--font-data)' }}>
                        Normal: {item.normalRange}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Quality of Life Radar */}
            <div className="chart-wrap">
              <div style={{
                fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
                letterSpacing: 0.5, color: '#94A3B8', marginBottom: 16,
              }}>
                🎯 Quality of Life — Day {currentDay}
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="70%">
                  <PolarGrid stroke="rgba(255,255,255,0.1)" />
                  <PolarAngleAxis dataKey="axis"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'var(--font-data)' }}
                  />
                  <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
                  <Radar name="QoL" dataKey="value"
                    stroke={radarFill}
                    fill={radarFill}
                    fillOpacity={0.25}
                    strokeWidth={2}
                  />
                </RadarChart>
              </ResponsiveContainer>
              <div style={{
                textAlign: 'center', fontSize: 11, color: '#64748B',
                fontFamily: 'var(--font-data)', marginTop: -8,
              }}>
                Higher = worse · <span style={{ color: radarFill, fontWeight: 700 }}>
                  Avg: {qolAvg.toFixed(1)}/10
                </span>
              </div>
            </div>
          </div>

          {/* ════════════════════════════════════════════════════════════════
               CHART 5 — Vital Signs HUD
             ════════════════════════════════════════════════════════════════ */}
          <div className="chart-wrap" style={{ marginBottom: 16 }}>
            <div style={{
              fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
              letterSpacing: 0.5, color: '#94A3B8', marginBottom: 16,
            }}>
              💓 Vital Signs — Day {currentDay}
            </div>
            <div style={{ display: 'flex', gap: 16 }}>
              <VitalCard
                label="SpO2" value={vitals.spo2} unit="%"
                icon="🫁" normal="95-100%"
                critical={v => v < 92}
              />
              <VitalCard
                label="Heart Rate" value={vitals.hr} unit="bpm"
                icon="❤️" normal="60-100 bpm"
                critical={v => v > 100}
                color="#F59E0B"
              />
              <VitalCard
                label="Body Weight" value={vitals.weight} unit="kg"
                icon="⚖️" normal={`${(patient.weight || 70)} kg baseline`}
                critical={v => v < (patient.weight || 70) * 0.9}
                color="#3B82F6"
              />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
