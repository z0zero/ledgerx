package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.shared.web.ApiErrors;
import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.github.z0zero.ledgerx.shared.web.EmptyRequest;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import io.github.z0zero.ledgerx.wallet.WalletList;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnSandbox
@RequestMapping("/api/v1/sandbox/reset")
@Tag(name = "Sandbox")
class SandboxResetController {

    private final SandboxReset sandbox;

    SandboxResetController(SandboxReset sandbox) {
        this.sandbox = sandbox;
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "resetSandbox",
            summary = "Start over with fresh wallets",
            description = "Existing wallets and their transactions are archived and can no longer be reached.")
    @ApiErrors(ErrorCode.SIMULATION_IN_PROGRESS)
    WalletList reset(@CurrentUserId UUID userId, @RequestBody EmptyRequest body, HttpServletRequest request) {
        return sandbox.reset(userId, RequestId.of(request));
    }
}
