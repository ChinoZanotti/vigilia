// Trazos del componente Icon del sistema de diseño. Se agregan a medida que se usan.
const paths = {
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM16 16l4.5 4.5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  down: "M5 9l7 7l7-7",
  edit: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5a2 2 0 1 0 0 4a2 2 0 0 0 0-4zM8 15a2 2 0 1 0 0 4a2 2 0 0 0 0-4z",
  logout: "M10 4H5v16h5M14 8l4 4l-4 4M18 12H9",
  export: "M12 15V4M8 8l4-4l4 4M5 14v6h14v-6",
  close: "M6 6l12 12M18 6L6 18",
  back: "M15 5l-7 7l7 7",
  next: "M9 5l7 7l-7 7",
  planet: "M12 6a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM6.5 14.5C3 17 2 18.5 3 19.5c1.5 1 7-1 11.5-4.5S22 7 21 5.5c-.7-1-2.5-.5-4.5.8",
  system:
    "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM12 3a9 9 0 1 0 9 9M19 3.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3z",
  landing: "M12 3v10M8 9l4 4l4-4M4 17c5-2 11-2 16 0M6 21h12",
  note: "M5 4h10l4 4v12H5zM14 4v5h5M8 13h8M8 16.5h5",
  flag: "M6 21V4h12l-2.5 4L18 12H6",
  discovery: "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
  crew: "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5",
  security: "M12 3l8 3v6c0 4.5-3.5 7.5-8 9c-4.5-1.5-8-4.5-8-9V6z",
  recon: "M12 3l9 18l-9-5l-9 5z",
  science: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9",
  engineering: "M14.5 4a5 5 0 0 0-4.8 6.5L4 16.2L7.8 20l5.7-5.7A5 5 0 0 0 20 9.5l-3.5 3l-4-1l-1-4z",
  warning: "M12 4l9 16H3zM12 10v4M12 17v.5",
  offline: "M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M12 19v.5M4 4l16 16",
  spinner: "M12 3a9 9 0 1 0 9 9",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <span className="spin">
      <Icon name="spinner" size={size} />
    </span>
  );
}
