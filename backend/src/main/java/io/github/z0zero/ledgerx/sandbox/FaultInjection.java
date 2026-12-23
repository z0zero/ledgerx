package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.ledger.PostingCheckpoints;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Arrays;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Crashes a transfer on request, in the middle of its database transaction. Only the simulation engine may ask for it: the
 * header is refused unless the access token carries the fault scope, which no session ever gets.
 */
@Component
@ConditionalOnSandbox
class FaultInjection implements HandlerInterceptor, PostingCheckpoints {

    static final String HEADER = "X-Sandbox-Fault";

    private static final String REQUESTED_STAGE = FaultInjection.class.getName() + ".stage";

    private final JdbcClient jdbc;

    FaultInjection(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String header = request.getHeader(HEADER);
        if (header == null) {
            return true;
        }
        if (!callerMayInjectFaults()) {
            throw new ApiException(ErrorCode.ACCESS_DENIED, "Only the simulation engine can inject faults.");
        }
        Stage stage = Arrays.stream(Stage.values())
                .filter(candidate -> candidate.name().equals(header))
                .findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.VALIDATION_FAILED, "Unknown fault stage."));
        request.setAttribute(REQUESTED_STAGE, stage);
        return true;
    }

    private static boolean callerMayInjectFaults() {
        Authentication caller = SecurityContextHolder.getContext().getAuthentication();
        return caller != null
                && AuthorityUtils.authorityListToSet(caller.getAuthorities())
                        .contains(Scopes.authority(Scopes.SANDBOX_FAULT));
    }

    @Override
    public void reached(Stage stage, UUID transactionId) {
        RequestAttributes request = RequestContextHolder.getRequestAttributes();
        if (request == null || request.getAttribute(REQUESTED_STAGE, RequestAttributes.SCOPE_REQUEST) != stage) {
            return;
        }
        // Counted inside the transaction that is about to fail. It proves that there is partial work to roll back.
        int entriesWritten = jdbc.sql("select count(*) from ledger_entry where transaction_id = :id")
                .param("id", transactionId)
                .query(Integer.class)
                .single();
        throw new ApiException(
                        ErrorCode.INJECTED_FAULT,
                        "Simulated crash after %s. PostgreSQL rolled everything back."
                                .formatted(
                                        entriesWritten == 1
                                                ? "1 ledger entry was written"
                                                : entriesWritten + " ledger entries were written"))
                .with("entriesWritten", entriesWritten);
    }
}
