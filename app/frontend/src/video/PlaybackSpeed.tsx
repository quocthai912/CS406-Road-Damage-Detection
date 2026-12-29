import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronUp, Gauge } from "lucide-react";

const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

export function PlaybackSpeed({
  value,
  change,
}: {
  value: number;
  change: (rate: number) => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        className="vp-speed"
        aria-label="Playback speed"
        title="Playback speed"
      >
        {value}× <ChevronUp />
      </Popover.Trigger>
      {/* Keep the popup inside the fullscreen element. */}
      <Popover.Content
        className="vp-rates"
        aria-label="Playback speed"
        side="top"
        align="end"
        sideOffset={12}
        collisionPadding={8}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.target as HTMLElement)
            .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
            ?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          const options = Array.from(
            event.currentTarget.querySelectorAll("button"),
          );
          const i = options.indexOf(event.target as HTMLButtonElement);
          const next: Record<string, number> = {
            ArrowDown: i + 1,
            ArrowUp: i - 1,
            Home: 0,
            End: options.length - 1,
          };
          if (Object.hasOwn(next, event.key)) {
            event.preventDefault();
            options[
              (next[event.key] + options.length) % options.length
            ].focus();
          }
        }}
      >
        <strong>
          <Gauge />
          Playback speed
        </strong>
        {rates.map((rate) => (
          <Popover.Close
            key={rate}
            aria-pressed={rate === value}
            onClick={() => change(rate)}
          >
            {rate}× {rate === 1 && <small>Normal</small>}
            {rate === value && <Check />}
          </Popover.Close>
        ))}
      </Popover.Content>
    </Popover.Root>
  );
}
