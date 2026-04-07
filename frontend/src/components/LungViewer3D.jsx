/**
 * LungViewer3D.jsx  —  v2 fixed
 *
 * Fixes applied:
 *  1. Default rotation set to front-view (anatomical anterior view)
 *  2. Scale/rotation corrected so lungs face forward, not sideways/upside-down
 *  3. Fallback procedural lung uses proper lobe shapes instead of single sphere
 *  4. Camera starts at front, auto-resets to front on "Reset"
 */

import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, useGLTF, Bounds, Html } from '@react-three/drei'
import * as THREE from 'three'

const API = 'http://localhost:8001'

// ── Inner component — loads both GLBs via useGLTF ────────────────────────────
function LungModel({ patientId, showTumor, wireframe }) {
  const lungUrl  = `${API}/patients/${patientId}/lung-mesh`
  const tumorUrl = `${API}/patients/${patientId}/tumor-mesh`

  const lung  = useGLTF(lungUrl)
  const tumor = useGLTF(tumorUrl)

  useEffect(() => {
    lung.scene.traverse(child => {
      if (child.isMesh) {
        child.material = new THREE.MeshPhysicalMaterial({
          color:       new THREE.Color('#93c5fd'),
          transparent: true,
          opacity:     wireframe ? 0.08 : 0.28,
          side:        THREE.DoubleSide,
          roughness:   0.4,
          metalness:   0.0,
          depthWrite:  false,
          wireframe:   wireframe,
        })
      }
    })
  }, [lung.scene, wireframe])

  useEffect(() => {
    if (!showTumor) return
    tumor.scene.traverse(child => {
      if (child.isMesh) {
        child.material = new THREE.MeshPhysicalMaterial({
          color:            new THREE.Color('#ef4444'),
          transparent:      true,
          opacity:          0.85,
          roughness:        0.3,
          metalness:        0.1,
          emissive:         new THREE.Color('#ef4444'),
          emissiveIntensity: 0.25,
        })
      }
    })
  }, [tumor.scene, showTumor])

  // FIXED: scale keeps proportions, rotation = 0 for correct anterior (front) view
  // Original had rotation [-π/2, π, 0] which caused upside-down / sideways rendering
  // Correct anterior view: the model faces +Z (toward camera), superior is +Y
  const SCALE = 0.008
  return (
    <Bounds fit clip observe margin={1.3}>
      <group
        scale={[SCALE, SCALE, SCALE]}
        rotation={[-Math.PI / 2, 0, 0]}   // FIX v2: anterior (front-facing) view, superior up
      >
        <primitive object={lung.scene} />
        {showTumor && <primitive object={tumor.scene} />}
      </group>
    </Bounds>
  )
}

// ── Loading overlay ───────────────────────────────────────────────────────────
function LoadingIndicator() {
  return (
    <Html center>
      <div style={{
        textAlign: 'center',
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        color: '#93c5fd',
      }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🫁</div>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Generating 3D Twin…</div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>Meshing CT segmentation</div>
      </div>
    </Html>
  )
}

// ── Procedural fallback — anatomical lobes ────────────────────────────────────
function FallbackLung({ showTumor }) {
  const lungMat = (
    <meshPhysicalMaterial
      color="#93c5fd"
      transparent opacity={0.25}
      side={THREE.DoubleSide}
      roughness={0.7}
      depthWrite={false}
    />
  )
  return (
    <group>
      {/* Right lung — 3 lobes */}
      <mesh position={[0.55, 0.35, 0]}  scale={[0.55, 0.62, 0.42]}><sphereGeometry args={[1,24,24]} />{lungMat}</mesh>
      <mesh position={[0.58, -0.05, 0]} scale={[0.48, 0.4, 0.36]}><sphereGeometry args={[1,20,20]} />{lungMat}</mesh>
      <mesh position={[0.55, -0.55, 0]} scale={[0.58, 0.65, 0.45]}><sphereGeometry args={[1,24,24]} />{lungMat}</mesh>
      {/* Left lung — 2 lobes */}
      <mesh position={[-0.5, 0.28, 0]}  scale={[0.5, 0.72, 0.40]}><sphereGeometry args={[1,24,24]} />{lungMat}</mesh>
      <mesh position={[-0.52,-0.52, 0]} scale={[0.52, 0.60, 0.42]}><sphereGeometry args={[1,24,24]} />{lungMat}</mesh>

      {/* Tumor (right upper lobe) */}
      {showTumor && (
        <mesh position={[0.62, 0.45, 0.1]}>
          <icosahedronGeometry args={[0.22, 1]} />
          <meshPhysicalMaterial
            color="#ef4444" emissive="#ef4444" emissiveIntensity={0.3}
            transparent opacity={0.88} flatShading
          />
        </mesh>
      )}
    </group>
  )
}

// ── Error boundary wrapper ────────────────────────────────────────────────────
function SafeLungModel({ patientId, showTumor, wireframe, onError }) {
  const [failed, setFailed] = useState(false)

  if (failed) return <FallbackLung showTumor={showTumor} />

  return (
    <Suspense fallback={<LoadingIndicator />}>
      <ErrorCatcher onError={() => setFailed(true)}>
        <LungModel patientId={patientId} showTumor={showTumor} wireframe={wireframe} />
      </ErrorCatcher>
    </Suspense>
  )
}

// Simple error catcher using class component trick
import { Component } from 'react'
class ErrorCatcher extends Component {
  state = { error: false }
  static getDerivedStateFromError() { return { error: true } }
  componentDidCatch() { this.props.onError?.() }
  render() {
    if (this.state.error) return null
    return this.props.children
  }
}

// ── Main export ───────────────────────────────────────────────────────────────
export default function LungViewer3D({ patientId, tumorVolume, showTumor = true, wireframe = false, height = 480 }) {
  const controlsRef = useRef(null)

  const handleReset = () => {
    if (!controlsRef.current) return
    controlsRef.current.reset()
    controlsRef.current.update()
  }

  const rotate = (deltaAzimuth, deltaPolar = 0) => {
    if (!controlsRef.current) return
    const c = controlsRef.current
    c.setAzimuthalAngle(c.getAzimuthalAngle() + deltaAzimuth)
    if (deltaPolar) c.setPolarAngle(c.getPolarAngle() + deltaPolar)
    c.update()
  }

  const btnStyle = {
    background: 'rgba(255,255,255,0.08)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 8, padding: '6px 14px',
    fontSize: 12, fontWeight: 600,
    color: 'rgba(255,255,255,0.75)',
    cursor: 'pointer',
    fontFamily: 'Plus Jakarta Sans, sans-serif',
  }

  return (
    <div style={{ position: 'relative' }}>
      <div style={{
        width: '100%', height,
        overflow: 'hidden',
        position: 'relative',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%)',
      }}>
        {/* Axis legend overlay */}
        <div style={{
          position: 'absolute', top: 12, left: 14, zIndex: 20,
          display: 'flex', flexDirection: 'column', gap: 3,
          fontSize: 9, fontFamily: 'monospace',
        }}>
          {[['ANT', '#93c5fd'], ['POST', '#64748b'], ['SUP', '#22c55e'], ['INF', '#f59e0b'], ['R', '#ef4444'], ['L', '#3b82f6']].map(([l, c]) => (
            <span key={l} style={{ color: c }}>● {l}</span>
          ))}
        </div>

        <Canvas
          camera={{ position: [0, 0, 8], fov: 50, near: 0.01, far: 1000 }}
          gl={{ antialias: true, alpha: false }}
        >
          <ambientLight intensity={0.65} />
          <directionalLight position={[200, 300, 200]} intensity={1.2} />
          <directionalLight position={[-200, -100, -200]} intensity={0.4} color="#93c5fd" />
          <pointLight position={[0, 200, 300]} intensity={0.5} color="#ffffff" />

          <Suspense fallback={<LoadingIndicator />}>
            {patientId ? (
              <SafeLungModel patientId={patientId} showTumor={showTumor} wireframe={wireframe} />
            ) : (
              <FallbackLung showTumor={showTumor} />
            )}
          </Suspense>

          <OrbitControls
            ref={controlsRef}
            enablePan={true}
            enableZoom={true}
            enableRotate={true}
            autoRotate={false}
            // Default target = center, camera starts at front (Z+)
            target={[0, 0, 0]}
          />
        </Canvas>

        <div style={{
          position: 'absolute', bottom: 16, left: 16,
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 11, color: 'rgba(255,255,255,0.45)',
          pointerEvents: 'none',
        }}>
          {patientId} • Drag to rotate • Scroll to zoom
        </div>

        {tumorVolume && (
          <div style={{
            position: 'absolute', top: 12, right: 14, zIndex: 20,
            background: 'rgba(239,68,68,0.12)',
            border: '1px solid rgba(239,68,68,0.3)',
            borderRadius: 6, padding: '4px 10px',
            fontSize: 11, fontFamily: 'monospace',
            color: '#fca5a5',
          }}>
            GTV {tumorVolume} cm³
          </div>
        )}
      </div>

      {/* Rotation controls */}
      <div style={{
        display: 'flex', justifyContent: 'center',
        alignItems: 'center', gap: 6, padding: '10px 0',
        background: 'rgba(0,0,0,0.35)',
        borderTop: '1px solid rgba(255,255,255,0.07)',
        flexWrap: 'wrap',
      }}>
        <button onClick={() => rotate(-Math.PI / 6)}           style={btnStyle}>← Left</button>
        <button onClick={() => rotate( Math.PI / 6)}           style={btnStyle}>Right →</button>
        <button onClick={() => rotate(0, -Math.PI / 12)}       style={btnStyle}>↑ Tilt</button>
        <button onClick={() => rotate(0,  Math.PI / 12)}       style={btnStyle}>↓ Tilt</button>
        <button onClick={() => rotate(Math.PI)}                style={{ ...btnStyle, background: 'rgba(37,99,235,0.2)', color: '#93c5fd' }}>↺ Posterior</button>
        <button onClick={handleReset}                          style={{ ...btnStyle, background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.35)' }}>⌂ Front</button>
      </div>
    </div>
  )
}
