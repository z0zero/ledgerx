-- Amounts are whole rupiah in bigint. The upper bound is the largest integer JSON consumers can represent exactly (2^53 - 1).
CREATE TABLE ledger_account (
    id           uuid        PRIMARY KEY,
    workspace_id uuid        NOT NULL REFERENCES workspace (id),
    kind         varchar(24) NOT NULL,
    name         varchar(60) NOT NULL,
    -- Where the account comes from when it was not opened by the user, for example "Run 3 · Concurrent transfers".
    origin       varchar(80),
    currency     varchar(3)  NOT NULL,
    -- Expressed on the account's normal side: credit for wallets (liabilities), debit for the funding source (asset).
    balance      bigint      NOT NULL DEFAULT 0,
    created_at   timestamptz NOT NULL,
    CONSTRAINT ledger_account_kind_known CHECK (kind IN ('WALLET', 'FUNDING_SOURCE')),
    CONSTRAINT ledger_account_currency_supported CHECK (currency = 'IDR'),
    CONSTRAINT ledger_account_balance_in_range CHECK (balance BETWEEN 0 AND 9007199254740991),
    CONSTRAINT ledger_account_id_workspace_unique UNIQUE (id, workspace_id)
);
CREATE UNIQUE INDEX ledger_account_one_funding_source ON ledger_account (workspace_id) WHERE kind = 'FUNDING_SOURCE';
CREATE INDEX ledger_account_workspace_idx ON ledger_account (workspace_id);

-- One row per decided money movement. POSTED moved funds, DECLINED did not. Rows are written once, after the decision.
CREATE TABLE ledger_transaction (
    id                uuid         PRIMARY KEY,
    workspace_id      uuid         NOT NULL REFERENCES workspace (id),
    type              varchar(16)  NOT NULL,
    status            varchar(16)  NOT NULL,
    decline_reason    varchar(32),
    amount            bigint       NOT NULL,
    currency          varchar(3)   NOT NULL,
    debit_account_id  uuid         NOT NULL,
    credit_account_id uuid         NOT NULL,
    -- Balance seen under lock when the transaction was declined.
    available_balance bigint,
    note              varchar(140),
    -- Groups transactions created by one process, for example a simulation run.
    correlation_id    uuid,
    initiated_by      uuid         NOT NULL REFERENCES app_user (id),
    request_id        varchar(64)  NOT NULL,
    created_at        timestamptz  NOT NULL,
    CONSTRAINT ledger_transaction_type_known CHECK (type IN ('TOP_UP', 'TRANSFER')),
    CONSTRAINT ledger_transaction_status_known CHECK (status IN ('POSTED', 'DECLINED')),
    CONSTRAINT ledger_transaction_decline_reason_known CHECK (decline_reason IN ('INSUFFICIENT_FUNDS')),
    CONSTRAINT ledger_transaction_currency_supported CHECK (currency = 'IDR'),
    CONSTRAINT ledger_transaction_amount_positive CHECK (amount > 0),
    CONSTRAINT ledger_transaction_accounts_differ CHECK (debit_account_id <> credit_account_id),
    CONSTRAINT ledger_transaction_decline_is_explained CHECK (
        (status = 'DECLINED' AND decline_reason IS NOT NULL AND available_balance IS NOT NULL AND available_balance < amount)
        OR (status = 'POSTED' AND decline_reason IS NULL AND available_balance IS NULL)
    ),
    CONSTRAINT ledger_transaction_id_workspace_unique UNIQUE (id, workspace_id),
    -- Composite references keep every movement inside one workspace.
    CONSTRAINT ledger_transaction_debit_account_fk
        FOREIGN KEY (debit_account_id, workspace_id) REFERENCES ledger_account (id, workspace_id),
    CONSTRAINT ledger_transaction_credit_account_fk
        FOREIGN KEY (credit_account_id, workspace_id) REFERENCES ledger_account (id, workspace_id)
);
CREATE INDEX ledger_transaction_workspace_time_idx ON ledger_transaction (workspace_id, created_at DESC, id DESC);
CREATE INDEX ledger_transaction_debit_account_idx ON ledger_transaction (debit_account_id, created_at DESC);
CREATE INDEX ledger_transaction_credit_account_idx ON ledger_transaction (credit_account_id, created_at DESC);
CREATE INDEX ledger_transaction_correlation_idx ON ledger_transaction (correlation_id) WHERE correlation_id IS NOT NULL;

CREATE TABLE ledger_entry (
    -- Assigned by the database at insert time, while the account row is locked. Within one account the id order is therefore
    -- the order in which balances changed, also with several application instances.
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workspace_id   uuid        NOT NULL,
    transaction_id uuid        NOT NULL,
    account_id     uuid        NOT NULL,
    direction      varchar(6)  NOT NULL,
    amount         bigint      NOT NULL,
    balance_after  bigint      NOT NULL,
    created_at     timestamptz NOT NULL,
    CONSTRAINT ledger_entry_direction_known CHECK (direction IN ('DEBIT', 'CREDIT')),
    CONSTRAINT ledger_entry_amount_positive CHECK (amount > 0),
    CONSTRAINT ledger_entry_balance_not_negative CHECK (balance_after >= 0),
    CONSTRAINT ledger_entry_once_per_account UNIQUE (transaction_id, account_id),
    CONSTRAINT ledger_entry_transaction_fk
        FOREIGN KEY (transaction_id, workspace_id) REFERENCES ledger_transaction (id, workspace_id),
    CONSTRAINT ledger_entry_account_fk
        FOREIGN KEY (account_id, workspace_id) REFERENCES ledger_account (id, workspace_id)
);
CREATE INDEX ledger_entry_account_idx ON ledger_entry (account_id, id DESC);
CREATE INDEX ledger_entry_workspace_idx ON ledger_entry (workspace_id);
