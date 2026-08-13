import { createPortal } from "react-dom";
import type { CSSProperties } from "react";
import { Home, RotateCcw, X } from "lucide-react";

interface PetSettingsPanelProps {
  x: number;
  y: number;
  scale: number;
  onScaleChange: (scale: number) => void;
  onResetScale: () => void;
  onMoveHome: () => void;
  onClose: () => void;
}

function clampPanelPoint(x: number, y: number) {
  return {
    x: Math.max(8, Math.min(x - 120, window.innerWidth - 260)),
    y: Math.max(8, Math.min(y - 80, window.innerHeight - 180)),
  };
}

export default function PetSettingsPanel({
  x,
  y,
  scale,
  onScaleChange,
  onResetScale,
  onMoveHome,
  onClose,
}: PetSettingsPanelProps) {
  const point = clampPanelPoint(x, y);
  const percent = Math.round(scale * 100);

  return createPortal(
    <>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 10010,
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onClose();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
      />
      <section
        style={{
          position: "fixed",
          left: point.x,
          top: point.y,
          zIndex: 10011,
          width: 252,
          borderRadius: 8,
          border: "1px solid rgba(255,255,255,0.14)",
          background: "rgba(17,24,39,0.94)",
          boxShadow: "0 18px 36px rgba(0,0,0,0.32)",
          backdropFilter: "blur(12px)",
          color: "rgba(255,255,255,0.92)",
          padding: 12,
          pointerEvents: "auto",
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 10,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700 }}>桌宠设置</div>
          <button
            type="button"
            title="关闭"
            onClick={onClose}
            style={iconButtonStyle}
          >
            <X size={15} />
          </button>
        </div>

        <label
          style={{
            display: "grid",
            gridTemplateColumns: "48px 1fr 40px",
            alignItems: "center",
            gap: 8,
            fontSize: 12,
            marginBottom: 12,
          }}
        >
          <span>大小</span>
          <input
            type="range"
            min={70}
            max={140}
            step={5}
            value={percent}
            onChange={(e) => onScaleChange(Number(e.currentTarget.value) / 100)}
            style={{ width: "100%" }}
          />
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{percent}%</span>
        </label>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button
            type="button"
            title="重置大小"
            onClick={onResetScale}
            style={commandButtonStyle}
          >
            <RotateCcw size={15} />
            <span>重置</span>
          </button>
          <button
            type="button"
            title="归位"
            onClick={onMoveHome}
            style={commandButtonStyle}
          >
            <Home size={15} />
            <span>归位</span>
          </button>
        </div>
      </section>
    </>,
    document.body,
  );
}

const iconButtonStyle: CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 6,
  border: "1px solid rgba(255,255,255,0.14)",
  background: "rgba(255,255,255,0.08)",
  color: "rgba(255,255,255,0.9)",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
};

const commandButtonStyle: CSSProperties = {
  height: 34,
  borderRadius: 6,
  border: "1px solid rgba(255,255,255,0.14)",
  background: "rgba(255,255,255,0.08)",
  color: "rgba(255,255,255,0.92)",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  cursor: "pointer",
  fontSize: 12,
};
