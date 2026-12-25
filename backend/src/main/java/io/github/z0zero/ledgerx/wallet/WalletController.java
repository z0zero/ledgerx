package io.github.z0zero.ledgerx.wallet;

import io.github.z0zero.ledgerx.ledger.AccountMovement;
import io.github.z0zero.ledgerx.ledger.DeclineReason;
import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerQueries;
import io.github.z0zero.ledgerx.ledger.TransactionStatus;
import io.github.z0zero.ledgerx.ledger.TransactionType;
import io.github.z0zero.ledgerx.shared.web.ApiErrors;
import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.PageResponse;
import io.github.z0zero.ledgerx.shared.web.SingleLine;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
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
            @NotBlank(message = "Enter a name.")
            @Size(max = 40, message = "Use at most 40 characters.")
            @SingleLine
            @Schema(example = "Savings")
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

            @Schema(description = "Name of the other wallet, or of the funding source.")
            String counterparty,

            @Schema(description = "Null if declined.") @Nullable
            Long balanceAfter,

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
    @Operation(
            operationId = "listWallets",
            summary = "List your wallets, oldest first",
            description = "Wallets of simulations are left out.")
    WalletList list(@CurrentUserId UUID userId) {
        return wallets.list(userId);
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "createWallet",
            summary = "Create a wallet",
            description = "Its name must be unique among your wallets, ignoring case.")
    @ApiResponse(
            responseCode = "201",
            description = "The new wallet.",
            useReturnTypeSchema = true,
            headers =
                    @Header(
                            name = HttpHeaders.LOCATION,
                            description = "Path of the wallet.",
                            required = true,
                            schema = @Schema(type = "string")))
    @ApiErrors({ErrorCode.WALLET_NAME_TAKEN, ErrorCode.WALLET_LIMIT_REACHED, ErrorCode.TEMPORARILY_UNAVAILABLE})
    ResponseEntity<Wallet> create(@CurrentUserId UUID userId, @Valid @RequestBody CreateWalletRequest request) {
        Wallet wallet = wallets.create(userId, request.name());
        return ResponseEntity.created(URI.create("/api/v1/wallets/" + wallet.id()))
                .body(wallet);
    }

    @GetMapping("/{id}")
    @Operation(
            operationId = "getWallet",
            summary = "Get a wallet",
            description = "Also finds the wallets of your simulations.")
    @ApiErrors(ErrorCode.WALLET_NOT_FOUND)
    Wallet get(@CurrentUserId UUID userId, @PathVariable UUID id) {
        return wallets.get(userId, id);
    }

    @GetMapping("/{id}/transactions")
    @Operation(
            operationId = "listWalletTransactions",
            summary = "List the transactions of a wallet, newest first",
            description = "A declined transfer appears only in the history of the wallet it was meant to leave.")
    @ApiErrors(ErrorCode.WALLET_NOT_FOUND)
    PageResponse<WalletTransaction> transactions(
            @CurrentUserId UUID userId,
            @PathVariable UUID id,
            @Parameter(description = "The first page is 0.") @RequestParam(defaultValue = "0") @Min(0) @Max(100_000)
                    int page,
            @Parameter(description = "Items per page.") @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        UUID workspaceId = workspaces.requireActive(userId);
        wallets.requireSimulationRunOf(workspaceId, id);
        return PageResponse.of(
                ledger.movements(workspaceId, id, PageRequest.of(page, size)).map(WalletTransaction::of));
    }
}
