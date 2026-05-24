import { useEffect, useId, useMemo } from "react";

interface PetHeartParticlesProps {
  spawn: boolean;
  x: number;
  y: number;
  onDone: () => void;
}

const HEART_COUNT = 12;

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

export default function PetHeartParticles({ spawn, x, y, onDone }: PetHeartParticlesProps) {
  const uid = useId().replace(/:/g, "-");

  const particles = useMemo(() => {
    if (!spawn) return [];
    return Array.from({ length: HEART_COUNT }, (_, i) => {
      const drift = rand(-60, 60);
      const delay = rand(0, 250);
      const duration = rand(700, 1200);
      const size = rand(16, 28);
      const rot = rand(-35, 35);
      return { i, drift, delay, duration, size, rot };
    });
  }, [spawn]);

  useEffect(() => {
    if (!spawn) return;
    const max = Math.max(...particles.map((p) => p.delay + p.duration), 0);
    const timer = window.setTimeout(onDone, max + 200);
    return () => window.clearTimeout(timer);
  }, [spawn, particles, onDone]);

  const keyframes = useMemo(() => {
    return particles
      .map(
        (p) => `
@keyframes hf-${uid}-${p.i} {
  0%   { opacity: 1; transform: translateY(0)    translateX(0)         scale(0.5) rotate(${p.rot}deg); }
  25%  { opacity: 1; transform: translateY(-20px) translateX(${(p.drift * 0.3).toFixed(1)}px) scale(1)   rotate(${p.rot}deg); }
  100% { opacity: 0; transform: translateY(-140px) translateX(${p.drift.toFixed(1)}px)  scale(1.2) rotate(${p.rot}deg); }
}`,
      )
      .join("\n");
  }, [particles, uid]);

  if (!spawn) return null;

  return (
    <>
      <style>{keyframes}</style>
      <div
        style={{
          position: "fixed",
          inset: 0,
          pointerEvents: "none",
          zIndex: 9999,
        }}
      >
        {particles.map((p) => (
          <div
            key={p.i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              fontSize: p.size,
              lineHeight: 1,
              pointerEvents: "none",
              animation: `hf-${uid}-${p.i} ${p.duration}ms ${p.delay}ms ease-out forwards`,
            }}
          >
            ❤️
          </div>
        ))}
      </div>
    </>
  );
}