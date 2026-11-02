import type { SVGProps } from "react";

export type EmptyStateKind =
  | "invitations"
  | "members"
  | "projects"
  | "documents"
  | "history"
  | "demos"
  | "media"
  | "links"
  | "shared-links"
  | "offline"
  | "permission"
  | "analytics";

type Props = Omit<SVGProps<SVGSVGElement>, "children"> & {
  kind: EmptyStateKind;
};

/** Decorative product art. Text beside the image must explain the empty state. */
export function EmptyStateIllustration({ kind, ...props }: Props) {
  const primary = "var(--main)";
  const soft = "var(--secondary-background)";
  const ink = "var(--foreground)";
  const spark = "var(--eyebrow)";

  return (
    <svg
      viewBox="0 0 180 132"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-ossie-illustration={kind}
      {...props}
    >
      <rect x="8" y="8" width="164" height="116" rx="22" fill={soft} />
      <circle cx="148" cy="31" r="10" fill={spark} />
      <path
        d="M30 112h120"
        stroke={ink}
        strokeOpacity=".28"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {kind === "analytics" && (
        <>
          <rect x="36" y="30" width="108" height="76" rx="9" fill="var(--surface)" stroke={ink} strokeWidth="2.5" />
          <path d="M48 94h84" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
          <rect x="53" y="72" width="17" height="22" fill={soft} stroke={primary} strokeWidth="3" />
          <rect x="81" y="57" width="17" height="37" fill={soft} stroke={primary} strokeWidth="3" />
          <rect x="109" y="42" width="17" height="52" fill={primary} stroke={ink} strokeWidth="2" />
          <circle cx="142" cy="32" r="14" fill={spark} stroke={ink} strokeWidth="2.5" />
          <path d="M136 32h12m-6-6v12" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {kind === "invitations" && (
        <>
          <rect x="37" y="29" width="109" height="75" rx="9" fill={ink} />
          <rect x="33" y="25" width="109" height="75" rx="9" fill="var(--surface)" stroke={ink} strokeWidth="2.5" />
          <path d="M33 45h109" stroke={ink} strokeWidth="2.5" />
          <circle cx="45" cy="35" r="2.5" fill={primary} />
          <path d="M54 35h28" stroke={primary} strokeWidth="3" strokeLinecap="round" />
          <circle cx="62" cy="62" r="9" fill={spark} stroke={ink} strokeWidth="2" />
          <path d="M46 87a16 16 0 0 1 32 0" fill={soft} stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <path d="M88 58h36M88 68h27M88 79h18" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="131" cy="92" r="24" fill={primary} stroke={ink} strokeWidth="2.5" />
          <g stroke="var(--main-foreground)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="m127 87 4-4a7 7 0 0 1 10 10l-4 4M135 97l-4 4a7 7 0 0 1-10-10l4-4M126 97l10-10" />
          </g>
        </>
      )}
      {kind === "members" && (
        <>
          <circle
            cx="74"
            cy="42"
            r="20"
            fill={spark}
            stroke={ink}
            strokeWidth="3"
          />
          <path
            d="M35 112a39 39 0 0 1 78 0"
            fill="var(--surface)"
            stroke={ink}
            strokeWidth="3"
          />
          <circle
            cx="128"
            cy="78"
            r="24"
            fill={primary}
            stroke={ink}
            strokeWidth="3"
          />
          <path
            d="M116 78h24m-12-12v24"
            stroke="var(--main-foreground)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "projects" && (
        <>
          <rect
            x="38"
            y="44"
            width="46"
            height="57"
            rx="7"
            fill={primary}
            stroke={ink}
            strokeWidth="2"
          />
          <rect
            x="93"
            y="32"
            width="49"
            height="69"
            rx="7"
            fill="var(--surface)"
            stroke={ink}
            strokeWidth="2"
          />
          <path
            d="M51 59h20M51 70h14M106 50h22M106 62h16M106 74h22"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "documents" && (
        <>
          <path
            d="M54 28h57l20 20v56H54z"
            fill="var(--surface)"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M111 28v20h20M68 62h47M68 72h37M68 82h47"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle
            cx="120"
            cy="96"
            r="16"
            fill={primary}
            stroke={ink}
            strokeWidth="2"
          />
          <path
            d="M113 96h14M120 89v14"
            stroke="var(--main-foreground)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "history" && (
        <>
          <rect
            x="53"
            y="25"
            width="64"
            height="78"
            rx="8"
            fill="var(--surface)"
            stroke={ink}
            strokeWidth="3"
          />
          <path
            d="M67 43h36M67 57h36M67 71h24"
            stroke={ink}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle
            cx="119"
            cy="92"
            r="22"
            fill={spark}
            stroke={ink}
            strokeWidth="3"
          />
          <path
            d="M119 78v14l9 7"
            stroke={ink}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {kind === "demos" && (
        <>
          <rect
            x="31"
            y="35"
            width="118"
            height="69"
            rx="8"
            fill="var(--surface)"
            stroke={ink}
            strokeWidth="2.5"
          />
          <rect
            x="41"
            y="45"
            width="98"
            height="49"
            rx="4"
            fill={soft}
            stroke={ink}
            strokeOpacity=".35"
          />
          <path
            d="m81 56 24 14-24 14z"
            fill={primary}
            stroke={ink}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle
            cx="133"
            cy="48"
            r="9"
            fill={spark}
            stroke={ink}
            strokeWidth="2"
          />
        </>
      )}
      {kind === "media" && (
        <>
          <rect
            x="36"
            y="43"
            width="84"
            height="59"
            rx="6"
            fill="var(--surface)"
            stroke={ink}
            strokeWidth="2.5"
          />
          <path
            d="m43 90 20-22 15 15 11-12 24 24"
            stroke={primary}
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <circle cx="62" cy="58" r="6" fill={spark} />
          <rect
            x="106"
            y="31"
            width="38"
            height="51"
            rx="5"
            fill={soft}
            stroke={ink}
            strokeWidth="2"
          />
        </>
      )}
      {kind === "shared-links" && (
        <>
          <path d="M40 30h42l12 13v50H40z" fill="var(--surface)" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="M82 30v14h12M49 54h29M49 63h22M49 72h15" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <rect x="85" y="42" width="53" height="39" rx="5" fill="var(--surface)" stroke={ink} strokeWidth="2" />
          <path d="m106 52 14 10-14 10z" fill={primary} />
          <circle cx="124" cy="91" r="23" fill={primary} stroke={ink} strokeWidth="2" />
          <g stroke="var(--main-foreground)" strokeWidth="3" strokeLinecap="round">
            <path d="m119 88-5 5a6 6 0 0 0 8 8l5-5M129 94l5-5a6 6 0 0 0-8-8l-5 5M119 96l10-10" />
          </g>
        </>
      )}
      {kind === "links" && (
        <>
          <path
            d="M78 53 67 64a17 17 0 0 0 24 24l13-13M102 80l11-11a17 17 0 0 0-24-24L76 58"
            stroke={primary}
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M79 74 101 52"
            stroke={ink}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "offline" && (
        <>
          <path
            d="M43 66a67 67 0 0 1 94 0M61 84a41 41 0 0 1 58 0"
            stroke={primary}
            strokeWidth="8"
            strokeLinecap="round"
          />
          <circle cx="90" cy="100" r="7" fill={primary} />
          <path
            d="m48 35 84 74"
            stroke={ink}
            strokeWidth="5"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "permission" && (
        <>
          <rect
            x="56"
            y="60"
            width="68"
            height="47"
            rx="7"
            fill="var(--surface)"
            stroke={ink}
            strokeWidth="2.5"
          />
          <path
            d="M70 61V49a20 20 0 0 1 40 0v12"
            stroke={primary}
            strokeWidth="8"
            strokeLinecap="round"
          />
          <circle cx="90" cy="81" r="6" fill={primary} />
          <path
            d="M90 86v8"
            stroke={primary}
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
