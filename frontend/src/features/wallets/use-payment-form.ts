import { useState } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { describeMoneyFailure, type Movement } from "@/features/wallets/money-failure";
import { isOutcomeUnknown } from "@/lib/api/idempotency";
import { useForm, type Parsed } from "@/lib/hooks/use-form";

interface PaymentFormOptions<Draft, Input> {
  movement: Movement;
  payment: UseMutationResult<unknown, Error, Input>;
  initial: Draft;
  parse: (draft: Draft) => Parsed<Input, Draft>;
  /** What the fields show after a payment with these values. */
  next: (draft: Draft) => Draft;
}

/**
 * The form of a payment. What was sent stays as it is until there is a clear answer. Only the same payment can be repeated without
 * moving the money twice, so nobody may change it by accident before trying again.
 */
export function usePaymentForm<Draft extends { amount: unknown }, Input>(
  options: PaymentFormOptions<Draft, Input>,
) {
  const { movement, payment, initial, parse, next } = options;
  const [isUnclear, setIsUnclear] = useState(false);
  const { draft, change, restart, errors, failure, formProps } = useForm({
    initial,
    parse,
    onSubmit: submit,
    error: payment.error,
    fieldOf: { BALANCE_LIMIT_EXCEEDED: "amount" },
  });

  function submit(input: Input) {
    payment.mutate(input, {
      onSuccess: () => {
        setIsUnclear(false);
        restart(next(draft));
      },
      onError: (error) => setIsUnclear(isOutcomeUnknown(error)),
    });
  }

  return {
    draft,
    change: (changes: Partial<Draft>) => {
      if (!payment.isPending) {
        change(changes);
      }
    },
    errors,
    formProps,
    /** Whether the money may have moved although there was no answer. Then the fields must not be changed. */
    isUnclear,
    footerProps: {
      formId: formProps.id,
      pending: payment.isPending,
      isRepeat: isUnclear,
      problem: failure ? describeMoneyFailure(failure, movement) : undefined,
    },
  };
}
