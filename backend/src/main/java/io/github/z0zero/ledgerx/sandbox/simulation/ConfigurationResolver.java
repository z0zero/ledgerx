package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.sandbox.simulation.Scenario.Range;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRequest.PartialSimulationConfig;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.util.ArrayList;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** Completes the requested settings with the defaults of the scenario and reports everything that is not allowed at once. */
final class ConfigurationResolver {

    record InvalidField(String field, String message) {}

    private final List<InvalidField> errors = new ArrayList<>();

    private ConfigurationResolver() {}

    static SimulationConfig resolve(Scenario scenario, PartialSimulationConfig requested) {
        return new ConfigurationResolver().complete(scenario, requested);
    }

    private SimulationConfig complete(Scenario scenario, PartialSimulationConfig requested) {
        SimulationConfig defaults = scenario.defaults();
        SimulationConfig config = new SimulationConfig(
                money(
                        "startingBalance",
                        requested.startingBalance(),
                        defaults.startingBalance(),
                        scenario.limits().startingBalance()),
                money(
                        "amount",
                        requested.amount(),
                        defaults.amount(),
                        scenario.limits().amount()),
                requestCount(
                        requested.requestCount(),
                        defaults.requestCount(),
                        scenario.limits().requestCount()),
                choice(
                        "idempotency",
                        requested.idempotency(),
                        defaults.idempotency(),
                        scenario.options().idempotency()),
                choice(
                        "faultStage",
                        requested.faultStage(),
                        defaults.faultStage(),
                        scenario.options().faultStage()),
                choice(
                        "retryAfterFailure",
                        requested.retryAfterFailure(),
                        defaults.retryAfterFailure(),
                        scenario.options().retryAfterFailure() ? List.of(true, false) : List.of()),
                money(
                        "driftAmount",
                        requested.driftAmount(),
                        defaults.driftAmount(),
                        scenario.limits().driftAmount()));
        if (!errors.isEmpty()) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Check the highlighted fields and try again.")
                    .with("errors", List.copyOf(errors));
        }
        return config;
    }

    private @Nullable Long money(
            String field, @Nullable Long requested, @Nullable Long defaultValue, @Nullable Range range) {
        if (requested == null) {
            return defaultValue;
        }
        if (range == null) {
            rejectUnused(field);
        } else if (!range.includes(requested)) {
            reject(field, "Enter an amount between %s and %s.".formatted(Money.of(range.min()), Money.of(range.max())));
        }
        return requested;
    }

    private @Nullable Integer requestCount(
            @Nullable Integer requested, @Nullable Integer defaultValue, @Nullable Range range) {
        if (requested == null) {
            return defaultValue;
        }
        if (range == null) {
            rejectUnused("requestCount");
        } else if (!range.includes(requested)) {
            reject("requestCount", "Choose between %d and %d requests.".formatted(range.min(), range.max()));
        }
        return requested;
    }

    /** A setting with a fixed value may be sent back unchanged, so a client can return the defaults it was given. */
    private <T> @Nullable T choice(String field, @Nullable T requested, @Nullable T defaultValue, List<T> options) {
        if (requested == null || requested.equals(defaultValue)) {
            return defaultValue;
        }
        if (defaultValue == null) {
            rejectUnused(field);
        } else if (!options.contains(requested)) {
            reject(field, "This scenario always uses %s.".formatted(defaultValue));
        }
        return requested;
    }

    private void rejectUnused(String field) {
        reject(field, "This scenario does not use this setting.");
    }

    private void reject(String field, String message) {
        errors.add(new InvalidField("config." + field, message));
    }
}
