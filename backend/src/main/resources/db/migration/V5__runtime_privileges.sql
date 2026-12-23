-- The application role can append ledger records but has no privilege to change or remove them, and it can update only the
-- columns that are mutable by design. It owns nothing, so it cannot disable the integrity triggers.
GRANT USAGE ON SCHEMA public TO "${runtimeRole}";

GRANT SELECT, INSERT ON app_user, auth_session, workspace, ledger_account, ledger_transaction, ledger_entry,
    wallet, idempotency_record, simulation_run TO "${runtimeRole}";

GRANT UPDATE (revoked_at) ON auth_session TO "${runtimeRole}";
GRANT UPDATE (status, archived_at) ON workspace TO "${runtimeRole}";
GRANT UPDATE (balance) ON ledger_account TO "${runtimeRole}";
GRANT UPDATE (status, result, finished_at) ON simulation_run TO "${runtimeRole}";
