import { initialsOf } from '@tapreview/shared';

interface AvatarProps {
  readonly name: string;
  readonly imageUrl: string | null;
  readonly textClassName: string;
}

export function Avatar({ name, imageUrl, textClassName }: AvatarProps) {
  if (imageUrl) return <img src={imageUrl} alt="" className="w-full h-full object-cover rounded-full" width={80} height={80} />;
  return (
    <span className={`w-full h-full rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-bold ${textClassName}`} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
