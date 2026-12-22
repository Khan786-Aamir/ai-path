import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

interface DroneMeshProps {
  scale?: number;
  color?: string;
  detailed?: boolean;
}

const ROTOR_OFFSETS: Array<{ pos: [number, number, number]; navColor: string }> = [
  { pos: [0.27, 0.25, 0.055], navColor: "#22c55e" },  // Front-right (Starboard green)
  { pos: [-0.27, 0.25, 0.055], navColor: "#ef4444" }, // Front-left (Port red)
  { pos: [-0.27, -0.25, 0.055], navColor: "#38bdf8" }, // Rear-left
  { pos: [0.27, -0.25, 0.055], navColor: "#38bdf8" },  // Rear-right
];

export function DroneMesh({ scale = 1, color = "#22c55e", detailed = true }: DroneMeshProps) {
  const rotorRefs = useRef<Array<THREE.Mesh | null>>([]);
  const strobeRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }, delta) => {
    rotorRefs.current.forEach((rotor, idx) => {
      if (rotor) {
        rotor.rotation.z += delta * (idx % 2 === 0 ? 28 : -28);
      }
    });
    if (strobeRef.current) {
      const pulse = Math.sin(clock.getElapsedTime() * 7.5) > 0.35 ? 3.2 : 0.6;
      const mat = strobeRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = pulse;
    }
  });

  return (
    <group scale={scale}>
      {/* Sculpted Carbon Central Chassis */}
      <mesh>
        <boxGeometry args={[0.24, 0.36, 0.08]} />
        <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.22} />
      </mesh>

      {/* Top Aerodynamic Canopy */}
      <mesh position={[0, 0.02, 0.055]}>
        <boxGeometry args={[0.17, 0.24, 0.045]} />
        <meshStandardMaterial
          color="#1e293b"
          metalness={0.75}
          roughness={0.2}
          emissive={color}
          emissiveIntensity={0.35}
        />
      </mesh>

      {/* Front Optical / LiDAR Gimbal */}
      {detailed && (
        <group position={[0, 0.18, -0.02]}>
          <mesh>
            <sphereGeometry args={[0.045, 16, 16]} />
            <meshStandardMaterial
              color="#020617"
              metalness={0.9}
              roughness={0.1}
              emissive="#22d3ee"
              emissiveIntensity={1.6}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* Tail Strobe Beacon */}
      <mesh ref={strobeRef} position={[0, -0.17, 0.07]}>
        <sphereGeometry args={[0.028, 12, 12]} />
        <meshStandardMaterial
          color="#e0f2fe"
          emissive="#38bdf8"
          emissiveIntensity={2.5}
          toneMapped={false}
        />
      </mesh>

      {/* Top Status Strip */}
      <mesh position={[0, -0.02, 0.082]}>
        <boxGeometry args={[0.04, 0.12, 0.01]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>

      {/* Landing Skids */}
      {detailed && (
        <>
          <mesh position={[-0.12, 0, -0.08]}>
            <boxGeometry args={[0.018, 0.3, 0.018]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh position={[0.12, 0, -0.08]}>
            <boxGeometry args={[0.018, 0.3, 0.018]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
          </mesh>
        </>
      )}

      {/* Diagonal Carbon Arms */}
      <mesh rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.74, 0.036, 0.026]} />
        <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.28} />
      </mesh>
      <mesh rotation={[0, 0, -Math.PI / 4]}>
        <boxGeometry args={[0.74, 0.036, 0.026]} />
        <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.28} />
      </mesh>

      {/* Four Motor Pods, Guards, Spinning Blades & Navigation Lights */}
      {ROTOR_OFFSETS.map(({ pos, navColor }, idx) => (
        <group key={idx} position={pos}>
          {/* Motor Pod */}
          <mesh>
            <cylinderGeometry args={[0.038, 0.042, 0.055, 12]} />
            <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.25} />
          </mesh>

          {/* Under-arm Navigation LED */}
          <mesh position={[0, 0, -0.035]}>
            <sphereGeometry args={[0.022, 10, 10]} />
            <meshStandardMaterial
              color={navColor}
              emissive={navColor}
              emissiveIntensity={2.6}
              toneMapped={false}
            />
          </mesh>

          {/* Spinning Propeller */}
          <mesh
            ref={(el) => {
              rotorRefs.current[idx] = el;
            }}
            position={[0, 0, 0.032]}
          >
            <boxGeometry args={[0.27, 0.026, 0.007]} />
            <meshStandardMaterial
              color="#bae6fd"
              emissive={color}
              emissiveIntensity={0.9}
              transparent
              opacity={0.9}
            />
          </mesh>

          {/* Motion-Blur Rotor Disc & Guard */}
          <mesh position={[0, 0, 0.03]}>
            <ringGeometry args={[0.04, 0.14, 24]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={0.14}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0, 0.028]}>
            <torusGeometry args={[0.145, 0.01, 8, 28]} />
            <meshStandardMaterial
              color={navColor}
              emissive={navColor}
              emissiveIntensity={1.4}
              transparent
              opacity={0.65}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
