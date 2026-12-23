package io.github.z0zero.ledgerx.testsupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import io.github.z0zero.ledgerx.identity.AccessTokens;
import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

/**
 * Runs the complete application against a real PostgreSQL. The database is bootstrapped with the same role script as the
 * Compose setup, so tests run with exactly the privileges the application has in operation. One container serves the whole
 * test run; tests isolate themselves by creating their own users.
 */
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = {"ledgerx.sandbox.enabled=true", "ledgerx.security.cookie-secure=false"})
public abstract class IntegrationTest {

    protected static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18.7-alpine")
            .withDatabaseName("ledgerx")
            .withUsername("ledgerx_owner")
            .withPassword("owner-test-only")
            .withEnv("LEDGERX_DB_USER", "ledgerx_app")
            .withEnv("LEDGERX_DB_PASSWORD", "app-test-only")
            .withCopyFileToContainer(
                    MountableFile.forHostPath("../infra/postgres/01-runtime-role.sh", 0755),
                    "/docker-entrypoint-initdb.d/01-runtime-role.sh");

    static {
        POSTGRES.start();
    }

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", () -> "ledgerx_app");
        registry.add("spring.datasource.password", () -> "app-test-only");
        registry.add("spring.flyway.user", POSTGRES::getUsername);
        registry.add("spring.flyway.password", POSTGRES::getPassword);
    }

    /** Independent access to the database, for assertions that must not rely on the code under test. */
    @Autowired
    protected JdbcClient jdbc;

    @LocalServerPort
    protected int port;

    @Autowired
    private AccessTokens accessTokens;

    @Autowired
    private WorkspaceService workspaces;

    /** Creates a user with an empty workspace and the permissions of a normal sandbox session. */
    protected ApiUser newUser() {
        return newUser(Scopes.WALLET, Scopes.SANDBOX);
    }

    protected ApiUser newUser(String... scopes) {
        UUID id = Ids.next();
        jdbc.sql("insert into app_user (id, kind, display_name, created_at) values (:id, 'DEMO', 'Test user', now())")
                .param("id", id)
                .update();
        String token = accessTokens.issue(id, Duration.ofMinutes(5), scopes);
        return new ApiUser(id, workspaces.open(id), token, port);
    }

    /** Checks the stored balance of a wallet as well as the sum of its ledger entries. */
    protected void assertBalance(UUID wallet, long expected) {
        assertThat(jdbc.sql("""
                                select a.balance,
                                       (select coalesce(sum(case e.direction when 'CREDIT' then e.amount else -e.amount end), 0)
                                          from ledger_entry e
                                         where e.account_id = a.id) as sum_of_entries
                                  from ledger_account a
                                 where a.id = :id
                                """)
                        .param("id", wallet)
                        .query((row, index) -> List.of(row.getLong("balance"), row.getLong("sum_of_entries")))
                        .single())
                .containsExactly(expected, expected);
    }

    /** Waits until another database session is stopped by a lock of the current transaction. Returns the id of that session. */
    protected int awaitSessionThatWaitsForThisTransaction() {
        return await().pollInSameThread()
                .until(
                        () -> jdbc.sql(
                                        "select pid from pg_stat_activity where pg_backend_pid() = any(pg_blocking_pids(pid))")
                                .query(Integer.class)
                                .optional(),
                        Optional::isPresent)
                .get();
    }

    /**
     * Works on a copy of the ledger without checks, foreign keys and triggers, so a test can write what the database would
     * refuse. Queries on this connection find the copy instead of the original. Nobody else sees it, and it does not outlive
     * the test.
     */
    protected static void inUnprotectedCopyOfTheLedger(Consumer<JdbcClient> work) {
        try (SingleConnectionDataSource connection = new SingleConnectionDataSource(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword(), true)) {
            JdbcClient copy = JdbcClient.create(connection);
            for (String table : List.of("ledger_account", "ledger_transaction", "ledger_entry")) {
                copy.sql("create temporary table %1$s (like public.%1$s including indexes)".formatted(table))
                        .update();
                copy.sql("insert into pg_temp.%1$s select * from public.%1$s".formatted(table))
                        .update();
            }
            copy.sql("alter table ledger_entry alter column id set default nextval('public.ledger_entry_id_seq')")
                    .update();
            work.accept(copy);
        }
    }

    /** The same user with other permissions. */
    protected ApiUser as(ApiUser user, String... scopes) {
        String token = accessTokens.issue(user.id(), Duration.ofMinutes(5), scopes);
        return new ApiUser(user.id(), user.workspaceId(), token, port);
    }

    /** A caller without an access token. */
    protected ApiUser anonymous() {
        return new ApiUser(null, null, null, port);
    }
}
