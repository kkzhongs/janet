import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import PetLayeredRenderer, { type PetReaction } from "./PetLayeredRenderer";
import type { PetLayerId } from "./petLayerConfig";
import type { Outfit, PetMood } from "./petConfig";

const PET_PREVIEW_MOODS: PetMood[] = ["idle", "happy", "sleepy", "work", "feed"];
const PET_PREVIEW_OUTFITS: Outfit[] = ["default", "casual", "sport", "pajamas", "bikini"];
const PET_PREVIEW_SPEEDS = [0.25, 0.5, 1, 2] as const;
const PET_PREVIEW_REACTIONS: Array<PetReaction | "none"> = [
  "none",
  "notice",
  "think",
  "celebrate",
  "remember",
  "task",
  "weather",
];
const PET_PREVIEW_LAYERS: Array<{ id: PetLayerId | "all"; label: string }> = [
  { id: "all", label: "all" },
  { id: "body", label: "body" },
  { id: "head", label: "head" },
  { id: "eyes", label: "eyes" },
  { id: "mouth", label: "mouth" },
  { id: "leftArm", label: "L arm" },
  { id: "rightArm", label: "R arm" },
  { id: "accessory", label: "fx" },
];

const PREVIEW_PANEL_STYLE: CSSProperties = {
  position: "fixed",
  left: 16,
  right: 16,
  bottom: 16,
  zIndex: 20,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
  gap: 10,
  padding: 10,
  borderRadius: 8,
  border: "1px solid rgba(15,23,42,0.12)",
  background: "rgba(255,255,255,0.88)",
  boxShadow: "0 12px 32px rgba(15,23,42,0.16)",
  backdropFilter: "blur(14px)",
  pointerEvents: "auto",
};

const PREVIEW_GROUP_STYLE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  minWidth: 0,
  overflowX: "auto",
};

const SEGMENT_STYLE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 2,
  minWidth: 0,
  padding: 2,
  borderRadius: 8,
  background: "rgba(15,23,42,0.06)",
};

function parsePreviewValue<T extends string>(
  value: string | null,
  options: readonly T[],
  fallback: T,
): T {
  return value && options.includes(value as T) ? value as T : fallback;
}

export function shouldRenderPetPreview(search = window.location.search): boolean {
  const params = new URLSearchParams(search);
  return params.has("preview") || params.has("mood") || params.has("outfit");
}

function parsePreviewNumber(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function PreviewButton({
  active,
  children,
  title,
  onClick,
}: {
  active?: boolean;
  children: ReactNode;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      style={{
        minWidth: 34,
        height: 30,
        padding: "0 9px",
        border: "none",
        borderRadius: 7,
        background: active ? "#111827" : "transparent",
        color: active ? "#fff" : "#1f2937",
        fontSize: 12,
        fontWeight: active ? 700 : 600,
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

export default function PetPreviewApp() {
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const [mood, setMood] = useState(() => parsePreviewValue(initialParams.get("mood"), PET_PREVIEW_MOODS, "idle"));
  const [outfit, setOutfit] = useState(() => parsePreviewValue(initialParams.get("outfit"), PET_PREVIEW_OUTFITS, "default"));
  const [scale, setScale] = useState(() => parsePreviewNumber(initialParams.get("scale"), 1, 0.7, 1.4));
  const [speed, setSpeed] = useState(() => parsePreviewNumber(initialParams.get("speed"), 1, 0.25, 2));
  const [paused, setPaused] = useState(() => initialParams.get("paused") === "1");
  const [checker, setChecker] = useState(() => initialParams.has("checker"));
  const [reaction, setReaction] = useState<PetReaction | "none">(() => (
    parsePreviewValue(initialParams.get("reaction"), PET_PREVIEW_REACTIONS, "none")
  ));
  const [debugLayer, setDebugLayer] = useState<PetLayerId | "all">(() => (
    parsePreviewValue(initialParams.get("layer"), PET_PREVIEW_LAYERS.map((item) => item.id), "all")
  ));
  const [debugOutlines, setDebugOutlines] = useState(() => initialParams.has("outlines"));
  const [debugPivots, setDebugPivots] = useState(() => initialParams.has("pivots"));

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set("preview", "1");
    params.set("mood", mood);
    params.set("outfit", outfit);
    params.set("scale", scale.toFixed(2));
    params.set("speed", String(speed));

    if (reaction !== "none") {
      params.set("reaction", reaction);
    } else {
      params.delete("reaction");
    }

    if (debugLayer !== "all") {
      params.set("layer", debugLayer);
    } else {
      params.delete("layer");
    }

    if (paused) {
      params.set("paused", "1");
    } else {
      params.delete("paused");
    }

    if (checker) {
      params.set("checker", "1");
    } else {
      params.delete("checker");
    }

    if (debugOutlines) {
      params.set("outlines", "1");
    } else {
      params.delete("outlines");
    }

    if (debugPivots) {
      params.set("pivots", "1");
    } else {
      params.delete("pivots");
    }

    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  }, [checker, debugLayer, debugOutlines, debugPivots, mood, outfit, paused, reaction, scale, speed]);

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        paddingBottom: 96,
        background: checker
          ? "linear-gradient(45deg, #f8fafc 25%, transparent 25%), linear-gradient(-45deg, #f8fafc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f8fafc 75%), linear-gradient(-45deg, transparent 75%, #f8fafc 75%)"
          : "transparent",
        backgroundColor: checker ? "#e2e8f0" : "transparent",
        backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
        backgroundSize: "16px 16px",
      }}
    >
      <PetLayeredRenderer
        mood={mood}
        outfit={outfit}
        dragging={false}
        scale={scale}
        reaction={reaction === "none" ? null : reaction}
        motionPaused={paused}
        motionSpeed={speed}
        debugLayer={debugLayer}
        debugOutlines={debugOutlines}
        debugPivots={debugPivots}
        alt={`${outfit} ${mood}`}
      />

      <div style={PREVIEW_PANEL_STYLE}>
        <div style={PREVIEW_GROUP_STYLE}>
          <div style={SEGMENT_STYLE}>
            {PET_PREVIEW_MOODS.map((item) => (
              <PreviewButton
                key={item}
                title={item}
                active={mood === item}
                onClick={() => setMood(item)}
              >
                {item}
              </PreviewButton>
            ))}
          </div>
        </div>

        <div style={PREVIEW_GROUP_STYLE}>
          <div style={SEGMENT_STYLE}>
            {PET_PREVIEW_OUTFITS.map((item) => (
              <PreviewButton
                key={item}
                title={item}
                active={outfit === item}
                onClick={() => setOutfit(item)}
              >
                {item}
              </PreviewButton>
            ))}
          </div>
        </div>

        <div style={PREVIEW_GROUP_STYLE}>
          <div style={SEGMENT_STYLE}>
            <PreviewButton
              title={paused ? "Play" : "Pause"}
              active={paused}
              onClick={() => setPaused((prev) => !prev)}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </PreviewButton>
            {PET_PREVIEW_SPEEDS.map((item) => (
              <PreviewButton
                key={item}
                title={`${item}x`}
                active={!paused && speed === item}
                onClick={() => {
                  setPaused(false);
                  setSpeed(item);
                }}
              >
                {item}x
              </PreviewButton>
            ))}
          </div>
        </div>

        <div style={{ ...PREVIEW_GROUP_STYLE, justifyContent: "flex-end" }}>
          <div style={SEGMENT_STYLE}>
            <PreviewButton
              title="Smaller"
              onClick={() => setScale((prev) => Math.max(0.7, Number((prev - 0.05).toFixed(2))))}
            >
              <Minus size={15} />
            </PreviewButton>
            <PreviewButton
              title="Reset"
              onClick={() => {
                setScale(1);
                setSpeed(1);
                setPaused(false);
              }}
            >
              <RotateCcw size={15} />
            </PreviewButton>
            <PreviewButton
              title="Larger"
              onClick={() => setScale((prev) => Math.min(1.4, Number((prev + 0.05).toFixed(2))))}
            >
              <Plus size={15} />
            </PreviewButton>
            <PreviewButton
              title="Checker"
              active={checker}
              onClick={() => setChecker((prev) => !prev)}
            >
              Grid
            </PreviewButton>
          </div>
        </div>

        <div style={{ ...PREVIEW_GROUP_STYLE, gridColumn: "1 / -1", overflowX: "visible" }}>
          <div style={{ ...SEGMENT_STYLE, flexWrap: "wrap" }}>
            {PET_PREVIEW_REACTIONS.map((item) => (
              <PreviewButton
                key={item}
                title={`reaction: ${item}`}
                active={reaction === item}
                onClick={() => setReaction(item)}
              >
                {item}
              </PreviewButton>
            ))}
          </div>
        </div>

        <div style={{ ...PREVIEW_GROUP_STYLE, gridColumn: "1 / -1", overflowX: "visible" }}>
          <div style={{ ...SEGMENT_STYLE, flexWrap: "wrap" }}>
            {PET_PREVIEW_LAYERS.map((item) => (
              <PreviewButton
                key={item.id}
                title={item.label}
                active={debugLayer === item.id}
                onClick={() => setDebugLayer(item.id)}
              >
                {item.label}
              </PreviewButton>
            ))}
          </div>
        </div>

        <div style={{ ...PREVIEW_GROUP_STYLE, justifyContent: "flex-end", gridColumn: "1 / -1" }}>
          <div style={SEGMENT_STYLE}>
            <PreviewButton
              title="Outlines"
              active={debugOutlines}
              onClick={() => setDebugOutlines((prev) => !prev)}
            >
              Line
            </PreviewButton>
            <PreviewButton
              title="Pivots"
              active={debugPivots}
              onClick={() => setDebugPivots((prev) => !prev)}
            >
              Pivot
            </PreviewButton>
          </div>
        </div>
      </div>
    </div>
  );
}
