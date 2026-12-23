package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.PageResponse;
import io.github.z0zero.ledgerx.shared.web.SingleLine;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/ledger")
@Tag(name = "Ledger")
class LedgerController {

    private final WorkspaceService workspaces;
    private final LedgerQueries ledger;
    private final Reconciliation reconciliation;

    LedgerController(WorkspaceService workspaces, LedgerQueries ledger, Reconciliation reconciliation) {
        this.workspaces = workspaces;
        this.ledger = ledger;
        this.reconciliation = reconciliation;
    }

    @GetMapping("/transactions")
    @Operation(summary = "Search ledger transactions, newest first")
    PageResponse<Transaction> search(
            @CurrentUserId UUID userId,
            @RequestParam(required = false) TransactionType type,
            @RequestParam(required = false) TransactionStatus status,
            @RequestParam(required = false) UUID accountId,
            @RequestParam(defaultValue = "ALL") TransactionFilter.Source source,
            @Parameter(description = "Only transactions of this simulation run") @RequestParam(required = false)
                    UUID runId,
            @Parameter(description = "Start of a transaction or request id, or part of a note")
                    @RequestParam(required = false)
                    @Size(max = 140)
                    @SingleLine
                    String query,
            @RequestParam(defaultValue = "0") @Min(0) @Max(100_000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        TransactionFilter filter = new TransactionFilter(type, status, accountId, source, runId, query);
        return PageResponse.of(ledger.search(workspaces.requireActive(userId), filter, PageRequest.of(page, size)));
    }

    @GetMapping("/transactions/{id}")
    @Operation(summary = "Get a ledger transaction with its entries")
    Transaction get(@CurrentUserId UUID userId, @PathVariable UUID id) {
        return ledger.find(workspaces.requireActive(userId), id)
                .orElseThrow(() -> new ApiException(
                        ErrorCode.TRANSACTION_NOT_FOUND, "This transaction does not exist in your workspace."));
    }

    @GetMapping("/reconciliation")
    @Operation(
            summary = "Reconcile the ledger",
            description =
                    "Derives every balance from the ledger entries again and compares it with the stored balance.")
    ReconciliationReport reconcile(@CurrentUserId UUID userId) {
        return reconciliation.run(workspaces.requireActive(userId));
    }
}
