package io.github.z0zero.ledgerx.payment;

import io.github.z0zero.ledgerx.ledger.TransactionStatus;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;

/**
 * Counts how payment requests ended, after the database transaction. If the connection breaks during a commit, nobody can tell
 * how it ended, and the request counts as rolled back.
 */
@Component
class PaymentMetrics {

    static final String NAME = "ledgerx.payments";

    enum Outcome {
        POSTED,
        DECLINED,
        REPLAYED,
        KEY_CONFLICT,
        ROLLED_BACK
    }

    private final Map<Outcome, Counter> counters = new EnumMap<>(Outcome.class);

    PaymentMetrics(MeterRegistry registry) {
        for (Outcome outcome : Outcome.values()) {
            counters.put(
                    outcome,
                    Counter.builder(NAME)
                            .description("Payment requests by outcome")
                            .tag("outcome", outcome.name().toLowerCase(Locale.ROOT))
                            .register(registry));
        }
    }

    PaymentResult record(Supplier<PaymentResult> payment) {
        try {
            PaymentResult result = payment.get();
            count(outcomeOf(result));
            return result;
        } catch (ApiException exception) {
            switch (exception.code()) {
                case IDEMPOTENCY_KEY_REUSED -> count(Outcome.KEY_CONFLICT);
                case INJECTED_FAULT -> count(Outcome.ROLLED_BACK);
                default -> {
                    // Refused without a decision about the money, for example because a wallet does not exist.
                }
            }
            throw exception;
        } catch (RuntimeException exception) {
            count(Outcome.ROLLED_BACK);
            throw exception;
        }
    }

    private static Outcome outcomeOf(PaymentResult result) {
        if (result.replayed()) {
            return Outcome.REPLAYED;
        }
        return result.transaction().status() == TransactionStatus.POSTED ? Outcome.POSTED : Outcome.DECLINED;
    }

    private void count(Outcome outcome) {
        counters.get(outcome).increment();
    }
}
