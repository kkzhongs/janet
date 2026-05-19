interface PetBubbleProps {
  text: string | null;
}

export default function PetBubble({ text }: PetBubbleProps) {
  if (!text) return null;

  return (
    <div
      className="absolute pointer-events-none"
      style={{
        left: "50%",
        top: 12,
        transform: "translateX(-50%)",
        maxWidth: 220,
      }}
    >
      <div
        className="relative rounded-2xl px-3 py-2 text-sm text-white shadow-lg"
        style={{
          background: "linear-gradient(135deg, rgba(69,112,209,0.95), rgba(112,149,235,0.92))",
          border: "1px solid rgba(255,255,255,0.22)",
          backdropFilter: "blur(8px)",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}
      >
        {text}
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: -7,
            transform: "translateX(-50%)",
            width: 0,
            height: 0,
            borderLeft: "7px solid transparent",
            borderRight: "7px solid transparent",
            borderTop: "7px solid rgba(78,121,216,0.94)",
          }}
        />
      </div>
    </div>
  );
}
