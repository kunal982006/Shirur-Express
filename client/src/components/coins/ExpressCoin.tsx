import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * The Express Coin: a gold coin with the lightning bolt.
 * spin = slow 3D flip like a game pickup; shine = a light sweep across the face.
 */
export function ExpressCoin({
  size = 24,
  spin = false,
  shine = false,
  className,
}: {
  size?: number;
  spin?: boolean;
  shine?: boolean;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  return (
    <span
      className={cn("express-coin relative inline-block shrink-0", spin && "express-coin--spin", shine && "express-coin--shine", className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" width={size} height={size} className="block drop-shadow-[0_2px_3px_rgba(146,64,14,0.35)]">
        <defs>
          <radialGradient id={`${id}-face`} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#fff7c2" />
            <stop offset="35%" stopColor="#fcd34d" />
            <stop offset="75%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </radialGradient>
          <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="50%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={`${id}-bolt`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="100%" stopColor="#fde68a" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill={`url(#${id}-rim)`} />
        <circle cx="32" cy="32" r="25.5" fill={`url(#${id}-face)`} />
        <circle cx="32" cy="32" r="22.5" fill="none" stroke="#b45309" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="2.2 2.6" />
        <path
          d="M35.5 13 L20 35 H30 L27.5 51 L44 27.5 H33.5 Z"
          fill={`url(#${id}-bolt)`}
          stroke="#92400e"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <ellipse cx="23" cy="19" rx="7" ry="3.5" fill="#ffffff" opacity="0.55" transform="rotate(-35 23 19)" />
      </svg>
    </span>
  );
}

export default ExpressCoin;
