import { useEffect, useState } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { NavigationType, useBlocker, useNavigation } from "react-router";
import { toast } from "sonner";
import { describeMoneyFailure, describeOpenPayment, type Movement } from "@/features/wallets/money-failure";
import { isOutcomeUnknown, type OpenPayments } from "@/lib/api/idempotency";
import type { TransferResult } from "@/lib/api/mutations";
import { useForm, type Parsed } from "@/lib/hooks/use-form";

type Payment<Input> = UseMutationResult<Pick<TransferResult, "status" | "isReplay">, Error, Input>;

interface PaymentFormOptions<Draft, Input extends object> {
  movement: Movement;
  payment: Payment<Input>;
  openPayments: OpenPayments<Input>;
  /** Whether an open payment can be tried again in this form. */
  belongsHere: (sent: Input) => boolean;
  initial: Draft;
  /** What the fields show for a payment that was sent. */
  draftOf: (sent: Input) => Draft;
  parse: (draft: Draft) => Parsed<Input, Draft>;
  /** What the fields show after a payment with these values. */
  next: (draft: Draft) => Draft;
  /** What the buttons say. */
  labels: { send: string; startNew: string };
  onClose: () => void;
}

const NOT_SENT = "not-sent";

/**
 * The form of a payment. What was sent stays as it is until there is a clear answer, also when the form is closed and opened
 * again. Only the same payment can be repeated without moving the money twice, so nobody may change it by accident.
 */
export function usePaymentForm<Draft extends { amount: unknown }, Input extends object>(
  options: PaymentFormOptions<Draft, Input>,
) {
  const { movement, payment, openPayments, belongsHere, initial, draftOf, parse, next, labels, onClose } =
    options;
  const { isLeaving, isStaying } = useAnswerBeforeLeaving(payment);
  const navigation = useNavigation();
  /** What was sent without getting a clear answer. */
  const [open, setOpen] = useState(() => openPayments.find(belongsHere));
  const isUnclear = open !== undefined;
  const [round, setRound] = useState(1);
  const { draft, change, restart, errors, failure, formProps } = useForm({
    initial: open ? draftOf(open.payment) : initial,
    parse: (values) => (open ? { input: open.payment } : parse(values)),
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
    send(input);
  }

  function send(input: Input) {
    // The panel cannot be closed before the answer, and the callbacks are not called any more when the page has been left. So only
    // an answer that somebody gets to see settles a payment.
    payment.mutate(input, {
      onSuccess: ({ status, isReplay }) => {
        openPayments.settle(input);
        if (status === "DECLINED" && isReplay) {
          // This was the answer to an earlier attempt. The wallet may have enough money in the meantime, so this attempt gets a key
          // and a decision of its own.
          send(input);
          return;
        }
        setOpen(undefined);
        restart(next(draft));
      },
      onError: (error) => {
        if (isOutcomeUnknown(error)) {
          setOpen(openPayments.find((sent) => sent === input));
          return;
        }
        openPayments.settle(input);
        setOpen(undefined);
      },
    });
  }

  /** Leaves the last payment behind, even if nobody knows what became of it. */
  function startNew() {
    if (payment.isPending) {
      return;
    }
    if (open) {
      openPayments.setAside(open.payment);
    }
    payment.reset();
    setOpen(undefined);
    restart(open ? initial : next(draft));
    setRound((current) => current + 1);
  }

  function describeProblem() {
    if (failure) {
      return describeMoneyFailure(failure, movement);
    }
    return open && !payment.isPending ? describeOpenPayment(open.sentAt, movement) : undefined;
  }

  return {
    draft,
    change: (changes: Partial<Draft>) => {
      // Not every way to change a field asks whether it is locked.
      if (!payment.isPending && !isUnclear) {
        change(changes);
      }
    },
    errors,
    formProps,
    /** Goes up when another payment is started from here. The fields begin again, and the focus goes to the amount. */
    round,
    startNew,
    /** Whether the money may have moved although there was no answer. Then the fields must not be changed. */
    isUnclear,
    /** Whether the answer is the reason why another page does not open. */
    isStaying,
    footerProps: {
      formId: formProps.id,
      pending: payment.isPending,
      isLeaving,
      problem: describeProblem(),
      ...(isUnclear
        ? { action: "Try again", cancel: labels.startNew, onCancel: startNew }
        : { action: labels.send, onCancel: onClose }),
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
