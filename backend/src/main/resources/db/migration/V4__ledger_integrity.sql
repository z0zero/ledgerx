-- The invariants below hold for every committed transaction, no matter which code path or SQL client wrote it.

-- 1. Ledger records are append-only.
CREATE FUNCTION reject_ledger_mutation() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    RAISE EXCEPTION 'Ledger records are append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation';
END
$$;

CREATE TRIGGER ledger_transaction_append_only BEFORE UPDATE OR DELETE ON ledger_transaction
    FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER ledger_transaction_no_truncate BEFORE TRUNCATE ON ledger_transaction
    FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER ledger_entry_append_only BEFORE UPDATE OR DELETE ON ledger_entry
    FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER ledger_entry_no_truncate BEFORE TRUNCATE ON ledger_entry
    FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_mutation();
-- Of an account, only the balance changes. Its kind, for example, decides whether a debit adds money or takes it away.
CREATE TRIGGER ledger_account_identity_fixed
    BEFORE UPDATE OF id, workspace_id, kind, name, origin, currency, created_at ON ledger_account
    FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER idempotency_record_append_only BEFORE UPDATE OR DELETE ON idempotency_record
    FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER idempotency_record_no_truncate BEFORE TRUNCATE ON idempotency_record
    FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_mutation();

-- The checks below compare new rows with everything that has been committed. At a higher isolation level they would look at an
-- old snapshot instead and could miss the work of a competing transaction, so such a writer is turned away.
CREATE FUNCTION assert_read_committed() RETURNS void
    LANGUAGE plpgsql AS
$$
BEGIN
    IF current_setting('transaction_isolation') NOT IN ('read committed', 'read uncommitted') THEN
        RAISE EXCEPTION 'The ledger can only be changed at isolation level READ COMMITTED'
            USING ERRCODE = 'invalid_transaction_state';
    END IF;
END
$$;

-- 2. A posted transaction has exactly one matching debit and one matching credit; a declined one has no entries.
CREATE FUNCTION assert_transaction_is_balanced(checked_transaction_id uuid) RETURNS void
    LANGUAGE plpgsql AS
$$
DECLARE
    movement         ledger_transaction%ROWTYPE;
    entry_count      integer;
    matching_debits  integer;
    matching_credits integer;
BEGIN
    SELECT * INTO STRICT movement FROM ledger_transaction WHERE id = checked_transaction_id;

    SELECT count(*),
           count(*) FILTER (WHERE direction = 'DEBIT' AND account_id = movement.debit_account_id AND amount = movement.amount),
           count(*) FILTER (WHERE direction = 'CREDIT' AND account_id = movement.credit_account_id AND amount = movement.amount)
      INTO entry_count, matching_debits, matching_credits
      FROM ledger_entry
     WHERE transaction_id = checked_transaction_id;

    IF movement.status = 'POSTED' AND NOT (entry_count = 2 AND matching_debits = 1 AND matching_credits = 1) THEN
        RAISE EXCEPTION 'Posted transaction % is not balanced', checked_transaction_id USING ERRCODE = 'check_violation';
    END IF;
    IF movement.status = 'DECLINED' AND entry_count <> 0 THEN
        RAISE EXCEPTION 'Declined transaction % must not have entries', checked_transaction_id USING ERRCODE = 'check_violation';
    END IF;
END
$$;

-- 3. Money enters only from the funding source, by a top-up. A transfer connects two wallets, so it never changes their sum.
CREATE FUNCTION assert_accounts_fit_type(movement ledger_transaction) RETURNS void
    LANGUAGE plpgsql AS
$$
DECLARE
    debited_kind  varchar(24);
    credited_kind varchar(24);
BEGIN
    SELECT kind INTO STRICT debited_kind FROM ledger_account WHERE id = movement.debit_account_id;
    SELECT kind INTO STRICT credited_kind FROM ledger_account WHERE id = movement.credit_account_id;

    IF credited_kind <> 'WALLET'
        OR debited_kind <> (CASE movement.type WHEN 'TOP_UP' THEN 'FUNDING_SOURCE' ELSE 'WALLET' END) THEN
        RAISE EXCEPTION 'The accounts of transaction % do not fit its type %', movement.id, movement.type
            USING ERRCODE = 'check_violation';
    END IF;
END
$$;

-- 4. The stored balance of an account equals the running balance of its latest entry.
CREATE FUNCTION assert_balance_matches_entries(checked_account_id uuid) RETURNS void
    LANGUAGE plpgsql AS
$$
DECLARE
    stored_balance bigint;
    latest_balance bigint;
BEGIN
    SELECT balance INTO STRICT stored_balance FROM ledger_account WHERE id = checked_account_id;
    SELECT balance_after INTO latest_balance FROM ledger_entry WHERE account_id = checked_account_id ORDER BY id DESC LIMIT 1;

    IF stored_balance <> coalesce(latest_balance, 0) THEN
        RAISE EXCEPTION 'Balance of account % does not match its ledger entries', checked_account_id
            USING ERRCODE = 'check_violation';
    END IF;
END
$$;

-- 5. Every entry continues the running balance of the entry before it and is continued by the entry after it. Together with (4)
--    this means, by induction, that a stored balance is always the sum of its entries, without re-reading the whole history on
--    every commit.
CREATE FUNCTION balance_change(account_kind varchar, direction varchar, amount bigint) RETURNS bigint
    LANGUAGE sql IMMUTABLE AS
$$
    SELECT CASE WHEN (account_kind = 'WALLET') = (direction = 'CREDIT') THEN amount ELSE -amount END
$$;

CREATE FUNCTION assert_entry_continues_running_balance(checked_entry ledger_entry) RETURNS void
    LANGUAGE plpgsql AS
$$
DECLARE
    account_kind         varchar(24);
    opening_balance      bigint;
    next_opening_balance bigint;
BEGIN
    -- The posting engine already holds this lock. A writer that forgot it waits here until competing changes of the account are
    -- committed, so the checks below can see them.
    SELECT kind INTO STRICT account_kind FROM ledger_account WHERE id = checked_entry.account_id FOR NO KEY UPDATE;

    SELECT balance_after INTO opening_balance
      FROM ledger_entry
     WHERE account_id = checked_entry.account_id AND id < checked_entry.id
     ORDER BY id DESC LIMIT 1;
    IF checked_entry.balance_after
        <> coalesce(opening_balance, 0) + balance_change(account_kind, checked_entry.direction, checked_entry.amount) THEN
        RAISE EXCEPTION 'Entry % does not continue the running balance of account %', checked_entry.id, checked_entry.account_id
            USING ERRCODE = 'check_violation';
    END IF;

    -- An entry that took its id before a competing one but commits after it would otherwise slip in behind it.
    SELECT balance_after - balance_change(account_kind, direction, amount) INTO next_opening_balance
      FROM ledger_entry
     WHERE account_id = checked_entry.account_id AND id > checked_entry.id
     ORDER BY id LIMIT 1;
    IF next_opening_balance <> checked_entry.balance_after THEN
        RAISE EXCEPTION 'Entry % was written behind a later entry of account %', checked_entry.id, checked_entry.account_id
            USING ERRCODE = 'check_violation';
    END IF;
END
$$;

CREATE FUNCTION verify_ledger_transaction() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    PERFORM assert_read_committed();
    PERFORM assert_transaction_is_balanced(NEW.id);
    PERFORM assert_accounts_fit_type(NEW);
    RETURN NULL;
END
$$;

CREATE FUNCTION verify_ledger_entry() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    PERFORM assert_read_committed();
    PERFORM assert_transaction_is_balanced(NEW.transaction_id);
    PERFORM assert_entry_continues_running_balance(NEW);
    PERFORM assert_balance_matches_entries(NEW.account_id);
    RETURN NULL;
END
$$;

CREATE FUNCTION verify_ledger_account() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    PERFORM assert_read_committed();
    PERFORM assert_balance_matches_entries(NEW.id);
    RETURN NULL;
END
$$;

-- Deferred to commit, because a transaction is only balanced once all of its rows are written.
CREATE CONSTRAINT TRIGGER ledger_transaction_balanced AFTER INSERT ON ledger_transaction
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_ledger_transaction();
CREATE CONSTRAINT TRIGGER ledger_entry_consistent AFTER INSERT ON ledger_entry
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_ledger_entry();
CREATE CONSTRAINT TRIGGER ledger_account_balance_consistent AFTER INSERT OR UPDATE OF balance ON ledger_account
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_ledger_account();
