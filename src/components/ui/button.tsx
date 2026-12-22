import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/src/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-xl border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 ease-out select-none active:not-aria-[haspopup]:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-danger [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Primary: ink on light, paper on dark. No brand color.
        default: "border-cta bg-cta text-cta-fg hover:border-cta-hover hover:bg-cta-hover",
        // Secondary: transparent with a strong hairline.
        outline:
          "border-hairline-strong bg-transparent text-ink hover:bg-surface-subtle aria-expanded:bg-surface-subtle",
        secondary:
          "border-hairline bg-surface-subtle text-ink hover:bg-surface-hover aria-expanded:bg-surface-hover",
        ghost:
          "text-ink-secondary hover:bg-surface-subtle hover:text-ink aria-expanded:bg-surface-subtle aria-expanded:text-ink",
        destructive:
          "border-hairline-strong bg-transparent text-danger hover:bg-surface-subtle",
        link: "text-ink underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-11 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        // Small buttons are 36px pills, like TSD CRM's header actions.
        xs: "h-7 gap-1 rounded-full px-2.5 text-xs font-medium [&_svg:not([class*='size-'])]:size-3",
        sm: "h-9 gap-1.5 rounded-full px-3.5 text-[13px] font-medium [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-2 px-5 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        // Icon buttons are circles.
        icon: "size-9 rounded-full",
        "icon-xs":
          "size-6 rounded-full [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-8 rounded-full",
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
