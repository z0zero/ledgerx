package io.github.z0zero.ledgerx.activity;

import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/activity")
@Tag(name = "Activity")
class ActivityController {

    private final WorkspaceService workspaces;
    private final List<ActivitySource> sources;

    ActivityController(WorkspaceService workspaces, List<ActivitySource> sources) {
        this.workspaces = workspaces;
        this.sources = sources;
    }

    record ActivityFeed(List<ActivityItem> items) {}

    @GetMapping
    @Operation(
            operationId = "listActivity",
            summary = "List recent activity, newest first",
            description = "A simulation is one item, whatever the number of its requests.")
    ActivityFeed recent(
            @CurrentUserId UUID userId,
            @Parameter(description = "Largest number of items.") @RequestParam(defaultValue = "8") @Min(1) @Max(50)
                    int limit) {
        UUID workspaceId = workspaces.requireActive(userId);
        return new ActivityFeed(sources.stream()
                .flatMap(source -> source.recent(workspaceId, limit).stream())
                .sorted(Comparator.comparing(ActivityItem::occurredAt).reversed())
                .limit(limit)
                .toList());
    }
}
