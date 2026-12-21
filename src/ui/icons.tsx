import type { ReactNode } from 'react';

// The icon set that Settings, Help, the prompt card, the panes,
// the terminal menu, the title band and the sessions sidebar draw: 16
// unit strokes at 1.25, round caps and joins, drawn in currentColor so
// each control sets the tone. At 12 px the stroke keeps its 1.25 px
// weight through vector-effect, so the chevrons and the chip close
// icon keep it. shell/icons.tsx draws the panel glyph and
// the status line glyphs on the same Glyph.

interface IconProps {
  /** Rendered size in px. 16 unless a recipe says 12. */
  size?: 12 | 16;
  className?: string;
}

export function Glyph({ size = 16, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {children}
    </svg>
  );
}

// A 12 px glyph keeps the 16 px stroke weight.
const scale = (size: IconProps['size']) =>
  size === 12 ? ({ vectorEffect: 'non-scaling-stroke' } as const) : {};

export function GearIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="8" cy="8" r="2.25" />
      <path d="M8 1.75v1.75M8 12.5v1.75M1.75 8h1.75M12.5 8h1.75M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M3.6 12.4l1.2-1.2M11.2 4.8l1.2-1.2" />
    </Glyph>
  );
}

/** The Settings button. A six tooth gear around a hole, its teeth 6.25
 *  out and its body 4.5, as wide as the panel glyph beside it. The
 *  spoked gear Settings draws beside General reads as a sun at this
 *  size, which here looks like a light theme toggle. */
export function ToothedGearIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M7.02 1.83A6.25 6.25 0 0 1 8.98 1.83L9.32 3.7A4.5 4.5 0 0 1 11.07 4.71L12.86 4.07A6.25 6.25 0 0 1 13.83 5.76L12.38 6.99A4.5 4.5 0 0 1 12.38 9.01L13.83 10.24A6.25 6.25 0 0 1 12.86 11.93L11.07 11.29A4.5 4.5 0 0 1 9.32 12.3L8.98 14.17A6.25 6.25 0 0 1 7.02 14.17L6.68 12.3A4.5 4.5 0 0 1 4.93 11.29L3.14 11.93A6.25 6.25 0 0 1 2.17 10.24L3.62 9.01A4.5 4.5 0 0 1 3.62 6.99L2.17 5.76A6.25 6.25 0 0 1 3.14 4.07L4.93 4.71A4.5 4.5 0 0 1 6.68 3.7Z" />
      <circle cx="8" cy="8" r="2" />
    </Glyph>
  );
}

export function AppearanceIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 1.75v12.5" />
      <path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

export function LayoutIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
      <path d="M1.75 6.25h12.5M6.25 6.25v7" />
    </Glyph>
  );
}

export function KeyboardIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="1.75" y="4" width="12.5" height="8" rx="1.75" />
      <path d="M4.5 7h.01M7 7h.01M9.5 7h.01M12 7h.01M5 9.75h6" />
    </Glyph>
  );
}

/** Text in Settings: a capital T. */
export function TextIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M3.5 4h9M8 4v8.5M6.25 12.5h3.5" />
    </Glyph>
  );
}

/** Panes in Settings: a window with a pane split off at the right. */
export function PanesIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
      <path d="M9.5 2.5v11M9.5 8h4" />
    </Glyph>
  );
}

/** Sent commands in Settings: an arrow that goes out to a line. */
export function SentIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M2.5 8h8.5M8 4.5L11.5 8 8 11.5M13.5 4v8" />
    </Glyph>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M9 1.75L3.75 9H8l-1 5.25L12.25 7H8z" />
    </Glyph>
  );
}

/** Angle brackets around a slash: Scripts. */
export function CodeIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M5.25 4.75L2 8l3.25 3.25M10.75 4.75L14 8l-3.25 3.25M9.25 3l-2.5 10" />
    </Glyph>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="8" cy="5.5" r="2.75" />
      <path d="M2.75 14c.75-2.75 2.85-4.1 5.25-4.1s4.5 1.35 5.25 4.1" />
    </Glyph>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="7" cy="7" r="4.5" {...scale(props.size)} />
      <path d="M10.5 10.5l3.5 3.5" {...scale(props.size)} />
    </Glyph>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M6.25 4.5L9.75 8l-3.5 3.5" {...scale(props.size)} />
    </Glyph>
  );
}

/** A padlock: what you type here stays hidden. */
export function LockIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="3.5" y="7.25" width="9" height="6" rx="1.25" {...scale(props.size)} />
      <path d="M5.5 7.25V5.5a2.5 2.5 0 0 1 5 0v1.75" {...scale(props.size)} />
    </Glyph>
  );
}

/** An arrow to the right: on the way. */
export function ArrowRightIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M3 8h10M9.25 4.25L13 8l-3.75 3.75" {...scale(props.size)} />
    </Glyph>
  );
}

/** Two chevrons down: more below. */
export function PageDownIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4.5 4.25L8 7.75l3.5-3.5M4.5 8.5L8 12l3.5-3.5" {...scale(props.size)} />
    </Glyph>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4.5 6.25L8 9.75l3.5-3.5" {...scale(props.size)} />
    </Glyph>
  );
}

export function ChevronUpIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4.5 9.75L8 6.25l3.5 3.5" {...scale(props.size)} />
    </Glyph>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" {...scale(props.size)} />
    </Glyph>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M8 3.5v9M3.5 8h9" {...scale(props.size)} />
    </Glyph>
  );
}

/** A pencil: you changed this. */
export function PencilIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M10.75 2.75l2.5 2.5L6 12.5l-3.25.75.75-3.25z" {...scale(props.size)} />
      <path d="M9.25 4.25l2.5 2.5" {...scale(props.size)} />
    </Glyph>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M3.5 8.5l3 3 6-7" {...scale(props.size)} />
    </Glyph>
  );
}

/** An open ring: a step still to do, where a done one takes the check. */
export function RingIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="8" cy="8" r="5.25" {...scale(props.size)} />
    </Glyph>
  );
}

/** Two sheets, the front one whole: copy. */
/** A checked box, for Select over an Automation list. */
export function CheckboxIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2.5" {...scale(props.size)} />
      <path d="M5.25 8.25l2 2 3.5-4.25" {...scale(props.size)} />
    </Glyph>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="5.25" y="5.25" width="8.5" height="8.5" rx="1.75" {...scale(props.size)} />
      <path
        d="M10.75 5.25v-1.5c0-.83-.67-1.5-1.5-1.5h-5.5c-.83 0-1.5.67-1.5 1.5v5.5c0 .83.67 1.5 1.5 1.5h1.5"
        {...scale(props.size)}
      />
    </Glyph>
  );
}

/** An arrow down onto a tray, the button that saves a file. */
export function SaveFileIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M8 2.75v7.5M4.75 7l3.25 3.25L11.25 7" {...scale(props.size)} />
      <path
        d="M2.75 10.75v1.5c0 .83.67 1.5 1.5 1.5h7.5c.83 0 1.5-.67 1.5-1.5v-1.5"
        {...scale(props.size)}
      />
    </Glyph>
  );
}

/** A stroked triangle that points right, the button that plays an
 *  alert tone. */
export function PlayIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M5.75 4.25v7.5L11.75 8z" {...scale(props.size)} />
    </Glyph>
  );
}

/** The more glyph is three filled dots with no stroke. */
export function MoreIcon({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      stroke="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="3.5" cy="8" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="12.5" cy="8" r="1.25" />
    </svg>
  );
}

/** Pin to the panel: a push pin, its head a bar over a tapered body
 *  and its point straight down. */
export function PinIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M5.5 2.5h5M6.5 2.5v3.75L4.5 9h7l-2-2.75V2.5M8 9v4.5" {...scale(props.size)} />
    </Glyph>
  );
}

/** Float over the terminal: a box with an arrow leaving its top right
 *  corner. */
export function PopOutIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path
        d="M9.5 2.5h4v4M13.5 2.5L8 8M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"
        {...scale(props.size)}
      />
    </Glyph>
  );
}

/** The grip on a row you drag is six filled dots in two columns, like
 *  the more glyph. */
export function GripIcon({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      stroke="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="6" cy="4" r="1.25" />
      <circle cx="10" cy="4" r="1.25" />
      <circle cx="6" cy="8" r="1.25" />
      <circle cx="10" cy="8" r="1.25" />
      <circle cx="6" cy="12" r="1.25" />
      <circle cx="10" cy="12" r="1.25" />
    </svg>
  );
}

// Window controls for the frameless windows on Windows and Linux, drawn
// in the main window's title band and in the Settings and Help headers.

export function MinimizeIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4 8h8" />
    </Glyph>
  );
}

export function MaximizeIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="4" y="4" width="8" height="8" rx="1" />
    </Glyph>
  );
}

// The Help section icons. Automation, Layout, Appearance and
// accessibility, and Profiles and logs reuse BoltIcon, LayoutIcon,
// AppearanceIcon, and UserIcon.

/** A plug: Connections. */
export function PlugIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M6 1.75v3M10 1.75v3" />
      <path d="M4.25 4.75h7.5v2.5a3.75 3.75 0 0 1-7.5 0z" />
      <path d="M8 11v3.25" />
    </Glyph>
  );
}

/** A terminal with a prompt: Play. */
export function TerminalIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
      <path d="M4.75 6.25L6.75 8l-2 1.75M8.75 10h2.5" />
    </Glyph>
  );
}

/** A ring a third of the way round: Tick and target. */
export function TickIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="8" cy="8" r="6.25" opacity="0.4" />
      <path d="M8 1.75A6.25 6.25 0 0 1 13.87 10.14" />
    </Glyph>
  );
}

/** A lifebuoy: Problems. */
export function LifebuoyIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="8" cy="8" r="6.25" />
      <circle cx="8" cy="8" r="2.75" />
      <path d="M3.58 3.58l2.48 2.48M12.42 3.58L9.94 6.06M3.58 12.42l2.48-2.48M12.42 12.42L9.94 9.94" />
    </Glyph>
  );
}

/** An open book: Reference, and the Help button on a Settings section. */
export function BookIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M2.25 3.25h4A1.75 1.75 0 0 1 8 5v8.25a1.5 1.5 0 0 0-1.5-1.5H2.25zM13.75 3.25h-4A1.75 1.75 0 0 0 8 5v8.25a1.5 1.5 0 0 1 1.5-1.5h4.25z" />
    </Glyph>
  );
}

// The marks a session's row in the sessions sidebar shows at its left.
// Each draws in a 16 square in currentColor, so the row sets its tone.

/** Vosh dials or redials: a spinner, eight spokes in a 1.5 stroke
 *  fading round the circle from the one at 12 o clock. */
export function SpinnerIcon({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M8 4.6V1.6" />
      <path d="M5.6 5.6L3.47 3.47" opacity="0.84" />
      <path d="M4.6 8H1.6" opacity="0.68" />
      <path d="M5.6 10.4l-2.13 2.13" opacity="0.54" />
      <path d="M8 11.4v3" opacity="0.42" />
      <path d="M10.4 10.4l2.13 2.13" opacity="0.32" />
      <path d="M11.4 8h3" opacity="0.24" />
      <path d="M10.4 5.6l2.13-2.13" opacity="0.18" />
    </svg>
  );
}

/** The game waits for your login: a raised hand, 12 across. */
export function HandIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M5.4 8.6V4.3a.95.95 0 0 1 1.9 0v3.4" />
      <path d="M7.3 7.4V3.1a.95.95 0 0 1 1.9 0v4.3" />
      <path d="M9.2 7.4V3.9a.95.95 0 0 1 1.9 0v3.9" />
      <path d="M11.1 8.2V5.8a.95.95 0 0 1 1.9 0v3.3c0 2.85-1.95 4.9-4.6 4.9h-.55c-1.35 0-2.4-.6-3.15-1.7L2.95 9.85a.95.95 0 0 1 1.45-1.2l1 1.05" />
    </Glyph>
  );
}

/** Connect again yourself: a failure badge, a filled triangle 10.5
 *  across. Its ! is a hole in the fill, so the row's own ground shows
 *  through it, the pill or the hover tone included. */
export function TriangleIcon({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M7.185 3.41a.937.937 0 0 1 1.63 0l4.309 7.587a.937.937 0 0 1-.815 1.405H3.691a.937.937 0 0 1-.815-1.405zM7.3 6.408a.7.7 0 0 1 1.4 0v2.529a.7.7 0 0 1-1.4 0zM7.305 10.81a.7.7 0 1 0 1.4 0a.7.7 0 1 0-1.4 0z" />
    </svg>
  );
}

// The icons of the Accessibility, Vitals and Logs groups in Settings.
// Prompt reuses TerminalIcon.

/** A figure in a ring: Accessibility. */
export function AccessibilityIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <circle cx="8" cy="8" r="6.25" />
      <circle cx="8" cy="4.85" r="0.9" fill="currentColor" stroke="none" />
      <path d="M4.9 6.6L8 7.15l3.1-.55M8 7.15v2.6M8 9.75l-1.6 2.6M8 9.75l1.6 2.6" />
    </Glyph>
  );
}

/** A pulse line: Vitals. */
export function VitalsIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M1.75 8.5h2.75l1.5-3.75 2.5 7 1.75-3.25h4" />
    </Glyph>
  );
}

/** A page of lines: Logs. */
export function LogsIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <rect x="2.75" y="1.75" width="10.5" height="12.5" rx="2" />
      <path d="M5.5 5.25h5M5.5 8h5M5.5 10.75h3" />
    </Glyph>
  );
}
