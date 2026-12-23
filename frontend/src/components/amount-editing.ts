/** An amount while somebody edits it: its digits, and how many of them are in front of the caret. */
export interface AmountDraft {
  digits: string;
  caret: number;
}

/** Enough for every amount the ledger accepts, and never more than a number can hold exactly. */
const MAX_DIGITS = 15;

export function digitsOf(text: string) {
  return text.replace(/\D/g, "");
}

/**
 * `1000000` becomes `1.000.000`. Unlike a formatted number this keeps zeros at the front. They are left for a moment when
 * the first digit of `1.000` is replaced, and without them the next digit would turn the amount into `50` instead of `5.000`.
 */
export function groupDigits(digits: string) {
  return digits.replace(/\B(?=(\d{3})+$)/g, ".");
}

/** The position in the grouped text that has the given number of digits in front of it. */
export function caretPosition(text: string, digitsBefore: number) {
  let position = 0;
  for (let seen = 0; seen < digitsBefore && position < text.length; position++) {
    if (text[position] !== ".") {
      seen++;
    }
  }
  return position;
}

/** Drops zeros that were typed in front of the amount and digits that exceed the limit. */
export function tidy({ digits, caret }: AmountDraft): AmountDraft {
  const zeros = digits.length - digits.replace(/^0+/, "").length;
  const surplus = Math.min(zeros, caret, Math.max(digits.length - 1, 0));
  return { digits: digits.slice(surplus, surplus + MAX_DIGITS), caret: caret - surplus };
}

/** Removes the digit next to the caret. For a deletion that only hit a separator, which returns as soon as it is gone. */
export function deleteDigit({ digits, caret }: AmountDraft, side: "before" | "after"): AmountDraft {
  const index = side === "before" ? caret - 1 : caret;
  if (index < 0) {
    return { digits, caret };
  }
  return { digits: digits.slice(0, index) + digits.slice(index + 1), caret: index };
}

/** The digits of a copied amount. Many end in `,00`: those are cents, not two more zeros. */
export function pastedDigits(text: string) {
  return digitsOf(text.replace(/[.,]\d{1,2}(?=\D*$)/, ""));
}
