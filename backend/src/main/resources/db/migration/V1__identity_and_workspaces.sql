CREATE TABLE app_user (
    id            uuid         PRIMARY KEY,
    kind          varchar(16)  NOT NULL,
    email         varchar(254),
    display_name  varchar(60)  NOT NULL,
    password_hash varchar(120),
    created_at    timestamptz  NOT NULL,
    CONSTRAINT app_user_kind_known CHECK (kind IN ('REGISTERED', 'DEMO', 'SIMULATED')),
    -- Only registered users can sign in with a password.
    CONSTRAINT app_user_credentials_match_kind CHECK (
        (kind = 'REGISTERED' AND email IS NOT NULL AND password_hash IS NOT NULL)
        OR (kind <> 'REGISTERED' AND email IS NULL AND password_hash IS NULL)
    ),
    CONSTRAINT app_user_email_normalized CHECK (email = lower(email))
);
CREATE UNIQUE INDEX app_user_email_unique ON app_user (email);

CREATE TABLE auth_session (
    id         uuid        PRIMARY KEY,
    user_id    uuid        NOT NULL REFERENCES app_user (id),
    -- SHA-256 of the refresh token. The token itself is never stored.
    token_hash varchar(64) NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CONSTRAINT auth_session_token_hash_unique UNIQUE (token_hash),
    CONSTRAINT auth_session_expires_after_creation CHECK (expires_at > created_at)
);
CREATE INDEX auth_session_user_idx ON auth_session (user_id);

-- A workspace is the isolation boundary: every wallet, account, transaction and simulation belongs to exactly one.
-- Resetting the sandbox archives the workspace and opens a new one, so ledger records never have to be deleted.
CREATE TABLE workspace (
    id          uuid        PRIMARY KEY,
    owner_id    uuid        NOT NULL REFERENCES app_user (id),
    status      varchar(16) NOT NULL,
    created_at  timestamptz NOT NULL,
    archived_at timestamptz,
    CONSTRAINT workspace_status_known CHECK (status IN ('ACTIVE', 'ARCHIVED')),
    CONSTRAINT workspace_archived_at_matches_status CHECK ((status = 'ARCHIVED') = (archived_at IS NOT NULL))
);
CREATE UNIQUE INDEX workspace_one_active_per_owner ON workspace (owner_id) WHERE status = 'ACTIVE';
CREATE INDEX workspace_owner_idx ON workspace (owner_id);
