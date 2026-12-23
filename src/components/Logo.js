import Image from 'next/image';

// Small logo for the navbar: emblem image + "ApnaRider" text
export default function Logo() {
  return (
    <span className="inline-flex items-center gap-2">
      <Image src="/logo-mark.png" alt="ApnaRider logo" width={74} height={40} priority />
      <span className="text-xl font-extrabold tracking-tight text-ink">
        Apna<span className="text-brand-600">Rider</span>
      </span>
    </span>
  );
}