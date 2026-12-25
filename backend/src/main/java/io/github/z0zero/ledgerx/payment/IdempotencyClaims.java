package io.github.z0zero.ledgerx.payment;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Stores which transaction answered an idempotency key. */
@Component
class IdempotencyClaims {

    record Claim(RequestFingerprint fingerprint, UUID transactionId) {}

    private final JdbcClient jdbc;
    private final Clock clock;

    IdempotencyClaims(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * Claims the key before any money moves. While another transaction holds an uncommitted claim for the same key, PostgreSQL
     * makes this statement wait. It then returns false if the other transaction committed, or succeeds if it rolled back.
     */
    boolean claim(UUID workspaceId, IdempotencyKey key, RequestFingerprint fingerprint, UUID transactionId) {
        return jdbc.sql("""
                                insert into idempotency_record
                                       (workspace_id, idempotency_key, request_hash, transaction_id, created_at)
                                values (:workspaceId, :key, :fingerprint, :transactionId, :now)
                                on conflict do nothing
                                """)
                        .param("workspaceId", workspaceId)
                        .param("key", key.value())
                        .param("fingerprint", fingerprint.value())
                        .param("transactionId", transactionId)
                        .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
                        .update()
                == 1;
    }

    Claim get(UUID workspaceId, IdempotencyKey key) {
        return jdbc.sql("""
                        select request_hash, transaction_id
                          from idempotency_record
                         where workspace_id = :workspaceId and idempotency_key = :key
                        """)
                .param("workspaceId", workspaceId)
                .param("key", key.value())
                .query((row, index) -> new Claim(
                        new RequestFingerprint(row.getString("request_hash")),
                        row.getObject("transaction_id", UUID.class)))
                .single();
    }
}
