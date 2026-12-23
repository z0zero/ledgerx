CREATE TABLE simulation_run (
    id            uuid        PRIMARY KEY,
    workspace_id  uuid        NOT NULL REFERENCES workspace (id),
    run_number    integer     NOT NULL,
    scenario      varchar(32) NOT NULL,
    status        varchar(16) NOT NULL,
    request_count integer     NOT NULL,
    config        jsonb       NOT NULL,
    result        jsonb,
    started_at    timestamptz NOT NULL,
    finished_at   timestamptz,
    CONSTRAINT simulation_run_status_known CHECK (status IN ('RUNNING', 'PASSED', 'FAILED')),
    CONSTRAINT simulation_run_result_matches_status CHECK (
        (status = 'RUNNING') = (finished_at IS NULL) AND (status = 'RUNNING') = (result IS NULL)
    ),
    CONSTRAINT simulation_run_number_unique UNIQUE (workspace_id, run_number),
    CONSTRAINT simulation_run_id_workspace_unique UNIQUE (id, workspace_id)
);

-- A wallet is the product view of a ledger account and shares its identifier.
CREATE TABLE wallet (
    id                uuid        PRIMARY KEY,
    workspace_id      uuid        NOT NULL,
    name              varchar(40) NOT NULL,
    purpose           varchar(16) NOT NULL,
    simulation_run_id uuid,
    created_at        timestamptz NOT NULL,
    CONSTRAINT wallet_purpose_known CHECK (purpose IN ('STANDARD', 'SIMULATION')),
    CONSTRAINT wallet_simulation_run_matches_purpose CHECK ((purpose = 'SIMULATION') = (simulation_run_id IS NOT NULL)),
    CONSTRAINT wallet_account_fk FOREIGN KEY (id, workspace_id) REFERENCES ledger_account (id, workspace_id),
    CONSTRAINT wallet_simulation_run_fk
        FOREIGN KEY (simulation_run_id, workspace_id) REFERENCES simulation_run (id, workspace_id)
);
CREATE UNIQUE INDEX wallet_name_unique ON wallet (workspace_id, lower(name)) WHERE purpose = 'STANDARD';
CREATE INDEX wallet_workspace_idx ON wallet (workspace_id, created_at);
CREATE INDEX wallet_simulation_run_idx ON wallet (simulation_run_id) WHERE simulation_run_id IS NOT NULL;

-- Claims an idempotency key for one transaction. The claim is inserted before the money moves and commits or rolls back with it.
CREATE TABLE idempotency_record (
    workspace_id    uuid        NOT NULL,
    idempotency_key varchar(80) NOT NULL,
    -- SHA-256 over the canonical request, used to detect key reuse with a different payload.
    request_hash    varchar(64) NOT NULL,
    transaction_id  uuid        NOT NULL,
    created_at      timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, idempotency_key),
    CONSTRAINT idempotency_record_transaction_unique UNIQUE (transaction_id),
    -- Checked at commit: a committed claim always points to a decided transaction.
    CONSTRAINT idempotency_record_transaction_fk
        FOREIGN KEY (transaction_id, workspace_id) REFERENCES ledger_transaction (id, workspace_id)
        DEFERRABLE INITIALLY DEFERRED
);
