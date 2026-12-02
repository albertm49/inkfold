// Logo de Quire Notes: un plec de fulls obert i una gota de tinta. L'original és a src-tauri/icons/inkfold.svg.
export function Logo({ className = "logo" }: { className?: string }) {
  return (
    <div className={className} title="Quire Notes">
      <svg viewBox="0 0 1024 1024" aria-hidden="true">
        <rect width="1024" height="1024" rx="232" fill="#47705F" />
        <path d="M512 452 220 372v330l292 96z" fill="#F6F0E4" />
        <path d="M512 452l292-80v330l-292 96z" fill="#E6DCCB" />
        <path d="M512 452v346" stroke="#2C2721" strokeOpacity=".25" strokeWidth="10" />
        <path d="M512 176c-40 56-64 98-64 132a64 64 0 0 0 128 0c0-34-24-76-64-132z" fill="#2C2721" />
      </svg>
    </div>
  );
}
