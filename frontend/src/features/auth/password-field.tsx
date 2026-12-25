import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface PasswordFieldProps extends Pick<
  ComponentProps<"input">,
  "value" | "onChange" | "autoComplete" | "maxLength"
> {
  hint?: string;
  error?: string;
}

/** Hidden until somebody asks to see it, which is easier than typing it twice. */
export function PasswordField({ hint, error, ...props }: PasswordFieldProps) {
  const [isVisible, setIsVisible] = useState(false);
  const Icon = isVisible ? EyeOff : Eye;
  return (
    <FormField label="Password" hint={hint} error={error}>
      {(ids) => (
        <div className="relative">
          <Input
            {...ids}
            {...props}
            type={isVisible ? "text" : "password"}
            autoCapitalize="none"
            spellCheck={false}
            className="pr-16"
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={isVisible ? "Hide password" : "Show password"}
            onClick={() => setIsVisible(!isVisible)}
            className="absolute inset-y-0 right-1.5 my-auto"
          >
            <Icon aria-hidden strokeWidth={1.75} />
          </Button>
        </div>
      )}
    </FormField>
  );
}
