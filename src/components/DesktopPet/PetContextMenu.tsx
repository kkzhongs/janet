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
  const menuX = Math.max(8, Math.min(x, window.innerWidth - 128));
  const menuY = Math.max(8, Math.min(y, window.innerHeight - 220));

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }} />
      <div
        className="fixed z-50 min-w-[120px] rounded-xl py-1 shadow-xl"
        style={{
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
            className="w-full px-3 py-2 text-left text-sm text-white/90 hover:bg-white/10"
            onClick={() => {
              onAction(item.key);
              onClose();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
