import { GraduationCap, Plane, MessageCircle, BarChart3, Phone, CalendarCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Login hero: a glowing "hub" (graduation cap) linked to the things LeadFlow does —
 * study abroad, WhatsApp, reports, calls, follow-ups. Pure CSS/SVG, no image assets.
 * Positions are % of a square stage so it scales cleanly.
 */

type Orb = { x: number; y: number; size: number; icon: React.ElementType; from: string; to: string; glow: string; delay: string };

const ORBS: Orb[] = [
  { x: 17, y: 34, size: 15, icon: Plane,         from: "#7dd3fc", to: "#2563eb", glow: "rgba(56,189,248,.6)",  delay: "0s" },
  { x: 72, y: 17, size: 17, icon: MessageCircle, from: "#fde68a", to: "#f97316", glow: "rgba(251,146,60,.65)", delay: "1.2s" },
  { x: 85, y: 56, size: 18, icon: BarChart3,     from: "#fef08a", to: "#eab308", glow: "rgba(250,204,21,.6)",  delay: "2.1s" },
  { x: 62, y: 85, size: 13, icon: Phone,         from: "#fda4af", to: "#e11d48", glow: "rgba(244,63,94,.6)",   delay: "0.6s" },
  { x: 22, y: 74, size: 19, icon: CalendarCheck, from: "#e9d5ff", to: "#7c3aed", glow: "rgba(167,139,250,.65)", delay: "1.7s" },
];

function Leaf({ className, rotate }: { className?: string; rotate: number }) {
  return (
    <svg viewBox="0 0 100 160" className={cn("absolute", className)} style={{ transform: `rotate(${rotate}deg)` }} aria-hidden>
      <path d="M50 158 C 8 120, 0 50, 50 2 C 100 50, 92 120, 50 158 Z" fill="currentColor" />
      <path d="M50 150 V 12" stroke="rgba(255,255,255,.18)" strokeWidth="2" fill="none" />
      {[35, 60, 85, 110].map((y) => (
        <g key={y} stroke="rgba(255,255,255,.12)" strokeWidth="1.6" fill="none">
          <path d={`M50 ${y + 14} Q 34 ${y + 4}, 24 ${y - 8}`} />
          <path d={`M50 ${y + 14} Q 66 ${y + 4}, 76 ${y - 8}`} />
        </g>
      ))}
    </svg>
  );
}

export default function LoginIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative overflow-hidden bg-gradient-to-br from-[#3b5bfd] via-[#2a3fd8] to-[#1e1b8f]", className)}>
      {/* depth */}
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_55%_45%,rgba(129,140,248,.55),transparent_55%)]" />
      <Leaf className="w-40 -top-10 right-6 text-[#1a1a7a]/70" rotate={200} />
      <Leaf className="w-28 top-6 right-32 text-[#2324a3]/60" rotate={150} />
      <Leaf className="w-44 -bottom-16 right-2 text-[#16166b]/80" rotate={-20} />
      <Leaf className="w-28 -bottom-8 right-40 text-[#2324a3]/60" rotate={25} />
      <Leaf className="w-24 bottom-24 -left-6 text-[#2324a3]/40" rotate={70} />

      {/* stage */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative aspect-square h-[88%] max-h-[30rem] max-w-[92%]">
          {/* links */}
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
            <defs>
              <filter id="lf-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="0.6" />
              </filter>
            </defs>
            <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth=".3" strokeDasharray="1 1.5" />
            {ORBS.map((o, i) => (
              <g key={i}>
                <line x1="50" y1="50" x2={o.x} y2={o.y} stroke="rgba(199,210,254,.55)" strokeWidth=".7" filter="url(#lf-glow)" />
                <line x1="50" y1="50" x2={o.x} y2={o.y} stroke="rgba(255,255,255,.7)" strokeWidth=".25" />
              </g>
            ))}
            {ORBS.map((o, i) => {
              const n = ORBS[(i + 1) % ORBS.length];
              return <line key={`n${i}`} x1={o.x} y1={o.y} x2={n.x} y2={n.y} stroke="rgba(255,255,255,.12)" strokeWidth=".25" />;
            })}
          </svg>

          {/* hub */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[30%] aspect-square">
            <div className="lf-float h-full w-full rounded-full p-[6%] bg-gradient-to-br from-white/50 to-white/10 shadow-[0_0_60px_10px_rgba(165,180,252,.55)]">
              <div className="h-full w-full rounded-full bg-gradient-to-br from-[#a5b4fc] via-[#6366f1] to-[#3730a3] flex items-center justify-center ring-1 ring-white/40">
                <GraduationCap className="w-1/2 h-1/2 text-white drop-shadow-[0_0_12px_rgba(255,255,255,.8)]" strokeWidth={1.6} />
              </div>
            </div>
          </div>

          {/* orbs */}
          {ORBS.map((o, i) => {
            const Icon = o.icon;
            return (
              <div key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${o.x}%`, top: `${o.y}%`, width: `${o.size}%`, aspectRatio: "1" }}>
                <div className="lf-float h-full w-full rounded-full p-[8%] bg-white/25 backdrop-blur-sm" style={{ animationDelay: o.delay, boxShadow: `0 0 34px 6px ${o.glow}` }}>
                  <div className="h-full w-full rounded-full flex items-center justify-center ring-1 ring-white/50" style={{ background: `linear-gradient(140deg, ${o.from}, ${o.to})` }}>
                    <Icon className="w-[46%] h-[46%] text-white drop-shadow" strokeWidth={2} />
                  </div>
                </div>
              </div>
            );
          })}


          {/* sparkles */}
          {[[30, 20], [80, 80], [12, 92], [94, 12], [55, 64]].map(([x, y], i) => (
            <span key={i} aria-hidden className="lf-twinkle absolute h-1 w-1 rounded-full bg-white" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.7}s` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
