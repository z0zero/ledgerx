/** The initials of the first and the last name. Decoration: the full name always stands next to it. */
export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : undefined].map((word) => word?.charAt(0));
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-items-center rounded-full bg-border text-overline font-semibold uppercase"
    >
      {initials}
    </span>
  );
}
