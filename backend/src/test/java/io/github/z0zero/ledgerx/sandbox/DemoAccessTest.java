package io.github.z0zero.ledgerx.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.github.z0zero.ledgerx.shared.sandbox.SandboxProperties;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.transaction.support.TransactionTemplate;

class DemoAccessTest {

    private static final Instant START = Instant.parse("2026-01-01T12:00:00Z");

    private final Clock clock = mock();
    private final TransactionTemplate transaction = mock();
    private final DemoAccess demo =
            new DemoAccess(mock(), mock(), mock(), transaction, new SandboxProperties(true, 3), clock);

    @Test
    void limitsHowManySessionsStartPerMinute() {
        when(clock.instant()).thenReturn(START);
        start(3);

        ApiException refused = catchThrowableOfType(ApiException.class, () -> demo.start(null, "req_4"));

        assertThat(refused.code()).isEqualTo(ErrorCode.RATE_LIMITED);
        assertThat(refused.retryAfter()).isEqualTo(Duration.ofMinutes(1));
        assertThat(transactionsStarted())
                .as("refused before the database is involved")
                .isEqualTo(3);

        when(clock.instant()).thenReturn(START.plus(Duration.ofMinutes(1)));
        start(3);
        assertThat(transactionsStarted()).isEqualTo(6);
    }

    private void start(int sessions) {
        for (int session = 1; session <= sessions; session++) {
            demo.start(null, "req_" + session);
        }
    }

    private long transactionsStarted() {
        return Mockito.mockingDetails(transaction).getInvocations().size();
    }
}
