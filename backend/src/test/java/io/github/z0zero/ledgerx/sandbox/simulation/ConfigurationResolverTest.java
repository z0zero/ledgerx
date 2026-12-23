package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.ConfigurationResolver.InvalidField;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRequest.PartialSimulationConfig;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

class ConfigurationResolverTest {

    private static final PartialSimulationConfig NOTHING =
            new PartialSimulationConfig(null, null, null, null, null, null, null);

    @ParameterizedTest
    @EnumSource
    void keepsTheDefaultsOfEverythingThatIsNotSent(ScenarioId id) {
        Scenario scenario = ScenarioCatalog.get(id);

        assertThat(ConfigurationResolver.resolve(scenario, NOTHING)).isEqualTo(scenario.defaults());
    }

    /** A client that starts from the defaults it was given must be able to send them back. */
    @ParameterizedTest
    @EnumSource
    void acceptsItsOwnDefaults(ScenarioId id) {
        Scenario scenario = ScenarioCatalog.get(id);
        SimulationConfig defaults = scenario.defaults();

        SimulationConfig resolved = ConfigurationResolver.resolve(
                scenario,
                new PartialSimulationConfig(
                        defaults.startingBalance(),
                        defaults.amount(),
                        defaults.requestCount(),
                        defaults.idempotency(),
                        defaults.faultStage(),
                        defaults.retryAfterFailure(),
                        defaults.driftAmount()));

        assertThat(resolved).isEqualTo(defaults);
    }

    @Test
    void replacesOnlyWhatIsSent() {
        assertThat(resolve(
                        ScenarioId.FAILED_TRANSACTION,
                        new PartialSimulationConfig(70_000L, null, null, null, Stage.BEFORE_COMMIT, true, null)))
                .isEqualTo(new SimulationConfig(70_000L, 40_000L, null, null, Stage.BEFORE_COMMIT, true, null));
    }

    @ParameterizedTest
    @CsvSource({"0, 1, 2, 0", "1000000000, 1000000000, 50, 1000000000"})
    void acceptsTheLimitsThemselves(long startingBalance, long amount, int requestCount, long driftAmount) {
        assertThat(resolve(
                        ScenarioId.LEDGER_RECONCILIATION,
                        new PartialSimulationConfig(
                                startingBalance, amount, requestCount, null, null, null, driftAmount)))
                .isEqualTo(new SimulationConfig(startingBalance, amount, requestCount, null, null, null, driftAmount));
    }

    @ParameterizedTest
    @CsvSource({"-1, 0, 1, -1", "1000000001, 1000000001, 51, 1000000001"})
    void reportsEveryValueBeyondALimitAtOnce(long startingBalance, long amount, int requestCount, long driftAmount) {
        assertThat(errorsOf(
                        ScenarioId.LEDGER_RECONCILIATION,
                        new PartialSimulationConfig(
                                startingBalance, amount, requestCount, null, null, null, driftAmount)))
                .containsExactly(
                        new InvalidField("config.startingBalance", "Enter an amount between Rp0 and Rp1.000.000.000."),
                        new InvalidField("config.amount", "Enter an amount between Rp1 and Rp1.000.000.000."),
                        new InvalidField("config.requestCount", "Choose between 2 and 50 requests."),
                        new InvalidField("config.driftAmount", "Enter an amount between Rp0 and Rp1.000.000.000."));
    }

    /** Values that would change nothing are errors too. Otherwise somebody might believe that they had an effect. */
    @Test
    void rejectsSettingsThatTheScenarioDoesNotUse() {
        assertThat(errorsOf(
                        ScenarioId.NORMAL_TRANSFER,
                        new PartialSimulationConfig(
                                null, null, 2, IdempotencyMode.UNIQUE_KEYS, Stage.AFTER_DEBIT, false, 0L)))
                .containsExactly(
                        unused("requestCount"),
                        unused("idempotency"),
                        unused("faultStage"),
                        unused("retryAfterFailure"),
                        unused("driftAmount"));
    }

    @Test
    void rejectsAChoiceWhereAScenarioHasNone() {
        assertThat(errorsOf(
                        ScenarioId.CONCURRENT_TRANSFERS,
                        new PartialSimulationConfig(null, null, null, IdempotencyMode.SHARED_KEY, null, null, null)))
                .containsExactly(new InvalidField("config.idempotency", "This scenario always uses UNIQUE_KEYS."));
    }

    @Test
    void doesNotStageATheftFromAnEmptyWallet() {
        assertThat(errorsOf(
                        ScenarioId.UNAUTHORIZED_ACCESS,
                        new PartialSimulationConfig(0L, null, null, null, null, null, null)))
                .containsExactly(
                        new InvalidField("config.startingBalance", "Enter an amount between Rp1 and Rp1.000.000.000."));
    }

    private static InvalidField unused(String field) {
        return new InvalidField("config." + field, "This scenario does not use this setting.");
    }

    private static SimulationConfig resolve(ScenarioId id, PartialSimulationConfig requested) {
        return ConfigurationResolver.resolve(ScenarioCatalog.get(id), requested);
    }

    @SuppressWarnings("unchecked")
    private static List<InvalidField> errorsOf(ScenarioId id, PartialSimulationConfig requested) {
        ApiException exception = assertThatExceptionOfType(ApiException.class)
                .isThrownBy(() -> resolve(id, requested))
                .actual();
        assertThat(exception.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
        return (List<InvalidField>) exception.properties().get("errors");
    }
}
