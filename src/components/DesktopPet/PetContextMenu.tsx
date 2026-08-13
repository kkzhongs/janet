import { useState } from "react";
import { createPortal } from "react-dom";
import { OUTFIT_LABELS, type Outfit } from "./petConfig";
import { PET_MENU_LABELS } from "./petLines";

interface PetContextMenuProps {
  x: number;
  y: number;
  onAction: (action: "work" | "feed" | "sleep" | "hide") => void;
  onChangeOutfit: (outfit: Outfit) => void;
  onClose: () => void;
}

interface MenuItem {
  key: "work" | "feed" | "sleep" | "change" | "hide";
  label: string;
  isParent?: boolean;
}

const mainItems: MenuItem[] = [
  { key: "work", label: PET_MENU_LABELS.work },
  { key: "feed", label: PET_MENU_LABELS.feed },
  { key: "sleep", label: PET_MENU_LABELS.sleep },
  { key: "change", label: PET_MENU_LABELS.change, isParent: true },
  { key: "hide", label: PET_MENU_LABELS.hide },
];

const outfitOptions = (Object.keys(OUTFIT_LABELS) as Outfit[]).map((key) => ({
  key,
  label: OUTFIT_LABELS[key],
}));

export default function PetContextMenu({
  x,
  y,
  onAction,
  onChangeOutfit,
  onClose,
}: PetContextMenuProps) {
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
                <MenuButton onMouseDownOnly>
                  <span>{item.label}</span>
                  <span style={{ fontSize: 11, opacity: 0.5 }}>›</span>
                </MenuButton>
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
                      <MenuButton
                        key={opt.key}
                        nowrap
                        onMouseUp={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onChangeOutfit(opt.key);
                          onClose();
                        }}
                      >
                        {opt.label}
                      </MenuButton>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          return (
            <MenuButton
              key={item.key}
              onMouseUp={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onAction(item.key as "work" | "feed" | "sleep" | "hide");
                onClose();
              }}
            >
              {item.label}
            </MenuButton>
          );
        })}
      </div>
    </>,
    document.body,
  );
}

interface MenuButtonProps {
  children: React.ReactNode;
  nowrap?: boolean;
  onMouseDownOnly?: boolean;
  onMouseUp?: React.MouseEventHandler<HTMLButtonElement>;
}

function MenuButton({ children, nowrap, onMouseDownOnly, onMouseUp }: MenuButtonProps) {
  return (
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
        whiteSpace: nowrap ? "nowrap" : undefined,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        transition: "background 0.15s",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = "rgba(255,255,255,0.1)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseUp={onMouseDownOnly ? undefined : onMouseUp}
    >
      {children}
    </button>
  );
}
