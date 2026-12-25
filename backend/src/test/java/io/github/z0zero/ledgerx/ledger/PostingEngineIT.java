package io.github.z0zero.ledgerx.ledger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.tuple;

import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;

class PostingEngineIT extends IntegrationTest {

    @Autowired
    PostingEngine engine;

    @Autowired
    Accounts accounts;

    @Autowired
    LedgerQueries ledger;

    @Autowired
    TransactionTemplate inTransaction;

    ApiUser user;
    UUID source;
    UUID destination;

    @BeforeEach
    void openAccounts() {
        user = newUser();
        source = openWallet("Source");
        destination = openWallet("Destination");
    }

    @Test
    void topUpDebitsTheFundingSourceAndCreditsTheWallet() {
        Transaction transaction = topUp(source, 100_000);

        assertThat(transaction.status()).isEqualTo(TransactionStatus.POSTED);
        assertThat(transaction.entries())
                .extracting(
                        entry -> entry.account().kind(),
                        LedgerEntry::direction,
                        LedgerEntry::balanceBefore,
                        LedgerEntry::balanceAfter)
                .containsExactly(
                        tuple(AccountKind.FUNDING_SOURCE, Direction.DEBIT, 0L, 100_000L),
                        tuple(AccountKind.WALLET, Direction.CREDIT, 0L, 100_000L));
        assertThat(balanceOf(source)).isEqualTo(100_000);
        assertThat(balanceOf(accounts.fundingSource(user.workspaceId()))).isEqualTo(100_000);
    }

    @Test
    void transferMovesTheExactAmount() {
        topUp(source, 100_000);

        Transaction transaction = transfer(source, destination, 80_000);

        assertThat(transaction.status()).isEqualTo(TransactionStatus.POSTED);
        assertThat(balanceOf(source)).isEqualTo(20_000);
        assertThat(balanceOf(destination)).isEqualTo(80_000);
    }

    @Test
    void aWalletCanBeEmptiedButNotOverdrawn() {
        topUp(source, 100_000);

        assertThat(transfer(source, destination, 100_000).status()).isEqualTo(TransactionStatus.POSTED);
        Transaction declined = transfer(source, destination, 1);

        assertThat(declined.status()).isEqualTo(TransactionStatus.DECLINED);
        assertThat(declined.declineReason()).isEqualTo(DeclineReason.INSUFFICIENT_FUNDS);
        assertThat(declined.availableBalance()).isZero();
        assertThat(balanceOf(source)).isZero();
        assertThat(balanceOf(destination)).isEqualTo(100_000);
    }

    @Test
    void aDeclinedTransferIsRecordedWithoutEntries() {
        topUp(source, 50_000);

        Transaction declined = transfer(source, destination, 80_000);

        assertThat(declined.entries()).isEmpty();
        assertThat(declined.availableBalance()).isEqualTo(50_000);
        assertThat(countEntries(declined.id())).isZero();
        assertThat(ledger.find(user.workspaceId(), declined.id())).contains(declined);
    }

    @Test
    void theStoredTransactionEqualsTheReturnedOne() {
        Transaction topUp = topUp(source, 100_000);
        Transaction transfer = transfer(source, destination, 25_000);

        assertThat(ledger.find(user.workspaceId(), topUp.id())).contains(topUp);
        assertThat(ledger.find(user.workspaceId(), transfer.id())).contains(transfer);
    }

    @Test
    void rejectsAmountsThatWouldExceedTheSupportedBalance() {
        long nearlyFull = Money.MAX_AMOUNT - 5;
        topUp(source, nearlyFull);

        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(() -> topUp(source, 6))
                .extracting(ApiException::code)
                .isEqualTo(ErrorCode.BALANCE_LIMIT_EXCEEDED);
        assertThat(balanceOf(source)).isEqualTo(nearlyFull);
    }

    @Test
    void cannotRunOutsideATransaction() {
        assertThatExceptionOfType(IllegalTransactionStateException.class)
                .isThrownBy(() -> engine.post(command(TransactionType.TRANSFER, source, destination, 1)));
    }

    @Test
    void aRollbackLeavesNoTrace() {
        topUp(source, 100_000);
        PostingCommand command = command(TransactionType.TRANSFER, source, destination, 40_000);

        inTransaction.executeWithoutResult(status -> {
            assertThat(engine.post(command).status()).isEqualTo(TransactionStatus.POSTED);
            status.setRollbackOnly();
        });

        assertThat(ledger.find(user.workspaceId(), command.transactionId())).isEmpty();
        assertThat(countEntries(command.transactionId())).isZero();
        assertThat(balanceOf(source)).isEqualTo(100_000);
        assertThat(balanceOf(destination)).isZero();
    }

    @Test
    void competingTransfersNeverSpendTheSameMoneyTwice() {
        topUp(source, 100_000);

        List<Transaction> results = Concurrently.run(50, index -> transfer(source, destination, 10_000));

        assertThat(results)
                .filteredOn(result -> result.status() == TransactionStatus.POSTED)
                .hasSize(10);
        assertThat(results)
                .filteredOn(result -> result.status() == TransactionStatus.DECLINED)
                .hasSize(40);
        assertThat(balanceOf(source)).isZero();
        assertThat(balanceOf(destination)).isEqualTo(100_000);
    }

    @Test
    void transfersInOppositeDirectionsDoNotDeadlock() {
        topUp(source, 1_000_000);
        topUp(destination, 1_000_000);

        List<Transaction> results = Concurrently.run(
                100,
                index -> index % 2 == 0 ? transfer(source, destination, 1_000) : transfer(destination, source, 1_000));

        assertThat(results).allMatch(result -> result.status() == TransactionStatus.POSTED);
        assertThat(balanceOf(source)).isEqualTo(1_000_000);
        assertThat(balanceOf(destination)).isEqualTo(1_000_000);
    }

    @Test
    void entryIdsAndTimestampsFollowTheOrderOfBalanceChanges() {
        topUp(source, 1_000_000);

        Concurrently.run(40, index -> transfer(source, destination, 1_000));

        List<Long> balances = jdbc.sql(
                        "select balance_after from ledger_entry where account_id = :id order by created_at, id")
                .param("id", source)
                .query(Long.class)
                .list();
        assertThat(balances).hasSize(41).isSortedAccordingTo((left, right) -> Long.compare(right, left));
    }

    private UUID openWallet(String name) {
        return inTransaction.execute(status -> accounts.openWallet(user.workspaceId(), name, null));
    }

    private Transaction topUp(UUID wallet, long amount) {
        UUID fundingSource = accounts.fundingSource(user.workspaceId());
        return post(command(TransactionType.TOP_UP, fundingSource, wallet, amount));
    }

    private Transaction transfer(UUID from, UUID to, long amount) {
        return post(command(TransactionType.TRANSFER, from, to, amount));
    }

    private Transaction post(PostingCommand command) {
        return inTransaction.execute(status -> engine.post(command));
    }

    private PostingCommand command(TransactionType type, UUID debit, UUID credit, long amount) {
        return new PostingCommand(
                Ids.next(),
                user.workspaceId(),
                type,
                debit,
                credit,
                Money.of(amount),
                null,
                null,
                user.id(),
                "req_test");
    }

    private long balanceOf(UUID account) {
        return jdbc.sql("select balance from ledger_account where id = :id")
                .param("id", account)
                .query(Long.class)
                .single();
    }

    private long countEntries(UUID transactionId) {
        return jdbc.sql("select count(*) from ledger_entry where transaction_id = :id")
                .param("id", transactionId)
                .query(Long.class)
                .single();
    }
}
