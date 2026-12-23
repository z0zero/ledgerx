package io.github.z0zero.ledgerx.payment;

import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.ledger.Transaction;
import io.github.z0zero.ledgerx.ledger.TransactionStatus;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ApiErrors;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import io.github.z0zero.ledgerx.shared.web.SingleLine;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Payments")
class PaymentController {

    static final String REPLAYED_HEADER = "Idempotency-Replayed";
    static final String REPLAYED_DESCRIPTION = "Present if this repeats the answer to an earlier request.";

    private static final long MAX_AMOUNT = 1_000_000_000;
    private static final String AMOUNT_MESSAGE = "Enter an amount between Rp1 and Rp1.000.000.000.";

    private final Payments payments;
    private final PaymentMetrics metrics;

    PaymentController(Payments payments, PaymentMetrics metrics) {
        this.payments = payments;
        this.metrics = metrics;
    }

    record TopUpRequest(
            @NotNull(message = AMOUNT_MESSAGE)
            @Min(value = 1, message = AMOUNT_MESSAGE)
            @Max(value = MAX_AMOUNT, message = AMOUNT_MESSAGE)
            @Schema(example = "100000")
            Long amount) {}

    record TransferRequest(
            @NotNull(message = "Choose a source wallet.") UUID sourceWalletId,

            @NotNull(message = "Choose a destination wallet.")
            UUID destinationWalletId,

            @NotNull(message = AMOUNT_MESSAGE)
            @Min(value = 1, message = AMOUNT_MESSAGE)
            @Max(value = MAX_AMOUNT, message = AMOUNT_MESSAGE)
            @Schema(example = "25000")
            Long amount,

            @Size(max = 140, message = "Use at most 140 characters.") @SingleLine @Schema(example = "Lunch") @Nullable
            String note) {

        TransferRequest {
            note = note == null || note.isBlank() ? null : note.strip();
        }
    }

    @PostMapping(path = "/wallets/{id}/top-ups", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(operationId = "topUpWallet", summary = "Add virtual funds to a wallet")
    @MoneyMovement
    @ApiErrors({
        ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        ErrorCode.WALLET_NOT_FOUND,
        ErrorCode.SIMULATION_WALLET,
        ErrorCode.BALANCE_LIMIT_EXCEEDED,
        ErrorCode.IDEMPOTENCY_KEY_REUSED,
        ErrorCode.TEMPORARILY_UNAVAILABLE
    })
    ResponseEntity<Transaction> topUp(
            @CurrentUserId UUID userId,
            @PathVariable UUID id,
            @Valid @RequestBody TopUpRequest body,
            HttpServletRequest request,
            HttpServletResponse response) {
        IdempotencyKey key = IdempotencyKey.parse(request.getHeader(IdempotencyKey.HEADER));
        return respond(
                metrics.record(() -> payments.topUp(userId, id, Money.of(body.amount()), key, RequestId.of(request))),
                response);
    }

    @PostMapping(path = "/transfers", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(operationId = "transfer", summary = "Transfer money between two of your wallets", description = """
                    A transfer that exceeds the balance is declined with `INSUFFICIENT_FUNDS`. This decision is final and \
                    recorded in the ledger, so repeating the request with the same key declines it again.""")
    @MoneyMovement
    @ApiResponse(
            responseCode = "422",
            headers =
                    @Header(
                            name = REPLAYED_HEADER,
                            description = REPLAYED_DESCRIPTION,
                            schema = @Schema(type = "string", allowableValues = "true")))
    @ApiErrors({
        ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        ErrorCode.SAME_WALLET_TRANSFER,
        ErrorCode.WALLET_NOT_FOUND,
        ErrorCode.SIMULATION_WALLET,
        ErrorCode.INSUFFICIENT_FUNDS,
        ErrorCode.BALANCE_LIMIT_EXCEEDED,
        ErrorCode.IDEMPOTENCY_KEY_REUSED,
        ErrorCode.TEMPORARILY_UNAVAILABLE
    })
    ResponseEntity<Transaction> transfer(
            @CurrentUserId UUID userId,
            @Valid @RequestBody TransferRequest body,
            Authentication caller,
            HttpServletRequest request,
            HttpServletResponse response) {
        IdempotencyKey key = IdempotencyKey.parse(request.getHeader(IdempotencyKey.HEADER));
        if (body.sourceWalletId().equals(body.destinationWalletId())) {
            throw new ApiException(ErrorCode.SAME_WALLET_TRANSFER, "Choose two different wallets.");
        }
        return respond(
                metrics.record(() -> payments.transfer(
                        userId,
                        body.sourceWalletId(),
                        body.destinationWalletId(),
                        Money.of(body.amount()),
                        body.note(),
                        key,
                        RequestId.of(request),
                        Scopes.isGranted(caller, Scopes.SIMULATION))),
                response);
    }

    /** Runs after the commit, so a client never sees an outcome that could still be rolled back. */
    private static ResponseEntity<Transaction> respond(PaymentResult result, HttpServletResponse response) {
        Transaction transaction = result.transaction();
        if (result.replayed()) {
            response.setHeader(REPLAYED_HEADER, "true");
        }
        if (transaction.status() == TransactionStatus.DECLINED) {
            throw new ApiException(
                            ErrorCode.INSUFFICIENT_FUNDS,
                            "Only %s was available for this %s transfer."
                                    .formatted(
                                            Money.of(transaction.availableBalance()), Money.of(transaction.amount())))
                    // The request that was decided, so that a replayed answer is identical to the original.
                    .with("requestId", transaction.requestId())
                    .with("transactionId", transaction.id())
                    .with("requested", transaction.amount())
                    .with("available", transaction.availableBalance());
        }
        return ResponseEntity.created(URI.create("/api/v1/ledger/transactions/" + transaction.id()))
                .body(transaction);
    }
}
