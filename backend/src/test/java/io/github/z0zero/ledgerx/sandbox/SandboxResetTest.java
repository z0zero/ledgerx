package io.github.z0zero.ledgerx.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;

class SandboxResetTest {

    private final UUID userId = UUID.randomUUID();
    private final SandboxPermits permits = new SandboxPermits();
    private final TransactionTemplate transaction = mock();
    private final SandboxReset sandbox = new SandboxReset(permits, mock(), mock(), mock(), transaction);

    /** A simulation that starts before the commit would still use the workspace that is being archived. */
    @Test
    void theTransactionBeginsAndEndsWhileThePermitIsHeld() {
        when(transaction.execute(any())).thenAnswer(call -> {
            assertThat(permits.isBusy(userId)).isTrue();
            return null;
        });

        sandbox.reset(userId, "req_1");

        verify(transaction).execute(any());
        assertThat(permits.isBusy(userId)).isFalse();
    }

    @Test
    void aFailedResetDoesNotLockTheUserOut() {
        when(transaction.execute(any())).thenThrow(new IllegalStateException("The database is gone"));

        assertThatThrownBy(() -> sandbox.reset(userId, "req_1")).isInstanceOf(IllegalStateException.class);

        assertThat(permits.isBusy(userId)).isFalse();
    }
}
