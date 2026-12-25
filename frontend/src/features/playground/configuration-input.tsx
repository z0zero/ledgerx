import { useId } from "react";
import { FormField, MoneyField, StepperField } from "@/components/form-field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import type { ConfigurationField } from "@/features/simulation/configuration";
import type { SimulationConfig } from "@/lib/api/types";

interface ConfigurationInputProps {
  field: ConfigurationField;
  values: SimulationConfig;
  error: string | undefined;
  onChange: (change: Partial<SimulationConfig>) => void;
}

export function ConfigurationInput({ field, values, error, onChange }: ConfigurationInputProps) {
  switch (field.control) {
    case "money":
      return (
        <MoneyField
          label={field.label}
          hint={field.hint}
          error={error}
          value={values[field.name]}
          onChange={(value) => onChange({ [field.name]: value })}
        />
      );
    case "stepper":
      return (
        <StepperField
          label={field.label}
          hint={field.hint}
          error={error}
          min={field.range.min}
          max={field.range.max}
          value={values[field.name] ?? field.range.min}
          onChange={(value) => onChange({ [field.name]: value })}
        />
      );
    case "choice":
      return (
        <FormField label={field.label} error={error}>
          {(ids) => (
            <RadioGroup
              {...ids}
              value={values[field.name]}
              onValueChange={(value) => onChange({ [field.name]: value })}
            >
              {field.choices.map(({ value, label, hint }) => (
                <RadioGroupItem key={value} value={value} className="items-start py-2 [&>button]:mt-0.75">
                  <span>
                    <span className="block">{label}</span>
                    <span className="block text-small text-muted-foreground">{hint}</span>
                  </span>
                </RadioGroupItem>
              ))}
            </RadioGroup>
          )}
        </FormField>
      );
    case "switch":
      return (
        <LabeledSwitch
          label={field.label}
          hint={error ?? field.hint}
          checked={values[field.name] ?? false}
          onChange={(checked) => onChange({ [field.name]: checked })}
        />
      );
  }
}

interface LabeledSwitchProps {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function LabeledSwitch({ label, hint, checked, onChange }: LabeledSwitchProps) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <label htmlFor={id} className="text-body font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="mt-1 text-small text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        checked={checked}
        onCheckedChange={onChange}
        className="mt-0.75"
      />
    </div>
  );
}
