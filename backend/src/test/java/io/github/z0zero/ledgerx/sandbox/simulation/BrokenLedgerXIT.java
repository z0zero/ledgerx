package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.CONCURRENT_TRANSFERS;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.DUPLICATE_REQUESTS;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.FAILED_TRANSACTION;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.INSUFFICIENT_BALANCE;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.LEDGER_RECONCILIATION;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.NORMAL_TRANSFER;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.UNAUTHORIZED_ACCESS;
import static org.assertj.core.api.Assertions.assertThat;

import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWT;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.BadJWTException;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import io.github.z0zero.ledgerx.ledger.Accounts;
import io.github.z0zero.ledgerx.ledger.PostingCommand;
import io.github.z0zero.ledgerx.ledger.PostingEngine;
import io.github.z0zero.ledgerx.ledger.ReconciliationReport;
import io.github.z0zero.ledgerx.ledger.Transaction;
import io.github.z0zero.ledgerx.ledger.TransactionStatus;
import io.github.z0zero.ledgerx.ledger.TransactionType;
import io.github.z0zero.ledgerx.payment.IdempotencyKey;
import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import jakarta.persistence.EntityManager;
import java.text.ParseException;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.transaction.interceptor.TransactionAspectSupport;
import tools.jackson.databind.JsonNode;

/**
 * A playground that always reports success would be worthless. Every test breaks LedgerX in one place, runs the experiment
 * that is about it and expects the playground to notice.
 */
@Import(Sabotage.class)
class BrokenLedgerXIT extends SimulationIntegrationTest {

    @Autowired
    Sabotage sabotage;

    @Autowired
    PostingEngine postingEngine;

    @Autowired
    Accounts accounts;

    @Autowired
    EntityManager entities;

    @AfterEach
    void repair() {
        sabotage.undo();
    }

    /** Proves that it is the defect that makes the other runs fail. */
    @ParameterizedTest
    @EnumSource
    void everythingPassesWithoutADefect(ScenarioId scenario) {
        assertThat(run(scenario, DEFAULTS).path("status").asString()).isEqualTo("PASSED");
    }

    @Test
    void noticesThatTheCrashDidNotHappen() {
        sabotage.replace("faultInjection.reached", call -> null);

        JsonNode run = run(FAILED_TRANSACTION, DEFAULTS);

        assertFailed(run, "COMPLETED", "ROLLED_BACK", "SOURCE_BALANCE", "DESTINATION_BALANCE", "LEDGER_ENTRIES");
    }

    /** The answer is the expected one, only the money tells the truth. */
    @Test
    void noticesThatACrashIsNotRolledBack() {
        sabotage.replace("faultInjection.reached", call -> null);
        sabotage.replace("payments.transfer", call -> {
            call.proceed();
            throw new ApiException(ErrorCode.INJECTED_FAULT, "Crashed after the commit.").with("entriesWritten", 1);
        });

        JsonNode run = run(FAILED_TRANSACTION, DEFAULTS);

        assertFailed(run, "SOURCE_BALANCE", "DESTINATION_BALANCE", "LEDGER_ENTRIES", "ANSWERS_MATCH_LEDGER");
        assertThat(rows(run.path("requests"), "outcome", "explanation"))
                .containsExactly(
                        "ROLLED_BACK | The transfer crashed after 1 ledger entry was written. Still, Rp40.000 moved"
                                + " from Wallet A to Wallet B.");
    }

    @Test
    void noticesThatARepeatedPaymentIsPaidAgain() {
        ignoreIdempotencyKeys();

        JsonNode run = run(DUPLICATE_REQUESTS, DEFAULTS);

        assertFailed(
                run, "COMPLETED", "REPLAYED", "DECLINED", "SOURCE_BALANCE", "DESTINATION_BALANCE", "LEDGER_ENTRIES");
    }

    @Test
    void noticesThatAKeyIsAcceptedForAnotherAmount() {
        ignoreIdempotencyKeys();

        JsonNode run = run(DUPLICATE_REQUESTS, Map.of("idempotency", "SHARED_KEY_CHANGED_AMOUNT"));

        assertFailed(
                run, "COMPLETED", "DECLINED", "REJECTED", "SOURCE_BALANCE", "DESTINATION_BALANCE", "LEDGER_ENTRIES");
    }

    @Test
    void noticesThatADeclinedTransferMovesMoney() {
        sabotage.replace("postingEngine.post", call -> {
            Transaction answer = (Transaction) call.proceed();
            if (answer.status() == TransactionStatus.DECLINED) {
                PostingCommand declined = (PostingCommand) call.getArguments()[0];
                Money available = Money.of(answer.availableBalance());
                postingEngine.post(alter(declined, Ids.next(), declined.creditAccountId(), available));
            }
            return answer;
        });

        JsonNode run = run(INSUFFICIENT_BALANCE, DEFAULTS);

        assertFailed(run, "SOURCE_BALANCE", "DESTINATION_BALANCE", "LEDGER_ENTRIES", "ANSWERS_MATCH_LEDGER");
    }

    @Test
    void noticesThatAnAnswerPromisesTooMuch() {
        sabotage.replace("postingEngine.post", call -> {
            Object answer = call.proceed();
            if (((PostingCommand) call.getArguments()[0]).type() == TransactionType.TRANSFER) {
                TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            }
            return answer;
        });

        JsonNode run = run(NORMAL_TRANSFER, DEFAULTS);

        assertFailed(run, "SOURCE_BALANCE", "DESTINATION_BALANCE", "LEDGER_ENTRIES", "ANSWERS_MATCH_LEDGER");
    }

    @Test
    void noticesThatMoneyArrivesInTheWrongPlace() {
        sabotage.replace("postingEngine.post", call -> {
            PostingCommand command = (PostingCommand) call.getArguments()[0];
            if (command.type() == TransactionType.TRANSFER) {
                UUID wrongAccount = accounts.fundingSource(command.workspaceId());
                call.getArguments()[0] = alter(command, command.transactionId(), wrongAccount, command.amount());
            }
            return call.proceed();
        });

        JsonNode run = run(NORMAL_TRANSFER, DEFAULTS);

        assertFailed(run, "DESTINATION_BALANCE", "FUNDS_CONSERVED", "ANSWERS_MATCH_LEDGER");
    }

    /** Half of the transfers go back, so what is missing on the way there is missing on the way back, and no total shows it. */
    @Test
    void noticesAWrongAmountEvenIfTheErrorsCancelOut() {
        sabotage.replace("postingEngine.post", call -> {
            PostingCommand command = (PostingCommand) call.getArguments()[0];
            if (command.type() == TransactionType.TRANSFER) {
                call.getArguments()[0] = withAmount(command, command.amount().amount() - 1);
            }
            return call.proceed();
        });

        JsonNode run = run(LEDGER_RECONCILIATION, DEFAULTS);

        assertFailed(run, "ANSWERS_MATCH_LEDGER");
        assertThat(rows(run.path("checks"), "label", "expected", "actual")).contains("Mismatched answers | 0 | 20");
    }

    /** How many of these transfers complete is open, but whoever has enough money must not be turned away. */
    @Test
    void noticesThatAnAffordableTransferIsDeclined() {
        sabotage.replace("postingEngine.post", call -> {
            PostingCommand command = (PostingCommand) call.getArguments()[0];
            if (command.type() == TransactionType.TRANSFER) {
                call.getArguments()[0] = withAmount(command, 1_000_000);
            }
            return call.proceed();
        });

        JsonNode run = run(LEDGER_RECONCILIATION, Map.of("requestCount", 10, "amount", 60_000));

        assertFailed(run, "ANSWERS_MATCH_LEDGER");
        assertThat(run.path("expected").path("determinable").asBoolean()).isFalse();
        assertThat(rows(run.path("requests"), "outcome", "available")).containsOnly("DECLINED | 100000");
    }

    /**
     * Both transfers see the full balance before one of them writes, which is what the lock prevents. PostgreSQL then refuses
     * the second balance, so the money is safe but the answer is wrong.
     */
    @Test
    void noticesThatTransfersDoNotWaitForEachOther() {
        CyclicBarrier bothHaveRead = new CyclicBarrier(2);
        sabotage.replace("accountRepository.lockAll", call -> {
            Collection<?> ids = (Collection<?>) call.getArguments()[1];
            List<?> read = entities.createQuery("select a from AccountEntity a where a.id in :ids")
                    .setParameter("ids", ids)
                    .getResultList();
            boolean fundsAWallet = ids.contains(accounts.fundingSource((UUID) call.getArguments()[0]));
            if (!fundsAWallet) {
                bothHaveRead.await(5, TimeUnit.SECONDS);
            }
            return read;
        });

        JsonNode run = run(CONCURRENT_TRANSFERS, DEFAULTS);

        assertFailed(run, "DECLINED", "UNEXPECTED_ERRORS");
    }

    /** Whoever asks for a wallet is treated like its owner. */
    @Test
    void noticesThatNobodyChecksWhoOwnsAWallet() {
        sabotage.replace("wallets.get", call -> {
            call.getArguments()[0] = workspaceOf(call.getArguments()[1]).get("owner_id");
            return call.proceed();
        });
        sabotage.replace("wallets.requireSimulationRunOf", call -> {
            call.getArguments()[0] = workspaceOf(call.getArguments()[1]).get("id");
            return call.proceed();
        });

        JsonNode run = run(UNAUTHORIZED_ACCESS, DEFAULTS);

        assertFailed(run, "BLOCKED", "UNEXPECTED_ERRORS");
        assertThat(rows(run.path("requests"), "outcome"))
                .containsExactly("ERROR", "ERROR", "ERROR", "BLOCKED", "BLOCKED");
    }

    @Test
    void noticesThatNobodyVerifiesTheSignatureOfAToken() {
        JwtDecoder credulous = new NimbusJwtDecoder(new DefaultJWTProcessor<>() {
            @Override
            public JWTClaimsSet process(JWT token, SecurityContext context) throws BadJWTException {
                try {
                    return token.getJWTClaimsSet();
                } catch (ParseException exception) {
                    throw new BadJWTException("Not a token", exception);
                }
            }
        });
        sabotage.replace("jwtDecoder.decode", call -> credulous.decode((String) call.getArguments()[0]));

        JsonNode run = run(UNAUTHORIZED_ACCESS, DEFAULTS);

        assertFailed(run, "BLOCKED", "UNEXPECTED_ERRORS");
        assertThat(rows(run.path("requests"), "outcome"))
                .containsExactly("BLOCKED", "BLOCKED", "BLOCKED", "BLOCKED", "ERROR");
    }

    @Test
    void noticesThatReconciliationOverlooksAnError() {
        sabotage.replace("reconciliation.run", call -> {
            ReconciliationReport report = (ReconciliationReport) call.proceed();
            return new ReconciliationReport(
                    true,
                    report.checkedAt(),
                    report.durationMs(),
                    report.accountsChecked(),
                    report.transactionsChecked(),
                    report.entriesChecked(),
                    report.totalDebits(),
                    report.totalCredits(),
                    report.walletBalances(),
                    report.fundingBalance(),
                    List.of(),
                    List.of());
        });

        JsonNode run = run(LEDGER_RECONCILIATION, Map.of("driftAmount", 7_000));

        assertFailed(run, "DRIFT_DETECTED");
    }

    private static PostingCommand alter(
            PostingCommand command, UUID transactionId, UUID creditAccountId, Money amount) {
        return new PostingCommand(
                transactionId,
                command.workspaceId(),
                command.type(),
                command.debitAccountId(),
                creditAccountId,
                amount,
                command.note(),
                command.correlationId(),
                command.initiatedBy(),
                command.requestId());
    }

    private static PostingCommand withAmount(PostingCommand command, long amount) {
        return alter(command, command.transactionId(), command.creditAccountId(), Money.of(amount));
    }

    private void ignoreIdempotencyKeys() {
        sabotage.replace("idempotencyClaims.claim", call -> {
            call.getArguments()[1] = new IdempotencyKey(UUID.randomUUID().toString());
            return call.proceed();
        });
    }

    private Map<String, Object> workspaceOf(Object walletId) {
        return jdbc.sql(
                        "select id, owner_id from workspace where id = (select workspace_id from wallet where id = :id)")
                .param("id", walletId)
                .query()
                .singleRow();
    }

    private void assertFailed(JsonNode run, String... checks) {
        assertThat(failedChecks(run)).containsExactlyInAnyOrder(checks);
        assertThat(run.path("status").asString()).isEqualTo("FAILED");
        assertThat(rows(user.get(SIMULATIONS).getBody().path("runs"), "status")).containsExactly("FAILED");
    }
}
