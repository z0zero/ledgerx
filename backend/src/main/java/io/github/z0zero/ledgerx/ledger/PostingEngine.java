package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The only component that changes balances. It always runs inside the transaction of its caller, so a money movement commits
 * or rolls back together with whatever belongs to it, such as the idempotency claim.
 */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class PostingEngine {

    private final AccountRepository accounts;
    private final TransactionRepository transactions;
    private final EntryRepository entries;
    private final PostingCheckpoints checkpoints;
    private final Clock clock;

    PostingEngine(
            AccountRepository accounts,
            TransactionRepository transactions,
            EntryRepository entries,
            PostingCheckpoints checkpoints,
            Clock clock) {
        this.accounts = accounts;
        this.transactions = transactions;
        this.entries = entries;
        this.checkpoints = checkpoints;
        this.clock = clock;
    }

    /**
     * Moves the money, or records why it could not be moved. A declined transaction is a committed business outcome, not an
     * error, so it is returned rather than thrown.
     */
    public Transaction post(PostingCommand command) {
        List<AccountEntity> locked =
                accounts.lockAll(command.workspaceId(), List.of(command.debitAccountId(), command.creditAccountId()));
        AccountEntity debited = find(locked, command.debitAccountId());
        AccountEntity credited = find(locked, command.creditAccountId());
        Money amount = command.amount();

        // Read after the locks are held, so timestamps follow the order in which transactions changed a balance.
        Instant now = clock.instant();

        if (!debited.covers(amount)) {
            TransactionEntity declined = TransactionEntity.declined(command, debited.balance(), now);
            transactions.saveAndFlush(declined);
            return toTransaction(command, declined, debited, credited, List.of());
        }
        if (exceedsLimit(debited, Direction.DEBIT, amount) || exceedsLimit(credited, Direction.CREDIT, amount)) {
            throw new ApiException(
                    ErrorCode.BALANCE_LIMIT_EXCEEDED,
                    "This would raise a balance above the supported maximum of " + Money.of(Money.MAX_AMOUNT) + ".");
        }

        TransactionEntity posted = TransactionEntity.posted(command, now);
        transactions.saveAndFlush(posted);
        LedgerEntry debit = write(command, debited, Direction.DEBIT, now);
        checkpoints.reached(Stage.AFTER_DEBIT, command.transactionId());
        LedgerEntry credit = write(command, credited, Direction.CREDIT, now);
        checkpoints.reached(Stage.BEFORE_COMMIT, command.transactionId());
        return toTransaction(command, posted, debited, credited, List.of(debit, credit));
    }

    private LedgerEntry write(PostingCommand command, AccountEntity account, Direction direction, Instant now) {
        account.apply(direction, command.amount());
        EntryEntity entry = entries.saveAndFlush(new EntryEntity(
                command.workspaceId(),
                command.transactionId(),
                account.getId(),
                direction,
                command.amount(),
                account.balance(),
                now));
        return LedgerEntry.of(
                entry.id(),
                account.toRef(),
                direction,
                command.amount().amount(),
                account.balance().amount());
    }

    private static boolean exceedsLimit(AccountEntity account, Direction direction, Money amount) {
        return account.toRef().kind().increasesWith(direction) && !account.canHold(amount);
    }

    private static AccountEntity find(List<AccountEntity> accounts, UUID id) {
        return accounts.stream()
                .filter(account -> account.getId().equals(id))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Account " + id + " is not part of the workspace"));
    }

    private static Transaction toTransaction(
            PostingCommand command,
            TransactionEntity transaction,
            AccountEntity debited,
            AccountEntity credited,
            List<LedgerEntry> entries) {
        return new Transaction(
                command.transactionId(),
                command.type(),
                transaction.status(),
                transaction.declineReason(),
                command.amount().amount(),
                AccountEntity.CURRENCY,
                debited.toRef(),
                credited.toRef(),
                transaction.availableBalance() == null
                        ? null
                        : transaction.availableBalance().amount(),
                command.note(),
                command.requestId(),
                credited.origin() == null ? debited.origin() : credited.origin(),
                command.correlationId(),
                transaction.createdAt(),
                entries);
    }
}
