package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.Base64;
import java.util.UUID;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** What an attacker without the signing key can do: change the claims of a genuine token and hope that nobody looks. */
final class ForgedToken {

    private ForgedToken() {}

    /** The given token with another subject and the signature it had before. */
    static String claiming(UUID userId, String genuineToken, JsonMapper json) {
        String[] parts = genuineToken.split("\\.");
        ObjectNode claims = (ObjectNode) json.readTree(Base64.getUrlDecoder().decode(parts[1]));
        claims.put("sub", userId.toString());
        String forgedClaims = Base64.getUrlEncoder().withoutPadding().encodeToString(json.writeValueAsBytes(claims));
        return String.join(".", parts[0], forgedClaims, parts[2]);
    }
}
