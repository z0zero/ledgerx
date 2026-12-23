package io.github.z0zero.ledgerx.wallet;

import io.github.z0zero.ledgerx.ledger.AccountMovement;
import io.github.z0zero.ledgerx.ledger.DeclineReason;
import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerQueries;
import io.github.z0zero.ledgerx.ledger.TransactionStatus;
import io.github.z0zero.ledgerx.ledger.TransactionType;
import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.shared.web.PageResponse;
import io.github.z0zero.ledgerx.shared.web.SingleLine;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/wallets")
@Tag(name = "Wallets")
class WalletController {

    private final Wallets wallets;
    private final WorkspaceService workspaces;
    private final LedgerQueries ledger;

    WalletController(Wallets wallets, WorkspaceService workspaces, LedgerQueries ledger) {
        this.wallets = wallets;
        this.workspaces = workspaces;
        this.ledger = ledger;
    }

    record CreateWalletRequest(
            @NotBlank(message = "Enter a name.") @Size(max = 40, message = "Use at most 40 characters.") @SingleLine
            String name) {

        CreateWalletRequest {
            name = name == null ? null : name.strip();
        }
    }

    record WalletTransaction(
            UUID transactionId,
            TransactionType type,
            TransactionStatus status,
            @Nullable DeclineReason declineReason,
            Flow direction,
            long amount,
            String counterparty,
            @Nullable Long balanceAfter,
            @Nullable String note,
            Instant createdAt) {

        enum Flow {
            IN,
            OUT
        }

        static WalletTransaction of(AccountMovement movement) {
            return new WalletTransaction(
                    movement.transactionId(),
                    movement.type(),
                    movement.status(),
                    movement.declineReason(),
                    movement.direction() == Direction.CREDIT ? Flow.IN : Flow.OUT,
                    movement.amount(),
                    movement.counterparty(),
                    movement.balanceAfter(),
                    movement.note(),
                    movement.createdAt());
        }
    }

    @GetMapping
    @Operation(summary = "List your wallets")
    WalletList list(@CurrentUserId UUID userId) {
        return wallets.list(userId);
    }

    @PostMapping
    @Operation(summary = "Create a wallet")
    ResponseEntity<Wallet> create(@CurrentUserId UUID userId, @Valid @RequestBody CreateWalletRequest request) {
        Wallet wallet = wallets.create(userId, request.name());
        return ResponseEntity.created(URI.create("/api/v1/wallets/" + wallet.id()))
                .body(wallet);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get a wallet")
    Wallet get(@CurrentUserId UUID userId, @PathVariable UUID id) {
        return wallets.get(userId, id);
    }

    @GetMapping("/{id}/transactions")
    @Operation(summary = "List the transactions of a wallet, newest first")
    PageResponse<WalletTransaction> transactions(
            @CurrentUserId UUID userId,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") @Min(0) @Max(100_000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        UUID workspaceId = workspaces.requireActive(userId);
        wallets.requireSimulationRunOf(workspaceId, id);
        return PageResponse.of(
                ledger.movements(workspaceId, id, PageRequest.of(page, size)).map(WalletTransaction::of));
    }
}
