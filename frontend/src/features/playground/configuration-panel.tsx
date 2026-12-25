import { useId, useRef } from "react";
import type { SubmitEvent } from "react";
import { KeyRound } from "lucide-react";
import { flushSync } from "react-dom";
import { SidePanel } from "@/components/side-panel";
import { Button } from "@/components/ui/button";
import { ConfigurationInput } from "@/features/playground/configuration-input";
import { editableFields, keyNote, type ConfigurationErrors } from "@/features/simulation/configuration";
import { RunButton } from "@/features/simulation/run-button";
import type { Scenario, SimulationConfig } from "@/lib/api/types";

interface ConfigurationPanelProps {
  scenario: Scenario;
  values: SimulationConfig;
  errors: ConfigurationErrors;
  onChange: (values: SimulationConfig) => void;
  /** Starts the run, or brings up what is wrong. */
  onSubmit: () => void;
  onClose: () => void;
}

export function ConfigurationPanel({
  scenario,
  values,
  errors,
  onChange,
  onSubmit,
  onClose,
}: ConfigurationPanelProps) {
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const note = keyNote(scenario);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    flushSync(onSubmit);
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }

  return (
    <SidePanel
      title="Configure"
      subtitle={scenario.title}
      onClose={onClose}
      footer={
        <>
          <Button variant="link" size="panel" onClick={() => onChange(scenario.defaults)}>
            Reset defaults
          </Button>
          <RunButton type="submit" form={formId} size="panel" className="[&_svg]:fill-current" />
        </>
      }
    >
      <form ref={form} id={formId} noValidate onSubmit={handleSubmit} className="grid gap-5.5">
        {editableFields(scenario).map((field) => (
          <ConfigurationInput
            key={`${scenario.id} ${field.name}`}
            field={field}
            values={values}
            error={errors[field.name]}
            onChange={(change) => onChange({ ...values, ...change })}
          />
        ))}
        {note && (
          <p className="mt-1.5 flex items-center gap-4 text-label">
            <KeyRound aria-hidden className="size-7 shrink-0" strokeWidth={1.5} />
            {note}
          </p>
        )}
      </form>
    </SidePanel>
  );
}
