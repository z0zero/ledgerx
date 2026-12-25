package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.shared.web.ApiErrors;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/sandbox")
@ConditionalOnSandbox
@Tag(name = "Sandbox")
class SimulationController {

    private final SimulationEngine engine;
    private final SimulationRuns runs;
    private final WorkspaceService workspaces;

    SimulationController(SimulationEngine engine, SimulationRuns runs, WorkspaceService workspaces) {
        this.engine = engine;
        this.runs = runs;
        this.workspaces = workspaces;
    }

    record ScenarioList(List<Scenario> scenarios) {}

    record SimulationRunList(List<SimulationRunSummary> runs) {}

    @GetMapping("/scenarios")
    @Operation(operationId = "listScenarios", summary = "List the scenarios with their defaults and limits")
    ScenarioList scenarios() {
        return new ScenarioList(ScenarioCatalog.all());
    }

    @PostMapping(path = "/simulations/preview", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "previewSimulation",
            summary = "Preview a simulation",
            description = "Shows the requests a run would send and how it should end. Creates and moves nothing.")
    SimulationPreview preview(@Valid @RequestBody SimulationRequest request) {
        return SimulationPreview.of(planOf(request));
    }

    @PostMapping(path = "/simulations", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "runSimulation",
            summary = "Run a simulation",
            description = "Sends real requests to this API, waits for them and checks what they left in the database."
                    + " Whether LedgerX behaved correctly is told by the status of the run, not by the HTTP status.")
    @ApiResponse(
            responseCode = "201",
            description = "The run has finished. It passed, or it failed because LedgerX did not behave as predicted.",
            useReturnTypeSchema = true,
            headers =
                    @Header(
                            name = HttpHeaders.LOCATION,
                            description = "Path of the run.",
                            required = true,
                            schema = @Schema(type = "string")))
    @ApiErrors({ErrorCode.SIMULATION_IN_PROGRESS, ErrorCode.SANDBOX_BUSY})
    ResponseEntity<SimulationRun> run(
            @CurrentUserId UUID userId, @Valid @RequestBody SimulationRequest request, HttpServletRequest http) {
        SimulationRun run = engine.run(userId, planOf(request), RequestId.of(http));
        return ResponseEntity.created(URI.create("/api/v1/sandbox/simulations/" + run.id()))
                .body(run);
    }

    @GetMapping("/simulations")
    @Operation(operationId = "listSimulations", summary = "List your simulation runs, newest first")
    SimulationRunList recent(
            @CurrentUserId UUID userId, @RequestParam(defaultValue = "10") @Min(1) @Max(50) int limit) {
        return new SimulationRunList(runs.recent(workspaces.requireActive(userId), limit));
    }

    @GetMapping("/simulations/{id}")
    @Operation(operationId = "getSimulation", summary = "Get a simulation run with everything that was observed")
    @ApiErrors(ErrorCode.SIMULATION_NOT_FOUND)
    SimulationRun get(@CurrentUserId UUID userId, @PathVariable UUID id) {
        return runs.find(workspaces.requireActive(userId), id)
                .orElseThrow(() -> new ApiException(
                        ErrorCode.SIMULATION_NOT_FOUND, "This simulation does not exist in your workspace."));
    }

    private static SimulationPlan planOf(SimulationRequest request) {
        Scenario scenario = ScenarioCatalog.get(request.scenario());
        return SimulationPlan.of(scenario, ConfigurationResolver.resolve(scenario, request.config()));
    }
}
