package io.github.z0zero.ledgerx.testsupport;

import java.net.URI;
import java.net.http.HttpClient;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;

/** Calls the API over real HTTP on behalf of one user. Error statuses are returned, not thrown. */
public final class ApiUser {

    public static final String IDEMPOTENCY_KEY = "Idempotency-Key";

    private static final HttpClient HTTP = HttpClient.newHttpClient();

    private final UUID id;
    private final UUID workspaceId;
    private final RestClient client;

    ApiUser(UUID id, UUID workspaceId, String accessToken, int port) {
        this.id = id;
        this.workspaceId = workspaceId;
        this.client = RestClient.builder()
                .baseUrl("http://127.0.0.1:" + port)
                .requestFactory(new JdkClientHttpRequestFactory(HTTP))
                .defaultHeaders(headers -> {
                    if (accessToken != null) {
                        headers.setBearerAuth(accessToken);
                    }
                })
                .defaultStatusHandler(HttpStatusCode::isError, (request, response) -> {})
                .build();
    }

    public UUID id() {
        return id;
    }

    public UUID workspaceId() {
        return workspaceId;
    }

    public ResponseEntity<JsonNode> get(String path) {
        return client.get().uri(path).retrieve().toEntity(JsonNode.class);
    }

    /** Sends the address exactly as it is. Usually everything that needs encoding gets encoded. */
    public ResponseEntity<JsonNode> getUnencoded(String address) {
        return client.get().uri(URI.create(address)).retrieve().toEntity(JsonNode.class);
    }

    public ResponseEntity<JsonNode> post(String path, Object body) {
        return post(path, body, headers -> {});
    }

    public ResponseEntity<JsonNode> post(String path, Object body, Consumer<HttpHeaders> headers) {
        return send(HttpMethod.POST, path, body, headers);
    }

    /** Posts with an idempotency key. */
    public ResponseEntity<JsonNode> post(String path, Object body, String idempotencyKey) {
        return post(path, body, headers -> headers.set(IDEMPOTENCY_KEY, idempotencyKey));
    }

    /** Opens a wallet and returns its id. */
    public UUID openWallet(String name) {
        return idOf(post("/api/v1/wallets", Map.of("name", name)));
    }

    /** Opens a wallet that already holds money. */
    public UUID openWallet(String name, long balance) {
        UUID wallet = openWallet(name);
        idOf(topUp(wallet, balance, "fund-" + wallet));
        return wallet;
    }

    public ResponseEntity<JsonNode> topUp(UUID wallet, long amount, String idempotencyKey) {
        return post("/api/v1/wallets/" + wallet + "/top-ups", Map.of("amount", amount), idempotencyKey);
    }

    public ResponseEntity<JsonNode> transfer(UUID source, UUID destination, long amount, String idempotencyKey) {
        return post("/api/v1/transfers", transferBody(source, destination, amount), idempotencyKey);
    }

    public static Map<String, Object> transferBody(UUID source, UUID destination, long amount) {
        return Map.of("sourceWalletId", source, "destinationWalletId", destination, "amount", amount);
    }

    public long balanceOf(UUID wallet) {
        return get("/api/v1/wallets/" + wallet).getBody().path("balance").asLong();
    }

    private static UUID idOf(ResponseEntity<JsonNode> created) {
        if (created.getStatusCode() != HttpStatus.CREATED) {
            throw new IllegalStateException("Test setup failed: " + created);
        }
        return UUID.fromString(created.getBody().path("id").asString());
    }

    public ResponseEntity<JsonNode> send(HttpMethod method, String path, Object body, Consumer<HttpHeaders> headers) {
        return client.method(method)
                .uri(path)
                .contentType(MediaType.APPLICATION_JSON)
                .headers(headers)
                .body(body)
                .retrieve()
                .toEntity(JsonNode.class);
    }
}
