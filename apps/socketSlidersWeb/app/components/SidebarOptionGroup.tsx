import { useId } from "react";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { cn } from "~/lib/utils";

export interface SidebarOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SidebarOptionGroupProps<T extends string> {
  title: string;
  options: SidebarOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** A titled, single-choice list of options for the catalog sidebar. */
export function SidebarOptionGroup<T extends string>({
  title,
  options,
  value,
  onChange,
}: SidebarOptionGroupProps<T>) {
  const id = useId();
  const titleId = `${id}-title`;

  return (
    <div className="space-y-2">
      <h3 id={titleId} className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <RadioGroup
        aria-labelledby={titleId}
        value={value}
        onValueChange={(next) => onChange(next as T)}
        className="gap-1"
      >
        {options.map((option) => {
          const optionId = `${id}-${option.value}`;
          const selected = value === option.value;
          return (
            // The whole row is the label, so clicking anywhere on it selects the option
            <label
              key={option.value}
              htmlFor={optionId}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm cursor-pointer select-none transition-colors",
                selected
                  ? "bg-primary/10 text-foreground font-medium"
                  : "text-foreground/80 hover:bg-accent hover:text-accent-foreground"
              )}
            >
              <RadioGroupItem value={option.value} id={optionId} />
              <span className="flex-1">{option.label}</span>
              {option.count !== undefined && (
                <span className="text-muted-foreground tabular-nums">{option.count}</span>
              )}
            </label>
          );
        })}
      </RadioGroup>
    </div>
  );
}
