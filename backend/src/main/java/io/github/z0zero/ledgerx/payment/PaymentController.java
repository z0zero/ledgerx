package io.github.z0zero.ledgerx.payment;

import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.ledger.Transaction;
import io.github.z0zero.ledgerx.ledger.TransactionStatus;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import io.github.z0zero.ledgerx.shared.web.SingleLine;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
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
            Long amount) {}

    record TransferRequest(
            @NotNull(message = "Choose a source wallet.") UUID sourceWalletId,

            @NotNull(message = "Choose a destination wallet.")
            UUID destinationWalletId,

            @NotNull(message = AMOUNT_MESSAGE)
            @Min(value = 1, message = AMOUNT_MESSAGE)
            @Max(value = MAX_AMOUNT, message = AMOUNT_MESSAGE)
            Long amount,

            @Size(max = 140, message = "Use at most 140 characters.") @SingleLine
            String note) {

        TransferRequest {
            note = note == null || note.isBlank() ? null : note.strip();
        }
    }

    @PostMapping("/wallets/{id}/top-ups")
    @Operation(summary = "Add virtual funds to a wallet")
    @Parameter(name = IdempotencyKey.HEADER, in = ParameterIn.HEADER, required = true, example = "top-up-0001")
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

    @PostMapping("/transfers")
    @Operation(
            summary = "Transfer money between two of your wallets",
            description = "Repeating a request with the same key returns the original outcome and moves nothing.")
    @Parameter(name = IdempotencyKey.HEADER, in = ParameterIn.HEADER, required = true, example = "transfer-0001")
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
