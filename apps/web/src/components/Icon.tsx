interface IconProps {
  readonly name: string;
  readonly className?: string;
  readonly filled?: boolean;
}

/** Material Symbols glyph. Add new names to the icon_names list in index.html (alphabetical). */
export function Icon({ name, className = '', filled = false }: IconProps) {
  return (
    <span className={`material-symbols-outlined ${filled ? 'icon-filled' : ''} ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}
