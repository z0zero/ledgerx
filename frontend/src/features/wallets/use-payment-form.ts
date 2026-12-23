import { useEffect, useState } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { NavigationType, useBlocker, useNavigation } from "react-router";
import { toast } from "sonner";
import { describeMoneyFailure, type Movement } from "@/features/wallets/money-failure";
import { isOutcomeUnknown } from "@/lib/api/idempotency";
import type { TransferResult } from "@/lib/api/mutations";
import { useForm, type Parsed } from "@/lib/hooks/use-form";

type Payment<Input> = UseMutationResult<Pick<TransferResult, "status" | "isReplay">, Error, Input>;

interface PaymentFormOptions<Draft, Input> {
  movement: Movement;
  payment: Payment<Input>;
  initial: Draft;
  parse: (draft: Draft) => Parsed<Input, Draft>;
  /** What the fields show after a payment with these values. */
  next: (draft: Draft) => Draft;
}

const NOT_SENT = "not-sent";

/**
 * The form of a payment. What was sent stays as it is until there is a clear answer. Only the same payment can be repeated without
 * moving the money twice, so nobody may change it by accident before trying again.
 */
export function usePaymentForm<Draft extends { amount: unknown }, Input>(
  options: PaymentFormOptions<Draft, Input>,
) {
  const { movement, payment, initial, parse, next } = options;
  const { isLeaving, isStaying } = useAnswerBeforeLeaving(payment);
  const navigation = useNavigation();
  /** What was sent without getting a clear answer. */
  const [unanswered, setUnanswered] = useState<Input>();
  const isUnclear = unanswered !== undefined;
  const { draft, change, restart, errors, failure, formProps } = useForm({
    initial,
    parse: (values) => (isUnclear ? { input: unanswered } : parse(values)),
    onSubmit: submit,
    error: payment.error,
    fieldOf: { BALANCE_LIMIT_EXCEEDED: "amount" },
  });

  function submit(input: Input) {
    // The code of another page is still loading. That page would open without waiting for the answer.
    if (navigation.state !== "idle") {
      toast.error(isUnclear ? "Not sent again" : "Nothing was sent", {
        id: NOT_SENT,
        description: isUnclear
          ? "Another page is opening. The earlier attempt may or may not have gone through."
          : "Another page is opening.",
      });
      return;
    }
    toast.dismiss(NOT_SENT);
    payment.mutate(input, {
      onSuccess: () => {
        setUnanswered(undefined);
        restart(next(draft));
      },
      onError: (error) => setUnanswered(isOutcomeUnknown(error) ? input : undefined),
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
    /** Whether the answer is the reason why another page does not open. */
    isStaying,
    footerProps: {
      formId: formProps.id,
      pending: payment.isPending,
      isLeaving,
      isRepeat: isUnclear,
      problem: failure ? describeMoneyFailure(failure, movement) : undefined,
    },
  };
}

/**
 * Another page opens only when there is an answer, otherwise nobody would learn what became of the money, and might send it again.
 * After anything but a payment that went through just now this page stays, because the answer needs attention.
 */
function useAnswerBeforeLeaving<Input>({ isPending, data }: Payment<Input>) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      isPending &&
      nextLocation.pathname !== currentLocation.pathname &&
      // The application itself leaves the page like this, for example because the user has changed.
      historyAction !== NavigationType.Replace,
  );
  const isAsExpected = data?.status === "POSTED" && !data.isReplay;
  useEffect(() => {
    if (blocker.state === "blocked" && !isPending) {
      if (isAsExpected) {
        blocker.proceed();
      } else {
        blocker.reset();
      }
    }
  }, [blocker, isPending, isAsExpected]);
  const isLeaving = blocker.state === "blocked";
  return { isLeaving, isStaying: isLeaving && !isPending && !isAsExpected };
}
