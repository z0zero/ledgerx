package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.RunWallet;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Stores runs. A result is kept as one JSON document, because it is written once and only ever read as a whole. */
@Component
@ConditionalOnSandbox
class SimulationRuns {

    private record StoredRun(
            UUID id,
            int number,
            ScenarioId scenario,
            String config,
            RunStatus status,
            Instant startedAt,
            @Nullable String result) {}

    private final JdbcClient jdbc;
    private final JsonMapper json;
    private final ActiveRuns activeRuns;

    SimulationRuns(JdbcClient jdbc, JsonMapper json, ActiveRuns activeRuns) {
        this.jdbc = jdbc;
        this.json = json;
        this.activeRuns = activeRuns;
    }

    /**
     * Records that a run has started. The caller holds the lock on the workspace, so no number is given twice.
     *
     * @return the number of the run in its workspace
     */
    int insert(UUID id, UUID workspaceId, SimulationPlan plan, Instant startedAt) {
        return jdbc.sql("""
                        insert into simulation_run
                               (id, workspace_id, run_number, scenario, status, request_count, config, started_at)
                        select :id, :workspaceId, coalesce(max(run_number), 0) + 1, :scenario, 'RUNNING', :requestCount,
                               cast(:config as jsonb), :startedAt
                          from simulation_run
                         where workspace_id = :workspaceId
                        returning run_number
                        """)
                .param("id", id)
                .param("workspaceId", workspaceId)
                .param("scenario", plan.scenario().id().name())
                .param("requestCount", plan.requests().size())
                .param("config", json.writeValueAsString(plan.config()))
                .param("startedAt", startedAt.atOffset(ZoneOffset.UTC))
                .query(Integer.class)
                .single();
    }

    void complete(SimulationRun run) {
        jdbc.sql("""
                        update simulation_run
                           set status = :status, result = cast(:result as jsonb), finished_at = :finishedAt
                         where id = :id
                        """)
                .param("id", run.id())
                .param("status", run.status().name())
                .param("result", json.writeValueAsString(run))
                .param("finishedAt", run.finishedAt().atOffset(ZoneOffset.UTC))
                .update();
    }

    Optional<SimulationRun> find(UUID workspaceId, UUID id) {
        Set<UUID> activeBefore = activeRuns.snapshot();
        return jdbc.sql("""
                        select id, run_number, scenario, config, status, started_at, result
                          from simulation_run
                         where workspace_id = :workspaceId and id = :id
                        """)
                .param("workspaceId", workspaceId)
                .param("id", id)
                .query((row, index) -> new StoredRun(
                        row.getObject("id", UUID.class),
                        row.getInt("run_number"),
                        ScenarioId.valueOf(row.getString("scenario")),
                        row.getString("config"),
                        reported(RunStatus.valueOf(row.getString("status")), id, activeBefore),
                        row.getObject("started_at", OffsetDateTime.class).toInstant(),
                        row.getString("result")))
                .optional()
                .map(stored -> stored.result() == null
                        ? toUnfinishedRun(stored)
                        : json.readValue(stored.result(), SimulationRun.class));
    }

    /** Newest first. */
    List<SimulationRunSummary> recent(UUID workspaceId, int limit) {
        Set<UUID> activeBefore = activeRuns.snapshot();
        return jdbc.sql("""
                        select id, run_number, scenario, status, started_at, request_count
                          from simulation_run
                         where workspace_id = :workspaceId
                         order by run_number desc
                         limit :limit
                        """)
                .param("workspaceId", workspaceId)
                .param("limit", limit)
                .query((row, index) -> {
                    UUID id = row.getObject("id", UUID.class);
                    return new SimulationRunSummary(
                            id,
                            row.getInt("run_number"),
                            ScenarioId.valueOf(row.getString("scenario")),
                            reported(RunStatus.valueOf(row.getString("status")), id, activeBefore),
                            row.getObject("started_at", OffsetDateTime.class).toInstant(),
                            row.getInt("request_count"));
                })
                .list();
    }

    /** Asks before and after the query, because a run may end or start in between. */
    private RunStatus reported(RunStatus stored, UUID id, Set<UUID> activeBefore) {
        return stored == RunStatus.RUNNING && !activeBefore.contains(id) && !activeRuns.contains(id)
                ? RunStatus.INTERRUPTED
                : stored;
    }

    private SimulationRun toUnfinishedRun(StoredRun stored) {
        SimulationPlan plan = SimulationPlan.of(
                ScenarioCatalog.get(stored.scenario()), json.readValue(stored.config(), SimulationConfig.class));
        return SimulationRun.unfinished(
                stored.id(), stored.number(), plan, stored.status(), stored.startedAt(), wallets(stored.id(), plan));
    }

    /** The wallet of another user is not tied to the run, but the top-up that funded it is. */
    private List<RunWallet> wallets(UUID runId, SimulationPlan plan) {
        return Stream.of(plan.source(), plan.destination())
                .map(planned -> RunWallet.of(
                        planned,
                        jdbc.sql("""
                                        select w.id
                                          from wallet w
                                         where w.name = :name
                                           and w.id in (select id from wallet where simulation_run_id = :runId
                                                        union all
                                                        select credit_account_id
                                                          from ledger_transaction
                                                         where correlation_id = :runId and type = 'TOP_UP')
                                        """)
                                .param("name", planned.name())
                                .param("runId", runId)
                                .query(UUID.class)
                                .single(),
                        planned.balance()))
                .toList();
    }
}
