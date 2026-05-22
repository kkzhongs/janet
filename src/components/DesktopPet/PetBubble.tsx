interface PetBubbleProps {
  text: string | null;
}

export default function PetBubble({ text }: PetBubbleProps) {
  if (!text) return null;

  return (
    <div
      style={{
        position: "relative",
        pointerEvents: "none",
        left: "50%",
        transform: "translateX(-50%)",
        maxWidth: 220,
        marginBottom: 8,
        zIndex: 30,
      }}
    >
      <div
        style={{
          position: "relative",
          borderRadius: 16,
          padding: "8px 12px",
          fontSize: 14,
          color: "#fff",
          boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)",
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