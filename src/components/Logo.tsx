// Logo de Quire Notes: una Q de llibre, amb traços gruixuts i fins i una cua llarga. L'original és a src-tauri/icons/quire-notes.svg.
export function Logo({ className = "logo" }: { className?: string }) {
  return (
    <div className={className} title="Quire Notes">
      <svg viewBox="0 0 1024 1024" aria-hidden="true">
        <rect width="1024" height="1024" rx="232" fill="#3F6656" />
        <path fill="#F6F0E4" fillRule="evenodd" d="M512 196c-150 0-262 128-262 290s112 290 262 290 262-128 262-290-112-290-262-290zm0 52c-78 0-128 104-128 238s50 238 128 238 128-104 128-238-50-238-128-238z" />
        <path fill="#F6F0E4" d="M478 742c46 4 92 40 142 74 52 36 110 56 172 42-30 30-76 46-126 40-64-8-110-52-160-86-26-18-44-28-70-34z" />
      </svg>
    </div>
  );
}
