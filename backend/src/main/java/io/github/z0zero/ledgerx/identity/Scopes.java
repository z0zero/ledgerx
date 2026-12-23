package io.github.z0zero.ledgerx.identity;

/** Permissions carried by access tokens. */
public final class Scopes {

    /** Use the caller's own wallets and ledger. */
    public static final String WALLET = "wallet";

    /** Use sandbox features. Granted to every session, but only in the sandbox environment. */
    public static final String SANDBOX = "sandbox";

    /** Inject faults into transfers. Granted only to the simulation engine, never to a session. */
    public static final String SANDBOX_FAULT = "sandbox:fault";

    private Scopes() {}

    /** The Spring Security authority of a scope. */
    public static String authority(String scope) {
        return "SCOPE_" + scope;
    }
}
