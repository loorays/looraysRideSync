interface AppIconProps {
  name: string;
  filled?: boolean;
  className?: string;
}

export function AppIcon({ name, filled = false, className = 'text-[20px]' }: AppIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-rounded leading-none ${
        filled ? 'icon-filled' : ''
      } ${className}`}
    >
      {name}
    </span>
  );
}
