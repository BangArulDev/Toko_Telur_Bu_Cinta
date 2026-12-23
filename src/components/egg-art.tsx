export function EggArt({ className = "" }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label="Ilustrasi telur bercangkang cokelat"
      className={`egg-art ${className}`}
    >
      <span />
      <span />
      <span />
    </div>
  );
}
