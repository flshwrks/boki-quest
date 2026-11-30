// フックを使わない枠。"use client" の ui.tsx から分けて、サーバーの画面（/grade2）でも余計な JS を送らずに使えるようにする

export function Win({ children, className = "", title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <section className={`win p-4 ${className}`}>
      {title && <h2 className="mb-2 text-gold">{title}</h2>}
      {children}
    </section>
  );
}
