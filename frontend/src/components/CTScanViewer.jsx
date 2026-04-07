/**
 * CTScanViewer.jsx
 * 
 * Displays real DICOM axial CT slices from the backend.
 * Falls back to a synthetic DICOM-style canvas render if slices unavailable.
 * Shows GTV tumor overlay (red) on slices that contain it.
 */

import { useState, useEffect, useRef } from 'react'
import axios from 'axios'

const API = 'http://localhost:8001'

// ── Synthetic DICOM fallback (canvas-drawn) ────────────────────────────────
function SyntheticCTSlice({ sliceIndex, totalSlices, tumorVolume, width = 256 }) {
  const canvasRef = useRef()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const W = canvas.width
    const H = canvas.height
    ctx.clearRect(0, 0, W, H)

    // Background (lung field - dark)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, H)

    // Chest wall outline (ellipse)
    ctx.beginPath()
    ctx.ellipse(W/2, H/2, W*0.47, H*0.44, 0, 0, Math.PI*2)
    ctx.strokeStyle = '#e0e0e0'
    ctx.lineWidth = 2.5
    ctx.stroke()

    // Soft tissue fill
    const bodyGrad = ctx.createRadialGradient(W/2, H/2, W*0.1, W/2, H/2, W*0.48)
    bodyGrad.addColorStop(0, 'rgba(80,80,80,0.3)')
    bodyGrad.addColorStop(1, 'rgba(30,30,30,0.1)')
    ctx.fillStyle = bodyGrad
    ctx.fill()

    // Right lung field
    ctx.beginPath()
    ctx.ellipse(W*0.62, H*0.5, W*0.2, H*0.3, -0.05, 0, Math.PI*2)
    ctx.fillStyle = '#0a0a0a'
    ctx.fill()
    ctx.strokeStyle = '#555'
    ctx.lineWidth = 1
    ctx.stroke()

    // Left lung field
    ctx.beginPath()
    ctx.ellipse(W*0.36, H*0.5, W*0.185, H*0.285, 0.05, 0, Math.PI*2)
    ctx.fillStyle = '#080808'
    ctx.fill()
    ctx.strokeStyle = '#555'
    ctx.lineWidth = 1
    ctx.stroke()

    // Mediastinum / heart shadow
    ctx.beginPath()
    ctx.ellipse(W*0.48, H*0.54, W*0.1, H*0.18, 0.1, 0, Math.PI*2)
    ctx.fillStyle = '#404040'
    ctx.fill()

    // Spine (bright white)
    ctx.beginPath()
    ctx.ellipse(W*0.5, H*0.78, W*0.04, H*0.055, 0, 0, Math.PI*2)
    ctx.fillStyle = '#f0f0f0'
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 0.5
    ctx.stroke()

    // Ribs (curved bright arcs)
    const ribCount = 4
    for (let r = 0; r < ribCount; r++) {
      const progress = r / (ribCount - 1)
      const ribY = H * (0.32 + progress * 0.36)
      ctx.beginPath()
      ctx.ellipse(W/2, ribY, W*(0.38 + progress*0.07), H*0.08, 0, 0, Math.PI)
      ctx.strokeStyle = `rgba(210,210,210,${0.55 - r*0.08})`
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    // Tumor — only visible in middle slices
    const midStart = totalSlices * 0.3
    const midEnd   = totalSlices * 0.7
    if (sliceIndex >= midStart && sliceIndex <= midEnd) {
      const t = (sliceIndex - midStart) / (midEnd - midStart)
      // bell curve — tumor appears/grows/shrinks
      const presence = Math.sin(t * Math.PI)
      const tumorRadius = Math.max(4, Math.min(
        presence * Math.sqrt(tumorVolume) * 1.8,
        28
      ))
      if (tumorRadius > 3) {
        // Tumor in right upper lobe (x ~ 62% of W, y ~ 38% of H)
        const tx = W * 0.63
        const ty = H * 0.37
        const grd = ctx.createRadialGradient(tx, ty, 0, tx, ty, tumorRadius)
        grd.addColorStop(0,   'rgba(255,60,30,0.95)')
        grd.addColorStop(0.6, 'rgba(200,20,10,0.7)')
        grd.addColorStop(1,   'rgba(160,10,5,0)')
        ctx.beginPath()
        ctx.arc(tx, ty, tumorRadius, 0, Math.PI * 2)
        ctx.fillStyle = grd
        ctx.fill()
        // Spiculated edge marks
        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2
          ctx.beginPath()
          ctx.moveTo(tx + Math.cos(angle) * tumorRadius * 0.7,
                     ty + Math.sin(angle) * tumorRadius * 0.7)
          ctx.lineTo(tx + Math.cos(angle) * (tumorRadius + 3),
                     ty + Math.sin(angle) * (tumorRadius + 3))
          ctx.strokeStyle = 'rgba(255,80,50,0.6)'
          ctx.lineWidth = 1
          ctx.stroke()
        }
      }
    }

    // Scan noise overlay
    const noiseData = ctx.createImageData(W, H)
    for (let i = 0; i < noiseData.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 12
      noiseData.data[i]     = n
      noiseData.data[i + 1] = n
      noiseData.data[i + 2] = n
      noiseData.data[i + 3] = 18
    }
    ctx.putImageData(noiseData, 0, 0)

    // DICOM metadata overlay
    ctx.font = '9px monospace'
    ctx.fillStyle = 'rgba(180,220,255,0.7)'
    ctx.fillText(`LUNG W:1500 L:-600`, 6, 14)
    ctx.fillText(`AX ${sliceIndex + 1}/${totalSlices}`, 6, H - 8)
    ctx.fillText(`CT NSCLC-RAD`, W - 82, 14)
  }, [sliceIndex, totalSlices, tumorVolume])

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={width}
      style={{ width: '100%', height: '100%', display: 'block' }}
    />
  )
}

// ── Single real slice card ─────────────────────────────────────────────────
function RealSliceCard({ slice, index, selected, onClick }) {
  return (
    <div
      onClick={() => onClick(index)}
      style={{
        cursor: 'pointer',
        border: `2px solid ${selected ? '#3b82f6' : 'transparent'}`,
        borderRadius: 6,
        overflow: 'hidden',
        position: 'relative',
        background: '#000',
        transition: 'border-color 0.15s',
      }}
    >
      <img
        src={`data:image/png;base64,${slice.image_b64}`}
        alt={`CT slice z=${slice.z_index}`}
        style={{ width: '100%', display: 'block' }}
      />
      {slice.has_gtv && (
        <div style={{
          position: 'absolute', top: 3, right: 3,
          background: 'rgba(239,68,68,0.85)',
          borderRadius: 3, padding: '1px 4px',
          fontSize: 8, fontFamily: 'monospace',
          color: '#fff', fontWeight: 700,
        }}>GTV</div>
      )}
      <div style={{
        position: 'absolute', bottom: 2, left: 3,
        fontSize: 8, fontFamily: 'monospace',
        color: 'rgba(150,200,255,0.8)',
      }}>
        {slice.z_pct}%
      </div>
    </div>
  )
}

// ── Main CTScanViewer ──────────────────────────────────────────────────────
export default function CTScanViewer({ patientId, tumorVolume = 20 }) {
  const [slices,      setSlices]      = useState([])
  const [loading,     setLoading]     = useState(true)
  const [realData,    setRealData]    = useState(false)
  const [selected,    setSelected]    = useState(4)   // middle slice
  const [viewMode,    setViewMode]    = useState('grid') // 'grid' | 'large'
  const SYNTH_COUNT = 9

  useEffect(() => {
    if (!patientId) return
    setLoading(true)
    axios.get(`${API}/patients/${patientId}/ct-slices?count=9`)
      .then(r => {
        if (r.data.slices && r.data.slices.length > 0) {
          setSlices(r.data.slices)
          setRealData(true)
          // Select first slice that has GTV, else middle
          const gtvIdx = r.data.slices.findIndex(s => s.has_gtv)
          setSelected(gtvIdx >= 0 ? gtvIdx : 4)
        } else {
          setRealData(false)
        }
        setLoading(false)
      })
      .catch(() => {
        setRealData(false)
        setLoading(false)
      })
  }, [patientId])

  const totalSynth = SYNTH_COUNT

  const headerStyle = {
    fontFamily: 'monospace',
    fontSize: 11,
    color: 'rgba(147,197,253,0.8)',
    letterSpacing: 0.5,
    marginBottom: 10,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  }

  const btnStyle = (active) => ({
    background: active ? 'rgba(59,130,246,0.3)' : 'rgba(255,255,255,0.05)',
    border: `1px solid ${active ? '#3b82f6' : 'rgba(255,255,255,0.1)'}`,
    borderRadius: 4, padding: '3px 8px',
    fontSize: 10, fontFamily: 'monospace',
    color: active ? '#93c5fd' : 'rgba(255,255,255,0.4)',
    cursor: 'pointer',
  })

  return (
    <div style={{
      background: '#060d16',
      border: '1px solid #1a2f4a',
      borderRadius: 10,
      padding: 14,
      fontFamily: 'monospace',
    }}>
      {/* Header */}
      <div style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: '#22c55e', fontSize: 9 }}>●</span>
          CT AXIAL SCAN — {patientId}
          {realData && <span style={{ color: '#22c55e', fontSize: 9, marginLeft: 4 }}>DICOM</span>}
          {!realData && !loading && <span style={{ color: '#f59e0b', fontSize: 9, marginLeft: 4 }}>SYNTHETIC</span>}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button style={btnStyle(viewMode === 'grid')} onClick={() => setViewMode('grid')}>GRID</button>
          <button style={btnStyle(viewMode === 'large')} onClick={() => setViewMode('large')}>DETAIL</button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div style={{
          height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'rgba(147,197,253,0.5)', fontSize: 12,
        }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>⚙️</div>
            Loading CT slices…
          </div>
        </div>
      )}

      {/* Grid view */}
      {!loading && viewMode === 'grid' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
          {realData
            ? slices.map((sl, i) => (
                <RealSliceCard
                  key={i} slice={sl} index={i}
                  selected={selected === i}
                  onClick={setSelected}
                />
              ))
            : Array.from({ length: totalSynth }, (_, i) => (
                <div
                  key={i}
                  onClick={() => setSelected(i)}
                  style={{
                    cursor: 'pointer',
                    border: `2px solid ${selected === i ? '#3b82f6' : 'transparent'}`,
                    borderRadius: 6, overflow: 'hidden', background: '#000',
                    position: 'relative',
                  }}
                >
                  <SyntheticCTSlice
                    sliceIndex={i}
                    totalSlices={totalSynth}
                    tumorVolume={tumorVolume}
                    width={80}
                  />
                </div>
              ))
          }
        </div>
      )}

      {/* Large / Detail view */}
      {!loading && viewMode === 'large' && (
        <div>
          <div style={{
            border: '1px solid #1a3a5a',
            borderRadius: 8,
            overflow: 'hidden',
            background: '#000',
            marginBottom: 8,
          }}>
            {realData && slices[selected] ? (
              <img
                src={`data:image/png;base64,${slices[selected].image_b64}`}
                alt="CT detail"
                style={{ width: '100%', display: 'block' }}
              />
            ) : (
              <SyntheticCTSlice
                sliceIndex={selected}
                totalSlices={totalSynth}
                tumorVolume={tumorVolume}
                width={300}
              />
            )}
          </div>
          {/* Slice strip */}
          <div style={{
            display: 'flex', gap: 3, overflowX: 'auto', paddingBottom: 2,
          }}>
            {(realData ? slices : Array.from({ length: totalSynth }, (_, i) => ({ z_pct: Math.round(i/(totalSynth-1)*100), has_gtv: i >= 3 && i <= 5 }))).map((sl, i) => (
              <div
                key={i}
                onClick={() => setSelected(i)}
                style={{
                  minWidth: 44, height: 44,
                  border: `2px solid ${selected === i ? '#3b82f6' : '#1a2f4a'}`,
                  borderRadius: 4, cursor: 'pointer', overflow: 'hidden',
                  background: '#000', position: 'relative', flexShrink: 0,
                }}
              >
                {realData && slices[i] ? (
                  <img src={`data:image/png;base64,${slices[i].image_b64}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <SyntheticCTSlice sliceIndex={i} totalSlices={totalSynth} tumorVolume={tumorVolume} width={44} />
                )}
                {sl.has_gtv && (
                  <div style={{
                    position: 'absolute', inset: 0,
                    border: '1.5px solid rgba(239,68,68,0.7)',
                    borderRadius: 3, pointerEvents: 'none',
                  }} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Legend */}
      {!loading && (
        <div style={{
          marginTop: 10, display: 'flex', gap: 14, flexWrap: 'wrap',
          fontSize: 9, color: 'rgba(148,163,184,0.6)',
          borderTop: '1px solid #1a2f4a', paddingTop: 8,
        }}>
          <span>W: 1500 HU</span>
          <span>L: -600 HU</span>
          <span style={{ color: 'rgba(239,68,68,0.7)' }}>■ GTV Tumor</span>
          {realData
            ? <span style={{ color: '#22c55e' }}>● Real DICOM data</span>
            : <span style={{ color: '#f59e0b' }}>● Synthetic (DICOM unavailable in browser)</span>
          }
        </div>
      )}
    </div>
  )
}
