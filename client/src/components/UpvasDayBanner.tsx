// Datta Jayanti (and later fasting days): a banner of its own above the carousel, with the
// fasting dishes as photos, opening the Upvas page. It has its own close button, and once
// closed it stays hidden for that day. Gone by itself when the day ends (shared/ekadashi.ts).
import { useState } from "react";
import { useLocation } from "wouter";
import { X } from "lucide-react";
import { currentUpvasDay } from "@shared/ekadashi";

// Same Shirur Express menu photos as the Ekadashi slide: sabudana khichadi (big), lassi,
// pomegranate juice and mosambi juice.
const PHOTO = (path: string) => `https://res.cloudinary.com/mlijtrrb/image/upload/w_260,h_260,c_fill,q_auto,f_auto/${path}`;
const PHOTOS = [
  { src: PHOTO("v1789578778/cji0vkztvkxfodg52s10"), className: "left-[26%] top-[4%] z-20 h-[64px] w-[64px] sm:h-[88px] sm:w-[88px]" },
  { src: PHOTO("v1789733833/dqo1y3bznkus63qc1hm1"), className: "left-0 top-0 z-10 h-[40px] w-[40px] sm:h-[54px] sm:w-[54px]" },
  { src: PHOTO("v1789578651/u8tsw7hbm4spjcxrkgfm"), className: "right-0 top-[2%] z-10 h-[40px] w-[40px] sm:h-[54px] sm:w-[54px]" },
  { src: PHOTO("v1789579379/wufxntk9nsqntvspa6dx"), className: "bottom-[2%] left-0 z-30 h-[42px] w-[42px] sm:h-[58px] sm:w-[58px]" },
];

const closedKey = (key: string) => `upvas-banner-closed:${key}`;

export function UpvasDayBanner() {
  const [, navigate] = useLocation();
  const day = currentUpvasDay();
  const [closed, setClosed] = useState(() => {
    try { return !!day && localStorage.getItem(closedKey(day.key)) === "1"; } catch { return false; }
  });
  // Ekadashi used the carousel slide; this banner is for the other fasting days.
  if (!day || day.key === "ekadashi" || closed) return null;

  const close = (e: React.MouseEvent) => {
    e.stopPropagation();
    setClosed(true);
    try { localStorage.setItem(closedKey(day.key), "1"); } catch { /* private mode */ }
  };

  return (
    <div
      className="relative w-full cursor-pointer select-none overflow-hidden rounded-2xl border border-orange-300/60 shadow-md"
      onClick={() => navigate("/upvas")}
      role="button"
      tabIndex={0}
      aria-label={`आज ${day.name} - उपवासाचे पदार्थ`}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && navigate("/upvas")}
    >
      <div className="relative aspect-[3/1] w-full min-h-[110px] overflow-hidden bg-[radial-gradient(120%_140%_at_85%_50%,#fde68a_0%,#f59e0b_28%,#c2410c_62%,#7c2d12_100%)] sm:min-h-[140px] md:min-h-[160px]">
        <div className="absolute right-[12%] top-1/2 h-36 w-36 -translate-y-1/2 rounded-full bg-yellow-200/40 blur-2xl sm:h-48 sm:w-48" aria-hidden />
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <span className="absolute left-[46%] top-2 text-sm opacity-80 sm:text-lg">🌼</span>
          <span className="absolute left-[56%] bottom-2 text-xs opacity-70 sm:text-base">🌼</span>
          <span className="absolute right-[30%] bottom-1 text-sm opacity-60 sm:text-lg">🌼</span>
          <span className="absolute left-[40%] bottom-1 text-[10px] opacity-60 sm:text-sm">🌼</span>
        </div>
        <div className="relative flex h-full items-center justify-between gap-2 px-4 sm:px-7">
          <div className="min-w-0 text-white">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[9.5px] font-bold tracking-wide ring-1 ring-white/30 backdrop-blur-sm sm:text-[11px]">
              🙏 श्री गुरुदेव दत्त · {day.name}
            </span>
            <p className="mt-1 text-[17px] font-black leading-[1.15] drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] sm:text-[26px]">
              आज <span className="text-yellow-300 [text-shadow:0_2px_0_#7c2d12,0_0_12px_rgba(124,45,18,0.6)]">{day.name}चा</span> उपवास?<br />काळजी नको!
            </p>
            <p className="mt-0.5 truncate text-[10.5px] font-semibold text-amber-50 sm:text-sm">
              ताजे उपवासाचे पदार्थ, थेट तुमच्या दारी
            </p>
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-orange-700 shadow-lg shadow-orange-900/30 sm:text-xs">
              आत्ताच ऑर्डर करा →
            </span>
          </div>
          <div className="relative mr-6 mt-3 h-[96px] w-[112px] shrink-0 sm:mr-10 sm:h-[132px] sm:w-[160px]" aria-hidden>
            {PHOTOS.map((photo) => (
              <img
                key={photo.src}
                src={photo.src}
                alt=""
                loading="eager"
                onError={(e) => { e.currentTarget.style.display = "none"; }}
                className={`absolute rounded-full bg-amber-100 object-cover shadow-[0_6px_18px_rgba(124,45,18,0.45)] ring-[3px] ring-white ${photo.className}`}
              />
            ))}
            <span className="absolute right-[2%] top-[52%] text-xl drop-shadow sm:text-3xl">🪔</span>
          </div>
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Close banner"
          className="absolute right-1.5 top-1.5 z-40 flex h-6 w-6 items-center justify-center rounded-full bg-black/35 text-white ring-1 ring-white/40 backdrop-blur-sm hover:bg-black/50"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
