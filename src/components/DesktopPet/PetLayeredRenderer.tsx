import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  getPetLayerCandidates,
  getPetLayerDefinitions,
  type PetLayerId,
  type PetLayerDefinition,
} from "./petLayerConfig";
import {
  getPetSpritePath,
  getPetSpriteSlot,
  type Outfit,
  type PetMood,
} from "./petConfig";

export type PetReaction = "notice" | "think" | "celebrate" | "remember" | "task" | "weather";

interface PetLayeredRendererProps {
  mood: PetMood;
  outfit: Outfit;
  dragging: boolean;
  idleAnimation?: "blink" | "stretch" | "look" | "bubble" | null;
  reaction?: PetReaction | null;
  scale?: number;
  motionPaused?: boolean;
  motionSpeed?: number;
  debugLayer?: PetLayerId | "all";
  debugOutlines?: boolean;
  debugPivots?: boolean;
  alt?: string;
}

interface PetLayerImageProps {
  layer: PetLayerDefinition;
  candidates: string[];
  alt: string;
  motionSpeed: number;
  debugDimmed: boolean;
  debugHighlighted: boolean;
  debugOutlines: boolean;
  onBaseMissing: () => void;
}

const PET_RENDERER_STYLES = `
@keyframes pet-layer-idle {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-2px) scale(1.006); }
}

@keyframes pet-layer-happy {
  0%, 100% { transform: translateY(0) scale(1); }
  38% { transform: translateY(-4px) scale(1.012); }
  72% { transform: translateY(1px) scale(0.998); }
}

@keyframes pet-layer-sleepy {
  0%, 100% { transform: translateY(1px) rotate(-0.25deg) scale(1); }
  50% { transform: translateY(-1px) rotate(0.25deg) scale(1.002); }
}

@keyframes pet-layer-work {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  50% { transform: translateY(-1px) rotate(-0.12deg); }
}

@keyframes pet-layer-feed {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-2px) scale(1.006); }
}

@keyframes pet-layer-dragging {
  0%, 100% { transform: rotate(-2deg) scale(0.985); }
  50% { transform: rotate(2deg) scale(0.985); }
}

@keyframes pet-part-body-idle {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-1px) scaleY(1.002); }
}

@keyframes pet-part-head-idle {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  45% { transform: translateY(-1.5px) rotate(-0.45deg); }
  75% { transform: translateY(-0.5px) rotate(0.28deg); }
}

@keyframes pet-part-left-arm-idle {
  0%, 100% { transform: rotate(0deg); }
  50% { transform: rotate(0.65deg); }
}

@keyframes pet-part-right-arm-idle {
  0%, 100% { transform: rotate(0deg); }
  50% { transform: rotate(-0.65deg); }
}

@keyframes pet-part-eyes-idle {
  0%, 88%, 100% { transform: scaleY(1); opacity: 1; }
  91%, 94% { transform: scaleY(0.12); opacity: 0.82; }
}

@keyframes pet-part-mouth-idle {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(0.8px); }
}

@keyframes pet-part-head-happy {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  38% { transform: translateY(-2px) rotate(-0.75deg); }
  72% { transform: translateY(-0.5px) rotate(0.42deg); }
}

@keyframes pet-part-left-arm-happy {
  0%, 100% { transform: rotate(0deg); }
  45% { transform: rotate(-1.8deg); }
  72% { transform: rotate(0.8deg); }
}

@keyframes pet-part-right-arm-happy {
  0%, 100% { transform: rotate(0deg); }
  45% { transform: rotate(1.8deg); }
  72% { transform: rotate(-0.8deg); }
}

@keyframes pet-part-eyes-happy {
  0%, 92%, 100% { transform: scaleY(1); opacity: 1; }
  95% { transform: scaleY(0.16); opacity: 0.86; }
}

@keyframes pet-part-mouth-happy {
  0%, 100% { transform: translateY(0) scale(1); }
  45% { transform: translateY(-0.6px) scale(1.025); }
}

@keyframes pet-part-head-sleepy {
  0%, 100% { transform: translateY(0) rotate(-0.25deg); }
  50% { transform: translateY(1.5px) rotate(0.35deg); }
}

@keyframes pet-part-head-work {
  0%, 100% { transform: translateX(0) rotate(0deg); }
  45% { transform: translateX(-0.7px) rotate(-0.22deg); }
  70% { transform: translateX(0.7px) rotate(0.18deg); }
}

@keyframes pet-part-arm-work {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  50% { transform: translateY(0.8px) rotate(0.45deg); }
}

@keyframes pet-part-mouth-feed {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(1px) scaleX(1.02) scaleY(0.96); }
}

@keyframes pet-part-left-arm-feed {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  50% { transform: translateY(-1.2px) rotate(-1deg); }
}

@keyframes pet-part-right-arm-feed {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  50% { transform: translateY(0.8px) rotate(0.45deg); }
}

@keyframes pet-part-accessory-spark {
  0%, 100% { transform: translateY(0) scale(1); opacity: 0.92; }
  45% { transform: translateY(-1px) scale(1.045); opacity: 1; }
  72% { transform: translateY(0.5px) scale(0.99); opacity: 0.86; }
}

@keyframes pet-part-accessory-float {
  0%, 100% { transform: translateY(0); opacity: 0.86; }
  50% { transform: translateY(-3px); opacity: 1; }
}

@keyframes pet-part-accessory-pulse {
  0%, 100% { transform: scale(1); opacity: 0.72; }
  50% { transform: scale(1.035); opacity: 1; }
}

@keyframes pet-layer-blink {
  0%, 100% { transform: translateY(0) scaleY(1); }
  48%, 54% { transform: translateY(2px) scaleY(0.965); }
}

@keyframes pet-layer-stretch {
  0%, 100% { transform: translateY(0) scale(1); }
  24% { transform: translateY(10px) scaleX(1.025) scaleY(0.975); }
  62% { transform: translateY(-12px) scaleX(0.98) scaleY(1.035); }
}

@keyframes pet-layer-look {
  0%, 100% { transform: translateX(0) rotate(0deg); }
  28% { transform: translateX(-5px) rotate(-0.8deg); }
  68% { transform: translateX(5px) rotate(0.8deg); }
}

@keyframes pet-reaction-notice {
  0%, 100% { transform: translateX(0) rotate(0deg) scale(1); }
  22% { transform: translateX(-4px) rotate(-1.1deg) scale(1.006); }
  48% { transform: translateX(4px) rotate(0.9deg) scale(1.006); }
  72% { transform: translateX(0) rotate(0deg) scale(1.01); }
}

@keyframes pet-reaction-think {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  34% { transform: translateY(-2px) rotate(-0.35deg); }
  68% { transform: translateY(1px) rotate(0.25deg); }
}

@keyframes pet-reaction-celebrate {
  0%, 100% { transform: translateY(0) scale(1); }
  24% { transform: translateY(-12px) scale(1.025); }
  48% { transform: translateY(2px) scale(0.995); }
  72% { transform: translateY(-5px) scale(1.012); }
}

@keyframes pet-reaction-remember {
  0%, 100% { transform: translateY(0) scale(1); filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2)); }
  38% { transform: translateY(-5px) scale(1.012); filter: drop-shadow(0 5px 12px rgba(20,184,166,0.26)); }
  70% { transform: translateY(-1px) scale(1.004); filter: drop-shadow(0 5px 10px rgba(20,184,166,0.18)); }
}

@keyframes pet-reaction-task {
  0%, 100% { transform: translateX(0) translateY(0) rotate(0deg); }
  28% { transform: translateX(2px) translateY(-2px) rotate(0.28deg); }
  58% { transform: translateX(-2px) translateY(0) rotate(-0.22deg); }
}

@keyframes pet-reaction-weather {
  0%, 100% { transform: translateY(0) rotate(0deg) scale(1); }
  30% { transform: translateY(-3px) rotate(-1.2deg) scale(1.008); }
  64% { transform: translateY(-1px) rotate(1.1deg) scale(1.004); }
}

.pet-layered-motion {
  position: absolute;
  inset: 0;
  transform-origin: 50% 88%;
  will-change: transform;
}

.pet-layered-motion[data-mood="idle"] {
  animation: pet-layer-idle 4.8s ease-in-out infinite;
}

.pet-layered-motion[data-mood="happy"] {
  animation: pet-layer-happy 900ms cubic-bezier(.2,.8,.2,1) infinite;
}

.pet-layered-motion[data-mood="sleepy"] {
  animation: pet-layer-sleepy 6.4s ease-in-out infinite;
}

.pet-layered-motion[data-mood="work"] {
  animation: pet-layer-work 3.4s ease-in-out infinite;
}

.pet-layered-motion[data-mood="feed"] {
  animation: pet-layer-feed 2.2s ease-in-out infinite;
}

.pet-layered-motion[data-idle-animation="blink"] {
  animation: pet-layer-blink 320ms ease-in-out 1;
}

.pet-layered-motion[data-idle-animation="stretch"] {
  animation: pet-layer-stretch 1800ms cubic-bezier(.2,.8,.2,1) 1;
}

.pet-layered-motion[data-idle-animation="look"] {
  animation: pet-layer-look 2400ms ease-in-out 1;
}

.pet-layered-motion[data-dragging="true"] {
  animation: pet-layer-dragging 520ms ease-in-out infinite;
}

.pet-layered-motion[data-reaction="notice"] {
  animation: pet-reaction-notice 1100ms ease-in-out 1;
}

.pet-layered-motion[data-reaction="think"] {
  animation: pet-reaction-think 1800ms ease-in-out 1;
}

.pet-layered-motion[data-reaction="celebrate"] {
  animation: pet-reaction-celebrate 1300ms cubic-bezier(.2,.8,.2,1) 1;
}

.pet-layered-motion[data-reaction="remember"] {
  animation: pet-reaction-remember 1700ms ease-in-out 1;
}

.pet-layered-motion[data-reaction="task"] {
  animation: pet-reaction-task 1600ms ease-in-out 1;
}

.pet-layered-motion[data-reaction="weather"] {
  animation: pet-reaction-weather 1300ms ease-in-out 1;
}

.pet-layered-motion[data-motion-paused="true"],
.pet-layered-motion[data-motion-paused="true"] .pet-layered-image {
  animation-play-state: paused !important;
}

.pet-layered-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: bottom center;
  user-select: none;
  -webkit-user-drag: none;
  pointer-events: none;
}

.pet-layered-image[data-layer-motion] {
  animation-duration: var(--pet-layer-motion-duration, 4s);
  animation-timing-function: var(--pet-layer-motion-timing, ease-in-out);
  animation-delay: var(--pet-layer-motion-delay, 0ms);
  animation-iteration-count: infinite;
}

.pet-layered-image[data-layer-motion="body-idle"] {
  animation-name: pet-part-body-idle;
}

.pet-layered-image[data-layer-motion="head-idle"] {
  animation-name: pet-part-head-idle;
}

.pet-layered-image[data-layer-motion="left-arm-idle"] {
  animation-name: pet-part-left-arm-idle;
}

.pet-layered-image[data-layer-motion="right-arm-idle"] {
  animation-name: pet-part-right-arm-idle;
}

.pet-layered-image[data-layer-motion="eyes-idle"] {
  animation-name: pet-part-eyes-idle;
}

.pet-layered-image[data-layer-motion="mouth-idle"] {
  animation-name: pet-part-mouth-idle;
}

.pet-layered-image[data-layer-motion="head-happy"] {
  animation-name: pet-part-head-happy;
}

.pet-layered-image[data-layer-motion="left-arm-happy"] {
  animation-name: pet-part-left-arm-happy;
}

.pet-layered-image[data-layer-motion="right-arm-happy"] {
  animation-name: pet-part-right-arm-happy;
}

.pet-layered-image[data-layer-motion="eyes-blink-soft"] {
  animation-name: pet-part-eyes-happy;
}

.pet-layered-image[data-layer-motion="mouth-happy"] {
  animation-name: pet-part-mouth-happy;
}

.pet-layered-image[data-layer-motion="head-sleepy"] {
  animation-name: pet-part-head-sleepy;
}

.pet-layered-image[data-layer-motion="head-work"] {
  animation-name: pet-part-head-work;
}

.pet-layered-image[data-layer-motion="arm-work"] {
  animation-name: pet-part-arm-work;
}

.pet-layered-image[data-layer-motion="mouth-feed"] {
  animation-name: pet-part-mouth-feed;
}

.pet-layered-image[data-layer-motion="left-arm-feed"] {
  animation-name: pet-part-left-arm-feed;
}

.pet-layered-image[data-layer-motion="right-arm-feed"] {
  animation-name: pet-part-right-arm-feed;
}

.pet-layered-image[data-layer-motion="accessory-spark"] {
  animation-name: pet-part-accessory-spark;
}

.pet-layered-image[data-layer-motion="accessory-float"] {
  animation-name: pet-part-accessory-float;
}

.pet-layered-image[data-layer-motion="accessory-pulse"] {
  animation-name: pet-part-accessory-pulse;
}

.pet-layered-image[data-debug-outline="true"] {
  filter:
    drop-shadow(0 0 1px var(--pet-layer-debug-color, #38bdf8))
    drop-shadow(0 0 4px var(--pet-layer-debug-color, #38bdf8));
}

.pet-layered-image[data-debug-dimmed="true"] {
  opacity: 0.18 !important;
}

.pet-layer-pivot {
  position: absolute;
  width: 10px;
  height: 10px;
  border: 1px solid rgba(15,23,42,0.72);
  border-radius: 999px;
  box-shadow: 0 0 0 2px rgba(255,255,255,0.72), 0 4px 10px rgba(15,23,42,0.28);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
`;

const ROOT_MOTION_DURATIONS: Record<PetMood, number> = {
  idle: 5200,
  happy: 1200,
  sleepy: 7000,
  work: 4200,
  feed: 2600,
};

const IDLE_MOTION_DURATIONS: Record<NonNullable<PetLayeredRendererProps["idleAnimation"]>, number> = {
  blink: 320,
  stretch: 1800,
  look: 2400,
  bubble: 4800,
};

const REACTION_MOTION_DURATIONS: Record<PetReaction, number> = {
  notice: 1100,
  think: 1800,
  celebrate: 1300,
  remember: 1700,
  task: 1600,
  weather: 1300,
};

function clampMotionSpeed(speed: number | undefined): number {
  if (!speed || !Number.isFinite(speed) || speed <= 0) return 1;
  return Math.min(3, Math.max(0.1, speed));
}

function scaleMsDuration(ms: number, speed: number): string {
  return `${Math.max(1, Math.round(ms / speed))}ms`;
}

function parseDurationMs(duration: string | undefined): number | null {
  if (!duration) return null;
  const match = duration.trim().match(/^([\d.]+)(ms|s)$/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  return match[2] === "s" ? value * 1000 : value;
}

function getLayerDebugColor(layerId: PetLayerId): string {
  const colors: Partial<Record<PetLayerId, string>> = {
    body: "#0ea5e9",
    head: "#f97316",
    eyes: "#22c55e",
    mouth: "#ec4899",
    leftArm: "#8b5cf6",
    rightArm: "#f59e0b",
    accessory: "#14b8a6",
  };

  return colors[layerId] ?? "#38bdf8";
}

function parseTransformOrigin(origin: string | undefined): { left: string; top: string } {
  const [left = "50%", top = "50%"] = (origin ?? "50% 50%").split(/\s+/);
  return { left, top };
}

function getRootMotionDuration(
  mood: PetMood,
  idleAnimation: PetLayeredRendererProps["idleAnimation"],
  reaction: PetLayeredRendererProps["reaction"],
  dragging: boolean,
  speed: number,
): string {
  if (reaction) return scaleMsDuration(REACTION_MOTION_DURATIONS[reaction], speed);
  if (dragging) return scaleMsDuration(520, speed);
  if (idleAnimation) return scaleMsDuration(IDLE_MOTION_DURATIONS[idleAnimation], speed);
  return scaleMsDuration(ROOT_MOTION_DURATIONS[mood], speed);
}

function toLayerStyle(layer: PetLayerDefinition, motionSpeed: number): CSSProperties {
  const transform = layer.transform;
  const style: CSSProperties & Record<string, string | number | undefined> = {};

  if (transform) {
    const x = transform.x ?? 0;
    const y = transform.y ?? 0;
    const scale = transform.scale ?? 1;
    const rotate = transform.rotate ?? 0;

    style.opacity = transform.opacity;
    style.transform = `translate(${x}px, ${y}px) rotate(${rotate}deg) scale(${scale})`;
    style.transformOrigin = transform.origin ?? "50% 50%";
  }

  if (layer.motion) {
    const durationMs = parseDurationMs(layer.motion.duration);
    style["--pet-layer-motion-duration"] = durationMs
      ? scaleMsDuration(durationMs, motionSpeed)
      : layer.motion.duration;
    style["--pet-layer-motion-timing"] = layer.motion.timing;
    style["--pet-layer-motion-delay"] = layer.motion.delay;
  }

  return style;
}

function PetLayerImage({
  layer,
  candidates,
  alt,
  motionSpeed,
  debugDimmed,
  debugHighlighted,
  debugOutlines,
  onBaseMissing,
}: PetLayerImageProps) {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const src = candidates[candidateIndex] ?? null;

  useEffect(() => {
    setCandidateIndex(0);
  }, [candidates]);

  if (!src) return null;

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className="pet-layered-image"
      data-layer-id={layer.id}
      data-layer-motion={layer.motion?.name}
      data-debug-outline={debugOutlines && debugHighlighted}
      data-debug-dimmed={debugDimmed}
      style={{
        zIndex: layer.zIndex,
        ...toLayerStyle(layer, motionSpeed),
        "--pet-layer-debug-color": getLayerDebugColor(layer.id),
      } as CSSProperties}
      onError={() => {
        setCandidateIndex((prev) => {
          const next = prev + 1;
          if (next >= candidates.length) {
            if (layer.useMoodSpriteFallback) onBaseMissing();
            return prev;
          }
          return next;
        });
      }}
    />
  );
}

export default function PetLayeredRenderer({
  mood,
  outfit,
  dragging,
  idleAnimation = null,
  reaction = null,
  scale = 1,
  motionPaused = false,
  motionSpeed,
  debugLayer = "all",
  debugOutlines = false,
  debugPivots = false,
  alt,
}: PetLayeredRendererProps) {
  const [baseMissing, setBaseMissing] = useState(false);
  const layers = useMemo(() => getPetLayerDefinitions(mood, outfit), [mood, outfit]);
  const moodSlot = useMemo(() => getPetSpriteSlot(mood), [mood]);
  const expectedPath = useMemo(() => getPetSpritePath(mood, outfit), [mood, outfit]);
  const safeMotionSpeed = clampMotionSpeed(motionSpeed);
  const rootMotionDuration = getRootMotionDuration(mood, idleAnimation, reaction, dragging, safeMotionSpeed);

  useEffect(() => {
    setBaseMissing(false);
  }, [mood, outfit]);

  if (baseMissing) {
    return (
      <div
        style={{
          width: 240,
          height: 320,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 20,
          border: "2px dashed rgba(168,181,208,0.55)",
          background: "rgba(15,23,42,0.78)",
          backdropFilter: "blur(6px)",
          padding: 16,
          textAlign: "center",
          color: "#e2e8f0",
          fontSize: 13,
          lineHeight: 1.5,
          pointerEvents: "auto",
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Missing pet asset</div>
        <div>{moodSlot.label}</div>
        <div style={{ marginTop: 6, fontSize: 10, opacity: 0.7 }}>{expectedPath}</div>
      </div>
    );
  }

  return (
    <div
      style={{
        position: "relative",
        width: 300 * scale,
        height: 420 * scale,
        maxWidth: `min(${300 * scale}px, 76vw)`,
        aspectRatio: "5 / 7",
        filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.2))",
        pointerEvents: "none",
      }}
      aria-label={alt ?? moodSlot.label}
    >
      <style>{PET_RENDERER_STYLES}</style>
      <div
        className="pet-layered-motion"
        data-mood={mood}
        data-dragging={dragging}
        data-idle-animation={idleAnimation ?? undefined}
        data-reaction={reaction ?? undefined}
        data-motion-paused={motionPaused}
        style={{ animationDuration: rootMotionDuration }}
      >
        {layers.map((layer) => {
          const debugHighlighted = debugLayer === "all" || debugLayer === layer.id;
          const debugDimmed = debugLayer !== "all" && debugLayer !== layer.id;
          const pivot = parseTransformOrigin(layer.transform?.origin);

          return (
            <div key={layer.id}>
              <PetLayerImage
                layer={layer}
                candidates={getPetLayerCandidates(layer, mood, outfit)}
                alt={layer.useMoodSpriteFallback ? alt ?? moodSlot.label : layer.label}
                motionSpeed={safeMotionSpeed}
                debugDimmed={debugDimmed}
                debugHighlighted={debugHighlighted}
                debugOutlines={debugOutlines}
                onBaseMissing={() => setBaseMissing(true)}
              />
              {debugPivots && debugHighlighted && (
                <span
                  className="pet-layer-pivot"
                  data-layer-id={layer.id}
                  style={{
                    left: pivot.left,
                    top: pivot.top,
                    zIndex: layer.zIndex + 1,
                    background: getLayerDebugColor(layer.id),
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
