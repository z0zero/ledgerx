package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.activity.ActivityItem;
import io.github.z0zero.ledgerx.activity.ActivitySource;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Contributes one item per run, instead of one for each of its transfers. */
@Component
@ConditionalOnSandbox
class SimulationActivity implements ActivitySource {

    private final SimulationRuns runs;

    SimulationActivity(SimulationRuns runs) {
        this.runs = runs;
    }

    @Override
    public List<ActivityItem> recent(UUID workspaceId, int limit) {
        return runs.recent(workspaceId, limit).stream()
                .map(run -> new ActivityItem(
                        run.id().toString(),
                        ActivityItem.Kind.SIMULATION,
                        run.startedAt(),
                        ScenarioCatalog.get(run.scenario()).title(),
                        run.requestCount() == 1 ? "1 request" : run.requestCount() + " requests",
                        null,
                        null,
                        ActivityItem.Status.valueOf(run.status().name()),
                        null,
                        null,
                        run.id()))
                .toList();
    }
}
