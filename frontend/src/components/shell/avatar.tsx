/**
 * The initials of the first and the last name. Decoration: the full name always stands next to it. That is why they are not
 * part of the text, otherwise a button with an avatar would seem to be labelled with them.
 */
export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : undefined].map((word) => word?.charAt(0));
  return (
    <span
      aria-hidden
      data-initials={initials.join("")}
      className="grid size-11 shrink-0 place-items-center rounded-full bg-border text-overline font-semibold uppercase before:content-[attr(data-initials)]"
    />
  );
}
