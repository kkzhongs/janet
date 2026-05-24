import { useState } from "react";
import { createPortal } from "react-dom";
import { OUTFIT_LABELS, type Outfit } from "./petConfig";

interface PetContextMenuProps {
  x: number;
  y: number;
  onAction: (action: "work" | "feed" | "sleep" | "hide") => void;
  onChangeOutfit: (outfit: Outfit) => void;
  onClose: () => void;
}

interface MenuItem {
  key: string;
  label: string;
  isParent?: boolean;
}

const mainItems: MenuItem[] = [
  { key: "work", label: "工作" },
  { key: "feed", label: "吃饭" },
  { key: "sleep", label: "睡觉" },
  { key: "change", label: "换装", isParent: true },
  { key: "hide", label: "隐藏" },
];

const outfitOptions: { key: Outfit; label: string }[] = (Object.keys(OUTFIT_LABELS) as Outfit[]).map((k) => ({
  key: k,
  label: OUTFIT_LABELS[k],
}));

export default function PetContextMenu({ x, y, onAction, onChangeOutfit, onClose }: PetContextMenuProps) {
  const [submenuOpen, setSubmenuOpen] = useState(false);

  const menuX = Math.max(8, Math.min(x + 60, window.innerWidth - 260));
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
        {mainItems.map((item) => {
          if (item.isParent) {
            return (
              <div
                key={item.key}
                style={{ position: "relative" }}
                onMouseEnter={() => setSubmenuOpen(true)}
                onMouseLeave={() => setSubmenuOpen(false)}
              >
                <button
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    textAlign: "left",
                    fontSize: 14,
                    color: "rgba(255,255,255,0.9)",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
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
                >
                  <span>{item.label}</span>
                  <span style={{ fontSize: 11, opacity: 0.5 }}>▶</span>
                </button>
                {submenuOpen && (
                  <div
                    style={{
                      position: "absolute",
                      left: "100%",
                      top: -4,
                      minWidth: 120,
                      borderRadius: 12,
                      paddingTop: 4,
                      paddingBottom: 4,
                      boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)",
                      background: "rgba(31,41,55,0.96)",
                      border: "1px solid rgba(255,255,255,0.12)",
                      backdropFilter: "blur(10px)",
                    }}
                    onMouseEnter={() => setSubmenuOpen(true)}
                    onMouseLeave={() => setSubmenuOpen(false)}
                  >
                    {outfitOptions.map((opt) => (
                      <button
                        key={opt.key}
                        style={{
                          width: "100%",
                          padding: "8px 12px",
                          textAlign: "left",
                          fontSize: 14,
                          color: "rgba(255,255,255,0.9)",
                          background: "transparent",
                          border: "none",
                          cursor: "pointer",
                          whiteSpace: "nowrap",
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
                          onChangeOutfit(opt.key);
                          onClose();
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          return (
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
                onAction(item.key as "work" | "feed" | "sleep" | "hide");
                onClose();
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </>,
    document.body,
  );
}