import { useRef, useMemo, useEffect } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'

// ── Anatomically-styled lung lobe ─────────────────────────────────────────────
// Built from multiple overlapping ellipsoids to mimic real lung lobe shapes
function LungLobe({ position, scale, color, opacity }) {
  const matProps = {
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.85,
    metalness: 0.0,
  }

  return (
    <group position={position}>
      {/* Main lobe body */}
      <mesh scale={scale}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshPhysicalMaterial {...matProps} />
      </mesh>
      {/* Subtle surface texture bump — extra small ellipsoid overlay */}
      <mesh scale={[scale[0] * 0.95, scale[1] * 0.9, scale[2] * 0.98]}>
        <sphereGeometry args={[1, 16, 16]} />
        <meshPhysicalMaterial {...matProps} opacity={opacity * 0.18} wireframe={false} />
      </mesh>
    </group>
  )
}

// ── Wireframe overlay (ghost effect) ─────────────────────────────────────────
function LungWireframe({ position, scale }) {
  return (
    <mesh position={position} scale={scale}>
      <sphereGeometry args={[1.01, 20, 20]} />
      <meshBasicMaterial color="#b0d4f1" transparent opacity={0.08} wireframe />
    </mesh>
  )
}

// ── Bronchial tree (simplified tubes) ────────────────────────────────────────
function BronchialTree({ side, color }) {
  const branchData = useMemo(() => {
    const sign = side === 'right' ? 1 : -1
    return [
      // main bronchus
      { from: [sign * 0.05, 0.25, 0], to: [sign * 0.3, -0.1, 0], r: 0.028 },
      // upper lobe bronchus
      { from: [sign * 0.15, 0.05, 0], to: [sign * 0.45, 0.35, 0.05], r: 0.016 },
      // lower lobe bronchus
      { from: [sign * 0.25, -0.05, 0], to: [sign * 0.55, -0.45, 0], r: 0.016 },
      // middle (right only)
      ...(side === 'right' ? [{ from: [0.2, -0.05, 0], to: [0.5, 0.05, 0.12], r: 0.012 }] : []),
      // sub-branches upper
      { from: [sign * 0.35, 0.2, 0], to: [sign * 0.5, 0.5, 0.08], r: 0.009 },
      { from: [sign * 0.35, 0.2, 0], to: [sign * 0.6, 0.3, -0.05], r: 0.009 },
    ]
  }, [side])

  return (
    <group>
      {branchData.map((b, i) => {
        const start = new THREE.Vector3(...b.from)
        const end = new THREE.Vector3(...b.to)
        const dir = end.clone().sub(start)
        const length = dir.length()
        const mid = start.clone().add(dir.clone().multiplyScalar(0.5))
        const up = new THREE.Vector3(0, 1, 0)
        const quat = new THREE.Quaternion().setFromUnitVectors(
          up, dir.clone().normalize()
        )
        return (
          <mesh key={i} position={mid.toArray()} quaternion={quat.toArray()}>
            <cylinderGeometry args={[b.r, b.r * 0.85, length, 8]} />
            <meshPhysicalMaterial
              color={color}
              transparent
              opacity={0.45}
              roughness={0.6}
            />
          </mesh>
        )
      })}
    </group>
  )
}

// ── Tumor mesh with pulsation + healing ──────────────────────────────────────
function TumorMesh({ scale, inTreatment, responseCategory, tumorSide = 'right' }) {
  const ref = useRef()
  const pulseRef = useRef(0)
  const glowRef = useRef()

  // Tumor position inside correct lung
  const tumorPos = useMemo(() => {
    const x = tumorSide === 'right' ? 0.42 : -0.42
    return [x, 0.18, 0.05]
  }, [tumorSide])

  const baseColor = useMemo(() => {
    if (responseCategory === 'major_response')    return new THREE.Color(0.0, 0.9, 0.3)
    if (responseCategory === 'partial_response')  return new THREE.Color(0.4, 0.9, 0.1)
    if (responseCategory === 'stable_disease')    return new THREE.Color(1.0, 0.7, 0.0)
    if (responseCategory === 'progressive_disease') return new THREE.Color(1.0, 0.08, 0.05)
    return new THREE.Color(1.0, 0.0, 0.0)  // default vivid red #FF0000
  }, [responseCategory])

  useFrame((state) => {
    if (!ref.current) return
    // 48 bpm pulsation = 0.8 Hz = ~0.05 rad per frame at 60fps
    pulseRef.current += inTreatment ? 0.055 : 0.025
    const bpm48pulse = 1.0 + Math.sin(pulseRef.current * 0.8) * 0.045
    ref.current.scale.setScalar(scale * bpm48pulse)

    if (ref.current.material) {
      ref.current.material.emissiveIntensity = inTreatment
        ? 0.4 + Math.abs(Math.sin(pulseRef.current * 4)) * 0.45
        : 0.18 + Math.sin(pulseRef.current) * 0.07
    }
    // Glow halo
    if (glowRef.current) {
      glowRef.current.scale.setScalar(scale * bpm48pulse * 1.6)
      glowRef.current.material.opacity = inTreatment
        ? 0.1 + Math.abs(Math.sin(pulseRef.current * 3)) * 0.12
        : 0.06
    }
  })

  return (
    <group>
      {/* Glow halo */}
      <mesh ref={glowRef} position={tumorPos}>
        <sphereGeometry args={[0.22, 20, 20]} />
        <meshPhysicalMaterial
          color={baseColor}
          transparent
          opacity={0.07}
          depthWrite={false}
          side={THREE.BackSide}
        />
      </mesh>
      {/* Tumor core — spiculated (spiky) via icosahedron */}
      <mesh ref={ref} position={tumorPos}>
        <icosahedronGeometry args={[0.19, 1]} />
        <meshPhongMaterial
          color={baseColor}
          emissive={baseColor}
          emissiveIntensity={0.22}
          transparent
          opacity={0.92}
          shininess={80}
          flatShading
        />
      </mesh>
    </group>
  )
}

// ── Treatment particle beam ───────────────────────────────────────────────────
function TreatmentParticles({ inTreatment, treatmentType, tumorSide = 'right' }) {
  const meshRef = useRef()
  const count = 100
  const tumorX = tumorSide === 'right' ? 0.42 : -0.42

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      arr[i * 3]     = (Math.random() - 0.5) * 3.5
      arr[i * 3 + 1] = (Math.random() - 0.5) * 3.5
      arr[i * 3 + 2] = (Math.random() - 0.5) * 3.5
    }
    return arr
  }, [])

  const particleColor = useMemo(() => {
    if (treatmentType === 'radiation')     return new THREE.Color(0.0, 0.9, 1.0)
    if (treatmentType === 'chemo')         return new THREE.Color(0.4, 1.0, 0.2)
    if (treatmentType === 'immunotherapy') return new THREE.Color(0.6, 0.3, 1.0)
    return new THREE.Color(1.0, 0.6, 0.0)
  }, [treatmentType])

  useFrame(() => {
    if (!meshRef.current || !inTreatment) return
    const pos = meshRef.current.geometry.attributes.position.array
    for (let i = 0; i < count; i++) {
      const dx = tumorX - pos[i * 3]
      const dy = 0.18 - pos[i * 3 + 1]
      const dz = 0.05 - pos[i * 3 + 2]
      const dist = Math.sqrt(dx*dx + dy*dy + dz*dz)
      if (dist < 0.22) {
        pos[i * 3]     = (Math.random() - 0.5) * 3.5
        pos[i * 3 + 1] = (Math.random() - 0.5) * 3.5
        pos[i * 3 + 2] = (Math.random() - 0.5) * 3.5
      } else {
        pos[i * 3]     += (dx / dist) * 0.028
        pos[i * 3 + 1] += (dy / dist) * 0.028
        pos[i * 3 + 2] += (dz / dist) * 0.028
      }
    }
    meshRef.current.geometry.attributes.position.needsUpdate = true
  })

  if (!inTreatment) return null

  return (
    <points ref={meshRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color={particleColor} size={0.05} transparent opacity={0.75} sizeAttenuation />
    </points>
  )
}

// ── High-fidelity anatomical lung ─────────────────────────────────────────────
function AnatomicalLungs({ tumorSide = 'right' }) {
  const lungColor = '#8ecae6'
  const baseOpacity = 0.22

  return (
    <group>
      {/* ── RIGHT LUNG (3 lobes: upper, middle, lower) ── */}
      {/* Right Upper Lobe */}
      <LungLobe position={[0.38, 0.52, 0.02]}  scale={[0.38, 0.42, 0.32]} color={lungColor} opacity={baseOpacity} />
      <LungWireframe position={[0.38, 0.52, 0.02]} scale={[0.38, 0.42, 0.32]} />
      {/* Right Middle Lobe */}
      <LungLobe position={[0.42, 0.08, 0.08]}  scale={[0.32, 0.28, 0.28]} color={lungColor} opacity={baseOpacity} />
      <LungWireframe position={[0.42, 0.08, 0.08]} scale={[0.32, 0.28, 0.28]} />
      {/* Right Lower Lobe */}
      <LungLobe position={[0.38, -0.42, -0.02]} scale={[0.40, 0.48, 0.34]} color={lungColor} opacity={baseOpacity} />
      <LungWireframe position={[0.38, -0.42, -0.02]} scale={[0.40, 0.48, 0.34]} />

      {/* ── LEFT LUNG (2 lobes: upper+lingula, lower) ── */}
      {/* Left Upper Lobe */}
      <LungLobe position={[-0.36, 0.46, 0.02]}  scale={[0.34, 0.52, 0.30]} color={lungColor} opacity={baseOpacity} />
      <LungWireframe position={[-0.36, 0.46, 0.02]} scale={[0.34, 0.52, 0.30]} />
      {/* Left Lower Lobe */}
      <LungLobe position={[-0.38, -0.40, -0.02]} scale={[0.36, 0.46, 0.32]} color={lungColor} opacity={baseOpacity} />
      <LungWireframe position={[-0.38, -0.40, -0.02]} scale={[0.36, 0.46, 0.32]} />

      {/* Bronchial trees */}
      <BronchialTree side="right" color="#93c5fd" />
      <BronchialTree side="left"  color="#93c5fd" />

      {/* Trachea stub */}
      <mesh position={[0, 0.72, 0]} rotation={[0, 0, 0]}>
        <cylinderGeometry args={[0.045, 0.06, 0.55, 12]} />
        <meshPhysicalMaterial color="#93c5fd" transparent opacity={0.45} roughness={0.6} />
      </mesh>
    </group>
  )
}

// ── Spatial axis labels ───────────────────────────────────────────────────────
function AxisLabels() {
  // Simple axis markers using thin lines
  const axes = [
    { dir: [1,0,0], color: '#ef4444', label: 'R' },
    { dir: [-1,0,0], color: '#3b82f6', label: 'L' },
    { dir: [0,1,0], color: '#22c55e', label: 'SUP' },
    { dir: [0,-1,0], color: '#f59e0b', label: 'INF' },
  ]
  return (
    <group>
      {axes.map((ax, i) => {
        const [x,y,z] = ax.dir
        return (
          <mesh key={i} position={[x*1.4, y*1.4, z*1.4]}>
            <sphereGeometry args={[0.025, 8, 8]} />
            <meshBasicMaterial color={ax.color} />
          </mesh>
        )
      })}
    </group>
  )
}

// ── Damage zone ring ──────────────────────────────────────────────────────────
function DamageZone({ radius, opacity, tumorSide = 'right' }) {
  if (opacity < 0.05) return null
  const x = tumorSide === 'right' ? 0.42 : -0.42
  return (
    <mesh position={[x, 0.18, 0.05]}>
      <sphereGeometry args={[radius, 16, 16]} />
      <meshPhongMaterial color="#ff6600" transparent opacity={opacity} wireframe side={THREE.DoubleSide} />
    </mesh>
  )
}

// ── Bounding box ──────────────────────────────────────────────────────────────
function BoundingBox() {
  return (
    <mesh>
      <boxGeometry args={[1.2, 1.6, 0.82]} />
      <meshBasicMaterial color="#2a4a6b" transparent opacity={0.08} wireframe />
    </mesh>
  )
}

// ── Main scene ────────────────────────────────────────────────────────────────
export default function SimulationScene({
  tumorScale = 1,
  inTreatment = false,
  treatmentType = 'radiation',
  responseCategory = 'stable_disease',
  sideEffectLevel = 0,
  height = 420,
  tumorSide = 'right',   // NEW: from digital twin data
}) {
  const clampedScale = Math.max(0.05, Math.min(tumorScale, 2.5))
  const damageRadius = 0.22 + clampedScale * 0.28
  const damageOpacity = Math.max(0, (sideEffectLevel - 3) / 10) * 0.38

  return (
    <div style={{
      height, background: 'linear-gradient(160deg, #060d1a 0%, #0d1e38 50%, #0a1628 100%)',
      border: '1px solid #1a2f4a', borderRadius: 12,
      position: 'relative', overflow: 'hidden',
    }}>
      {/* HUD overlay */}
      <div style={{
        position: 'absolute', top: 14, right: 16, zIndex: 20,
        display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end',
      }}>
        {inTreatment && (
          <span className="badge badge-amber">⚡ TREATMENT ACTIVE</span>
        )}
        <span className={`badge ${
          responseCategory === 'major_response'   ? 'badge-green' :
          responseCategory === 'partial_response' ? 'badge-green' :
          responseCategory === 'stable_disease'   ? 'badge-blue' :
          'badge-red'
        }`}>
          {responseCategory?.replace(/_/g, ' ').toUpperCase()}
        </span>
      </div>

      {/* Axis legend */}
      <div style={{
        position: 'absolute', bottom: 14, left: 16, zIndex: 20,
        display: 'flex', gap: 10, fontSize: 9,
        fontFamily: 'monospace', color: 'rgba(255,255,255,0.4)',
      }}>
        <span style={{ color: '#ef4444' }}>● R</span>
        <span style={{ color: '#3b82f6' }}>● L</span>
        <span style={{ color: '#22c55e' }}>● SUP</span>
        <span style={{ color: '#f59e0b' }}>● INF</span>
        <span style={{ color: '#93c5fd' }}>| Tumor: {tumorSide?.toUpperCase()} lung</span>
      </div>

      <Canvas
        camera={{ position: [0, 0.1, 3.2], fov: 42 }}
        gl={{ antialias: true, alpha: true }}
      >
        <ambientLight intensity={0.35} />
        <directionalLight position={[4, 6, 4]}  intensity={0.75} />
        <directionalLight position={[-3, 2, -3]} intensity={0.3} color="#93c5fd" />
        <pointLight position={[0, 3, 2]} intensity={0.5} color={new THREE.Color(0, 0.75, 1)} />
        {inTreatment && (
          <pointLight
            position={[tumorSide === 'right' ? 0.42 : -0.42, 0.18, 0.05]}
            intensity={1.8}
            distance={2.2}
            color={
              treatmentType === 'radiation'     ? new THREE.Color(0, 0.9, 1) :
              treatmentType === 'chemo'         ? new THREE.Color(0.4, 1, 0.2) :
              treatmentType === 'immunotherapy' ? new THREE.Color(0.6, 0.3, 1) :
              new THREE.Color(1, 0.6, 0)
            }
          />
        )}

        <BoundingBox />
        <AxisLabels />
        <AnatomicalLungs tumorSide={tumorSide} />
        <DamageZone radius={damageRadius} opacity={damageOpacity} tumorSide={tumorSide} />
        <TumorMesh
          scale={clampedScale}
          inTreatment={inTreatment}
          responseCategory={responseCategory}
          tumorSide={tumorSide}
        />
        <TreatmentParticles
          inTreatment={inTreatment}
          treatmentType={treatmentType}
          tumorSide={tumorSide}
        />

        <OrbitControls
          autoRotate={false}
          enablePan={false}
          minDistance={1.8}
          maxDistance={8}
          target={[0, 0, 0]}
        />
      </Canvas>
    </div>
  )
}
