#!/bin/sh
# Creates the least-privilege role the application connects with.
# Runs once, when PostgreSQL initializes an empty data directory. Flyway connects as the database owner and grants
# this role only the privileges the application needs.
set -eu

: "${LEDGERX_DB_USER:?LEDGERX_DB_USER is required}"
: "${LEDGERX_DB_PASSWORD:?LEDGERX_DB_PASSWORD is required}"

psql --set ON_ERROR_STOP=1 \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     --set app_user="$LEDGERX_DB_USER" --set app_password="$LEDGERX_DB_PASSWORD" --set app_database="$POSTGRES_DB" <<'SQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON DATABASE :"app_database" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"app_database" TO :"app_user";
SQL
