import { createPortal } from "react-dom";

interface PetContextMenuProps {
  x: number;
  y: number;
  onAction: (action: "work" | "feed" | "sleep" | "change" | "hide") => void;
  onClose: () => void;
}

const items: Array<{ key: "work" | "feed" | "sleep" | "change" | "hide"; label: string }> = [
  { key: "work", label: "工作" },
  { key: "feed", label: "吃饭" },
  { key: "sleep", label: "睡觉" },
  { key: "change", label: "换装" },
  { key: "hide", label: "隐藏" },
];

export default function PetContextMenu({ x, y, onAction, onClose }: PetContextMenuProps) {
  const menuX = Math.max(8, Math.min(x + 60, window.innerWidth - 128));
  const menuY = Math.max(8, Math.min(y, window.innerHeight - 220));

  return createPortal(
    <>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9999,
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
          zIndex: 10000,
          minWidth: 120,
          borderRadius: 12,
          paddingTop: 4,
          paddingBottom: 4,
          boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)",
          left: menuX,
          top: menuY,
          background: "rgba(31,41,55,0.96)",
          border: "1px solid rgba(255,255,255,0.12)",
          backdropFilter: "blur(10px)",
        }}
      >
        {items.map((item) => (
          <button
            key={item.key}
            style={{
              width: "100%",
              padding: "8px 12px",
              textAlign: "left",
              fontSize: 14,
              color: "rgba(255,255,255,0.9)",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              transition: "background 0.15s",
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.1)";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.background = "transparent";
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onMouseUp={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onAction(item.key);
              onClose();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>,
    document.body,
  );
}