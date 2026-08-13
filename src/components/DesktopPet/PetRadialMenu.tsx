import { createPortal } from "react-dom";
import { Briefcase, EyeOff, MessageCircle, Settings, Shirt } from "lucide-react";
import { PET_MENU_LABELS } from "./petLines";

export type PetRadialAction = "outfit" | "chat" | "work" | "hide" | "settings";

interface RadialMenuItem {
  key: PetRadialAction;
  label: string;
  icon: React.ReactNode;
}

const radialItems: RadialMenuItem[] = [
  { key: "outfit", label: PET_MENU_LABELS.outfit, icon: <Shirt size={16} /> },
  { key: "chat", label: PET_MENU_LABELS.chat, icon: <MessageCircle size={16} /> },
  { key: "work", label: PET_MENU_LABELS.work, icon: <Briefcase size={16} /> },
  { key: "hide", label: PET_MENU_LABELS.hide, icon: <EyeOff size={16} /> },
  { key: "settings", label: PET_MENU_LABELS.settings, icon: <Settings size={16} /> },
];

interface PetRadialMenuProps {
  x: number;
  y: number;
  onSelect: (key: PetRadialAction) => void;
  onClose: () => void;
}

export default function PetRadialMenu({ x, y, onSelect, onClose }: PetRadialMenuProps) {
  const count = radialItems.length;
  const radius = 90;
  const startAngle = -90;

  return createPortal(
    <>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 10001,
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
      <div
        style={{
          position: "fixed",
          left: x - 8,
          top: y - 8,
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: "rgba(59,130,246,0.9)",
          boxShadow: "0 0 24px rgba(59,130,246,0.5)",
          zIndex: 10002,
          pointerEvents: "none",
        }}
      />
      {radialItems.map((item, i) => {
        const angle = startAngle + (360 / count) * i;
        const rad = (angle * Math.PI) / 180;
        const ix = Math.cos(rad) * radius;
        const iy = Math.sin(rad) * radius;

        return (
          <button
            key={item.key}
            style={{
              position: "fixed",
              left: x + ix - 36,
              top: y + iy - 36,
              width: 72,
              height: 72,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(31,41,55,0.88)",
              backdropFilter: "blur(10px)",
              color: "rgba(255,255,255,0.9)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              cursor: "pointer",
              zIndex: 10003,
              fontSize: 12,
              boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
              transition: "transform 0.15s, background 0.15s",
              pointerEvents: "auto",
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onMouseUp={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelect(item.key);
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "scale(1.12)";
              e.currentTarget.style.background = "rgba(59,130,246,0.85)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "scale(1)";
              e.currentTarget.style.background = "rgba(31,41,55,0.88)";
            }}
          >
            {item.icon}
            <span style={{ fontSize: 11 }}>{item.label}</span>
          </button>
        );
      })}
    </>,
    document.body,
  );
}
