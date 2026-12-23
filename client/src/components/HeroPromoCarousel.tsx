import React, { useState, useEffect, useRef } from "react";
import { useLocation, useSearch } from "wouter";
import { currentUpvasDay } from "@shared/ekadashi";
import { COMBO_OFFERS, JOY_MEAL, bannerOffers, offerDatesLabel, type ComboOffer } from "@shared/offers";
import { ComboOfferDialog } from "@/components/offers/ComboOfferDialog";

// Joy Meal slide: the three dishes as round photos (Cafe of Joy burger and fries, a glass of Thums Up).
const JOY_PHOTO = (cloud: string, path: string) => `https://res.cloudinary.com/${cloud}/image/upload/w_260,h_260,c_fill,q_auto,f_auto/${path}`;
const JOY_PHOTOS = {
  burger: JOY_PHOTO("mlijtrrb", "v1789578750/u1fxv1gjhefrgkns6gh8"),
  fries: JOY_PHOTO("mlijtrrb", "v1789578743/mzavnaa6kh4ritdfuisa"),
  drink: "/images/offers/thums-up-glass.jpg", // served in a glass, Thums Up sticker on it
};

// Woodland Cafe Christmas combo slides: the dish photo (from Woodland's menu) and the Thums Up glass.
const XMAS_PHOTOS: Record<string, string> = {
  "woodland-burger-combo": JOY_PHOTO("mlijtrrb", "v1789579625/bqf5ew9gpym4ztgiavqk"),
  "woodland-pizza-combo": JOY_PHOTO("mlijtrrb", "v1789578801/xjmo6lr7uhe0qxm3ryoj"),
};
const XMAS_TITLES: Record<string, [string, string]> = {
  "woodland-burger-combo": ["BURGER", "Veg Cheese Burger + Thums Up"],
  "woodland-pizza-combo": ["PIZZA", "Mixed Veg Pizza + Thums Up"],
};
// Fairy light bulbs along the top of the Christmas slides.
const XMAS_LIGHTS = ["#fde047", "#4ade80", "#f87171", "#60a5fa"];

// Ekadashi slide: Shirur Express menu photos, picked by what they show: sabudana khichadi on a
// thali (big), lassi in a copper glass, pomegranate juice and mosambi juice.
const EKADASHI_PHOTO = (path: string) => `https://res.cloudinary.com/mlijtrrb/image/upload/w_260,h_260,c_fill,q_auto,f_auto/${path}`;
const EKADASHI_PHOTOS = [
  { src: EKADASHI_PHOTO("v1789578778/cji0vkztvkxfodg52s10"), className: "left-[26%] top-[4%] z-20 h-[64px] w-[64px] sm:h-[88px] sm:w-[88px]" },   // sabudana khichadi
  { src: EKADASHI_PHOTO("v1789733833/dqo1y3bznkus63qc1hm1"), className: "left-0 top-0 z-10 h-[40px] w-[40px] sm:h-[54px] sm:w-[54px]" },             // lassi
  { src: EKADASHI_PHOTO("v1789578651/u8tsw7hbm4spjcxrkgfm"), className: "right-0 top-[2%] z-10 h-[40px] w-[40px] sm:h-[54px] sm:w-[54px]" },         // pomegranate juice
  { src: EKADASHI_PHOTO("v1789579379/wufxntk9nsqntvspa6dx"), className: "bottom-[2%] left-0 z-30 h-[42px] w-[42px] sm:h-[58px] sm:w-[58px]" },        // mosambi juice
];

export function HeroPromoCarousel() {
  const [, navigate] = useLocation();
  // Ekadashi (until 9 pm IST): an extra first slide for the fasting menu.
  const ekadashi = currentUpvasDay()?.key === "ekadashi";
  // Dated combo offers (Woodland Cafe Christmas combos) come first while they last.
  const xmasOffers = bannerOffers().filter((o) => o.slug !== JOY_MEAL.slug);
  const xmasStart = ekadashi ? 1 : 0;
  const SLIDES = xmasStart + xmasOffers.length + 4;
  const offerIndex = xmasStart + xmasOffers.length; // the Joy Meal offer slide
  const offset = offerIndex + 1; // index of the "Order Food Online" slide
  // Opened from the banner, or from a shared link (/?offer=joy-meal).
  const search = useSearch();
  const slugInLink = new URLSearchParams(search).get("offer");
  const offerInLink = COMBO_OFFERS.find((o) => o.slug === slugInLink) || null;
  const [activeOffer, setActiveOffer] = useState<ComboOffer>(offerInLink || JOY_MEAL);
  const [offerOpen, setOfferOpenState] = useState(!!offerInLink);
  const setOfferOpen = (open: boolean, offer: ComboOffer = JOY_MEAL) => {
    if (open) setActiveOffer(offer);
    setOfferOpenState(open);
  };
  // Also when a notification or link opens /?offer=... while the home page is already showing.
  useEffect(() => { if (offerInLink) setOfferOpen(true, offerInLink); }, [offerInLink]);
  const changeOfferOpen = (open: boolean) => {
    setOfferOpenState(open);
    // So a reload doesn't reopen it. (wouter's search value can stay stale here; nothing reads it again.)
    if (!open && window.location.search.includes("offer=")) window.history.replaceState(window.history.state, "", window.location.pathname);
  };
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef<number>(0);

  // Auto-slide every 4.5 seconds unless hovered/touched
  useEffect(() => {
    if (isPaused) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % SLIDES);
    }, 4500);
    return () => clearInterval(interval);
  }, [isPaused, SLIDES]);

  // Touch Swipe Handlers for mobile gestures
  const handleTouchStart = (e: React.TouchEvent) => {
    setIsPaused(true);
    touchStartX.current = e.touches[0].clientX;
    touchDeltaX.current = 0;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    touchDeltaX.current = e.touches[0].clientX - touchStartX.current;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current !== null) {
      if (touchDeltaX.current < -40) {
        // Swiped left -> Next slide
        setCurrentIndex((prev) => (prev + 1) % SLIDES);
      } else if (touchDeltaX.current > 40) {
        // Swiped right -> Prev slide
        setCurrentIndex((prev) => (prev - 1 + SLIDES) % SLIDES);
      }
    }
    touchStartX.current = null;
    touchDeltaX.current = 0;
    setTimeout(() => setIsPaused(false), 2000);
  };

  return (
    <>
    <ComboOfferDialog offer={activeOffer} open={offerOpen} onOpenChange={changeOfferOpen} />
    <div
      className="relative w-full overflow-hidden rounded-2xl border border-border/80 bg-slate-950 shadow-md select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Sliding Track (3 Slides) */}
      <div
        className="flex transition-transform duration-500 ease-out"
        style={{ width: `${SLIDES * 100}%`, transform: `translateX(-${(currentIndex * 100) / SLIDES}%)` }}
      >
        {ekadashi && (
          <div
            className="flex-shrink-0 cursor-pointer"
            style={{ width: `${100 / SLIDES}%` }}
            onClick={() => navigate("/upvas")}
            role="button"
            tabIndex={0}
            aria-label="आज एकादशी - उपवासाचे पदार्थ"
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && navigate("/upvas")}
          >
            <div className="relative aspect-[3/1] w-full min-h-[110px] sm:min-h-[140px] md:min-h-[160px] overflow-hidden bg-[radial-gradient(120%_140%_at_85%_50%,#fde68a_0%,#f59e0b_28%,#c2410c_62%,#7c2d12_100%)]">
              {/* Soft temple-lamp glow and marigold petals */}
              <div className="absolute right-[12%] top-1/2 h-36 w-36 -translate-y-1/2 rounded-full bg-yellow-200/40 blur-2xl sm:h-48 sm:w-48" aria-hidden />
              <div className="pointer-events-none absolute inset-0" aria-hidden>
                <span className="absolute left-[46%] top-2 text-sm opacity-80 sm:text-lg">🌼</span>
                <span className="absolute left-[56%] bottom-2 text-xs opacity-70 sm:text-base">🌼</span>
                <span className="absolute right-3 top-2 text-xs opacity-80 sm:text-base">🌼</span>
                <span className="absolute right-[30%] bottom-1 text-sm opacity-60 sm:text-lg">🌼</span>
              </div>
              <div className="relative flex h-full items-center justify-between gap-2 px-4 sm:px-7">
                <div className="min-w-0 text-white">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ring-1 ring-white/30 backdrop-blur-sm sm:text-[11px]">
                    🙏 Ekadashi Special · फक्त आज
                  </span>
                  <p className="mt-1 text-[17px] font-black leading-[1.15] drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] sm:text-[26px]">
                    आज उपवास आहे?<br />काळजी नको!
                  </p>
                  <p className="mt-0.5 truncate text-[10.5px] font-semibold text-amber-50 sm:text-sm">
                    ताजे उपवासाचे पदार्थ, थेट तुमच्या दारी
                  </p>
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-orange-700 shadow-lg shadow-orange-900/30 sm:text-xs">
                    आत्ताच ऑर्डर करा →
                  </span>
                </div>
                <div className="relative mr-1 h-[96px] w-[112px] shrink-0 sm:mr-4 sm:h-[132px] sm:w-[160px]" aria-hidden>
                  {EKADASHI_PHOTOS.map((photo) => (
                    <img
                      key={photo.src}
                      src={photo.src}
                      alt=""
                      loading="eager"
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                      className={`absolute rounded-full object-cover bg-amber-100 ring-[3px] ring-white shadow-[0_6px_18px_rgba(124,45,18,0.45)] ${photo.className}`}
                    />
                  ))}
                  <span className="absolute right-[2%] top-[52%] text-xl drop-shadow sm:text-3xl">🪔</span>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* SLIDES: Woodland Cafe Christmas combos (24 & 25 Dec), each opens its offer popup */}
        {xmasOffers.map((o) => {
          const [word, line] = XMAS_TITLES[o.slug] || [o.title, ""];
          return (
            <div
              key={o.slug}
              className="flex-shrink-0 cursor-pointer"
              style={{ width: `${100 / SLIDES}%` }}
              onClick={() => setOfferOpen(true, o)}
              role="button"
              tabIndex={0}
              aria-label={`${o.shopName} ${o.title}: ${o.items.map((i) => i.name).join(" and ")} for ₹${o.price}, ${offerDatesLabel(o)}`}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOfferOpen(true, o)}
            >
              <div className="relative aspect-[3/1] w-full min-h-[110px] overflow-hidden bg-[radial-gradient(120%_150%_at_72%_45%,#1f8a55_0%,#0d4f31_50%,#052a1a_100%)] sm:min-h-[140px] md:min-h-[160px]">
                {/* Fairy lights along the top */}
                <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-around px-2" aria-hidden>
                  {Array.from({ length: 14 }).map((_, i) => (
                    <span
                      key={i}
                      className="h-[7px] w-[5px] rounded-full sm:h-[9px] sm:w-[6px]"
                      style={{ background: XMAS_LIGHTS[i % 4], boxShadow: `0 0 8px ${XMAS_LIGHTS[i % 4]}`, marginTop: i % 2 ? 6 : 3 }}
                    />
                  ))}
                </div>
                {/* Snow, gold sparkles, and a snowy ground with a tree and gifts */}
                <div className="pointer-events-none absolute inset-0" aria-hidden>
                  <span className="absolute left-[40%] top-[20%] text-[10px] text-white/50 sm:text-sm">❄</span>
                  <span className="absolute left-[56%] top-[62%] text-[9px] text-white/40 sm:text-xs">❄</span>
                  <span className="absolute right-[3%] top-[22%] text-[10px] text-white/50 sm:text-sm">❄</span>
                  <span className="absolute left-[47%] top-[42%] text-[9px] text-yellow-200/80 sm:text-xs">✦</span>
                  <span className="absolute right-[30%] top-[14%] text-[8px] text-yellow-200/80 sm:text-[11px]">✦</span>
                  <div className="absolute -bottom-[10px] -left-[5%] h-[22px] w-[60%] rounded-[50%] bg-white/95 shadow-[0_-4px_14px_rgba(255,255,255,0.35)] sm:h-[30px]" />
                  <span className="absolute bottom-0 left-[44%] text-[22px] leading-none drop-shadow sm:text-[32px]">🎄</span>
                  <span className="absolute bottom-0 left-[53%] text-[14px] leading-none drop-shadow sm:text-[20px]">🎁</span>
                </div>
                <div className="relative flex h-full items-center justify-between gap-2 px-4 pt-1 sm:px-7">
                  <div className="min-w-0 pb-2 text-white">
                    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-yellow-300 bg-red-600 px-2 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wide text-white sm:text-[11px] sm:tracking-wider">
                      🎄 {o.shopName.replace(/ cafe$/i, "")} · {offerDatesLabel(o)}
                    </span>
                    <p className="font-['Great_Vibes',cursive] text-[19px] leading-[1.05] text-yellow-300 drop-shadow-[0_2px_0_rgba(0,0,0,0.3)] sm:text-[30px]">Merry Christmas</p>
                    <p className="text-[16px] font-black leading-none drop-shadow-[0_2px_0_#b91c1c] sm:text-[24px]">{word} COMBO</p>
                    <p className="mt-0.5 whitespace-nowrap text-[10px] font-bold leading-tight text-green-50 sm:text-[13px]">{line}</p>
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full border-2 border-yellow-300 bg-red-600 px-2.5 py-0.5 text-[12px] font-black text-white shadow-lg shadow-black/30 sm:text-sm">
                      Only ₹{o.price} →
                    </span>
                  </div>
                  <div className="relative mb-4 mr-1 h-[92px] w-[124px] shrink-0 sm:mb-5 sm:mr-4 sm:h-[128px] sm:w-[176px]" aria-hidden>
                    <img src={XMAS_PHOTOS[o.slug] || o.image} alt="" loading="eager" className="absolute left-0 top-1/2 z-10 h-[78px] w-[78px] -translate-y-1/2 rounded-full object-cover ring-[3px] ring-white shadow-[0_0_0_5px_#dc2626,0_10px_20px_rgba(0,0,0,0.45)] sm:h-[108px] sm:w-[108px]" />
                    <span className="absolute -left-[10px] top-[2px] z-20 -rotate-[20deg] text-[26px] leading-none drop-shadow sm:text-[36px]">🎅</span>
                    <img src={JOY_PHOTOS.drink} alt="" loading="eager" className="absolute bottom-1 right-0 z-20 h-[50px] w-[44px] rounded-xl object-cover ring-[3px] ring-white shadow-[0_0_0_5px_#dc2626,0_8px_16px_rgba(0,0,0,0.45)] sm:h-[70px] sm:w-[60px]" />
                    <span className="absolute left-[64%] top-[34%] z-30 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-yellow-300 text-[13px] font-black leading-none text-red-800 shadow sm:h-6 sm:w-6 sm:text-base">+</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {/* SLIDE: Cafe of Joy "Joy Meal" combo offer (opens the offer popup) */}
        <div
          className="flex-shrink-0 cursor-pointer"
          style={{ width: `${100 / SLIDES}%` }}
          onClick={() => setOfferOpen(true, JOY_MEAL)}
          role="button"
          tabIndex={0}
          aria-label="Café of Joy Joy Meal: Veg Burger, Salted Fries and Thums Up for ₹128"
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOfferOpen(true, JOY_MEAL)}
        >
          <div className="relative aspect-[3/1] w-full min-h-[110px] overflow-hidden bg-[radial-gradient(120%_140%_at_80%_45%,#ff9a3c_0%,#f2541b_42%,#b3160f_78%,#6d0b0b_100%)] sm:min-h-[140px] md:min-h-[160px]">
            <div className="pointer-events-none absolute inset-0 bg-[repeating-conic-gradient(from_0deg_at_78%_50%,rgba(255,255,255,0.07)_0deg_8deg,transparent_8deg_18deg)]" aria-hidden />
            <div className="relative flex h-full items-center justify-between gap-2 px-4 sm:px-7">
              <div className="min-w-0 text-white">
                <span className="inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-red-700 sm:text-[11px]">
                  Café of Joy · Combo
                </span>
                <p className="mt-1 text-[20px] font-black leading-none drop-shadow-[0_2px_0_rgba(0,0,0,0.2)] sm:text-[30px]">
                  JOY <span className="text-yellow-300">MEAL</span>
                </p>
                <p className="mt-1 truncate text-[10.5px] font-bold text-orange-50 sm:text-sm">Burger + Fries + Thums Up</p>
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-yellow-300 px-2.5 py-0.5 text-[12px] font-black text-red-800 shadow-lg shadow-red-900/30 sm:text-sm">
                  Only ₹{JOY_MEAL.price} →
                </span>
              </div>
              <div className="relative mb-4 mr-1 h-[92px] w-[140px] shrink-0 sm:mb-5 sm:mr-4 sm:h-[128px] sm:w-[200px]" aria-hidden>
                <img src={JOY_PHOTOS.fries} alt="" loading="eager" className="absolute bottom-1 left-0 z-10 h-[50px] w-[50px] rounded-full object-cover ring-[3px] ring-white shadow-lg sm:h-[70px] sm:w-[70px]" />
                <img src={JOY_PHOTOS.burger} alt="" loading="eager" className="absolute left-1/2 top-0 z-20 h-[72px] w-[72px] -translate-x-1/2 rounded-full object-cover ring-[3px] ring-white shadow-xl sm:h-[100px] sm:w-[100px]" />
                <img src={JOY_PHOTOS.drink} alt="" loading="eager" className="absolute bottom-1 right-0 z-10 h-[50px] w-[44px] rounded-xl object-cover ring-[3px] ring-white shadow-lg sm:h-[70px] sm:w-[60px]" />
              </div>
            </div>
          </div>
        </div>
        {/* SLIDE 1: Order Food Online (Biryani with Realistic Hot Steam) */}
        <div
          className="flex-shrink-0 cursor-pointer" style={{ width: `${100 / SLIDES}%` }}
          onClick={() => navigate("/restaurants")}
          role="button"
          tabIndex={0}
          aria-label="Order Food Online - Explore Restaurants"
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && navigate("/restaurants")}
        >
          <div className="group relative aspect-[3/1] w-full min-h-[110px] sm:min-h-[140px] md:min-h-[160px] overflow-hidden">
            <img
              src="/images/food-banner-biryani.jpg"
              alt="Order Food Online - From your favorite local restaurants"
              className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.015]"
              loading="eager"
            />

            {/* Realistic Hot Steam / Vapour Animation Layer */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <svg
                className="absolute inset-0 h-full w-full"
                viewBox="0 0 1024 341"
                preserveAspectRatio="xMidYMid slice"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <defs>
                  <filter id="heroSteamBlurStrong" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="7" />
                  </filter>
                  <filter id="heroSteamBlurMedium" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="4.5" />
                  </filter>
                  <filter id="heroSteamBlurFine" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="2.8" />
                  </filter>

                  <linearGradient id="heroSteamGrad1" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                    <stop offset="25%" stopColor="#fff8f0" stopOpacity="0.5" />
                    <stop offset="65%" stopColor="#ffffff" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>

                  <linearGradient id="heroSteamGrad2" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                    <stop offset="30%" stopColor="#f8fafc" stopOpacity="0.45" />
                    <stop offset="70%" stopColor="#ffffff" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>

                  <linearGradient id="heroSteamGrad3" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                    <stop offset="20%" stopColor="#fffbeb" stopOpacity="0.4" />
                    <stop offset="60%" stopColor="#f1f5f9" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {/* Plume 1: Main central vapor stream from drumstick & center rice */}
                <path
                  d="M 665 175 C 655 140, 680 115, 660 80 C 645 50, 670 25, 650 -10"
                  stroke="url(#heroSteamGrad1)"
                  strokeWidth="22"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurStrong)"
                  className="biryani-steam-plume-1"
                />
                <path
                  d="M 665 175 C 655 140, 680 115, 660 80 C 645 50, 670 25, 650 -10"
                  stroke="url(#heroSteamGrad1)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurFine)"
                  className="biryani-steam-plume-1-core"
                />

                {/* Plume 2: Left wisp */}
                <path
                  d="M 615 180 C 605 145, 630 120, 608 90 C 590 62, 615 35, 595 5"
                  stroke="url(#heroSteamGrad2)"
                  strokeWidth="18"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurStrong)"
                  className="biryani-steam-plume-2"
                />
                <path
                  d="M 615 180 C 605 145, 630 120, 608 90 C 590 62, 615 35, 595 5"
                  stroke="url(#heroSteamGrad2)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurMedium)"
                  className="biryani-steam-plume-2-core"
                />

                {/* Plume 3: Right wisp */}
                <path
                  d="M 720 185 C 735 150, 710 125, 730 95 C 745 68, 725 38, 740 8"
                  stroke="url(#heroSteamGrad3)"
                  strokeWidth="19"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurStrong)"
                  className="biryani-steam-plume-3"
                />
                <path
                  d="M 720 185 C 735 150, 710 125, 730 95 C 745 68, 725 38, 740 8"
                  stroke="url(#heroSteamGrad3)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurMedium)"
                  className="biryani-steam-plume-3-core"
                />

                {/* Plume 4: High curling aromatic tendril */}
                <path
                  d="M 645 160 C 670 135, 640 100, 665 65 C 685 35, 655 10, 675 -15"
                  stroke="url(#heroSteamGrad2)"
                  strokeWidth="14"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurMedium)"
                  className="biryani-steam-plume-4"
                />

                {/* Plume 5: Secondary right aromatic curl */}
                <path
                  d="M 685 165 C 670 130, 698 105, 680 72 C 665 42, 690 18, 670 -12"
                  stroke="url(#heroSteamGrad1)"
                  strokeWidth="16"
                  strokeLinecap="round"
                  fill="none"
                  filter="url(#heroSteamBlurStrong)"
                  className="biryani-steam-plume-5"
                />
              </svg>

              {/* Diffused vapor clouds */}
              <div className="biryani-vapor-cloud cloud-1" />
              <div className="biryani-vapor-cloud cloud-2" />
              <div className="biryani-vapor-cloud cloud-3" />
            </div>

            {/* "Explore Food" Button Interactive Hit Area */}
            <div
              className="absolute left-[3.5%] top-[56%] h-[18%] w-[21%] rounded-full transition-all duration-300 group-hover:scale-105 active:scale-95 flex items-center justify-center pointer-events-auto"
              title="Explore Food"
            >
              <div className="absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300 ring-2 ring-yellow-400/70 shadow-[0_0_16px_rgba(250,204,21,0.6)]" />
            </div>
          </div>
        </div>

        {/* SLIDE 2: HomeCare Repairs (Electrician & Technicians) */}
        <div
          className="flex-shrink-0 cursor-pointer" style={{ width: `${100 / SLIDES}%` }}
          onClick={() => navigate("/electrician")}
          role="button"
          tabIndex={0}
          aria-label="HomeCare Repairs - Electrician and Technician Services"
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && navigate("/electrician")}
        >
          <div className="group relative aspect-[3/1] w-full min-h-[110px] sm:min-h-[140px] md:min-h-[160px] overflow-hidden">
            <img
              src="/images/homecare-repairs-banner.jpg"
              alt="HomeCare Repairs - Trusted Home Appliance Repair Services Near You"
              className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.015]"
              loading="eager"
            />

            {/* Subtle Technician Spark & Clean Flow Accent */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              {/* AC gentle cool breeze flow */}
              <div className="repairs-ac-breeze" />
              {/* Subtle appliance highlight glow */}
              <div className="repairs-tv-glow" />
            </div>

            {/* "Book a Service" Button Interactive Hit Area */}
            <div
              className="absolute left-[2.7%] top-[64%] h-[15%] w-[19%] rounded-full transition-all duration-300 group-hover:scale-105 active:scale-95 flex items-center justify-center pointer-events-auto"
              title="Book a Service"
            >
              <div className="absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300 ring-2 ring-yellow-400/80 shadow-[0_0_16px_rgba(250,204,21,0.65)]" />
            </div>
          </div>
        </div>

        {/* SLIDE 3: Beauty & Salon Services at Home */}
        <div
          className="flex-shrink-0 cursor-pointer" style={{ width: `${100 / SLIDES}%` }}
          onClick={() => navigate("/beauty")}
          role="button"
          tabIndex={0}
          aria-label="Professional Beauty & Salon Services at Your Home - Book Now"
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && navigate("/beauty")}
        >
          <div className="group relative aspect-[3/1] w-full min-h-[110px] sm:min-h-[140px] md:min-h-[160px] overflow-hidden">
            <img
              src="/images/beauty-salon-banner.jpg"
              alt="Professional Beauty & Salon Services at Your Home - Book certified beauticians"
              className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.015]"
              loading="eager"
            />

            {/* Subtle Luxury & Beauty Shimmer / Glow Overlay */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              {/* Soft salon comfort glow around beautician & client */}
              <div className="beauty-pamper-glow" />
              {/* Micro sparkles */}
              <div className="beauty-sparkle sparkle-1" />
              <div className="beauty-sparkle sparkle-2" />
              <div className="beauty-sparkle sparkle-3" />
              {/* Smartphone screen subtle gloss sweep */}
              <div className="beauty-phone-shimmer" />
            </div>

            {/* "Book Now" Button Interactive Hit Area */}
            <div
              className="absolute left-[3.3%] top-[60.8%] h-[11.8%] w-[15.8%] rounded-full transition-all duration-300 group-hover:scale-105 active:scale-95 flex items-center justify-center pointer-events-auto"
              title="Book Beauty Services Now"
            >
              <div className="absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300 ring-2 ring-rose-400/80 shadow-[0_0_16px_rgba(244,63,94,0.65)]" />
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Indicators (Modern Pill Dots - 3 Slides) */}
      <div className="absolute bottom-2.5 right-3 z-20 flex items-center gap-1.5 rounded-full bg-black/50 px-2 py-1 backdrop-blur-xs">
        {ekadashi && (
          <button
            onClick={(e) => { e.stopPropagation(); setCurrentIndex(0); }}
            className={`h-1.5 transition-all duration-300 rounded-full ${currentIndex === 0 ? "w-5 bg-amber-400" : "w-1.5 bg-white/60 hover:bg-white"}`}
            aria-label="Slide: Ekadashi"
          />
        )}
        {xmasOffers.map((o, i) => (
          <button
            key={o.slug}
            onClick={(e) => { e.stopPropagation(); setCurrentIndex(xmasStart + i); }}
            className={`h-1.5 transition-all duration-300 rounded-full ${currentIndex === xmasStart + i ? "w-5 bg-amber-400" : "w-1.5 bg-white/60 hover:bg-white"}`}
            aria-label={`Go to ${o.title} banner`}
          />
        ))}
        <button
          onClick={(e) => { e.stopPropagation(); setCurrentIndex(offerIndex); }}
          className={`h-1.5 transition-all duration-300 rounded-full ${currentIndex === offerIndex ? "w-5 bg-amber-400" : "w-1.5 bg-white/60 hover:bg-white"}`}
          aria-label="Go to Joy Meal offer banner"
        />
        <button
          onClick={(e) => {
            e.stopPropagation();
            setCurrentIndex(0 + offset);
          }}
          className={`h-1.5 transition-all duration-300 rounded-full ${
            currentIndex === 0 + offset ? "w-5 bg-amber-400" : "w-1.5 bg-white/60 hover:bg-white"
          }`}
          aria-label="Go to Food banner"
        />
        <button
          onClick={(e) => {
            e.stopPropagation();
            setCurrentIndex(1 + offset);
          }}
          className={`h-1.5 transition-all duration-300 rounded-full ${
            currentIndex === 1 + offset ? "w-5 bg-amber-400" : "w-1.5 bg-white/60 hover:bg-white"
          }`}
          aria-label="Go to Repairs & Technician banner"
        />
        <button
          onClick={(e) => {
            e.stopPropagation();
            setCurrentIndex(2 + offset);
          }}
          className={`h-1.5 transition-all duration-300 rounded-full ${
            currentIndex === 2 + offset ? "w-5 bg-amber-400" : "w-1.5 bg-white/60 hover:bg-white"
          }`}
          aria-label="Go to Beauty & Salon banner"
        />
      </div>

      {/* Scoped CSS for Realistic Steam & Technician Accents */}
      <style>{`
        /* Steam keyframes */
        @keyframes steamRiseCycle1 {
          0% {
            opacity: 0;
            transform: translateY(12px) scaleX(0.85) scaleY(0.9);
          }
          20% {
            opacity: 0.65;
          }
          60% {
            opacity: 0.45;
            transform: translateY(-28px) scaleX(1.15) scaleY(1.1);
          }
          100% {
            opacity: 0;
            transform: translateY(-58px) scaleX(1.4) scaleY(1.25);
          }
        }

        @keyframes steamRiseCycle2 {
          0% {
            opacity: 0;
            transform: translateY(14px) translateX(0) scale(0.9);
          }
          25% {
            opacity: 0.55;
          }
          65% {
            opacity: 0.35;
            transform: translateY(-26px) translateX(-6px) scale(1.15);
          }
          100% {
            opacity: 0;
            transform: translateY(-54px) translateX(-14px) scale(1.35);
          }
        }

        @keyframes steamRiseCycle3 {
          0% {
            opacity: 0;
            transform: translateY(10px) translateX(0) scale(0.9);
          }
          20% {
            opacity: 0.58;
          }
          60% {
            opacity: 0.38;
            transform: translateY(-25px) translateX(6px) scale(1.18);
          }
          100% {
            opacity: 0;
            transform: translateY(-52px) translateX(12px) scale(1.38);
          }
        }

        @keyframes steamRiseCycle4 {
          0% {
            opacity: 0;
            transform: translateY(8px) scale(0.88);
          }
          30% {
            opacity: 0.45;
          }
          70% {
            opacity: 0.25;
            transform: translateY(-30px) scale(1.22);
          }
          100% {
            opacity: 0;
            transform: translateY(-60px) scale(1.45);
          }
        }

        .biryani-steam-plume-1 {
          animation: steamRiseCycle1 3.4s ease-out infinite;
        }
        .biryani-steam-plume-1-core {
          animation: steamRiseCycle1 3.4s ease-out infinite;
          opacity: 0.5;
        }
        .biryani-steam-plume-2 {
          animation: steamRiseCycle2 3.8s ease-out 0.9s infinite;
        }
        .biryani-steam-plume-2-core {
          animation: steamRiseCycle2 3.8s ease-out 0.9s infinite;
          opacity: 0.45;
        }
        .biryani-steam-plume-3 {
          animation: steamRiseCycle3 4.1s ease-out 1.7s infinite;
        }
        .biryani-steam-plume-3-core {
          animation: steamRiseCycle3 4.1s ease-out 1.7s infinite;
          opacity: 0.45;
        }
        .biryani-steam-plume-4 {
          animation: steamRiseCycle4 3.6s ease-out 0.4s infinite;
        }
        .biryani-steam-plume-5 {
          animation: steamRiseCycle1 4.2s ease-out 2.2s infinite;
        }

        .biryani-vapor-cloud {
          position: absolute;
          border-radius: 9999px;
          pointer-events: none;
          background: radial-gradient(circle, rgba(255, 255, 255, 0.28) 0%, rgba(248, 250, 252, 0.12) 40%, rgba(255, 255, 255, 0) 70%);
        }
        .cloud-1 {
          width: 90px;
          height: 50px;
          left: 62%;
          top: 32%;
          filter: blur(10px);
          animation: ambientVapor1 4.2s ease-out infinite;
        }
        .cloud-2 {
          width: 80px;
          height: 45px;
          left: 68%;
          top: 30%;
          filter: blur(12px);
          animation: ambientVapor2 4.6s ease-out 1.8s infinite;
        }
        .cloud-3 {
          width: 100px;
          height: 55px;
          left: 64%;
          top: 25%;
          filter: blur(14px);
          animation: ambientVapor1 5.2s ease-out 2.8s infinite;
        }

        @keyframes ambientVapor1 {
          0% { opacity: 0; transform: translate(0, 8px) scale(0.7); }
          25% { opacity: 0.45; }
          70% { opacity: 0.18; transform: translate(-6px, -24px) scale(1.25); }
          100% { opacity: 0; transform: translate(-12px, -45px) scale(1.6); }
        }
        @keyframes ambientVapor2 {
          0% { opacity: 0; transform: translate(0, 6px) scale(0.75); }
          30% { opacity: 0.4; }
          75% { opacity: 0.15; transform: translate(8px, -22px) scale(1.3); }
          100% { opacity: 0; transform: translate(16px, -42px) scale(1.65); }
        }

        /* Technician & AC subtle animations */
        .repairs-ac-breeze {
          position: absolute;
          left: 45%;
          top: 42%;
          width: 85px;
          height: 25px;
          background: linear-gradient(180deg, rgba(56, 189, 248, 0.22) 0%, transparent 100%);
          filter: blur(6px);
          border-radius: 9999px;
          animation: acCoolBreeze 3.5s ease-in-out infinite;
        }
        @keyframes acCoolBreeze {
          0%, 100% { opacity: 0.2; transform: translateY(0) scaleX(0.9); }
          50% { opacity: 0.65; transform: translateY(6px) scaleX(1.1); }
        }

        .repairs-tv-glow {
          position: absolute;
          left: 37%;
          top: 55%;
          width: 130px;
          height: 75px;
          background: radial-gradient(circle, rgba(56, 189, 248, 0.15) 0%, transparent 75%);
          filter: blur(12px);
          animation: tvScreenGlow 4s ease-in-out infinite;
        }
        @keyframes tvScreenGlow {
          0%, 100% { opacity: 0.3; }
          50% { opacity: 0.7; }
        }

        /* Beauty & Salon Micro-animations */
        .beauty-pamper-glow {
          position: absolute;
          left: 55%;
          top: 35%;
          width: 160px;
          height: 100px;
          background: radial-gradient(circle, rgba(244, 114, 182, 0.18) 0%, rgba(251, 191, 36, 0.08) 50%, transparent 80%);
          filter: blur(16px);
          animation: pamperPulse 4s ease-in-out infinite;
        }
        @keyframes pamperPulse {
          0%, 100% { opacity: 0.35; transform: scale(0.95); }
          50% { opacity: 0.75; transform: scale(1.08); }
        }

        .beauty-sparkle {
          position: absolute;
          width: 6px;
          height: 6px;
          border-radius: 9999px;
          background: #ffffff;
          box-shadow: 0 0 10px 2px rgba(251, 191, 36, 0.9), 0 0 4px 1px rgba(244, 114, 182, 0.8);
          pointer-events: none;
        }
        .sparkle-1 {
          left: 60%;
          top: 52%;
          animation: sparkleTwinkle 3.2s ease-in-out infinite;
        }
        .sparkle-2 {
          left: 48%;
          top: 18%;
          animation: sparkleTwinkle 3.8s ease-in-out 1.2s infinite;
        }
        .sparkle-3 {
          left: 93%;
          top: 25%;
          animation: sparkleTwinkle 4.2s ease-in-out 2s infinite;
        }
        @keyframes sparkleTwinkle {
          0%, 100% { opacity: 0; transform: scale(0.3) rotate(0deg); }
          50% { opacity: 0.95; transform: scale(1.2) rotate(45deg); }
        }

        .beauty-phone-shimmer {
          position: absolute;
          left: 77%;
          top: 15%;
          width: 85px;
          height: 180px;
          background: linear-gradient(135deg, transparent 40%, rgba(255, 255, 255, 0.18) 50%, transparent 60%);
          transform: rotate(-10deg);
          pointer-events: none;
          animation: phoneGloss 5s ease-in-out infinite;
        }
        @keyframes phoneGloss {
          0%, 100% { opacity: 0; transform: translateY(-30px) rotate(-10deg); }
          40% { opacity: 0.65; }
          70% { opacity: 0; transform: translateY(40px) rotate(-10deg); }
        }
      `}</style>
    </div>
    </>
  );
}

export default HeroPromoCarousel;
