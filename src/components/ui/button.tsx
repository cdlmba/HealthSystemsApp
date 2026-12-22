import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/src/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-[12px] border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-all outline-none select-none focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] focus-visible:outline-offset-2 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-[var(--cta-bg)] text-[var(--cta-fg)] border-[var(--cta-bg)] hover:bg-[var(--cta-bg-hover)] hover:border-[var(--cta-bg-hover)]",
        outline:
          "border-[var(--border-hover)] bg-transparent text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]",
        secondary:
          "bg-transparent text-[var(--text-primary)] border-[var(--border-hover)] hover:bg-[var(--surface-subtle)]",
        ghost:
          "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]",
        destructive:
          "bg-transparent text-[var(--danger)] border-[var(--border-hover)] hover:bg-[var(--surface-subtle)]",
        link: "text-[var(--cta-bg)] underline-offset-4 hover:underline font-medium",
      },
      size: {
        default:
          "h-11 gap-1.5 px-4",
        xs: "h-8 gap-1 rounded-full px-2.5 text-[13px] font-medium",
        sm: "h-9 gap-1 rounded-full px-3 text-[13px] font-medium",
        lg: "h-11 gap-1.5 px-5 text-[15px]",
        icon: "size-9 rounded-full",
        "icon-xs":
          "size-8 rounded-full [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-9 rounded-full",
        "icon-lg": "size-11 rounded-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
