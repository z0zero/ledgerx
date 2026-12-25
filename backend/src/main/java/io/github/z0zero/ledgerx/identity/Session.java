package io.github.z0zero.ledgerx.identity;

import io.swagger.v3.oas.annotations.media.Schema;

/** @param expiresInSeconds how long the access token is valid. The session itself lasts longer and issues new ones. */
public record Session(
        String accessToken,
        @Schema(allowableValues = Session.BEARER) String tokenType,
        long expiresInSeconds,
        UserProfile user) {

    static final String BEARER = "Bearer";

    /** Without the token: the framework prints response bodies when debug logging is on. */
    @Override
    public String toString() {
        return "Session[user=" + user.id() + "]";
    }
}
