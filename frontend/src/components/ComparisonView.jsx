import { useState, useEffect } from 'react'
import axios from 'axios'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts'

const API = 'http://localhost:8001'

const TREATMENT_COLORS = {
  radiation:     '#2196F3',
  chemo:         '#22C55E',
  immunotherapy: '#7C3AED',
  combined:      '#F59E0B',
}

const TREATMENT_LABELS = {
  radiation:     'Radiation',
  chemo:         'Chemo',
  immunotherapy: 'Immuno',
  combined:      'Combined',
}

function ResponseBadge({ category }) {
  const map = {
    major_response:       { color: 'badge-green',  label: 'Major Response' },
    partial_response:     { color: 'badge-green',  label: 'Partial Response' },
    stable_disease:       { color: 'badge-blue',   label: 'Stable' },
    minimal_progression:  { color: 'badge-amber',  label: 'Progressing' },
    progressive_disease:  { color: 'badge-red',    label: 'Progressive' },
  }
  const m = map[category] || { color: 'badge-blue', label: category }
  return <span className={`badge ${m.color}`}>{m.label}</span>
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: '#1B2A3B',
      border: '1px solid #2A3A4E',
      borderRadius: 8, padding: '10px 14px',
    }}>
      <div style={{ fontFamily: 'var(--font-data)', fontSize: 12, color: '#64748B', marginBottom: 8 }}>
        Day {label}
      </div>
      {payload.map(p => (
        <div key={p.dataKey} style={{
          display: 'flex', justifyContent: 'space-between', gap: 16,
          fontFamily: 'var(--font-data)', fontSize: 12, marginBottom: 4,
        }}>
          <span style={{ color: p.color }}>{TREATMENT_LABELS[p.dataKey] || p.dataKey}</span>
          <span style={{ color: '#E8EDF2' }}>{p.value?.toFixed(2)} cm³</span>
        </div>
      ))}
    </div>
  )
}

export default function ComparisonView({ patientId, initialVolume }) {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)

  useEffect(() => {
    if (!patientId) return
    setLoading(true)
    axios.get(`${API}/compare/${patientId}`)
      .then(r => { setData(r.data); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [patientId])

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 200 }}>
      <div className="spinner" />
    </div>
  )

  if (error) return (
    <div style={{ color: '#EF4444', fontFamily: 'var(--font-data)', fontSize: 13, padding: 16 }}>
      Failed to load comparison: {error}
    </div>
  )

  const comparison = data?.comparison || {}
  const treatments = Object.keys(comparison)

  // Build chart data — one point per 10 days
  const chartData = []
  const timelines = {}
  treatments.forEach(tt => {
    timelines[tt] = {}
    ;(comparison[tt].timeline || []).forEach(d => {
      timelines[tt][d.day] = d.volume
    })
  })

  for (let day = 0; day <= 90; day += 5) {
    const point = { day }
    treatments.forEach(tt => {
      // Interpolate if exact day not present
      point[tt] = timelines[tt][day] ??
        timelines[tt][Math.floor(day / 10) * 10] ??
        initialVolume
    })
    chartData.push(point)
  }

  return (
    <div>
      {/* Summary cards */}
      <div className="grid-4" style={{ marginBottom: 20 }}>
        {treatments.map(tt => {
          const c = comparison[tt]
          const changeSign = c.final_change >= 0 ? '+' : ''
          const changeColor = c.final_change < 0 ? '#22C55E' : '#EF4444'

          return (
            <div key={tt} style={{
              background: '#1B2A3B',
              border: '1px solid #2A3A4E',
              borderRadius: 8, padding: '16px',
              borderTop: `3px solid ${TREATMENT_COLORS[tt]}`,
            }}>
              <div style={{
                fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
                letterSpacing: 0.5,
                color: TREATMENT_COLORS[tt], marginBottom: 10,
              }}>
                {TREATMENT_LABELS[tt]}
              </div>

              <div style={{ marginBottom: 6 }}>
                <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B' }}>Final Volume</div>
                <div style={{ fontFamily: 'var(--font-heading)', fontSize: 18, fontWeight: 700, color: '#E8EDF2' }}>
                  {c.final_volume?.toFixed(1)} cm³
                </div>
              </div>

              <div style={{ marginBottom: 8 }}>
                <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B' }}>Change</div>
                <div style={{ fontFamily: 'var(--font-heading)', fontSize: 16, fontWeight: 700, color: changeColor }}>
                  {changeSign}{c.final_change?.toFixed(1)}%
                </div>
              </div>

              <ResponseBadge category={c.response} />

              <div style={{ marginTop: 8 }}>
                <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B', marginBottom: 3 }}>
                  Max Toxicity
                </div>
                <div style={{ height: 4, background: '#233548', borderRadius: 2 }}>
                  <div style={{
                    height: '100%',
                    width: `${(c.max_side_effect / 10) * 100}%`,
                    background: c.max_side_effect > 7 ? '#EF4444' : c.max_side_effect > 4 ? '#F59E0B' : '#22C55E',
                    borderRadius: 2,
                  }} />
                </div>
                <div style={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#64748B', marginTop: 2 }}>
                  {c.max_side_effect?.toFixed(1)}/10
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Chart */}
      <div className="chart-wrap">
        <div style={{
          fontFamily: 'var(--font-heading)', fontSize: 13, fontWeight: 600,
          letterSpacing: 0.5,
          color: '#94A3B8', marginBottom: 16,
        }}>
          Tumor Volume Over 90 Days — All Treatments
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
            <defs>
              {treatments.map(tt => (
                <linearGradient key={`grad-${tt}`} id={`color-${tt}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={TREATMENT_COLORS[tt]} stopOpacity={0.2}/>
                  <stop offset="95%" stopColor={TREATMENT_COLORS[tt]} stopOpacity={0}/>
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="transparent" />
            <XAxis
              dataKey="day"
              tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'var(--font-data)' }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
              label={{ value: 'Day', position: 'insideBottom', offset: -4, fill: '#64748B', fontSize: 10 }}
            />
            <YAxis
              tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'var(--font-data)' }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
              label={{ value: 'cm³', angle: -90, position: 'insideLeft', fill: '#64748B', fontSize: 10 }}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend
              wrapperStyle={{ fontFamily: 'var(--font-data)', fontSize: 11, color: '#94A3B8' }}
              formatter={(value) => TREATMENT_LABELS[value] || value}
            />
            <ReferenceLine
              y={initialVolume}
              stroke="rgba(255,255,255,0.15)"
              strokeDasharray="4 4"
              label={{ value: 'Baseline', position: 'right', fill: 'rgba(255,255,255,0.3)', fontSize: 9 }}
            />
            {treatments.map(tt => (
              <Area
                key={tt}
                type="monotone"
                dataKey={tt}
                stroke={TREATMENT_COLORS[tt]}
                strokeWidth={3}
                fillOpacity={1}
                fill={`url(#color-${tt})`}
                dot={false}
                activeDot={{ r: 4, fill: TREATMENT_COLORS[tt] }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
