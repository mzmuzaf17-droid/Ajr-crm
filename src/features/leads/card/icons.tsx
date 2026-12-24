import type { ReactNode } from 'react';

/** The drawings of the approved card (docs/design/kartochka), stroke style of lucide, 24 × 24. */
function draw(children: ReactNode, stroke = 2) {
  return function Icon({
    size,
    strokeWidth = stroke,
    className,
  }: {
    size: number;
    strokeWidth?: number;
    className?: string;
  }) {
    return (
      <svg
        aria-hidden
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className ? `shrink-0 ${className}` : 'shrink-0'}
      >
        {children}
      </svg>
    );
  };
}

export const ChatIcon = draw(
  <>
    <path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" />
    <path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1" />
  </>,
);
export const PhoneIcon = draw(
  <>
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
  </>,
);
export const CopyIcon = draw(
  <>
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </>,
);
export const PenIcon = draw(
  <>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </>,
);
export const AlertIcon = draw(
  <>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 8v4" />
    <path d="M12 16h.01" />
  </>,
);
export const BagIcon = draw(
  <>
    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
    <path d="M3 6h18" />
    <path d="M16 10a4 4 0 0 1-8 0" />
  </>,
);
export const CartIcon = draw(
  <>
    <circle cx="8" cy="21" r="1" />
    <circle cx="19" cy="21" r="1" />
    <path d="M2 2h2l2.7 12.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L22 7H5.1" />
  </>,
);
export const PersonIcon = draw(
  <>
    <circle cx="12" cy="8" r="4.5" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </>,
);
export const HeadsetIcon = draw(
  <>
    <path d="M3 14v-2a9 9 0 0 1 18 0v2" />
    <path d="M3 14.5A1.5 1.5 0 0 1 4.5 13H6a1.5 1.5 0 0 1 1.5 1.5v3A1.5 1.5 0 0 1 6 19H4.5A1.5 1.5 0 0 1 3 17.5z" />
    <path d="M16.500 14.5A1.5 1.5 0 0 1 18 13h1.500a1.5 1.5 0 0 1 1.500 1.5v3a1.5 1.5 0 0 1-1.500 1.5H18a1.5 1.5 0 0 1-1.500-1.500z" />
  </>,
);
export const CaseIcon = draw(
  <>
    <rect x="3" y="7" width="18" height="13" rx="2" />
    <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <path d="M3 12.5h18" />
  </>,
);
export const TruckIcon = draw(
  <>
    <path d="M14 17V6a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h2" />
    <path d="M9 17h6" />
    <path d="M14 9h4l4 4v3a1 1 0 0 1-1 1h-2" />
    <circle cx="7" cy="17.5" r="2" />
    <circle cx="17" cy="17.5" r="2" />
  </>,
);
export const BoxIcon = draw(
  <>
    <path d="m12 2 9 5v10l-9 5-9-5V7z" />
    <path d="m3 7 9 5 9-5" />
    <path d="M12 12v10" />
  </>,
);
export const ReplyIcon = draw(
  <>
    <path d="m9 17-5-5 5-5" />
    <path d="M4 12h11a5 5 0 0 1 5 5v2" />
  </>,
);
export const PlayIcon = draw(
  <>
    <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
  </>,
);
export const PauseIcon = draw(
  <>
    <path d="M8 5v14" />
    <path d="M16 5v14" />
  </>,
  2.6,
);
export const BoltIcon = draw(
  <>
    <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
  </>,
);
export const SlidersIcon = draw(
  <>
    <path d="M4 21v-7" />
    <path d="M4 10V3" />
    <path d="M12 21v-9" />
    <path d="M12 8V3" />
    <path d="M20 21v-5" />
    <path d="M20 12V3" />
    <path d="M2 14h4" />
    <path d="M10 8h4" />
    <path d="M18 16h4" />
  </>,
);
export const CheckIcon = draw(
  <>
    <path d="M20 6 9 17l-5-5" />
  </>,
);
export const CloseIcon = draw(
  <>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </>,
);
export const LeftIcon = draw(
  <>
    <path d="m15 18-6-6 6-6" />
  </>,
);
export const RightIcon = draw(
  <>
    <path d="m9 18 6-6-6-6" />
  </>,
);
export const DownIcon = draw(
  <>
    <path d="m6 9 6 6 6-6" />
  </>,
);
export const BackIcon = draw(
  <>
    <path d="m12 19-7-7 7-7" />
    <path d="M19 12H5" />
  </>,
);
export const PlusIcon = draw(
  <>
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  </>,
);
export const MinusIcon = draw(
  <>
    <path d="M5 12h14" />
  </>,
);
export const SwapIcon = draw(
  <>
    <path d="m16 3 4 4-4 4" />
    <path d="M20 7H4" />
    <path d="m8 21-4-4 4-4" />
    <path d="M4 17h16" />
  </>,
);
export const UpIcon = draw(
  <>
    <path d="M12 19V5" />
    <path d="m5 12 7-7 7 7" />
  </>,
);
export const ClockIcon = draw(
  <>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </>,
);
