import type { ComponentProps, MouseEvent } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

// The sizes also set the size of an icon, unless the icon brings its own.
const buttonVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center rounded-control font-medium whitespace-nowrap transition-colors duration-150 select-none active:brightness-90 disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress touch:min-h-touch [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-hover forced-colors:border",
        // Highlighted while the panel or menu it controls is open.
        outline:
          "border border-input bg-card hover:bg-field aria-expanded:border-link aria-expanded:text-link aria-expanded:inset-ring aria-expanded:inset-ring-link",
        ghost: "text-muted-foreground hover:bg-highlight hover:text-foreground",
        link: "text-link underline-offset-4 hover:underline",
      },
      size: {
        toolbar: "h-14 gap-4.5 px-6.5 text-body md:px-button [&_svg:not([class*='size-'])]:size-6.5",
        panel: "h-13 gap-4 px-6 text-label [&_svg:not([class*='size-'])]:size-6",
        compact: "h-11 gap-3 px-4.5 text-label [&_svg:not([class*='size-'])]:size-5",
        icon: "size-11 touch:min-w-touch [&_svg:not([class*='size-'])]:size-6",
      },
    },
    compoundVariants: [{ variant: "link", className: "-mx-1 px-1" }],
    defaultVariants: { variant: "primary", size: "toolbar" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Shows a spinner in place of the label. The button keeps its width and its focus, and ignores further clicks. */
    pending?: boolean;
    /** Gives the look of the button to its child, for example a link. */
    asChild?: boolean;
  };

function Button({
  className,
  variant,
  size,
  pending = false,
  asChild = false,
  type = "button",
  onClick,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot.Root className={classes} onClick={onClick} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type={type}
      className={classes}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onClick={pending ? ignore : onClick}
      {...props}
    >
      <span
        className={cn(
          "inline-flex items-center justify-center gap-[inherit]",
          // Hidden from sight only, so the button keeps its name.
          pending && "opacity-0",
        )}
      >
        {children}
      </span>
      {pending && (
        <span className="absolute inset-0 grid place-items-center">
          <LoaderCircle aria-hidden className="animate-spin" />
        </span>
      )}
    </button>
  );
}

/** Also stops a form from being submitted twice, because the browser submits it through a click on its button. */
function ignore(event: MouseEvent) {
  event.preventDefault();
}

export { Button };
