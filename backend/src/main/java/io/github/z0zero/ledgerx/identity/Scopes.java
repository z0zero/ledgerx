package io.github.z0zero.ledgerx.identity;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.AuthorityUtils;

/** Permissions carried by access tokens. */
public final class Scopes {

    /** Use the caller's own wallets and ledger. */
    public static final String WALLET = "wallet";

    /** Use sandbox features. Granted to every session, but only in the sandbox environment. */
    public static final String SANDBOX = "sandbox";

    /** Move money between the wallets of a simulation and inject faults. Held only by the engine, never by a session. */
    public static final String SIMULATION = "simulation";

    private Scopes() {}

    /** The Spring Security authority of a scope. */
    public static String authority(String scope) {
        return "SCOPE_" + scope;
    }

    public static boolean isGranted(Authentication caller, String scope) {
        return caller != null
                && AuthorityUtils.authorityListToSet(caller.getAuthorities()).contains(authority(scope));
    }
}
