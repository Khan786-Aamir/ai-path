import { Line, MeshReflectorMaterial, Sparkles, Stars } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DroneMesh } from "./DroneMesh";

interface HeroBackground3DProps {
  lowGraphics?: boolean;
  isTransitioning?: boolean;
  onTelemetryTick?: (data: { x: number; y: number; z: number; progress: number }) => void;
}

const CITY_TOWERS: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [
  { pos: [-1.2, 1.3, -4.6], size: [1.3, 2.6, 1.3] },
  { pos: [1.8, 1.8, -5.4], size: [1.6, 3.6, 1.5] },
  { pos: [5.4, 2.1, -4.8], size: [1.5, 4.2, 1.4] },
  { pos: [6.8, 1.4, -1.6], size: [1.4, 2.8, 1.6] },
  { pos: [5.8, 1.6, 3.2], size: [1.6, 3.2, 1.5] },
  { pos: [-0.8, 1.1, 3.6], size: [1.4, 2.2, 1.4] },
];

function HeroScene({
  lowGraphics = false,
  isTransitioning = false,
  onTelemetryTick,
}: HeroBackground3DProps) {
  const { camera, pointer } = useThree();
  const droneGroupRef = useRef<THREE.Group>(null);
  const dangerMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const dangerEdgeRef = useRef<THREE.LineBasicMaterial>(null);
  const safePathRef = useRef<any>(null);
  const trailLineRef = useRef<any>(null);
  const lastTelemetryRef = useRef(0);

  // Offset scene cleanly to the RIGHT half so left-column typography never overlaps
  const safeCurve = useMemo(() => {
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.2, 1.25, 2.5),
      new THREE.Vector3(1.1, 2.35, 2.7),
      new THREE.Vector3(2.9, 3.25, 1.75),
      new THREE.Vector3(4.5, 2.8, -0.35),
      new THREE.Vector3(5.3, 1.65, -2.5),
    ]);
  }, []);

  const fullSafePoints = useMemo(() => safeCurve.getPoints(120), [safeCurve]);

  const blockedLinePoints = useMemo(
    () => [
      new THREE.Vector3(-0.2, 1.25, 2.5),
      new THREE.Vector3(2.55, 1.45, 0.0),
      new THREE.Vector3(5.3, 1.65, -2.5),
    ],
    []
  );

  // Base camera pose framing the right-hand 3D obstacle field
  const baseCamPos = useMemo(() => new THREE.Vector3(-2.6, 3.8, 8.9), []);
  const baseLookAt = useMemo(() => new THREE.Vector3(1.1, 1.65, 0.0), []);
  const flyInTarget = useMemo(() => new THREE.Vector3(2.5, 2.4, 1.2), []);
  const currentLookAt = useRef(new THREE.Vector3(1.1, 1.65, 0.0));

  useEffect(() => {
    camera.position.copy(baseCamPos);
    camera.lookAt(baseLookAt);
  }, [baseCamPos, baseLookAt, camera]);

  useFrame(({ clock }, delta) => {
    const elapsed = clock.getElapsedTime();
    const cycle = (elapsed * 0.14) % 1;

    // 1. Camera mouse parallax or fly-in transition
    if (isTransitioning) {
      camera.position.lerp(flyInTarget, Math.min(1, delta * 3.8));
      currentLookAt.current.lerp(new THREE.Vector3(3.4, 1.9, -1.2), Math.min(1, delta * 4.2));
      camera.lookAt(currentLookAt.current);
    } else {
      const targetX = baseCamPos.x + pointer.x * 0.55;
      const targetY = baseCamPos.y + pointer.y * 0.35;
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, Math.min(1, delta * 2.5));
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, Math.min(1, delta * 2.5));
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, baseCamPos.z, Math.min(1, delta * 2.5));
      currentLookAt.current.lerp(baseLookAt, Math.min(1, delta * 2.5));
      camera.lookAt(currentLookAt.current);
    }

    // 2. Quadcopter flight + realistic banking on turns
    const pos = safeCurve.getPointAt(cycle);
    const tangent = safeCurve.getTangentAt(cycle).normalize();
    const ahead = safeCurve.getTangentAt((cycle + 0.03) % 1).normalize();
    const turnRate = tangent.x * ahead.z - tangent.z * ahead.x;

    if (droneGroupRef.current) {
      droneGroupRef.current.position.set(
        pos.x,
        pos.y + Math.sin(elapsed * 2.6) * 0.05,
        pos.z
      );
      const yaw = Math.atan2(tangent.x, tangent.z);
      droneGroupRef.current.rotation.set(
        0.12 + tangent.y * 0.25,
        yaw,
        THREE.MathUtils.clamp(turnRate * 4.2, -0.45, 0.45)
      );
    }

    // 3. Draw safe green route ahead of drone & pulse red danger obstacle
    const drawRatio = Math.min(1, cycle * 1.18 + 0.08);
    if (safePathRef.current?.geometry) {
      const totalPts = fullSafePoints.length;
      const visibleCount = Math.max(2, Math.floor(drawRatio * totalPts));
      safePathRef.current.geometry.setDrawRange(0, visibleCount);
    }
    if (trailLineRef.current?.geometry) {
      const totalPts = fullSafePoints.length;
      const startIdx = Math.max(0, Math.floor(cycle * totalPts) - 18);
      const count = Math.max(2, Math.floor(cycle * totalPts) - startIdx);
      trailLineRef.current.geometry.setDrawRange(startIdx, count);
    }

    const dangerPulse = 0.5 + 0.5 * Math.sin(elapsed * 3.4);
    if (dangerMatRef.current) {
      dangerMatRef.current.emissiveIntensity = 0.45 + dangerPulse * 0.65;
    }
    if (dangerEdgeRef.current) {
      dangerEdgeRef.current.opacity = 0.6 + dangerPulse * 0.4;
    }

    // Throttle React telemetry HUD updates (~10 Hz) so 3D loop stays 60 FPS
    if (onTelemetryTick && elapsed - lastTelemetryRef.current > 0.1) {
      lastTelemetryRef.current = elapsed;
      onTelemetryTick({
        x: Number((pos.x + 2.4).toFixed(2)),
        y: Number((pos.z + 5.0).toFixed(2)),
        z: Number(pos.y.toFixed(2)),
        progress: Math.round(cycle * 100),
      });
    }
  });

  return (
    <>
      <color attach="background" args={["#020512"]} />
      <fog attach="fog" args={["#020512", 9, 26]} />

      <ambientLight intensity={0.42} />
      <directionalLight position={[8, 14, 10]} intensity={1.25} color="#e0f2fe" />
      <pointLight position={[2.6, 4.2, 0]} intensity={3.2} color="#f43f5e" distance={8} />
      <pointLight position={[4.5, 4.8, 2.5]} intensity={2.4} color="#22d3ee" distance={10} />
      <pointLight position={[-1, 3.5, 3]} intensity={1.8} color="#22c55e" distance={8} />

      <Stars radius={30} depth={20} count={lowGraphics ? 220 : 750} factor={2.5} saturation={0.4} fade speed={0.45} />
      <Sparkles
        count={lowGraphics ? 25 : 85}
        scale={[15, 6, 13]}
        position={[2.5, 2.2, 0]}
        size={2.1}
        speed={0.28}
        color="#38bdf8"
        opacity={0.65}
      />

      {/* Reflective Night Grid Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[2, -0.02, 0]}>
        <planeGeometry args={[36, 36]} />
        {lowGraphics ? (
          <meshStandardMaterial color="#030816" roughness={0.9} metalness={0.1} />
        ) : (
          <MeshReflectorMaterial
            blur={[260, 80]}
            resolution={512}
            mixBlur={0.9}
            mixStrength={22}
            roughness={0.72}
            depthScale={1.0}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.35}
            color="#040b1d"
            metalness={0.65}
            mirror={0.4}
          />
        )}
      </mesh>
      <gridHelper args={[36, 36, "#0284c7", "#0c1938"]} position={[2, 0.005, 0]} />

      {/* Background Night City Obstacle Field */}
      {CITY_TOWERS.map((tower, idx) => (
        <group key={idx} position={tower.pos}>
          <mesh>
            <boxGeometry args={tower.size} />
            <meshStandardMaterial
              color="#0b152b"
              metalness={0.75}
              roughness={0.35}
              transparent
              opacity={0.82}
            />
          </mesh>
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(...tower.size)]} />
            <lineBasicMaterial color="#1e3a8a" transparent opacity={0.45} />
          </lineSegments>
        </group>
      ))}

      {/* Central Blocking Danger Obstacle (Red-Orange Glow) */}
      <group position={[2.55, 1.45, 0.0]}>
        <mesh>
          <boxGeometry args={[1.65, 2.9, 1.85]} />
          <meshPhysicalMaterial
            ref={dangerMatRef}
            color="#f43f5e"
            emissive="#fb7185"
            emissiveIntensity={0.75}
            transparent
            opacity={0.32}
            roughness={0.18}
            metalness={0.25}
          />
        </mesh>
        <lineSegments>
          <edgesGeometry args={[new THREE.BoxGeometry(1.65, 2.9, 1.85)]} />
          <lineBasicMaterial
            ref={dangerEdgeRef}
            color="#fb923c"
            transparent
            opacity={0.95}
          />
        </lineSegments>
      </group>

      {/* Start & Goal Beacons */}
      <mesh position={[-0.2, 1.25, 2.5]}>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshStandardMaterial
          color="#22d3ee"
          emissive="#22d3ee"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[5.3, 1.65, -2.5]}>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshStandardMaterial
          color="#22c55e"
          emissive="#22c55e"
          emissiveIntensity={2.4}
          toneMapped={false}
        />
      </mesh>

      {/* Direct Blocked Line (Dashed Red-Orange) */}
      <Line
        points={blockedLinePoints}
        color="#f43f5e"
        lineWidth={2.0}
        transparent
        opacity={0.78}
        dashed
        dashSize={0.26}
        gapSize={0.16}
      />

      {/* Safe Green Detour Path (Draws itself smoothly) */}
      <Line
        ref={safePathRef}
        points={fullSafePoints}
        color="#22c55e"
        lineWidth={3.2}
        transparent
        opacity={0.92}
      />

      {/* Bright Glowing Drone Trail */}
      <Line
        ref={trailLineRef}
        points={fullSafePoints}
        color="#67e8f9"
        lineWidth={5.2}
        transparent
        opacity={0.45}
      />

      {/* Detailed Banking Quadcopter */}
      <group ref={droneGroupRef}>
        <group rotation={[-Math.PI / 2, 0, 0]}>
          <DroneMesh scale={1.32} color="#22c55e" detailed={!lowGraphics} />
        </group>
      </group>

      {/* Subtle Bloom + Vignette Postprocessing */}
      {!lowGraphics && (
        <EffectComposer multisampling={0}>
          <Bloom
            intensity={0.75}
            luminanceThreshold={0.78}
            luminanceSmoothing={0.28}
            mipmapBlur
          />
          <Vignette eskil={false} offset={0.22} darkness={0.55} />
        </EffectComposer>
      )}
    </>
  );
}

export function HeroBackground3D({
  lowGraphics = false,
  isTransitioning = false,
  onTelemetryTick,
}: HeroBackground3DProps) {
  return (
    <div className="absolute inset-0 pointer-events-none">
      <Canvas
        dpr={lowGraphics ? [1, 1] : [1, 1.75]}
        camera={{ position: [-2.6, 3.8, 8.9], fov: 46 }}
        gl={{ antialias: !lowGraphics, powerPreference: "high-performance" }}
      >
        <HeroScene
          lowGraphics={lowGraphics}
          isTransitioning={isTransitioning}
          onTelemetryTick={onTelemetryTick}
        />
      </Canvas>
    </div>
  );
}
