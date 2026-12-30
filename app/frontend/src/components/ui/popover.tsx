// RoadVision adaptation of the shadcn/ui New York popover.
import type { ComponentProps } from "react";
import * as Primitive from "@radix-ui/react-popover";
export const Popover = Primitive.Root;
export const PopoverTrigger = Primitive.Trigger;
export const PopoverClose = Primitive.Close;
export function PopoverContent({
  className = "",
  align = "end",
  sideOffset = 4,
  ...props
}: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        className={
          "z-50 border border-line bg-white outline-hidden " + className
        }
        {...props}
      />
    </Primitive.Portal>
  );
}
